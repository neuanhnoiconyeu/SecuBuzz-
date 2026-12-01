'use strict';
// Runs INSIDE the competition app container via stdin (see docker/competition-backup.ps1).
// Writes a consistent online copy of the live SQLite database and verifies the copy.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync, backup } = require('node:sqlite');
(async () => {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, 'Z');
  const dir = path.join('/data/backups', stamp);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const target = path.join(dir, 'database.sqlite');
  const source = new DatabaseSync(process.env.DB_PATH || '/data/sqlite/database.sqlite', { readOnly: true });
  await backup(source, target);
  source.close();
  const copy = new DatabaseSync(target, { readOnly: true });
  const integrity = copy.prepare('pragma integrity_check').get().integrity_check;
  const fk = copy.prepare('pragma foreign_key_check').all().length;
  const ledger = copy.prepare('select count(*) c from SchemaMigrations').get().c;
  copy.close();
  if (integrity !== 'ok' || fk !== 0) { console.error(JSON.stringify({ stamp, integrity, fk })); process.exit(1); }
  console.log(JSON.stringify({ stamp, dir, bytes: fs.statSync(target).size, integrity, fkViolations: fk, ledger }));
})().catch(error => { console.error(error.message); process.exit(1); });
