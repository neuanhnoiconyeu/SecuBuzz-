import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ParticipantInfo_State, type RoomServiceClient } from 'livekit-server-sdk';
import { createLiveKitPresenceService } from '../../src/livekit/presence.ts';
import { catalogRoomName, loadLiveKitConfig } from '../../src/livekit/config.ts';

const config = () => loadLiveKitConfig({ NODE_ENV: 'test', LIVEKIT_ENABLED: 'true', LIVEKIT_URL: 'ws://localhost:7880',
  LIVEKIT_API_KEY: 'test-only-key', LIVEKIT_API_SECRET: 'test-only-signing-secret-at-least-32' });
type Service = Partial<Pick<RoomServiceClient, 'listRooms' | 'listParticipants'>>;
const person = { identity: 'session-hash', name: 'Account Name', metadata: JSON.stringify({ userId: 'user-one' }) };
function service(listRooms: () => Promise<unknown>, listParticipants: (name: string) => Promise<unknown>): Service {
  return { listRooms, listParticipants } as Service;
}

test('reads the authoritative participant list even when room summary count is stale at zero', async () => {
  let reads = 0;
  const presence = createLiveKitPresenceService({ config: config(), listRoomIds: () => ['lounge'],
    roomService: service(async () => [{ name: catalogRoomName('lounge'), numParticipants: 0 }], async () => { reads++; return [person]; }) });
  const result = await presence.collect();
  assert.equal(reads, 1);
  assert.equal(result.rooms.lounge?.count, 1);
});

test('malformed RoomService participant data is unavailable and never confirms an empty room', async () => {
  const presence = createLiveKitPresenceService({ config: config(), listRoomIds: () => ['lounge'],
    roomService: service(async () => [{ name: catalogRoomName('lounge'), numParticipants: 1 }], async () => null) });
  assert.equal((await presence.collect()).status, 'unavailable');
});

test('concurrent initial snapshots share one RoomService collection', async () => {
  let reads = 0;
  let release!: (value: unknown) => void;
  const pending = new Promise<unknown>(resolve => { release = resolve; });
  const presence = createLiveKitPresenceService({ config: config(), listRoomIds: () => ['lounge'],
    roomService: service(async () => { reads++; return pending; }, async () => [person]) });
  const first = presence.collect(), second = presence.collect();
  release([{ name: catalogRoomName('lounge'), numParticipants: 1 }]);
  const [a, b] = await Promise.all([first, second]);
  assert.equal(reads, 1);
  assert.equal(a.rooms.lounge?.count, 1);
  assert.deepEqual(a, b);
});

test('legacy participants without stable user metadata cannot leak names or masquerade as an empty room', async () => {
  const presence = createLiveKitPresenceService({ config: config(), listRoomIds: () => ['lounge', 'study-room'],
    resolveUserIdentity: () => null,
    roomService: service(async () => [{ name: catalogRoomName('lounge'), numParticipants: 1 }], async () => [{ identity: 'legacy-hash', name: 'Private raw name' }]) });
  const snapshot = await presence.snapshotForViewer({ userId: 'viewer', sessionId: 'session', displayName: 'Viewer' });
  assert.equal(snapshot.rooms.lounge, undefined);
  assert.equal(snapshot.rooms['study-room']?.count, 0);
  assert.ok(!JSON.stringify(snapshot).includes('Private raw name'));
});

test('empty and occupied catalog rooms use the exact token mapping, with no static conversation map', async () => {
  const customId = 'room-12345678-abcd-4123-8123-123456789abc';
  let requested: string[] = [];
  const cfg = config();
  assert.equal(cfg.directCallsReady, true);
  assert.equal(cfg.status, 'unconfigured'); // The legacy conversation map is unrelated to catalog voice rooms.
  const presence = createLiveKitPresenceService({ config: cfg, listRoomIds: () => ['lounge', customId],
    roomService: {
      ...service(async () => [{ name: catalogRoomName(customId), numParticipants: 8 }], async name => {
        assert.equal(name, catalogRoomName(customId));
        return [person, { ...person, identity: 'same-user-second-session' }, { ...person, identity: 'gone', metadata: '{}', state: ParticipantInfo_State.DISCONNECTED }];
      }),
      async listRooms(names) { requested = names ?? []; return [{ name: catalogRoomName(customId), numParticipants: 8 }] as Awaited<ReturnType<RoomServiceClient['listRooms']>>; },
    } });
  const snapshot = await presence.collect();
  assert.deepEqual(requested, ['lounge', customId].map(catalogRoomName));
  assert.equal(snapshot.rooms.lounge?.count, 0);
  assert.equal(snapshot.rooms[customId]?.count, 1); // Account count, rather than duplicate sessions or stale summary count.
});

test('fresh account identity, inactive accounts, blocks and room access are applied before exposing names or avatars', async () => {
  const presence = createLiveKitPresenceService({ config: config(), listRoomIds: actor => actor ? ['lounge'] : ['lounge', 'study-room'],
    resolveUserIdentity: userId => userId === 'disabled' ? null : { displayName: 'Current Account', avatar: 'cat', avatarUrl: '/api/users/user-one/avatar?v=fresh' },
    isBlocked: (viewer, other) => viewer === 'blocked-viewer' && other === 'user-one',
    roomService: service(async () => [{ name: catalogRoomName('lounge'), numParticipants: 2 }], async () => [person,
      { identity: 'disabled-session', name: 'Disabled Private Name', metadata: JSON.stringify({ userId: 'disabled' }) }]) });
  const collected = await presence.collect();
  const actor = { userId: 'viewer', sessionId: 'session', displayName: 'Viewer' };
  const visible = await presence.snapshotForViewer(actor);
  assert.equal(visible.rooms['study-room'], undefined);
  assert.equal(visible.rooms.lounge?.count, 1);
  assert.deepEqual(visible.rooms.lounge?.participants[0], { id: 'user-one', userId: 'user-one', displayName: 'Current Account', avatar: 'cat', avatarUrl: '/api/users/user-one/avatar?v=fresh' });
  assert.equal(presence.project(collected, 'blocked-viewer').rooms.lounge?.count, 0);
  assert.ok(!JSON.stringify(visible).includes('Disabled Private Name'));
});

test('RoomService outages and timeouts stay unavailable; recovery advances the same server sequence', async () => {
  let outage = true;
  const presence = createLiveKitPresenceService({ config: config(), listRoomIds: () => ['lounge'], timeoutMs: 20,
    roomService: service(async () => { if (outage) throw new Error('Unavailable'); return []; }, async () => []) });
  const unavailable = await presence.collect();
  assert.equal(unavailable.status, 'unavailable');
  assert.deepEqual(unavailable.rooms, {});
  outage = false;
  const recovered = await presence.collect();
  assert.equal(recovered.rooms.lounge?.count, 0);
  assert.equal(recovered.version.epoch, unavailable.version.epoch);
  assert.ok(recovered.version.sequence > unavailable.version.sequence);
  const hung = createLiveKitPresenceService({ config: config(), listRoomIds: () => ['lounge'], timeoutMs: 20,
    roomService: service(() => new Promise(() => {}), async () => []) });
  // Keep the test alive while the production timeout uses an unref'ed timer.
  const keepAlive = setInterval(() => {}, 100);
  try { assert.equal((await hung.collect()).status, 'unavailable'); }
  finally { clearInterval(keepAlive); }
});
