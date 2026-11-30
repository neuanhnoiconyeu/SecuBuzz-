'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fixture, temporary, direct, encrypted, Database } = require('./support/database');
const { migrate, loadMigrations } = require('../server/database/migrate');

function through(t, version, corrupt = false) {
  const directory = temporary(t);
  for (const item of loadMigrations().filter(m => m.version <= version)) {
    fs.writeFileSync(path.join(directory, item.name), item.sql + (corrupt && item.version === 20 ? '\nSELECT * FROM missing_v20_table;' : ''));
  }
  return directory;
}

test('fresh isolated database reaches v20 with valid integrity, foreign keys and stable checksum', t => {
  const { db } = fixture(t, { migrate: false });
  const migrations = loadMigrations();
  assert.equal(migrations.length, 25);
  assert.deepEqual(migrate(db), { version: 25, applied: migrations.map(m => m.name) });
  assert.deepEqual(migrate(db), { version: 25, applied: [] });
  assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
  assert.deepEqual(db.pragma('foreign_key_check'), []);
  assert.equal(db.prepare('SELECT checksum FROM SchemaMigrations WHERE version=20').get().checksum, migrations[19].checksum);
});

test('authentic v19 upgrade preserves account, conversation, message and historical AI rows', t => {
  const { db, repositories } = fixture(t, { migrate: false });
  assert.equal(migrate(db, { directory: through(t, 19) }).version, 19);
  direct(repositories);
  repositories.messages.insert(encrypted());
  db.prepare('INSERT INTO AiUsageEvents(scope,user_id,at_ms,day_key) VALUES(?,?,?,?)').run('test:gemini-3.5-flash-lite', 'a', 1000, '2026-11-26');
  db.prepare('INSERT INTO AiUsageLeases(scope,reservation_id,user_id,expires_at_ms) VALUES(?,?,?,?)').run('test:gemini-3.5-flash-lite', 'old-lease', 'a', 100000);
  db.prepare('INSERT INTO AiConsentNonces(scope,nonce,user_id,expires_at_ms) VALUES(?,?,?,?)').run('test:gemini-3.5-flash-lite', 'old-nonce', 'a', 100000);
  const preserved = Object.fromEntries(['Users', 'Conversations', 'Messages', 'AiUsageLeases', 'AiConsentNonces'].map(name => [name, db.prepare(`SELECT * FROM ${name}`).all()]));
  assert.deepEqual(migrate(db).applied, loadMigrations().slice(19).map(m => m.name));
  for (const [name, rows] of Object.entries(preserved)) assert.deepEqual(db.prepare(`SELECT * FROM ${name}`).all(), rows, name);
  const historical = db.prepare('SELECT reservation_id, estimated_input_tokens, reserved_input_tokens, actual_input_tokens, token_state FROM AiUsageEvents').get();
  assert.deepEqual(historical, { reservation_id: null, estimated_input_tokens: null, reserved_input_tokens: null, actual_input_tokens: null, token_state: null });
  assert.throws(() => db.prepare('INSERT INTO AiUsageEvents(scope,user_id,at_ms,day_key) VALUES(?,?,?,?)').run('test:gemini-3.5-flash-lite', 'a', 2000, '2026-11-26'), /AI_TOKEN_EVENT_REQUIRED/);
  assert.deepEqual(migrate(db), { version: 25, applied: [] });
  assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
  assert.deepEqual(db.pragma('foreign_key_check'), []);
});

test('failed v20 transaction rolls back, then an unmodified migration succeeds', t => {
  const { db } = fixture(t, { migrate: false });
  migrate(db, { directory: through(t, 19) });
  assert.throws(() => migrate(db, { directory: through(t, 20, true) }), error => error.code === 'MIGRATION_FAILED');
  assert.equal(db.prepare('SELECT max(version) AS version FROM SchemaMigrations').get().version, 19);
  assert.equal(db.prepare("SELECT count(*) AS total FROM pragma_table_info('AiUsageEvents') WHERE name='reservation_id'").get().total, 0);
  assert.deepEqual(migrate(db).applied, loadMigrations().slice(19).map(m => m.name));
});

test('unsupported or tampered history is refused before v20 changes', t => {
  const { db } = fixture(t, { migrate: false });
  migrate(db, { directory: through(t, 19) });
  db.prepare("UPDATE SchemaMigrations SET checksum='tampered' WHERE version=19").run();
  assert.throws(() => migrate(db), error => error.code === 'MIGRATION_HISTORY_MISMATCH');
  assert.equal(db.prepare('SELECT max(version) AS version FROM SchemaMigrations').get().version, 19);
});

test('isolated v20 SQLite backup restores with checksum and quota records intact', async t => {
  const { db, directory } = fixture(t, { migrate: false });
  migrate(db);
  db.prepare('INSERT INTO Users(user_id,username,display_name) VALUES(?,?,?)').run('backup-user', 'backup-user', 'Backup');
  db.prepare("INSERT INTO AiUsageEvents(scope,user_id,at_ms,day_key,reservation_id,estimated_input_tokens,reserved_input_tokens,token_state) VALUES(?,?,?,?,?,?,?,'reserved')")
    .run('test:model', 'backup-user', 1000, '2026-11-26', 'backup-reservation', 7, 10);
  const backup = path.join(directory, 'backup.sqlite');
  await db.backup(backup);
  const restored = new Database(backup);
  restored.pragma('foreign_keys = ON');
  try {
    assert.deepEqual(migrate(restored), { version: 25, applied: [] });
    assert.equal(restored.prepare("SELECT reserved_input_tokens FROM AiUsageEvents WHERE reservation_id='backup-reservation'").get().reserved_input_tokens, 10);
    assert.equal(restored.pragma('integrity_check', { simple: true }), 'ok');
    assert.deepEqual(restored.pragma('foreign_key_check'), []);
  } finally { restored.close(); }
});
