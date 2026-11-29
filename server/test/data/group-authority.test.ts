import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDataAuthorizer } from '../../src/data/authorizer.ts';
import type { DataApplication } from '../../src/data/types.ts';

const actor = Object.freeze({ userId: 'user-1', sessionId: 'session-1', displayName: 'User' });
const denial = () => { throw Object.assign(new Error('not found'), { code: 'NOT_FOUND' }); };

function application(overrides: Record<string, unknown> = {}): DataApplication {
  const base = {
    auth: { config: { origins: ['https://example.test'], sessionCookie: '__Host-s', allowHttpLocal: false, trustedProxyIps: [] },
      csrfProof: () => null, checkSession: () => ({ status: 'active' }) },
    adapters: { sessionResolver: { resolveSession: async () => null } },
    conversations: {
      list: () => ({ items: [{ id: 'direct-1', interactionAllowed: true }], nextCursor: null }),
      detail: (_context: unknown, id: string) => id === 'direct-1' ? { conversation: { id, interactionAllowed: true } } : denial(),
    },
    social: { listBlocks: () => ({ items: [], nextCursor: null }), ownProfile: () => ({ profile: { presencePreference: 'available' } }),
      repository: { friendship: () => true, isBlocked: () => false, active: () => true } },
    keys: { state: () => denial() },
    messaging: { bindStore: () => ({ findMessage: async () => null, recordReceipt: async () => null, storeMessage: async () => null }), rate: () => undefined },
    groupMessages: {
      bindStore: () => ({ findMessage: async () => null, recordReceipt: async () => null, storeMessage: async () => null }),
      rate: () => undefined,
      realtimeConversationIds: () => ['group-1'],
      realtimeAuthorize: (_context: unknown, id: string, device: string | null) => id === 'group-1' && device === 'device-1',
      realtimeDeviceActive: (_context: unknown, device: string) => device === 'device-1',
      isGroupConversation: (_context: unknown, id: string) => id === 'group-1',
    },
    groupKeys: { state: () => ({ currentEpoch: { keyId: 'A'.repeat(22), epoch: 1,
      membershipRevision: 1, deviceSetDigest: 'B'.repeat(43) } }), realtimeDevice: () => null },
    ...overrides,
  };
  return base as unknown as DataApplication;
}

test('realtime authority combines direct conversations with active group memberships', async () => {
  const authorizer = createDataAuthorizer(application());
  assert.deepEqual(await authorizer.listConversationIds(actor), ['direct-1', 'group-1']);
  assert.equal(await authorizer.canReceive!(actor, 'direct-1'), true);
  assert.equal(await authorizer.canReceive!(actor, 'group-1', 'device-1'), true);
  assert.deepEqual(await authorizer.currentKeyEpoch!(actor, 'group-1'), { keyId: 'A'.repeat(22), epoch: 1 });
  assert.equal(await authorizer.canReceive!(actor, 'unknown'), false);
});

test('group delivery fails closed without a verified active group device', async () => {
  const authorizer = createDataAuthorizer(application());
  // No device proof on the connection: group delivery is withheld even for an active member.
  assert.equal(await authorizer.canReceive!(actor, 'group-1'), false);
  assert.equal(await authorizer.canReceive!(actor, 'group-1', null), false);
  // A device that is not active (revoked) is refused.
  assert.equal(await authorizer.canReceive!(actor, 'group-1', 'revoked-device'), false);
  // Direct conversations are unchanged: they do not require a group device.
  assert.equal(await authorizer.canReceive!(actor, 'direct-1', null), true);
  // Revocation enforcement helper.
  assert.equal(await authorizer.groupDeviceActive!(actor, 'device-1'), true);
  assert.equal(await authorizer.groupDeviceActive!(actor, 'revoked-device'), false);
});

test('removed group membership is denied even when the conversation id is supplied', async () => {
  const authorizer = createDataAuthorizer(application({
    groupKeys: { state: () => denial() },
    groupMessages: {
      bindStore: () => ({ findMessage: async () => null, recordReceipt: async () => null, storeMessage: async () => null }),
      rate: () => undefined,
      realtimeConversationIds: () => [],
      realtimeAuthorize: () => { denial(); },
      isGroupConversation: () => false,
    },
  }));
  assert.deepEqual(await authorizer.listConversationIds(actor), ['direct-1']);
  assert.equal(await authorizer.canReceive!(actor, 'group-1'), false);
  assert.equal(await authorizer.currentKeyEpoch!(actor, 'group-1'), undefined);
});

test('a direct-only DATA application keeps direct realtime without group grants', async () => {
  const authorizer = createDataAuthorizer(application({ groupMessages: undefined, groupKeys: undefined }));
  assert.deepEqual(await authorizer.listConversationIds(actor), ['direct-1']);
  assert.equal(await authorizer.canReceive!(actor, 'group-1'), false);
  assert.equal(await authorizer.currentKeyEpoch!(actor, 'group-1'), undefined);
});
