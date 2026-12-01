import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { DataStack, delay } from './support/stack.ts';
import { loadLiveKitConfig } from '../../src/livekit/index.ts';
import { attachRealtimeToData } from '../../src/data/index.ts';

test('group preferences and durable voice-room catalog isolate groups, members and rooms', async () => {
  const media = loadLiveKitConfig({ NODE_ENV: 'test', LIVEKIT_ENABLED: 'true', LIVEKIT_URL: 'ws://localhost:7880',
    LIVEKIT_API_KEY: 'local-group-room-fixture', LIVEKIT_API_SECRET: 'local-group-room-fixture-signing-secret' });
  media.createRoomService = () => ({ async createRoom() {}, async deleteRoom() {}, async listRooms() { return []; },
    async listParticipants() { return []; }, async removeParticipant() {} }) as unknown as ReturnType<typeof media.createRoomService>;
  const stack = await DataStack.start({ dependencies: { features: { groupApi: true, groupMessaging: true,
    groups: { maxMembers: 50, maxPendingInvitationsPerGroup: 20, maxPendingInvitationsPerInvitee: 10 } } },
    bridge: { livekit: media, voiceRoomsEnabled: true } });
  try {
    const owner = await stack.person('scope-owner', 'Scope Owner');
    const peer = await stack.person('scope-peer', 'Scope Peer');
    const outsider = await stack.person('scope-out', 'Scope Outsider');
    const group = (await owner.browser.mutate('POST', '/api/groups', { name: 'First fixture group' })).body.group.id;
    const other = (await owner.browser.mutate('POST', '/api/groups', { name: 'Other fixture group' })).body.group.id;
    const invite = await owner.browser.mutate('POST', '/api/groups/' + group + '/invitations', { userId: peer.id });
    assert.equal(invite.status, 201);
    assert.equal((await peer.browser.mutate('POST', '/api/groups/invitations/' + invite.body.invitation.id + '/accept')).status, 200);

    const prefs = '/api/conversations/' + group + '/group-preferences';
    const operation = { operationId: randomUUID(), themeId: 'forest', nicknames: { [peer.id]: 'Pal' } };
    const saved = await owner.browser.mutate('PATCH', prefs, operation);
    assert.equal(saved.status, 200);
    assert.equal(saved.body.changed, true);
    assert.deepEqual((await peer.browser.request(prefs)).body.preferences, saved.body.preferences);
    assert.equal((await owner.browser.mutate('PATCH', prefs, operation)).body.changed, false);
    assert.equal((await owner.browser.mutate('PATCH', prefs, { ...operation, themeId: 'sunset' })).status, 409);
    assert.equal((await outsider.browser.request(prefs)).status, 404);
    assert.equal((await owner.browser.mutate('PATCH', prefs, { operationId: randomUUID(), nicknames: { [outsider.id]: 'No' } })).status, 400);
    assert.equal((await owner.browser.request('/api/conversations/' + other + '/group-preferences')).body.preferences.themeId, 'default');
    assert.equal((await owner.browser.mutate('PATCH', '/api/conversations/' + group + '/preferences', { themeId: 'forest' })).status, 404);
    const concurrent = await Promise.all([
      owner.browser.mutate('PATCH', prefs, { operationId: randomUUID(), themeId: 'ocean' }),
      peer.browser.mutate('PATCH', prefs, { operationId: randomUUID(), nicknames: { [owner.id]: 'Captain' } }),
    ]);
    assert.deepEqual(concurrent.map(result => result.status), [200, 200]);
    const current = (await peer.browser.request(prefs)).body.preferences;
    assert.equal(current.themeId, 'ocean');
    assert.deepEqual(current.nicknames, { [owner.id]: 'Captain', [peer.id]: 'Pal' });
    assert.equal((await owner.browser.request('/api/auth/me')).body.user.displayName, 'Scope Owner');
    const [authorizedSocket, outsiderSocket] = await Promise.all([stack.connect(peer), stack.connect(outsider)]);

    const catalog = '/api/voice/rooms?groupId=' + group;
    const firstRequest = { name: 'Study', requestId: randomUUID() };
    const first = await owner.browser.mutate('POST', catalog, firstRequest);
    assert.equal(first.status, 201);
    const firstId = first.body.room.id;
    assert.match(firstId, /^groom-/);
    assert.equal(first.body.room.groupId, group);
    assert.deepEqual(await authorizedSocket.waitFor('voice-room:catalog-changed', event => event.roomId === firstId), { roomId: firstId });
    await outsiderSocket.expectNone('voice-room:catalog-changed', event => event.roomId === firstId);
    assert.equal((await owner.browser.mutate('POST', catalog, firstRequest)).status, 200);
    assert.equal((await owner.browser.mutate('POST', catalog, { name: 'Study', requestId: randomUUID() })).status, 409);
    const second = await owner.browser.mutate('POST', catalog, { name: 'Gaming', requestId: randomUUID() });
    assert.equal(second.status, 201);
    assert.deepEqual(new Set((await peer.browser.request(catalog)).body.items.map((room: { id: string }) => room.id)), new Set([firstId, second.body.room.id]));
    assert.equal((await owner.browser.mutate('POST', '/api/voice/rooms?groupId=' + other, { name: 'Study', requestId: randomUUID() })).status, 201);
    assert.ok(!(await owner.browser.request('/api/voice/rooms')).body.items.some((room: { id: string }) => room.id === firstId));
    const roomPath = '/api/voice/rooms/' + firstId;
    assert.equal((await outsider.browser.request(catalog)).status, 404);
    assert.equal((await outsider.browser.request(roomPath)).status, 404);
    assert.equal((await peer.browser.mutate('PATCH', roomPath, { name: 'Renamed' })).status, 403);
    assert.equal((await owner.browser.mutate('PATCH', roomPath, { name: 'Renamed' })).status, 200);
    assert.equal((await outsider.browser.mutate('POST', '/api/voice/token', { roomId: firstId })).status, 403);
    assert.equal((await peer.browser.mutate('POST', '/api/voice/token', { roomId: firstId })).status, 200);

    const roomChat = roomPath + '/messages';
    const message = await peer.browser.mutate('POST', roomChat, { requestId: randomUUID(), body: 'Group room fixture message' });
    assert.equal(message.status, 201, JSON.stringify(message.body));
    assert.equal((await owner.browser.request(roomChat)).body.items.length, 1);
    assert.equal((await owner.browser.request('/api/voice/rooms/' + second.body.room.id + '/messages')).body.items.length, 0);
    assert.equal((await outsider.browser.request(roomChat)).status, 404);
    assert.equal((await owner.browser.mutate('DELETE', '/api/groups/' + group + '/members/' + peer.id)).status, 204);
    assert.equal((await peer.browser.request(prefs)).status, 404);
    assert.equal((await peer.browser.request(roomChat)).status, 404);
    assert.equal((await peer.browser.mutate('POST', '/api/voice/token', { roomId: firstId })).status, 403);
    assert.equal((await owner.browser.mutate('DELETE', roomPath)).status, 204);
    assert.equal((await owner.browser.request(roomChat)).status, 404);
  } finally { await stack.close(); }
});

test('fresh media bridge reads durable group grants and retries eviction after session revocation', async () => {
  const media = loadLiveKitConfig({ NODE_ENV: 'test', LIVEKIT_ENABLED: 'true', LIVEKIT_URL: 'ws://localhost:7880',
    LIVEKIT_API_KEY: 'local-grant-fixture', LIVEKIT_API_SECRET: 'local-grant-fixture-signing-secret' });
  const connected = new Set<string>();
  const attempts: string[] = [];
  let failOnce = true;
  media.createRoomService = () => ({ async createRoom() {}, async deleteRoom() {}, async listRooms() { return []; },
    async listParticipants() { return [...connected].map(identity => ({ identity })); },
    async removeParticipant(_room: string, identity: string) {
      attempts.push(identity);
      if (failOnce) { failOnce = false; throw new Error('Synthetic temporary LiveKit failure'); }
      connected.delete(identity);
    },
  }) as unknown as ReturnType<typeof media.createRoomService>;
  const dependencies = { features: { groupApi: true, groupMessaging: true,
    groups: { maxMembers: 50, maxPendingInvitationsPerGroup: 20, maxPendingInvitationsPerInvitee: 10 } } };
  const options = { livekit: media, voiceRoomsEnabled: true };
  const stack = await DataStack.start({ dependencies, bridge: options });
  let replacement: ReturnType<typeof attachRealtimeToData> | undefined;
  try {
    const owner = await stack.person('durability-owner');
    const group = (await owner.browser.mutate('POST', '/api/groups', { name: 'Durability fixture' })).body.group.id;
    const room = (await owner.browser.mutate('POST', '/api/voice/rooms?groupId=' + group,
      { name: 'Restart room', requestId: randomUUID() })).body.room.id;
    const grant = await owner.browser.mutate('POST', '/api/voice/token', { roomId: room });
    assert.equal(grant.status, 200);
    const identity = grant.body.participantIdentity;
    assert.match(identity, /^[a-f0-9]{64}$/);
    connected.add(identity);
    await stack.bridge.close();
    await stack.data.close();

    const next = await stack.fixture.start({}, dependencies);
    replacement = attachRealtimeToData(next.server, next.application, options);
    owner.browser.base = next.url;
    assert.equal(next.application.voiceRooms.mediaGrants().length, 1);
    assert.equal((await owner.browser.mutate('POST', '/api/auth/logout')).status, 204);
    for (let i = 0; i < 28 && connected.has(identity); i++) await delay(250);
    assert.deepEqual(attempts, [identity, identity]);
    assert.ok(!connected.has(identity));
    assert.equal((await owner.browser.mutate('POST', '/api/voice/token', { roomId: room })).status, 401);
  } finally {
    await replacement?.close();
    await stack.close();
  }
});
