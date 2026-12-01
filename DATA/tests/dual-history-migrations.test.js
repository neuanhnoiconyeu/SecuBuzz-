'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const { migrate, loadPinnedMigrations } = require('../server/database/migrate');

function historicalDatabase(lineage, through) {
    const db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(`CREATE TABLE SchemaMigrations (
        version INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, checksum TEXT NOT NULL,
        applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )`);
    for (const entry of loadPinnedMigrations(lineage).slice(0, through)) {
        db.exec(entry.sql);
        assert.deepEqual(db.pragma('foreign_key_check'), []);
        db.prepare('INSERT INTO SchemaMigrations(version,name,checksum) VALUES(?,?,?)')
            .run(entry.version, entry.name, entry.checksum);
    }
    return db;
}

const ledger = db => db.prepare('SELECT version,name,checksum,applied_at FROM SchemaMigrations ORDER BY version').all();
const objects = db => db.prepare("SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name <> 'SchemaMigrations' ORDER BY type,name").all();
const rows = (db, table) => db.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all();

test('main v20 and fullstack v21 upgrade to equivalent v27 schemas without changing historical ledger or protected data', t => {
    const main = historicalDatabase('main', 20);
    const fullstack = historicalDatabase('fullstack', 21);
    t.after(() => { main.close(); fullstack.close(); });
    const privateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'secubuzz-migration-private-'));
    t.after(() => fs.rmSync(privateDir, { recursive: true, force: true }));
    const privateFile = path.join(privateDir, 'retained-ciphertext.bin');
    const privateBytes = Buffer.from([0, 31, 127, 255, 42]);
    fs.writeFileSync(privateFile, privateBytes);

    for (const db of [main, fullstack]) {
        db.prepare("INSERT INTO Users(user_id,username,display_name) VALUES('merge-user','merge-user','Retained User')").run();
        db.prepare("INSERT INTO Users(user_id,username,display_name) VALUES('peer-user','peer-user','Peer User')").run();
        db.prepare("INSERT INTO Conversations(conversation_id,kind,dm_user_low,dm_user_high) VALUES('merge-dm','direct','merge-user','peer-user')").run();
        db.prepare("INSERT INTO ConversationMembers(conversation_id,user_id) VALUES('merge-dm','merge-user'),('merge-dm','peer-user')").run();
        db.prepare(`INSERT INTO DeviceKeys(device_key_id,user_id,device_id,key_version,created_at,agreement_public_key,signing_public_key,signature,registered_at)
            VALUES(?,'merge-user',?,1,'2026-11-30',?,?,?,'2026-11-30')`)
            .run('d'.repeat(43), 'e'.repeat(22), 'a'.repeat(87), 'b'.repeat(87), 's'.repeat(86));
        db.prepare(`INSERT INTO ConversationKeyEpochs(conversation_id,key_id,epoch,creator_user_id,creator_device_key_id,created_at,signature,recipient_set_digest,published_at)
            VALUES('merge-dm',?,1,'merge-user',?,'2026-11-30',?,?,'2026-11-30')`)
            .run('k'.repeat(22), 'd'.repeat(43), 's'.repeat(86), 'r'.repeat(43));
        db.prepare(`INSERT INTO ConversationKeyWraps(conversation_id,key_id,position,recipient_user_id,recipient_device_key_id,enc,ciphertext)
            VALUES('merge-dm',?,0,'merge-user',?,?,?)`)
            .run('k'.repeat(22), 'd'.repeat(43), 'w'.repeat(87), 'c'.repeat(64));
        db.prepare("INSERT INTO Messages(message_id,conversation_id,sender_id,receiver_id,ciphertext,iv) VALUES('retained-message','merge-dm','merge-user','peer-user','opaque-ciphertext','opaque-iv')").run();
        db.prepare("INSERT INTO Attachments(attachment_id,conversation_id,message_id,uploaded_by,storage_key,encrypted_metadata,byte_size) VALUES('retained-attachment','merge-dm','retained-message','merge-user','private/retained-ciphertext.bin','opaque-metadata',5)").run();
    }
    main.prepare(`INSERT INTO AiUsageEvents(scope,user_id,at_ms,day_key,reservation_id,estimated_input_tokens,reserved_input_tokens,token_state)
        VALUES('merge-ai','merge-user',1000,'2026-11-30','reservation-1',10,20,'reserved')`).run();
    main.prepare(`INSERT INTO PasswordResetTokens(reset_id,user_id,token_hash,issued_at_ms,expires_at_ms)
        VALUES('reset-1','merge-user',?,1000,2000)`).run('a'.repeat(64));
    fullstack.prepare(`INSERT INTO VoiceRoomMessages(message_seq,message_id,room_id,sender_id,request_id,body,created_at)
        VALUES(1,'merge-voice-message','lounge','merge-user','request-1','Retained room message','2026-11-30T00:00:00.000Z')`).run();
    fullstack.prepare(`INSERT INTO VoiceRoomAttachments(attachment_id,room_id,message_id,uploaded_by,storage_key,original_name,mime_type,media_kind,byte_size,sha256,status,created_at)
        VALUES('00000000-0000-4000-8000-000000000001','lounge','merge-voice-message','merge-user','private/room-attachment.bin','room.bin','application/octet-stream','file',5,?,'attached','2026-11-30T00:00:00.000Z')`).run('a'.repeat(64));
    const protectedTables = ['Users','Conversations','ConversationMembers','Messages','Attachments','DeviceKeys','ConversationKeyWraps'];
    const existing = new Map([[main, [...protectedTables,'AiUsageEvents','PasswordResetTokens']],
        [fullstack, [...protectedTables,'VoiceRoomMessages','VoiceRoomAttachments','ViewerConversationNicknames','SharedConversationNicknames']]]);
    const before = new Map([...existing].map(([db, tables]) => [db, {
        ledger: ledger(db), tables: Object.fromEntries(tables.map(table => [table, rows(db, table)])),
        epochColumns: db.pragma('table_info(ConversationKeyEpochs)').map(column => column.name),
        epochs: rows(db, 'ConversationKeyEpochs')
    }]));

    assert.deepEqual(migrate(main).applied.map(name => name.slice(0, 4)), ['0021','0022','0023','0024','0025','0026','0027']);
    assert.deepEqual(migrate(fullstack).applied.map(name => name.slice(0, 4)), ['0022','0023','0024','0025','0026','0027']);
    for (const db of [main, fullstack]) {
        const prior = before.get(db);
        assert.deepEqual(ledger(db).slice(0, prior.ledger.length), prior.ledger);
        for (const [table, saved] of Object.entries(prior.tables)) assert.deepEqual(rows(db, table), saved, table);
        const columns = prior.epochColumns.map(column => `"${column}"`).join(',');
        assert.deepEqual(db.prepare(`SELECT ${columns} FROM ConversationKeyEpochs ORDER BY rowid`).all(), prior.epochs);
        assert.equal(db.prepare('SELECT key_domain FROM ConversationKeyEpochs').get().key_domain, 'direct');
        assert.deepEqual(fs.readFileSync(privateFile), privateBytes);
        assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
        assert.deepEqual(db.pragma('foreign_key_check'), []);
        assert.deepEqual(migrate(db), { version: 27, applied: [] });
        assert.equal(ledger(db).length, 27);
    }
    assert.deepEqual(objects(main), objects(fullstack));
});

test('fresh installation selects the main-first pinned history deterministically', t => {
    const db = new Database(':memory:');
    t.after(() => db.close());
    db.pragma('foreign_keys = ON');
    assert.deepEqual(migrate(db).applied, loadPinnedMigrations('main').map(entry => entry.name));
    assert.deepEqual(migrate(db), { version: 27, applied: [] });
});

test('unknown and hybrid ledgers fail closed before schema or ledger changes', t => {
    for (const change of [
        db => db.prepare("UPDATE SchemaMigrations SET checksum=? WHERE version=17").run('0'.repeat(64)),
        db => db.prepare("UPDATE SchemaMigrations SET name=?,checksum=? WHERE version=18")
            .run(loadPinnedMigrations('fullstack')[17].name, loadPinnedMigrations('fullstack')[17].checksum)
    ]) {
        const db = historicalDatabase('main', 20);
        t.after(() => db.close());
        change(db);
        const before = { ledger: ledger(db), schema: objects(db) };
        assert.throws(() => migrate(db), { code: 'MIGRATION_HISTORY_MISMATCH' });
        assert.deepEqual(ledger(db), before.ledger);
        assert.deepEqual(objects(db), before.schema);
    }
});

test('a mid-batch schema failure rolls back either forward tail and leaves its ledger intact', t => {
    for (const [lineage, version, conflict] of [['main', 20, 'VoiceRoomAttachments'], ['fullstack', 21, 'AiUsageEvents']]) {
        const db = historicalDatabase(lineage, version);
        t.after(() => db.close());
        db.exec(`CREATE TABLE ${conflict} (sentinel TEXT)`);
        const before = { ledger: ledger(db), schema: objects(db) };
        assert.throws(() => migrate(db), { code: 'MIGRATION_FAILED' });
        assert.deepEqual(ledger(db), before.ledger);
        assert.deepEqual(objects(db), before.schema);
    }
});

test('isolated backup copies recover both historical lineages without ledger or account changes', async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'secubuzz-migration-recovery-'));
    const connections = [];
    t.after(() => {
        for (const db of connections) if (db.open) db.close();
        fs.rmSync(directory, { recursive: true, force: true });
    });
    for (const [lineage, version] of [['main', 20], ['fullstack', 21]]) {
        const db = historicalDatabase(lineage, version);
        connections.push(db);
        db.prepare('INSERT INTO Users(user_id,username,display_name) VALUES(?,?,?)')
            .run(`recovery-${lineage}`, `recovery-${lineage}`, 'Preserved');
        const previous = ledger(db);
        const backupPath = path.join(directory, `${lineage}.sqlite`);
        await db.backup(backupPath);
        assert.equal(migrate(db).version, 27);
        const restored = new Database(backupPath);
        connections.push(restored);
        restored.pragma('foreign_keys = ON');
        assert.deepEqual(ledger(restored), previous);
        assert.equal(migrate(restored).version, 27);
        assert.deepEqual(ledger(restored).slice(0, previous.length), previous);
        assert.deepEqual(rows(restored, 'Users'), rows(db, 'Users'));
        assert.deepEqual(objects(restored), objects(db));
        assert.equal(restored.pragma('integrity_check', { simple: true }), 'ok');
        assert.deepEqual(restored.pragma('foreign_key_check'), []);
        restored.close();
        db.close();
    }
});
