import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BoundConnection, ConnectionBinder, ConnectionCredentials, MessageStore, RealtimeActor } from '../../src/realtime/contracts.ts';
import { startTestServer, eventually, type TestServer } from '../support/harness.ts';

const DEVICE_A = 'A'.repeat(43);
const DEVICE_B = 'B'.repeat(43);
const SIGNATURE = 'S'.repeat(86);
const CSRF = 'c'.repeat(43);
const nullStore = { findMessage: async () => null, recordReceipt: async () => null, storeMessage: async () => null } as unknown as MessageStore;

/** Simulates DATA's group key service: a valid claim binds an ACTIVE device; an invalid claim rejects. */
class DeviceBinder implements ConnectionBinder {
  readonly active = new Set<string>();
  readonly claims: Array<{ userId: string; groupDeviceKeyId: string | null }> = [];

  async bind(actor: RealtimeActor, credentials: ConnectionCredentials): Promise<BoundConnection | null> {
    this.claims.push({ userId: actor.userId, groupDeviceKeyId: credentials.groupDevice?.groupDeviceKeyId ?? null });
    if (credentials.csrfToken === null) return null;
    const claim = credentials.groupDevice;
    if (!claim) return { store: nullStore, groupDeviceKeyId: null };
    if (claim.signature !== SIGNATURE || !this.active.has(claim.groupDeviceKeyId)) return null;
    return { store: nullStore, groupDeviceKeyId: claim.groupDeviceKeyId };
  }
}

async function boot(): Promise<{ server: TestServer; binder: DeviceBinder }> {
  const binder = new DeviceBinder();
  const server = await startTestServer({ connectionBinder: binder });
  binder.active.add(DEVICE_A);
  binder.active.add(DEVICE_B);
  // Device-aware authority: group delivery requires an active bound device; direct is unchanged.
  server.authorizer.canReceive = async (_actor, conversationId, device) => {
    if (conversationId === 'direct-1') return true;
    return conversationId === 'group-1' && typeof device === 'string' && binder.active.has(device);
  };
  server.authorizer.groupDeviceActive = async (_actor, device) => binder.active.has(device);
  return { server, binder };
}

const auth = (groupDeviceKeyId?: string) => groupDeviceKeyId === undefined
  ? { csrfToken: CSRF }
  : { csrfToken: CSRF, groupDevice: { groupDeviceKeyId, signature: SIGNATURE } };

test('group delivery requires a verified active device bound to the connection', async () => {
  const { server } = await boot();
  try {
    for (const user of ['alice', 'bob']) server.authorizer.grant(user, 'group-1', 'direct-1');
    const alice = server.addUser('alice');
    const bob = server.addUser('bob');
    const bound = await server.connect(alice, { auth: auth(DEVICE_A) });
    const unbound = await server.connect(alice, { auth: auth() });
    const directBound = await server.connect(bob, { auth: auth(DEVICE_B) });

    const boundMark = bound.mark(), unboundMark = unbound.mark();
    assert.equal(await server.handle.notifyMessageDeleted('group-1', 'message-1'), 2); // alice(bound) + bob(directBound)
    await bound.waitFor('message:deleted', (payload: any) => payload.messageId === 'message-1');
    await directBound.waitFor('message:deleted', (payload: any) => payload.messageId === 'message-1');
    await unbound.expectNone('message:deleted', () => true, { since: unboundMark });
    assert.equal(bound.events('message:deleted', boundMark).length, 1);

    // Direct conversations still reach a connection without a group device proof.
    const unboundDirectMark = unbound.mark();
    await server.handle.notifyMessageDeleted('direct-1', 'direct-message');
    await unbound.waitFor('message:deleted', (payload: any) => payload.messageId === 'direct-message', { since: unboundDirectMark });
  } finally {
    await server.close();
  }
});

test('device revocation withholds delivery and closes the bound connection; other devices keep access', async () => {
  const { server, binder } = await boot();
  try {
    for (const user of ['alice', 'bob']) server.authorizer.grant(user, 'group-1');
    const alice = server.addUser('alice');
    const bob = server.addUser('bob');
    const revoked = await server.connect(alice, { auth: auth(DEVICE_A) });
    const survivor = await server.connect(alice, { auth: auth(DEVICE_B) });
    const peer = await server.connect(bob, { auth: auth(DEVICE_A) });

    // Revoke device A server-side, then enforce as the change observer would.
    binder.active.delete(DEVICE_A);
    const revokedMark = revoked.mark(), survivorMark = survivor.mark(), peerMark = peer.mark();
    const closed = await server.handle.revalidateGroupDevices(alice.userId);
    assert.equal(closed, 1);
    await revoked.waitForDisconnect();

    // Per-delivery authority also fails closed for the now-revoked device.
    assert.equal(await server.handle.notifyMessageDeleted('group-1', 'message-2'), 1); // survivor only
    await survivor.waitFor('message:deleted', (payload: any) => payload.messageId === 'message-2', { since: survivorMark });
    await peer.expectNone('message:deleted', () => true, { since: peerMark }); // bob's device A was revoked too

    // A revoked device cannot re-handshake with a proof: a provided-but-invalid claim is rejected.
    const failure = await server.connectError(alice, { auth: auth(DEVICE_A) });
    assert.equal(failure.code, 'UNAUTHORIZED');
    assert.equal(revoked.events('message:deleted', revokedMark).length, 0);

    // The surviving authorized device reconnects and still receives group events.
    const again = await server.connect(alice, { auth: auth(DEVICE_B) });
    const againMark = again.mark();
    await server.handle.notifyMessageDeleted('group-1', 'message-3');
    await again.waitFor('message:deleted', (payload: any) => payload.messageId === 'message-3', { since: againMark });
    await eventually(() => survivor.events('message:deleted', survivorMark).length === 2);
  } finally {
    await server.close();
  }
});

test('a connection without a device claim receives no group events but keeps direct access', async () => {
  const { server } = await boot();
  try {
    server.authorizer.grant('alice', 'group-1', 'direct-1');
    const alice = server.addUser('alice');
    const conn = await server.connect(alice, { auth: auth() });
    const mark = conn.mark();
    assert.equal(await server.handle.notifyMessageDeleted('group-1', 'message-4'), 0);
    await conn.expectNone('message:deleted', () => true, { since: mark });
    await server.handle.notifyMessageDeleted('direct-1', 'direct-2');
    await conn.waitFor('message:deleted', (payload: any) => payload.messageId === 'direct-2', { since: mark });
  } finally {
    await server.close();
  }
});

test('malformed group-device claims are refused at the handshake', async () => {
  const { server } = await boot();
  try {
    const alice = server.addUser('alice');
    for (const groupDevice of [
      { groupDeviceKeyId: DEVICE_A, signature: 'short' },
      { groupDeviceKeyId: 'short', signature: SIGNATURE },
      { groupDeviceKeyId: DEVICE_A, signature: SIGNATURE, extra: true },
    ]) {
      const failure = await server.connectError(alice, { auth: { csrfToken: CSRF, groupDevice } });
      assert.equal(failure.code, 'UNAUTHORIZED');
    }
  } finally {
    await server.close();
  }
});

