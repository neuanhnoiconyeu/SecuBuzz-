'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { fixture, temporary, direct, Database } = require('./support/database');
const { loadMigrations, migrate } = require('../server/database/migrate');
const { inspectLegacyLedger, reconcileLegacyLedger } = require('../server/database/reconcileLegacyLedger');

const MIGRATIONS = path.join(__dirname, '..', 'server', 'database', 'migrations');
const CLI_SCRIPT = path.join(__dirname, '..', 'scripts', 'reconcile-legacy-ledger.js');

function writeLegacyPreMergeDir(t, canonical) {
    const dir = temporary(t);
    for (const m of canonical.slice(0, 12)) {
        fs.writeFileSync(path.join(dir, m.name), m.sql);
    }
    // Pre-merge versions 13 & 14 had identical SQL/checksums to canonical 14 & 15.
    fs.writeFileSync(path.join(dir, '0013-voice-rooms.sql'), canonical[13].sql);
    fs.writeFileSync(path.join(dir, '0014-conversation-customization.sql'), canonical[14].sql);
    return dir;
}

function writeCanonicalThrough(t, canonical, maxVersion, overrides = {}) {
    const dir = temporary(t);
    for (const m of canonical.filter((entry) => entry.version <= maxVersion)) {
        fs.writeFileSync(path.join(dir, m.name), overrides[m.name] ?? m.sql);
    }
    return dir;
}

function seedLegacyPopulatedDatabase(t, { withAttachmentFile = false } = {}) {
    const canonical = loadMigrations();
    const legacyDir = writeLegacyPreMergeDir(t, canonical);
    const { db, repositories, filename, directory } = fixture(t, { migrate: false });

    const preResult = migrate(db, { directory: legacyDir });
    assert.equal(preResult.version, 14);
    assert.deepEqual(preResult.applied.slice(12), [
        '0013-voice-rooms.sql',
        '0014-conversation-customization.sql',
    ]);

    direct(repositories);
    db.prepare("UPDATE Friendships SET origin = 'authenticated' WHERE user_low = 'a' AND user_high = 'b'").run();
    db.prepare("UPDATE Conversations SET origin = 'authenticated' WHERE conversation_id = 'dm'").run();

    // Seed an encrypted attachment row (e2ee_version = 1) + optional storage file beside database.
    const attBytes = Buffer.from('opaque-e2ee-attachment-ciphertext-001');
    const attSha = createHash('sha256').update(attBytes).digest('hex');
    const encDir = withAttachmentFile ? path.join(directory, 'encrypted-attachments') : null;
    if (encDir) {
        fs.mkdirSync(encDir, { recursive: true });
        fs.writeFileSync(path.join(encDir, 'storage-att-1'), attBytes);
    }

    db.prepare(
        "INSERT INTO Attachments(attachment_id, conversation_id, uploaded_by, storage_key, media_type, byte_size, status, created_at, updated_at, e2ee_version, client_message_id, ciphertext_sha256, expires_at) VALUES(?, ?, ?, ?, 'application/octet-stream', ?, 'pending', ?, ?, 1, ?, ?, ?)"
    ).run(
        'att-1', 'dm', 'a', 'storage-att-1', attBytes.length,
        '2026-11-23T00:00:00.000Z', '2026-11-23T00:00:00.000Z',
        '11111111-1111-4111-8111-111111111111', attSha, '2099-01-01T00:00:00.000Z'
    );
    db.prepare(
        "INSERT INTO EncryptedAttachmentBatches(conversation_id, client_message_id, uploaded_by, attachment_ids, status, expires_at) VALUES(?, ?, ?, ?, 'sealed', ?)"
    ).run('dm', '11111111-1111-4111-8111-111111111111', 'a', '["att-1"]', '2099-01-01T00:00:00.000Z');

    // Seed V2.4 custom room & V2.5 customization rows (preserving nicknames/themes/avatars across 0016 rebuild).
    db.prepare(
        "INSERT INTO VoiceRooms(room_id, owner_id, name, name_key, created_at, updated_at) VALUES(?, ?, ?, ?, ?, ?)"
    ).run('room-11111111-1111-4111-8111-111111111111', 'a', 'Custom Room', 'custom room', '2026-11-23T21:41:15.164Z', '2026-11-23T21:41:15.164Z');
    db.prepare(
        "INSERT INTO UserProfileAvatars(user_id, storage_key, mime_type, byte_size, sha256, updated_at) VALUES(?, ?, 'image/png', 16, ?, ?)"
    ).run('a', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png', 'b'.repeat(64), '2026-11-24T20:10:21.036Z');
    db.prepare(
        "INSERT INTO ConversationThemes(conversation_id, theme_id, updated_by, updated_at) VALUES(?, 'ocean', 'a', ?)"
    ).run('dm', '2026-11-24T20:10:21.036Z');
    db.prepare(
        "INSERT INTO ConversationNicknames(conversation_id, target_user_id, nickname, updated_by, updated_at) VALUES(?, ?, ?, ?, ?)"
    ).run('dm', 'b', 'Bob Nick', 'a', '2026-11-24T20:10:21.036Z');

    // Preserve fixed historical timestamps on versions 13 & 14 so we verify timestamp preservation.
    db.prepare("UPDATE SchemaMigrations SET applied_at = '2026-11-23T21:41:15.164Z' WHERE version = 13").run();
    db.prepare("UPDATE SchemaMigrations SET applied_at = '2026-11-24T20:10:21.036Z' WHERE version = 14").run();

    return { db, filename, directory, canonical, encDir, attBytes };
}

test('inspect + reconcile upgrades legacy pre-merge v14 DB to canonical v20, preserves all rows/attachments, and is idempotent', (t) => {
    const { db, canonical, encDir, attBytes } = seedLegacyPopulatedDatabase(t, { withAttachmentFile: true });
    try {

    assert.throws(() => migrate(db), { code: 'MIGRATION_HISTORY_MISMATCH' });

    const checkBefore = inspectLegacyLedger(db);
    assert.equal(checkBefore.compatible, true);
    assert.equal(checkBefore.status, 'needs_reconciliation');
    assert.equal(checkBefore.integrity, 'ok');
    assert.equal(checkBefore.foreignKeyViolations, 0);

    const beforeAttachments = db.prepare('SELECT attachment_id, conversation_id, uploaded_by, storage_key, byte_size, e2ee_version, status, expires_at FROM Attachments').all();
    const beforeNicknames = db.prepare('SELECT * FROM ConversationNicknames').all();
    const beforeThemes = db.prepare('SELECT * FROM ConversationThemes').all();
    const beforeAvatars = db.prepare('SELECT * FROM UserProfileAvatars').all();
    const beforeRooms = db.prepare('SELECT * FROM VoiceRooms ORDER BY room_id').all();

    const result = reconcileLegacyLedger(db);
    assert.equal(result.status, 'reconciled');
    assert.equal(result.version, 21);
    assert.deepEqual(result.applied, [
        '0013-attachment-lifecycle.sql',
        '0016-customization-retention.sql',
        '0017-voice-room-chat.sql',
        '0018-voice-room-chat-media.sql',
        '0019-voice-room-chat-lifecycle.sql','0020-viewer-conversation-nicknames.sql','0021-shared-conversation-nicknames.sql',
    ]);

    // Check ledger checksums & preserved timestamps match canonical 0001..0018 verbatim.
    const expected = canonical.map(({ version, name, checksum }) => ({ version, name, checksum }));
    const actualLedger = db.prepare('SELECT version, name, checksum, applied_at FROM SchemaMigrations ORDER BY version').all();
    assert.deepEqual(
        actualLedger.map(({ version, name, checksum }) => ({ version, name, checksum })),
        expected
    );
    assert.equal(actualLedger[13].applied_at, '2026-11-23T21:41:15.164Z');
    assert.equal(actualLedger[14].applied_at, '2026-11-24T20:10:21.036Z');

    // Canonical runner accepts the reconciled database with zero pending migrations.
    assert.deepEqual(migrate(db), { version: 21, applied: [] });

    // Idempotent second reconciliation run succeeds cleanly with zero changes.
    const second = reconcileLegacyLedger(db);
    assert.equal(second.status, 'already_canonical');
    assert.equal(second.version, 21);
    assert.deepEqual(second.applied, []);

    // Schema objects & ON DELETE RESTRICT constraints through 0018 exist; no sqlite_sequence.
    assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
    assert.deepEqual(db.pragma('foreign_key_check'), []);
    assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'AttachmentReservations'").get() !== undefined, true);
    assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'VoiceRoomMessages'").get() !== undefined, true);
    assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'VoiceRoomAttachments'").get() !== undefined, true);
    assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'sqlite_sequence'").get(), undefined);
    assert.deepEqual(db.pragma('foreign_key_list(ConversationNicknames)').map((r) => r.on_delete), ['RESTRICT', 'RESTRICT', 'RESTRICT']);

    // Existing rows & attachment bytes remain intact.
    assert.deepEqual(
        db.prepare('SELECT attachment_id, conversation_id, uploaded_by, storage_key, byte_size, e2ee_version, status, expires_at FROM Attachments').all(),
        beforeAttachments
    );
    assert.deepEqual(db.prepare('SELECT * FROM ConversationNicknames').all(), beforeNicknames);
    assert.deepEqual(db.prepare('SELECT * FROM ConversationThemes').all(), beforeThemes);
    assert.deepEqual(db.prepare('SELECT * FROM UserProfileAvatars').all(), beforeAvatars);
    assert.deepEqual(db.prepare('SELECT * FROM VoiceRooms ORDER BY room_id').all(), beforeRooms);
    assert.deepEqual(fs.readFileSync(path.join(encDir, 'storage-att-1')), attBytes);
    } finally {
        fs.rmSync(encDir, { recursive: true, force: true });
    }
});

test('reconciler fails closed on checksum mismatch or unknown ledger version without modifying DB', (t) => {
    const { db } = seedLegacyPopulatedDatabase(t);
    const ledgerSnapshot = db.prepare('SELECT version, name, checksum, applied_at FROM SchemaMigrations ORDER BY version').all();

    db.prepare("UPDATE SchemaMigrations SET checksum = '0000' WHERE version = 13").run();
    const badCheck = inspectLegacyLedger(db);
    assert.equal(badCheck.compatible, false);
    assert.equal(badCheck.reasonCode, 'MIGRATION_HISTORY_MISMATCH');
    assert.throws(() => reconcileLegacyLedger(db), { code: 'MIGRATION_HISTORY_MISMATCH' });

    // Restore checksum and delete row 14 to simulate unsupported partial version 13.
    db.prepare('UPDATE SchemaMigrations SET checksum = ? WHERE version = 13').run(ledgerSnapshot[12].checksum);
    db.prepare('DELETE FROM SchemaMigrations WHERE version = 14').run();
    assert.throws(() => reconcileLegacyLedger(db), { code: 'UNSUPPORTED_LEGACY_LEDGER' });
    assert.equal(db.prepare('SELECT COUNT(*) AS c FROM SchemaMigrations').get().c, 13);
});

test('reconciler rolls back the entire batch (0013 + ledger remap) atomically if 0017 fails mid-batch', (t) => {
    const { db, canonical } = seedLegacyPopulatedDatabase(t);
    const ledgerBefore = db.prepare('SELECT version, name, checksum, applied_at FROM SchemaMigrations ORDER BY version').all();

    const brokenDir = writeCanonicalThrough(t, canonical, 17, {
        '0017-voice-room-chat.sql': 'CREATE TABLE Broken(id TEXT PRIMARY KEY); INVALID SQL SYNTAX HERE;',
    });

    assert.throws(
        () => reconcileLegacyLedger(db, { directory: brokenDir, verifyWithMigrate: false }),
        { code: 'MIGRATION_FAILED' }
    );

    // Entire database rolled back cleanly to legacy pre-merge v14.
    assert.deepEqual(
        db.prepare('SELECT version, name, checksum, applied_at FROM SchemaMigrations ORDER BY version').all(),
        ledgerBefore
    );
    assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'AttachmentReservations'").get(), undefined);
    assert.equal(db.prepare('PRAGMA table_info(Attachments)').all().some((c) => c.name === 'integrity_digest'), false);
    assert.deepEqual(db.pragma('foreign_key_check'), []);
    assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
});

test('CLI reconcile-legacy-ledger.js supports non-mutating --check, --apply, and idempotent re-run', (t) => {
    const { db, filename, canonical } = seedLegacyPopulatedDatabase(t);
    db.close();

    const checkOut = JSON.parse(execFileSync(process.execPath, [CLI_SCRIPT, '--check', '--db', filename], { encoding: 'utf8' }));
    assert.equal(checkOut.mode, 'check');
    assert.equal(checkOut.status, 'needs_reconciliation');

    const applyOut = JSON.parse(execFileSync(process.execPath, [CLI_SCRIPT, '--apply', '--db', filename, '--checkpoint'], { encoding: 'utf8' }));
    assert.equal(applyOut.mode, 'apply');
    assert.equal(applyOut.status, 'reconciled');
    assert.equal(applyOut.version, 21);

    const secondOut = JSON.parse(execFileSync(process.execPath, [CLI_SCRIPT, '--apply', '--db', filename], { encoding: 'utf8' }));
    assert.equal(secondOut.status, 'already_canonical');
    assert.equal(secondOut.version, 21);
    assert.deepEqual(secondOut.applied, []);

    const verifyDb = new Database(filename, { readonly: true });
    try {
        assert.equal(verifyDb.prepare('SELECT COUNT(*) AS c FROM SchemaMigrations').get().c, canonical.length);
    } finally {
        verifyDb.close();
    }
});
