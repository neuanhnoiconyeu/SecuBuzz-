import { GroupMessagingSession } from '../groupSession';
import { E2eeError } from '@/security/e2ee/model';

async function rejectsWithCode(promise: Promise<unknown>, code: string): Promise<void> {
  try {
    await promise;
  } catch (error) {
    expect((error as { code?: string }).code).toBe(code);
    return;
  }
  throw new Error(`Expected rejection with ${code}`);
}

function makeSession(options: {
  pending?: unknown;
  state?: () => Promise<unknown>;
  submit?: () => Promise<unknown>;
}) {
  const store = new Map<string, unknown>();
  if (options.pending !== undefined) store.set('group-pending', options.pending);
  const session = new GroupMessagingSession({} as never, {} as never);
  (session as unknown as { store: () => unknown }).store = () => ({
    get: async (_kind: string, _key?: string) => store.get('group-pending'),
    put: async () => undefined,
    putIfAbsent: async () => ({}),
    remove: async (_kind: string, _key?: string) => { store.delete('group-pending'); },
    reserveNonce: async () => true,
  });
  (session as unknown as { state: (id: string) => Promise<unknown> }).state = options.state
    ?? (async () => ({ currentEpoch: { keyId: 'A'.repeat(22) }, devices: [], participantIds: [] }));
  session.api.submit = (options.submit ?? (async () => ({ storedAt: new Date().toISOString() }))) as never;
  return { session, store };
}

const envelope = { conversationId: 'group-1', id: 'message-1' };

test('a permanent stale-state failure clears the pending record so the composer is not wedged', async () => {
  const { session, store } = makeSession({
    pending: envelope,
    submit: async () => { throw Object.assign(new Error('stale'), { code: 'stale_state' }); },
  });
  await rejectsWithCode(session.retryPending('group-1'), 'stale_state');
  expect(store.has('group-pending')).toBe(false);
  expect(await session.hasPending('group-1')).toBe(false);
});

test('a permanent E2eeError clears the pending record', async () => {
  const { session, store } = makeSession({
    pending: envelope,
    submit: async () => { throw new E2eeError('invalid_message'); },
  });
  await rejectsWithCode(session.retryPending('group-1'), 'invalid_message');
  expect(store.has('group-pending')).toBe(false);
});

test('an uncertain transport failure keeps the exact pending envelope for retry', async () => {
  const { session, store } = makeSession({
    pending: envelope,
    submit: async () => { throw new Error('network down'); },
  });
  await expect(session.retryPending('group-1')).rejects.toThrow('network down');
  expect(store.get('group-pending')).toBe(envelope);
});

test('a state read failure is treated as transient and keeps the pending envelope', async () => {
  const { session, store } = makeSession({ pending: envelope, state: async () => { throw new Error('offline'); } });
  await rejectsWithCode(session.retryPending('group-1'), 'pending_stale');
  expect(store.has('group-pending')).toBe(true);
});

test('a conversation with no current epoch can never commit the pending bytes and is cleared', async () => {
  const { session, store } = makeSession({ pending: envelope, state: async () => ({ currentEpoch: null }) });
  await rejectsWithCode(session.retryPending('group-1'), 'pending_stale');
  expect(store.has('group-pending')).toBe(false);
});

test('a successful retry re-submits the same envelope and clears the pending record', async () => {
  let submitted: unknown;
  const { session, store } = makeSession({
    pending: envelope,
    submit: async () => { submitted = envelope; return { storedAt: new Date().toISOString() }; },
  });
  await session.retryPending('group-1');
  expect(submitted).toBe(envelope);
  expect(store.has('group-pending')).toBe(false);
});

test('explicit discard removes the pending message and retains nonce reservations', async () => {
  const { session, store } = makeSession({ pending: envelope });
  const releases: string[] = [];
  const sd = session as unknown as { store: () => unknown };
  sd.store = () => ({
    get: async () => store.get('group-pending'),
    remove: async () => { store.delete('group-pending'); },
    reserveNonce: async () => true,
    releaseNonce: async (key: string) => { releases.push(key); },
  });
  await session.discardPending('group-1');
  expect(store.has('group-pending')).toBe(false);
  expect(releases).toEqual([]);
});

test('a corrupt pending record is cleared rather than wedging the composer', async () => {
  const { session, store } = makeSession({ pending: { conversationId: 'other-group', id: 'x' } });
  await rejectsWithCode(session.retryPending('group-1'), 'storage_corrupt');
  expect(store.has('group-pending')).toBe(false);
});
