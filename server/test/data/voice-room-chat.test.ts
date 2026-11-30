import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { DataStack, delay, ORIGIN } from './support/stack.ts';
import { SERVER_EVENTS } from '../../src/realtime/protocol.ts';

describe('voice room chat realtime delivery and authorization', () => {
  let stack: DataStack;

  before(async () => {
    stack = await DataStack.start();
  });

  after(async () => {
    await stack?.close();
  });

  test('broadcasts voice-room:message-new hints only to authorized sessions, prevents duplicate retry broadcasts, and isolates rooms', async () => {
    const alice = await stack.person('vchat-a', 'Alice Voice');
    const bob = await stack.person('vchat-b', 'Bob Voice');
    const aSocket = await stack.connect(alice);
    const bSocket = await stack.connect(bob);
    try {
      const bMark = bSocket.mark();
      const aMark = aSocket.mark();

      const requestId = randomUUID();
      const send1 = await alice.browser.mutate('POST', '/api/voice/rooms/lounge/messages', {
        body: 'Hello Lounge!',
        requestId,
      });
      assert.equal(send1.status, 201);

      const bobEvent = await bSocket.waitFor(SERVER_EVENTS.voiceRoomMessageNew, (e: { roomId?: string }) => e.roomId === 'lounge', { since: bMark });
      assert.deepEqual(bobEvent, {
        roomId: 'lounge',
        messageId: send1.body.message.id,
        sequence: send1.body.message.sequence,
      });
      // Hint never leaks plaintext body over socket
      assert.ok(!JSON.stringify(bobEvent).includes('Hello Lounge!'));

      // Same-account multi-session also observes event; idempotent duplicate POST must NOT re-emit
      const aliceEvent = await aSocket.waitFor(SERVER_EVENTS.voiceRoomMessageNew, (e: { roomId?: string }) => e.roomId === 'lounge', { since: aMark });
      assert.equal(aliceEvent.messageId, send1.body.message.id);

      const bMarkBeforeDup = bSocket.mark();
      const dupRetry = await alice.browser.mutate('POST', '/api/voice/rooms/lounge/messages', {
        body: 'Hello Lounge!',
        requestId,
      });
      assert.equal(dupRetry.status, 200);
      assert.equal(dupRetry.body.outcome, 'duplicate');
      await delay(100);
      assert.equal(bSocket.events(SERVER_EVENTS.voiceRoomMessageNew, bMarkBeforeDup).length, 0);

      // Bob reconciles Lounge history via REST and confirms isolation against Study Room
      const studySend = await alice.browser.mutate('POST', '/api/voice/rooms/study-room/messages', {
        body: 'Study Room secret',
        requestId: randomUUID(),
      });
      assert.equal(studySend.status, 201);
      const studyEvent = await bSocket.waitFor(SERVER_EVENTS.voiceRoomMessageNew, (e: { roomId?: string }) => e.roomId === 'study-room', { since: bMarkBeforeDup });
      assert.equal(studyEvent.roomId, 'study-room');

      const loungeHistory = await bob.browser.request('/api/voice/rooms/lounge/messages');
      assert.deepEqual(loungeHistory.body.items.map((m: { body: string }) => m.body), ['Hello Lounge!']);
      assert.ok(!JSON.stringify(loungeHistory.body).includes('Study Room secret'));
    } finally {
      aSocket.socket.disconnect();
      bSocket.socket.disconnect();
      await delay(50);
    }
  });

  test('deleted custom room emits voice-room:deleted and denies subsequent chat notifications and history access', async () => {
    const alice = await stack.person('vchat-del-a', 'Alice Owner');
    const bob = await stack.person('vchat-del-b', 'Bob Member');
    const created = await alice.browser.mutate('POST', '/api/voice/rooms', { name: 'Custom Chat Room', requestId: randomUUID() });
    assert.equal(created.status, 201);
    const customId = created.body.room.id;

    const bSocket = await stack.connect(bob);
    const bMark = bSocket.mark();

    assert.equal((await alice.browser.mutate('POST', `/api/voice/rooms/${customId}/messages`, {
      body: 'In custom room',
      requestId: randomUUID(),
    })).status, 201);
    await bSocket.waitFor(SERVER_EVENTS.voiceRoomMessageNew, (e: { roomId?: string }) => e.roomId === customId, { since: bMark });

    const delMark = bSocket.mark();
    assert.equal((await alice.browser.mutate('DELETE', `/api/voice/rooms/${customId}`)).status, 204);
    const delEvent = await bSocket.waitFor(SERVER_EVENTS.voiceRoomDeleted, (e: { roomId?: string }) => e.roomId === customId, { since: delMark });
    assert.deepEqual(delEvent, { roomId: customId });

    // Server refuse notifying on deleted room and refuses REST read/post
    assert.equal(await stack.bridge.realtime.notifyVoiceRoomMessage(customId, randomUUID(), 99), 0);
    assert.equal((await bob.browser.request(`/api/voice/rooms/${customId}/messages`)).status, 404);
    assert.equal((await bob.browser.mutate('POST', `/api/voice/rooms/${customId}/messages`, {
      body: 'Should fail',
      requestId: randomUUID(),
    })).status, 404);

    // Revoked session receives no further room chat events
    await bob.browser.mutate('POST', '/api/auth/logout');
    await delay(50);
    assert.equal(await stack.bridge.realtime.notifyVoiceRoomMessage('lounge', randomUUID(), 100), 0);
  });

  test('uploads room attachments/voice notes, emits privacy-preserving realtime hint, and isolates downloads by room', async () => {
    const alice = await stack.person('vchat-media-a', 'Alice Media');
    const bob = await stack.person('vchat-media-b', 'Bob Media');
    const bSocket = await stack.connect(bob);
    try {
      const cookieHeader = (cookies: Map<string, string>) => [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
      const samplePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
      const aliceCsrf = await alice.browser.csrf();
      const upRes = await fetch(`${alice.browser.base}/api/voice/rooms/lounge/attachments`, {
        method: 'POST',
        headers: {
          Cookie: cookieHeader(alice.browser.cookies),
          Origin: ORIGIN,
          'X-CSRF-Token': aliceCsrf,
          'Content-Type': 'application/octet-stream',
          'X-File-Name': encodeURIComponent('capture.png'),
          'X-File-Name-Encoding': 'percent-utf8',
        },
        body: samplePng,
      });
      assert.equal(upRes.status, 201);
      const upJson = (await upRes.json()) as { attachment: { id: string; url: string } };
      const attId = upJson.attachment.id;

      const sampleWav = Buffer.concat([Buffer.from('RIFF'), Buffer.from([36, 0, 0, 0]), Buffer.from('WAVEfmt ')]);
      const voiceRes = await fetch(`${alice.browser.base}/api/voice/rooms/lounge/attachments`, {
        method: 'POST',
        headers: {
          Cookie: cookieHeader(alice.browser.cookies),
          Origin: ORIGIN,
          'X-CSRF-Token': aliceCsrf,
          'Content-Type': 'application/octet-stream',
          'X-File-Name': 'voice-message.wav',
          'X-Attachment-Kind': 'voice',
          'X-Voice-Duration': '2.25',
        },
        body: sampleWav,
      });
      assert.equal(voiceRes.status, 201);
      const voiceJson = (await voiceRes.json()) as { attachment: { id: string } };

      const bMark = bSocket.mark();
      const postRes = await alice.browser.mutate('POST', '/api/voice/rooms/lounge/messages', {
        body: '',
        requestId: randomUUID(),
        attachmentIds: [attId],
        voiceAttachmentId: voiceJson.attachment.id,
      });
      assert.equal(postRes.status, 201);

      const hint = await bSocket.waitFor(SERVER_EVENTS.voiceRoomMessageNew, (e: { roomId?: string }) => e.roomId === 'lounge', { since: bMark });
      assert.equal(hint.messageId, postRes.body.message.id);
      assert.ok(!JSON.stringify(hint).includes('capture.png'));

      const history = await bob.browser.request('/api/voice/rooms/lounge/messages');
      const found = (history.body.items as Array<{ id: string; attachments?: Array<{ id: string; url: string }>; voice?: { durationSeconds: number } }>)
        .find((m) => m.id === postRes.body.message.id);
      assert.ok(found);
      assert.equal(found.attachments?.[0]?.id, attId);
      assert.equal(found.voice?.durationSeconds, 2.25);

      const dlRes = await fetch(`${bob.browser.base}${upJson.attachment.url}`, {
        headers: {
          Origin: ORIGIN,
          Cookie: cookieHeader(bob.browser.cookies),
        },
      });
      assert.equal(dlRes.status, 200);
      assert.deepEqual(Buffer.from(await dlRes.arrayBuffer()), samplePng);

      assert.equal((await bob.browser.request(`/api/voice/rooms/study-room/attachments/${attId}/download`)).status, 404);
    } finally {
      bSocket.socket.disconnect();
      await delay(50);
    }
  });

  test('broadcasts voice-room:message-edited, voice-room:message-deleted, and user:profile-updated safely with block isolation', async () => {
    const fs = await import('node:fs/promises');
    const path = await import('node:path');
    const os = await import('node:os');
    const avatarDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'secubuzz-rt-avatars-'));
    const localStack = await DataStack.start({ dependencies: { socialOptions: { avatarDirectory } } });
    try {
      const alice = await localStack.person('vc112-a', 'Alice');
      const bob = await localStack.person('vc112-b', 'Bob');
      const blocked = await localStack.person('vc112-c', 'Carol');
      assert.equal((await alice.browser.mutate('POST', '/api/blocks', { userId: blocked.id })).status, 204);

      const bSocket = await localStack.connect(bob);
      const blockedSocket = await localStack.connect(blocked);
      try {
        const bEdits: Array<{ roomId: string; messageId: string; sequence: number }> = [];
        const bDeletes: Array<{ roomId: string; messageId: string; sequence: number }> = [];
        const bProfiles: Array<{ userId: string; displayName: string; avatar: string; avatarUrl?: string }> = [];
        const blockedProfiles: Array<unknown> = [];

        bSocket.socket.on('voice-room:message-edited', (evt: { roomId: string; messageId: string; sequence: number }) => bEdits.push(evt));
        bSocket.socket.on('voice-room:message-deleted', (evt: { roomId: string; messageId: string; sequence: number }) => bDeletes.push(evt));
        bSocket.socket.on('user:profile-updated', (evt: { userId: string; displayName: string; avatar: string; avatarUrl?: string }) => bProfiles.push(evt));
        blockedSocket.socket.on('user:profile-updated', (evt: unknown) => blockedProfiles.push(evt));

        const pngBytes = Buffer.from(
          '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
          'hex',
        );
        const cookie = [...alice.browser.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
        const avatarRes = await fetch(`${localStack.url}/api/users/me/avatar`, {
          method: 'POST',
          headers: {
            Origin: ORIGIN,
            Cookie: cookie,
            'X-CSRF-Token': alice.browser.token,
            'Content-Type': 'image/png',
          },
          body: pngBytes,
        });
        assert.equal(avatarRes.status, 200);
        const uploadedUrl = ((await avatarRes.json()) as { profile: { avatarUrl: string } }).profile.avatarUrl;

        await delay(80);
        assert.ok(bProfiles.some((evt) => evt.userId === alice.id && evt.avatarUrl === uploadedUrl));
        assert.equal(blockedProfiles.length, 0);

        const created = await alice.browser.mutate('POST', '/api/voice/rooms/lounge/messages', {
          body: 'Live edit candidate',
          requestId: '22222222-2222-4222-8222-222222222201',
        });
        assert.equal(created.status, 201);
        const messageId = created.body.message.id as string;
        const messageSeq = created.body.message.sequence as number;

        const itemPath = `/api/voice/rooms/lounge/messages/${messageId}`;
        assert.equal((await bob.browser.mutate('PATCH', itemPath, { body: 'Unauthorized replacement' })).status, 403);
        assert.equal((await bob.browser.mutate('DELETE', itemPath)).status, 403);
        assert.equal((await alice.browser.mutate('PATCH', `/api/voice/rooms/study-room/messages/${messageId}`, { body: 'Wrong room' })).status, 404);
        assert.equal((await alice.browser.mutate('DELETE', `/api/voice/rooms/study-room/messages/${messageId}`)).status, 404);
        const original = await bob.browser.request(itemPath);
        assert.equal(original.status, 200);
        assert.equal(original.body.message.body, 'Live edit candidate');
        assert.equal(original.body.message.id, messageId);
        assert.equal(original.body.message.sequence, messageSeq);

        const same = await alice.browser.mutate('PATCH', `/api/voice/rooms/lounge/messages/${messageId}`, {
          body: 'Live edit candidate',
        });
        assert.equal(same.status, 200);
        assert.equal(same.body.outcome, 'unchanged');

        const edited = await alice.browser.mutate('PATCH', `/api/voice/rooms/lounge/messages/${messageId}`, {
          body: 'Live edited text',
        });
        assert.equal(edited.status, 200);
        assert.equal(edited.body.outcome, 'updated');
        await delay(80);
        assert.equal(bEdits.length, 1);
        assert.equal(bEdits[0]!.messageId, messageId);
        assert.equal(bEdits[0]!.sequence, messageSeq);

        const persistedEdit = await bob.browser.request(itemPath);
        assert.equal(persistedEdit.status, 200);
        assert.equal(persistedEdit.body.message.body, 'Live edited text');
        assert.equal(persistedEdit.body.message.editedAt, edited.body.message.editedAt);

        const deleted = await alice.browser.mutate('DELETE', `/api/voice/rooms/lounge/messages/${messageId}`);
        assert.equal(deleted.status, 200);
        assert.equal(deleted.body.outcome, 'deleted');
        const duplicateDel = await alice.browser.mutate('DELETE', `/api/voice/rooms/lounge/messages/${messageId}`);
        assert.equal(duplicateDel.status, 200);
        assert.equal(duplicateDel.body.outcome, 'duplicate');
        await delay(80);
        assert.equal(bDeletes.length, 1);
        assert.equal(bDeletes[0]!.messageId, messageId);
        assert.equal(bDeletes[0]!.sequence, messageSeq);

        const tombstone = await bob.browser.request(itemPath);
        assert.equal(tombstone.status, 200);
        assert.equal(tombstone.body.message.id, messageId);
        assert.equal(tombstone.body.message.sequence, messageSeq);
        assert.equal(tombstone.body.message.deleted, true);
        assert.equal(tombstone.body.message.body, '');
        const history = await bob.browser.request('/api/voice/rooms/lounge/messages');
        assert.equal(history.status, 200);
        assert.equal(history.body.items.find((message: { id: string }) => message.id === messageId)?.deleted, true);
        assert.equal((await alice.browser.mutate('PATCH', itemPath, { body: 'Cannot resurrect' })).status, 404);

        assert.equal((await alice.browser.mutate('PATCH', '/api/users/me', { displayName: 'Alice Realtime' })).status, 200);
        assert.equal((await alice.browser.mutate('DELETE', '/api/users/me/avatar')).status, 200);
        await delay(80);
        const lastProfile = bProfiles[bProfiles.length - 1]!;
        assert.equal(lastProfile.userId, alice.id);
        assert.equal(lastProfile.displayName, 'Alice Realtime');
        assert.equal(lastProfile.avatarUrl ?? null, null);
        assert.equal(blockedProfiles.length, 0);
      } finally {
        bSocket.socket.disconnect();
        blockedSocket.socket.disconnect();
        await delay(50);
      }
    } finally {
      await localStack.close();
      await fs.rm(avatarDirectory, { recursive: true, force: true });
    }
  });

  test('LiveKit catalog token embeds userId, avatar, and avatarUrl metadata without altering legacy token grants', async () => {
    const fs = await import('node:fs/promises');
    const http = await import('node:http');
    const path = await import('node:path');
    const os = await import('node:os');
    const { loadLiveKitConfig } = await import('../../src/livekit/index.ts');
    const fakeMedia = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{}');
    });
    await new Promise<void>((resolve) => fakeMedia.listen(0, '127.0.0.1', resolve));
    const mediaAddr = fakeMedia.address();
    const mediaPort = typeof mediaAddr === 'object' && mediaAddr ? mediaAddr.port : 0;

    const avatarDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'secubuzz-lk-avatars-'));
    const livekit = loadLiveKitConfig({
      NODE_ENV: 'development',
      LIVEKIT_ENABLED: 'true',
      LIVEKIT_URL: `ws://127.0.0.1:${mediaPort}`,
      LIVEKIT_API_KEY: 'livekit-test-key-0123456789abcdef',
      LIVEKIT_API_SECRET: 'livekit-test-secret-0123456789abcdef012345',
    });
    const localStack = await DataStack.start({
      bridge: { livekit, voiceRoomsEnabled: true },
      dependencies: { socialOptions: { avatarDirectory } },
    });
    try {
      const alice = await localStack.person('vc112-lk', 'Alice LK');
      const pngBytes = Buffer.from(
        '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
        'hex',
      );
      const cookie = [...alice.browser.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
      const avRes = await fetch(`${localStack.url}/api/users/me/avatar`, {
        method: 'POST',
        headers: { Origin: ORIGIN, Cookie: cookie, 'X-CSRF-Token': alice.browser.token, 'Content-Type': 'image/png' },
        body: pngBytes,
      });
      assert.equal(avRes.status, 200);
      const uploadedUrl = ((await avRes.json()) as { profile: { avatarUrl: string } }).profile.avatarUrl;

      const tok1 = await alice.browser.mutate('POST', '/api/voice/token', { roomId: 'lounge' });
      assert.equal(tok1.status, 200);
      assert.equal(typeof tok1.body.token, 'string');
      const claims1 = JSON.parse(Buffer.from(tok1.body.token.split('.')[1] ?? '', 'base64url').toString('utf8')) as {
        metadata?: string;
        video?: { roomJoin?: boolean; canPublish?: boolean; canSubscribe?: boolean };
      };
      assert.equal(claims1.video?.roomJoin, true);
      assert.equal(claims1.video?.canPublish, true);
      assert.equal(claims1.video?.canSubscribe, true);
      const meta1 = JSON.parse(claims1.metadata ?? '{}') as { userId?: string; avatar?: string; avatarUrl?: string };
      assert.equal(meta1.userId, alice.id);
      assert.equal(typeof meta1.avatar, 'string');
      assert.equal(meta1.avatarUrl, uploadedUrl);

      assert.equal((await alice.browser.mutate('DELETE', '/api/users/me/avatar')).status, 200);
      const tok2 = await alice.browser.mutate('POST', '/api/voice/token', { roomId: 'lounge' });
      assert.equal(tok2.status, 200);
      assert.equal(typeof tok2.body.token, 'string');
      const claims2 = JSON.parse(Buffer.from(tok2.body.token.split('.')[1] ?? '', 'base64url').toString('utf8')) as { metadata?: string };
      const meta2 = JSON.parse(claims2.metadata ?? '{}') as { userId?: string; avatarUrl?: string };
      assert.equal(meta2.userId, alice.id);
      assert.equal(meta2.avatarUrl, undefined);
    } finally {
      await localStack.close();
      await new Promise<void>((resolve) => fakeMedia.close(() => resolve()));
      await fs.rm(avatarDirectory, { recursive: true, force: true });
    }
  });
});
