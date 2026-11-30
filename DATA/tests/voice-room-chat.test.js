const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { socialFixture, mutate } = require('./support/social');
const { fixture, temporary, Database } = require('./support/database');
const { loadMigrations, migrate } = require('../server/database/migrate');

const sendChat = (actor, roomId, body, requestId = randomUUID()) =>
    mutate(actor, 'POST', `/api/voice/rooms/${roomId}/messages`, { body, requestId });

test('voice room chat requires auth, CSRF, Origin, valid bodies and rejects spoofed identity fields', async (t) => {
    const f = await socialFixture(t);

    // Unauthenticated read and write rejected
    assert.equal((await f.browser().request('/api/voice/rooms/lounge/messages')).status, 401);
    assert.equal((await f.browser().request('/api/voice/rooms/lounge/messages', {
        method: 'POST',
        body: { body: 'Unauthorized', requestId: randomUUID() },
    })).status, 401);

    // Missing CSRF or bad Origin rejected
    assert.equal((await f.alice.browser.request('/api/voice/rooms/lounge/messages', {
        method: 'POST',
        body: { body: 'No CSRF', requestId: randomUUID() },
    })).status, 403);
    assert.equal((await mutate(f.alice, 'POST', '/api/voice/rooms/lounge/messages',
        { body: 'Bad origin', requestId: randomUUID() }, { Origin: 'http://evil.invalid' })).status, 403);

    // Validation: empty/whitespace, too long, control chars, spoofed senderId/roomId/timestamp, invalid roomId
    for (const badBody of ['', '   \n\t ', 'x'.repeat(2001), 'bad\u0000msg', 'bidi\u202espoof']) {
        assert.equal((await sendChat(f.alice, 'lounge', badBody)).status, 400);
    }
    assert.equal((await mutate(f.alice, 'POST', '/api/voice/rooms/lounge/messages', {
        body: 'Spoofed',
        requestId: randomUUID(),
        senderId: f.bob.id,
    })).status, 400);
    assert.equal((await mutate(f.alice, 'POST', '/api/voice/rooms/lounge/messages', {
        body: 'Spoofed time',
        requestId: randomUUID(),
        createdAt: '1999-01-01T00:00:00.000Z',
    })).status, 400);
    assert.equal((await f.alice.browser.request('/api/voice/rooms/Lounge/messages')).status, 400);
    assert.equal((await f.alice.browser.request('/api/voice/rooms/lounge/messages?before=1&after=2')).status, 400);
    assert.equal((await f.alice.browser.request('/api/voice/rooms/lounge/messages?limit=999')).status, 400);
    assert.equal((await f.alice.browser.request('/api/voice/rooms/lounge/messages?extra=1')).status, 400);
    assert.equal(f.db.prepare('SELECT count(*) AS n FROM VoiceRoomMessages').get().n, 0);
});

test('voice room chat persists per room ID, survives custom room renames, isolates DM tables and handles idempotency', async (t) => {
    const f = await socialFixture(t);
    const customCreate = await mutate(f.alice, 'POST', '/api/voice/rooms', { name: 'Bon', requestId: randomUUID() });
    assert.equal(customCreate.status, 201);
    const bonId = customCreate.body.room.id;

    // Multiline message with \r\n normalized to \n
    const req1 = randomUUID();
    const first = await sendChat(f.alice, 'lounge', 'Line 1\r\nLine 2', req1);
    assert.equal(first.status, 201);
    assert.equal(first.body.outcome, 'created');
    assert.equal(first.body.roomId, 'lounge');
    assert.equal(first.body.message.body, 'Line 1\nLine 2');
    assert.equal(first.body.message.senderId, f.alice.id);
    assert.equal(first.body.message.senderName, 'Alice');
    assert.match(first.body.message.createdAt, /^\d{4}-\d{2}-\d{2}T/);

    // Duplicate idempotent retry returns 200 without adding a row; modified body with same requestId returns 409
    const retry = await sendChat(f.alice, 'lounge', 'Line 1\nLine 2', req1);
    assert.equal(retry.status, 200);
    assert.equal(retry.body.outcome, 'duplicate');
    assert.deepEqual(retry.body.message, first.body.message);
    assert.equal((await sendChat(f.alice, 'lounge', 'Changed body', req1)).status, 409);

    // Send messages to Study Room, Gaming Room (dev-corner), and custom Bon room
    assert.equal((await sendChat(f.bob, 'study-room', 'Study note')).status, 201);
    assert.equal((await sendChat(f.alice, 'dev-corner', 'Game on')).status, 201);
    assert.equal((await sendChat(f.bob, bonId, 'Welcome to Bon')).status, 201);

    // Strict isolation between rooms
    const loungeHistory = await f.bob.browser.request('/api/voice/rooms/lounge/messages');
    const studyHistory = await f.alice.browser.request('/api/voice/rooms/study-room/messages');
    const gamingHistory = await f.bob.browser.request('/api/voice/rooms/dev-corner/messages');
    const bonHistory = await f.alice.browser.request(`/api/voice/rooms/${bonId}/messages`);

    assert.deepEqual(loungeHistory.body.items.map((m) => m.body), ['Line 1\nLine 2']);
    assert.deepEqual(studyHistory.body.items.map((m) => m.body), ['Study note']);
    assert.deepEqual(gamingHistory.body.items.map((m) => m.body), ['Game on']);
    assert.deepEqual(bonHistory.body.items.map((m) => m.body), ['Welcome to Bon']);

    // Custom room rename retains room ID and message history
    assert.equal((await mutate(f.alice, 'PATCH', `/api/voice/rooms/${bonId}`, { name: 'Bon Renamed' })).status, 200);
    const bonAfterRename = await f.bob.browser.request(`/api/voice/rooms/${bonId}/messages`);
    assert.deepEqual(bonAfterRename.body.items.map((m) => m.body), ['Welcome to Bon']);

    // Deleted custom room rejects reads and writes with 404 while preserving FK ledger integrity
    assert.equal((await mutate(f.alice, 'DELETE', `/api/voice/rooms/${bonId}`)).status, 204);
    assert.equal((await f.bob.browser.request(`/api/voice/rooms/${bonId}/messages`)).status, 404);
    assert.equal((await sendChat(f.alice, bonId, 'After delete')).status, 404);

    // Messenger DM/group tables remain completely untouched
    assert.equal(f.db.prepare('SELECT count(*) AS n FROM Conversations').get().n, 0);
    assert.equal(f.db.prepare('SELECT count(*) AS n FROM Messages').get().n, 0);
});

test('cursor pagination returns chronological slices with before/after catch-up', async (t) => {
    const f = await socialFixture(t);
    for (let i = 1; i <= 5; i += 1) {
        const res = await sendChat(i % 2 ? f.alice : f.bob, 'lounge', `msg-${i}`);
        assert.equal(res.status, 201);
    }

    const latest = await f.alice.browser.request('/api/voice/rooms/lounge/messages?limit=2');
    assert.equal(latest.status, 200);
    assert.deepEqual(latest.body.items.map((m) => m.body), ['msg-4', 'msg-5']);
    assert.equal(latest.body.hasMoreOlder, true);
    assert.equal(latest.body.hasMoreNewer, false);

    const middle = await f.alice.browser.request(`/api/voice/rooms/lounge/messages?limit=2&before=${latest.body.oldestCursor}`);
    assert.deepEqual(middle.body.items.map((m) => m.body), ['msg-2', 'msg-3']);
    assert.equal(middle.body.hasMoreOlder, true);

    const oldest = await f.alice.browser.request(`/api/voice/rooms/lounge/messages?limit=2&before=${middle.body.oldestCursor}`);
    assert.deepEqual(oldest.body.items.map((m) => m.body), ['msg-1']);
    assert.equal(oldest.body.hasMoreOlder, false);

    const res6 = await sendChat(f.bob, 'lounge', 'msg-6');
    assert.equal(res6.status, 201);
    const catchUp = await f.alice.browser.request(`/api/voice/rooms/lounge/messages?limit=10&after=${latest.body.newestCursor}`);
    assert.deepEqual(catchUp.body.items.map((m) => m.body), ['msg-6']);
    assert.equal(catchUp.body.hasMoreNewer, false);
});

test('v17 deployment requires migrations 0018/0019 for chat lifecycle and preserves existing rooms, messages and ledger', (t) => {
    const { db } = fixture(t, { migrate: false });
    const dir = temporary(t);
    for (const m of loadMigrations().filter((entry) => entry.version <= 17)) {
        fs.writeFileSync(path.join(dir, m.name), m.sql);
    }
    migrate(db, { directory: dir });
    db.prepare("INSERT INTO Users(user_id, username, display_name) VALUES('u1', 'user1', 'User One')").run();
    db.prepare("INSERT INTO VoiceRoomMessages(message_id, room_id, sender_id, request_id, body, created_at) VALUES('m1', 'lounge', 'u1', 'req-1', 'Existing v17 text', '2026-01-01T00:00:00.000Z')").run();
    const roomsBefore = db.prepare('SELECT * FROM VoiceRooms ORDER BY room_id').all();
    const msgsBefore = db.prepare('SELECT * FROM VoiceRoomMessages ORDER BY message_seq').all();
    const ledgerBefore = db.prepare('SELECT * FROM SchemaMigrations ORDER BY version').all();

    const { createVoiceRoomChat } = require('../server/voice/chat');
    const createChat = () => createVoiceRoomChat({ db, auth: {}, voiceRooms: {}, limiter: { consume: () => ({ allowed: true }) } });
    assert.equal(ledgerBefore.at(-1).version, 17);
    assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'VoiceRoomAttachments'").get(), undefined);
    assert.ok(!db.pragma('table_info(VoiceRoomMessages)').some((column) => ['edited_at', 'deleted_at'].includes(column.name)));
    // Updating only the backend cannot work against the primary's old schema.
    assert.throws(createChat, { code: 'SQLITE_ERROR', message: /no such column: edited_at/ });
    assert.deepEqual(db.prepare('SELECT * FROM VoiceRooms ORDER BY room_id').all(), roomsBefore);
    assert.deepEqual(db.prepare('SELECT * FROM VoiceRoomMessages ORDER BY message_seq').all(), msgsBefore);

    assert.deepEqual(migrate(db), { version: 21, applied: ['0018-voice-room-chat-media.sql', '0019-voice-room-chat-lifecycle.sql', '0020-viewer-conversation-nicknames.sql','0021-shared-conversation-nicknames.sql'] });
    assert.doesNotThrow(createChat);
    assert.deepEqual(db.prepare('SELECT * FROM VoiceRooms ORDER BY room_id').all(), roomsBefore);
    assert.deepEqual(db.prepare('SELECT * FROM VoiceRoomMessages ORDER BY message_seq').all(), msgsBefore.map((m) => ({ ...m, edited_at: null, deleted_at: null })));
    assert.deepEqual(db.prepare('SELECT * FROM SchemaMigrations WHERE version <= 17 ORDER BY version').all(), ledgerBefore);
    assert.deepEqual(migrate(db), { version: 21, applied: [] });
    assert.deepEqual(db.pragma('foreign_key_check'), []);
    assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
    assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'sqlite_sequence'").get(), undefined);

    const msgFks = db.pragma('foreign_key_list("VoiceRoomMessages")');
    assert.equal(msgFks.length, 2);
    assert.ok(msgFks.every((fk) => fk.on_delete === 'RESTRICT'));

    const attFks = db.pragma('foreign_key_list("VoiceRoomAttachments")');
    assert.equal(attFks.length, 3);
    assert.ok(attFks.every((fk) => fk.on_delete === 'RESTRICT'));

    const isolated = new Database(':memory:');
    isolated.pragma('foreign_keys = ON');
    assert.equal(migrate(isolated).version, 21);
    isolated.close();
});

const SAMPLE_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const SAMPLE_WAV = Buffer.concat([Buffer.from('RIFF'), Buffer.from([36, 0, 0, 0]), Buffer.from('WAVEfmt ')]);

async function rawUpload(actor, roomId, buffer, extraHeaders = {}, urlOverride) {
    const token = await actor.browser.csrf();
    const headers = {
        Cookie: [...actor.browser.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        Origin: actor.browser.sourceOrigin,
        'X-CSRF-Token': token,
        'Content-Type': 'application/octet-stream',
        'X-File-Name': encodeURIComponent('photo.png'),
        'X-File-Name-Encoding': 'percent-utf8',
        ...extraHeaders,
    };
    const res = await fetch(urlOverride || `${actor.browser.origin}/api/voice/rooms/${roomId}/attachments`, {
        method: 'POST',
        headers,
        body: buffer,
    });
    const text = await res.text();
    let parsed = null;
    try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
    return { status: res.status, headers: res.headers, body: parsed };
}

test('voice room chat media validates types/signatures/auth/CSRF, isolates rooms & owners, and commits attachment/voice messages cleanly', async (t) => {
    const f = await socialFixture(t);

    // Unauthenticated & CSRF-less & bad-Origin upload rejected
    assert.equal((await fetch(`${f.alice.browser.origin}/api/voice/rooms/lounge/attachments`, {
        method: 'POST',
        headers: { Origin: f.alice.browser.sourceOrigin, 'Content-Type': 'application/octet-stream', 'X-File-Name': 'a.png' },
        body: SAMPLE_PNG,
    })).status, 401);
    assert.equal((await rawUpload(f.alice, 'lounge', SAMPLE_PNG, { 'X-CSRF-Token': 'invalid' })).status, 403);
    assert.equal((await rawUpload(f.alice, 'lounge', SAMPLE_PNG, { Origin: 'http://evil.invalid' })).status, 403);

    // Validation & signature checks: disallowed ext, disguised bytes, bad filename, missing/bad voice duration
    assert.equal((await rawUpload(f.alice, 'lounge', SAMPLE_PNG, { 'X-File-Name': 'run.exe' })).status, 415);
    assert.equal((await rawUpload(f.alice, 'lounge', Buffer.from('not-a-png'), { 'X-File-Name': 'fake.png' })).status, 400);
    assert.equal((await rawUpload(f.alice, 'lounge', SAMPLE_PNG, { 'X-File-Name': '../evil.png', 'X-File-Name-Encoding': 'percent-utf8' })).status, 400);
    assert.equal((await rawUpload(f.alice, 'lounge', Buffer.from('<!DOCTYPE svg><svg></svg>'), { 'X-File-Name': 'bad.svg' })).status, 400);
    assert.equal((await rawUpload(f.alice, 'lounge', SAMPLE_WAV, { 'X-File-Name': 'voice.wav', 'X-Attachment-Kind': 'voice' })).status, 400);
    assert.equal((await rawUpload(f.alice, 'lounge', SAMPLE_WAV, { 'X-File-Name': 'voice.wav', 'X-Attachment-Kind': 'voice', 'X-Voice-Duration': '301' })).status, 400);

    // Upload valid PNG & WAV voice note
    const pngUp = await rawUpload(f.alice, 'lounge', SAMPLE_PNG);
    assert.equal(pngUp.status, 201);
    const pngId = pngUp.body.attachment.id;
    assert.equal(pngUp.body.attachment.type, 'image');
    assert.equal(pngUp.body.attachment.mimeType, 'image/png');
    assert.equal(pngUp.body.attachment.url, `/api/voice/rooms/lounge/attachments/${pngId}/download`);

    const voiceUp = await rawUpload(f.alice, 'lounge', SAMPLE_WAV, {
        'X-File-Name': 'voice-message.wav',
        'X-Attachment-Kind': 'voice',
        'X-Voice-Duration': '3.5',
    });
    assert.equal(voiceUp.status, 201);
    const voiceId = voiceUp.body.attachment.id;

    // Staged unattached download is denied; cross-room attach & cross-user attach are denied
    assert.equal((await f.alice.browser.request(`/api/voice/rooms/lounge/attachments/${pngId}/download`)).status, 404);
    assert.equal((await mutate(f.alice, 'POST', '/api/voice/rooms/study-room/messages', {
        body: '',
        requestId: randomUUID(),
        attachmentIds: [pngId],
    })).status, 404);
    assert.equal((await mutate(f.bob, 'POST', '/api/voice/rooms/lounge/messages', {
        body: '',
        requestId: randomUUID(),
        attachmentIds: [pngId],
    })).status, 404);
    assert.equal((await mutate(f.alice, 'POST', '/api/voice/rooms/lounge/messages', {
        body: '',
        requestId: randomUUID(),
        attachmentIds: [voiceId],
    })).status, 400);

    // Commit message with empty caption + attached image + voice recording
    const msgReq = randomUUID();
    const committed = await mutate(f.alice, 'POST', '/api/voice/rooms/lounge/messages', {
        body: '',
        requestId: msgReq,
        attachmentIds: [pngId],
        voiceAttachmentId: voiceId,
    });
    assert.equal(committed.status, 201);
    assert.equal(committed.body.message.body, '');
    assert.equal(committed.body.message.attachments.length, 1);
    assert.equal(committed.body.message.voice.durationSeconds, 3.5);
    assert.equal(committed.body.message.voice.audioUrl, `/api/voice/rooms/lounge/attachments/${voiceId}/download`);

    // Idempotent retry returns 200 duplicate; altered attachments return 409 conflict
    const retry = await mutate(f.alice, 'POST', '/api/voice/rooms/lounge/messages', {
        body: '',
        requestId: msgReq,
        attachmentIds: [pngId],
        voiceAttachmentId: voiceId,
    });
    assert.equal(retry.status, 200);
    assert.equal(retry.body.outcome, 'duplicate');
    assert.deepEqual(retry.body.message, committed.body.message);
    assert.equal((await mutate(f.alice, 'POST', '/api/voice/rooms/lounge/messages', {
        body: 'Different',
        requestId: msgReq,
        attachmentIds: [pngId],
        voiceAttachmentId: voiceId,
    })).status, 409);

    // Signed-in peer fetches history & downloads verified bytes with safe headers; cross-room download blocked
    const history = await f.bob.browser.request('/api/voice/rooms/lounge/messages');
    assert.equal(history.status, 200);
    assert.equal(history.body.items[0].attachments[0].id, pngId);
    assert.equal(history.body.items[0].voice.durationSeconds, 3.5);

    const dlRes = await fetch(`${f.bob.browser.origin}/api/voice/rooms/lounge/attachments/${pngId}/download`, {
        headers: {
            Origin: f.bob.browser.sourceOrigin,
            Cookie: [...f.bob.browser.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        },
    });
    assert.equal(dlRes.status, 200);
    assert.equal(dlRes.headers.get('x-content-type-options'), 'nosniff');
    assert.match(dlRes.headers.get('content-disposition') || '', /^attachment;/);
    assert.match(dlRes.headers.get('content-security-policy') || '', /sandbox/);
    assert.deepEqual(Buffer.from(await dlRes.arrayBuffer()), SAMPLE_PNG);

    assert.equal((await f.bob.browser.request(`/api/voice/rooms/study-room/attachments/${pngId}/download`)).status, 404);
    assert.equal(f.db.prepare('SELECT count(*) AS n FROM Attachments').get().n, 0);
});

test('migration 0018 -> 0019 preserves existing VoiceRoomMessages and VoiceRoomAttachments rows', (t) => {
    const nodeFs = require('node:fs');
    const nodePath = require('node:path');
    const nodeOs = require('node:os');
    const Database = require('better-sqlite3');
    const { openDatabase } = require('../server/database/connection');
    const { migrate } = require('../server/database/migrate');

    const workDir = nodeFs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), 'secubuzz-v19-mig-'));
    const migDir = nodePath.join(workDir, 'migrations-v18');
    const dbFile = nodePath.join(workDir, 'voice-chat.sqlite');
    t.after(() => {
        nodeFs.rmSync(workDir, { recursive: true, force: true });
    });

    nodeFs.mkdirSync(migDir, { recursive: true });
    const srcMigDir = nodePath.join(__dirname, '..', 'server', 'database', 'migrations');
    for (const file of nodeFs.readdirSync(srcMigDir).sort()) {
        const ver = Number(file.slice(0, 4));
        if (ver >= 1 && ver <= 18) {
            nodeFs.copyFileSync(nodePath.join(srcMigDir, file), nodePath.join(migDir, file));
        }
    }

    const legacyDb = new Database(dbFile);
    try {
        legacyDb.pragma('foreign_keys = ON');
        migrate(legacyDb, { directory: migDir });
        assert.equal(legacyDb.prepare('SELECT MAX(version) AS v FROM SchemaMigrations').get().v, 18);

        legacyDb.prepare(`
            INSERT INTO Users (user_id, username, display_name)
            VALUES ('u-mig-1', 'miguser', 'Mig User')
        `).run();
        legacyDb.prepare(`
            INSERT INTO VoiceRoomMessages (message_id, room_id, sender_id, body, request_id, created_at)
            VALUES ('vm-preserved', 'lounge', 'u-mig-1', 'Preserved before 0019', '00000000-0000-4000-8000-000000000001', '2026-11-28T00:00:01.000Z')
        `).run();
        legacyDb.prepare(`
            INSERT INTO VoiceRoomAttachments (attachment_id, room_id, message_id, uploaded_by, storage_key, original_name, mime_type, media_kind, byte_size, sha256, status, created_at)
            VALUES ('00000000-0000-4000-8000-000000000099', 'lounge', 'vm-preserved', 'u-mig-1', '00000000-0000-4000-8000-000000000099.png', 'old.png', 'image/png', 'image', 67, '${'a'.repeat(64)}', 'attached', '2026-11-28T00:00:01.000Z')
        `).run();
    } finally {
        legacyDb.close();
    }

    nodeFs.copyFileSync(nodePath.join(srcMigDir, '0019-voice-room-chat-lifecycle.sql'), nodePath.join(migDir, '0019-voice-room-chat-lifecycle.sql'));
    const upgradedDb = openDatabase({ filename: dbFile, migrate: false });
    migrate(upgradedDb, { directory: migDir });
    try {
        assert.equal(upgradedDb.prepare('SELECT MAX(version) AS v FROM SchemaMigrations').get().v, 19);
        assert.ok(upgradedDb.prepare("SELECT 1 FROM SchemaMigrations WHERE name = '0019-voice-room-chat-lifecycle.sql'").get());
        const msgRow = upgradedDb.prepare('SELECT message_id, body, edited_at, deleted_at FROM VoiceRoomMessages WHERE message_id = ?').get('vm-preserved');
        assert.deepEqual(msgRow, {
            message_id: 'vm-preserved',
            body: 'Preserved before 0019',
            edited_at: null,
            deleted_at: null,
        });
        const attRow = upgradedDb.prepare('SELECT attachment_id, message_id, status FROM VoiceRoomAttachments WHERE attachment_id = ?').get('00000000-0000-4000-8000-000000000099');
        assert.deepEqual(attRow, {
            attachment_id: '00000000-0000-4000-8000-000000000099',
            message_id: 'vm-preserved',
            status: 'attached',
        });
    } finally {
        upgradedDb.close();
    }
});

test('author-only Voice Room message edit/delete lifecycle, tombstone clearing, media cleanup, and avatar URLs', async (t) => {
    const nodeFs = require('node:fs');
    const nodePath = require('node:path');
    const nodeOs = require('node:os');
    const { createHash } = require('node:crypto');

    const avatarDirectory = nodeFs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), 'secubuzz-voice-avatars-'));
    t.after(() => {
        nodeFs.rmSync(avatarDirectory, { recursive: true, force: true });
    });

    const f = await socialFixture(t, { socialOptions: { avatarDirectory } });
    const voiceStorageDir = nodePath.join(
        nodeOs.tmpdir(),
        `secubuzz-voice-chat-${createHash('sha256').update(nodePath.resolve(f.filename)).digest('hex').slice(0, 12)}`,
    );

    const cookieHeader = (actor) => [...actor.browser.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    const uploadBinary = async (actor, url, bytes, extraHeaders) => {
        const res = await fetch(`${actor.browser.origin}${url}`, {
            method: 'POST',
            headers: {
                Origin: actor.browser.sourceOrigin,
                Cookie: cookieHeader(actor),
                'X-CSRF-Token': actor.token,
                ...extraHeaders,
            },
            body: bytes,
            redirect: 'manual',
        });
        const text = await res.text();
        return { status: res.status, body: text ? JSON.parse(text) : null };
    };

    // Upload avatar for Alice
    const avRes = await uploadBinary(f.alice, '/api/users/me/avatar', SAMPLE_PNG, { 'Content-Type': 'image/png' });
    assert.equal(avRes.status, 200);
    const aliceAvatarUrl = avRes.body.profile.avatarUrl;
    assert.match(aliceAvatarUrl, new RegExp(`^/api/users/${f.alice.id}/avatar\\?v=[a-f0-9]{12}$`));

    // Create text, image, voice, and unrelated image messages
    const m1Res = await mutate(f.alice, 'POST', '/api/voice/rooms/lounge/messages', {
        body: 'Initial room note',
        requestId: '11111111-1111-4111-8111-111111111101',
    });
    assert.equal(m1Res.status, 201);
    const m1Id = m1Res.body.message.id;
    assert.equal(m1Res.body.message.senderAvatarUrl, aliceAvatarUrl);
    assert.equal(m1Res.body.message.editedAt ?? null, null);
    assert.equal(Boolean(m1Res.body.message.deleted), false);
    assert.equal(m1Res.body.message.deletedAt ?? null, null);

    const m2Res = await mutate(f.bob, 'POST', '/api/voice/rooms/lounge/messages', {
        body: 'Bob untouched message',
        requestId: '11111111-1111-4111-8111-111111111102',
    });
    assert.equal(m2Res.status, 201);

    const imgUpload = await uploadBinary(f.alice, '/api/voice/rooms/lounge/attachments', SAMPLE_PNG, {
        'Content-Type': 'image/png',
        'X-File-Name': 'photo.png',
    });
    assert.equal(imgUpload.status, 201);
    const imgId = imgUpload.body.attachment.id;
    const m3Res = await mutate(f.alice, 'POST', '/api/voice/rooms/lounge/messages', {
        body: 'Caption to delete',
        attachmentIds: [imgId],
        requestId: '11111111-1111-4111-8111-111111111103',
    });
    assert.equal(m3Res.status, 201);
    const m3Id = m3Res.body.message.id;

    const sampleWav = Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x40\x1f\x00\x00\x80\x3e\x00\x00\x02\x00\x10\x00data\x00\x00\x00\x00', 'latin1');
    const voiceUpload = await uploadBinary(f.alice, '/api/voice/rooms/lounge/attachments', sampleWav, {
        'Content-Type': 'audio/wav',
        'X-File-Name': 'clip.wav',
        'X-Attachment-Kind': 'voice',
        'X-Voice-Duration': '2.5',
    });
    assert.equal(voiceUpload.status, 201);
    const voiceId = voiceUpload.body.attachment.id;
    const m4Res = await mutate(f.alice, 'POST', '/api/voice/rooms/lounge/messages', {
        body: '',
        voiceAttachmentId: voiceId,
        requestId: '11111111-1111-4111-8111-111111111104',
    });
    assert.equal(m4Res.status, 201);
    const m4Id = m4Res.body.message.id;

    const keepUpload = await uploadBinary(f.alice, '/api/voice/rooms/lounge/attachments', SAMPLE_PNG, {
        'Content-Type': 'image/png',
        'X-File-Name': 'keep.png',
    });
    assert.equal(keepUpload.status, 201);
    const keepId = keepUpload.body.attachment.id;
    const m5Res = await mutate(f.alice, 'POST', '/api/voice/rooms/lounge/messages', {
        body: 'Keep this attachment',
        attachmentIds: [keepId],
        requestId: '11111111-1111-4111-8111-111111111105',
    });
    assert.equal(m5Res.status, 201);

    // Edit permission & validation checks
    assert.equal((await mutate(f.bob, 'PATCH', `/api/voice/rooms/lounge/messages/${m1Id}`, { body: 'Hijack' })).status, 403);
    assert.equal((await mutate(f.alice, 'PATCH', '/api/voice/rooms/lounge/messages/00000000-0000-4000-8000-000000000999', { body: 'Missing' })).status, 404);
    assert.equal((await mutate(f.alice, 'PATCH', `/api/voice/rooms/lounge/messages/${m1Id}`, { body: '   ' })).status, 400);
    assert.equal((await mutate(f.alice, 'PATCH', `/api/voice/rooms/lounge/messages/${m1Id}`, { body: 'a'.repeat(2001) })).status, 400);
    assert.equal((await mutate(f.alice, 'PATCH', `/api/voice/rooms/lounge/messages/${m1Id}`, { body: 'Valid', extra: true })).status, 400);
    assert.equal((await mutate(f.alice, 'PATCH', `/api/voice/rooms/lounge/messages/${m3Id}`, { body: 'Cannot edit attachment msg' })).status, 400);
    assert.equal((await mutate(f.alice, 'PATCH', `/api/voice/rooms/lounge/messages/${m4Id}`, { body: 'Cannot edit voice msg' })).status, 400);

    // Same normalized body is unchanged (no editedAt timestamp stamped)
    const unchanged = await mutate(f.alice, 'PATCH', `/api/voice/rooms/lounge/messages/${m1Id}`, { body: 'Initial room note' });
    assert.equal(unchanged.status, 200);
    assert.equal(unchanged.body.outcome, 'unchanged');
    assert.equal(unchanged.body.message.editedAt ?? null, null);

    // Valid edit by author succeeds and persists
    const edited = await mutate(f.alice, 'PATCH', `/api/voice/rooms/lounge/messages/${m1Id}`, { body: 'Updated room note' });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.outcome, 'updated');
    assert.equal(edited.body.message.body, 'Updated room note');
    assert.ok(typeof edited.body.message.editedAt === 'string' && edited.body.message.editedAt.length > 0);
    assert.equal(Boolean(edited.body.message.deleted), false);

    const fetchedEdited = await f.bob.browser.request(`/api/voice/rooms/lounge/messages/${m1Id}`);
    assert.equal(fetchedEdited.status, 200);
    assert.equal(fetchedEdited.body.message.body, 'Updated room note');
    assert.equal(fetchedEdited.body.message.editedAt, edited.body.message.editedAt);

    // Delete permission & validation checks
    assert.equal((await mutate(f.alice, 'DELETE', `/api/voice/rooms/lounge/messages/${m1Id}`, { unexpected: true })).status, 400);
    assert.equal((await mutate(f.bob, 'DELETE', `/api/voice/rooms/lounge/messages/${m1Id}`)).status, 403);
    assert.equal((await mutate(f.alice, 'DELETE', '/api/voice/rooms/lounge/messages/00000000-0000-4000-8000-000000000999')).status, 404);

    // Delete text message -> server tombstone clears body, idempotent repeat, cannot edit afterwards
    const del1 = await mutate(f.alice, 'DELETE', `/api/voice/rooms/lounge/messages/${m1Id}`);
    assert.equal(del1.status, 200);
    assert.equal(del1.body.outcome, 'deleted');
    assert.equal(del1.body.message.deleted, true);
    assert.equal(del1.body.message.body, '');
    assert.equal(del1.body.message.editedAt, undefined);
    assert.ok(typeof del1.body.message.deletedAt === 'string' && del1.body.message.deletedAt.length > 0);

    const delRepeat = await mutate(f.alice, 'DELETE', `/api/voice/rooms/lounge/messages/${m1Id}`);
    assert.equal(delRepeat.status, 200);
    assert.equal(delRepeat.body.outcome, 'duplicate');
    assert.equal(delRepeat.body.message.deletedAt, del1.body.message.deletedAt);

    assert.equal((await mutate(f.alice, 'PATCH', `/api/voice/rooms/lounge/messages/${m1Id}`, { body: 'Resurrect' })).status, 404);
    const dbDeletedRow = f.db.prepare('SELECT body, edited_at, deleted_at FROM VoiceRoomMessages WHERE message_id = ?').get(m1Id);
    assert.equal(dbDeletedRow.body, '');
    assert.ok(dbDeletedRow.deleted_at);

    // Verify storage files before deleting attachment & voice messages
    const keyFor = (id) => f.db.prepare('SELECT storage_key FROM VoiceRoomAttachments WHERE attachment_id = ?').get(id).storage_key;
    const imgKey = keyFor(imgId);
    const voiceKey = keyFor(voiceId);
    const keepKey = keyFor(keepId);
    assert.equal(nodeFs.existsSync(nodePath.join(voiceStorageDir, imgKey)), true);
    assert.equal(nodeFs.existsSync(nodePath.join(voiceStorageDir, voiceKey)), true);
    assert.equal(nodeFs.existsSync(nodePath.join(voiceStorageDir, keepKey)), true);

    const delImg = await mutate(f.alice, 'DELETE', `/api/voice/rooms/lounge/messages/${m3Id}`);
    assert.equal(delImg.status, 200);
    assert.equal(delImg.body.message.deleted, true);
    assert.equal(delImg.body.message.attachments, undefined);

    const delVoice = await mutate(f.alice, 'DELETE', `/api/voice/rooms/lounge/messages/${m4Id}`);
    assert.equal(delVoice.status, 200);
    assert.equal(delVoice.body.message.deleted, true);
    assert.equal(delVoice.body.message.voice, undefined);

    // Deleted media rows & files removed from disk and denied download (404), while unrelated attachment survives
    assert.equal(f.db.prepare('SELECT status FROM VoiceRoomAttachments WHERE attachment_id = ?').get(imgId).status, 'deleted');
    assert.equal(f.db.prepare('SELECT status FROM VoiceRoomAttachments WHERE attachment_id = ?').get(voiceId).status, 'deleted');
    assert.equal(nodeFs.existsSync(nodePath.join(voiceStorageDir, imgKey)), false);
    assert.equal(nodeFs.existsSync(nodePath.join(voiceStorageDir, voiceKey)), false);
    assert.equal((await f.bob.browser.request(`/api/voice/rooms/lounge/attachments/${imgId}/download`)).status, 404);
    assert.equal((await f.bob.browser.request(`/api/voice/rooms/lounge/attachments/${voiceId}/download`)).status, 404);

    assert.equal(f.db.prepare('SELECT status FROM VoiceRoomAttachments WHERE attachment_id = ?').get(keepId).status, 'attached');
    assert.equal(nodeFs.existsSync(nodePath.join(voiceStorageDir, keepKey)), true);
    assert.equal((await f.bob.browser.request(`/api/voice/rooms/lounge/attachments/${keepId}/download`)).status, 200);

    // Removing avatar clears senderAvatarUrl in subsequent history reads; E2EE tables stay empty
    assert.equal((await mutate(f.alice, 'DELETE', '/api/users/me/avatar')).status, 200);
    const afterAvatarRemoval = await f.bob.browser.request('/api/voice/rooms/lounge/messages');
    assert.equal(afterAvatarRemoval.status, 200);
    const aliceSurviving = afterAvatarRemoval.body.items.find((m) => m.id === m5Res.body.message.id);
    assert.equal(aliceSurviving.senderAvatarUrl, undefined);
    assert.equal(f.db.prepare('SELECT count(*) AS n FROM Messages').get().n, 0);
    assert.equal(f.db.prepare('SELECT count(*) AS n FROM Attachments').get().n, 0);
});

test('voice rooms preserve account display names without leaking DM nicknames, use version-aware avatar cache headers, and gate presence endpoint', async (t) => {
    const nodeFs = require('node:fs');
    const nodePath = require('node:path');
    const nodeOs = require('node:os');
    const avatarDirectory = nodeFs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), 'secubuzz-voice-avatars-'));
    t.after(() => {
        nodeFs.rmSync(avatarDirectory, { recursive: true, force: true });
    });
    const f = await socialFixture(t, { socialOptions: { avatarDirectory } });
    // Establish DM via friendship
    const reqSent = await mutate(f.alice, 'POST', '/api/friends/requests', { userId: f.bob.id });
    assert.equal(reqSent.status, 201);
    assert.equal((await mutate(f.bob, 'POST', `/api/friends/requests/${reqSent.body.request.id}/accept`)).status, 200);
    const dm = await mutate(f.alice, 'POST', '/api/conversations/dm', { recipientId: f.bob.id });
    assert.equal(dm.status, 201);
    const dmId = dm.body.conversation.id;
    assert.equal((await mutate(f.alice, 'PATCH', `/api/conversations/${dmId}/preferences`, {
        nicknames: { [f.bob.id]: 'Secret DM Nickname' }, operationId: randomUUID(),
    })).status, 200);

    // Update Bob's account displayName directly and verify Voice Room Chat & custom room owner NEVER leak "Secret DM Nickname"
    assert.equal((await mutate(f.bob, 'PATCH', '/api/users/me', { displayName: 'Robert Account' })).status, 200);
    const roomRes = await mutate(f.bob, 'POST', '/api/voice/rooms', { name: 'Presence Test', requestId: randomUUID() });
    assert.equal(roomRes.status, 201);
    assert.equal(roomRes.body.room.ownerName, 'Robert Account');

    const msgRes = await sendChat(f.bob, roomRes.body.room.id, 'No nickname leak');
    assert.equal(msgRes.status, 201);
    assert.equal(msgRes.body.message.senderName, 'Robert Account');

    // Avatar cache header uses max-age=300 for versioned URLs and no-store when ?v= is absent
    const pngBytes = Buffer.from(
        '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
        'hex',
    );
    const cookieFor = (actor) => Object.entries(actor.browser.cookies || {}).map(([k, v]) => `${k}=${v}`).join('; ') ||
        (actor.browser.cookies instanceof Map ? [...actor.browser.cookies].map(([k, v]) => `${k}=${v}`).join('; ') : '');
    const avRes = await fetch(`${f.bob.browser.origin}/api/users/me/avatar`, {
        method: 'POST',
        headers: {
            Origin: f.bob.browser.sourceOrigin,
            Cookie: cookieFor(f.bob),
            'Content-Type': 'image/png',
            'X-CSRF-Token': f.bob.token,
        },
        body: pngBytes,
    });
    assert.equal(avRes.status, 200);
    const avBody = await avRes.json();
    const aliceCookie = cookieFor(f.alice);
    const versioned = await fetch(`${f.alice.browser.origin}${avBody.profile.avatarUrl}`, {
        headers: { Origin: f.alice.browser.sourceOrigin, Cookie: aliceCookie },
    });
    assert.equal(versioned.status, 200);
    assert.match(versioned.headers.get('cache-control') || '', /max-age=300/);
    const unversioned = await fetch(`${f.alice.browser.origin}/api/users/${f.bob.id}/avatar`, {
        headers: { Origin: f.alice.browser.sourceOrigin, Cookie: aliceCookie },
    });
    assert.equal(unversioned.status, 200);
    assert.match(unversioned.headers.get('cache-control') || '', /no-store/);

    // /api/voice/presence requires authentication and untrusted Origin is rejected; returns honest unavailable when unmounted
    assert.equal((await f.browser().request('/api/voice/presence')).status, 401);
    assert.equal((await f.alice.browser.request('/api/voice/presence', { headers: { Origin: 'http://evil.invalid' } })).status, 403);
    const presenceRes = await f.alice.browser.request('/api/voice/presence');
    assert.equal(presenceRes.status, 200);
    assert.deepEqual(presenceRes.body, { status: 'unavailable', rooms: {} });
});

