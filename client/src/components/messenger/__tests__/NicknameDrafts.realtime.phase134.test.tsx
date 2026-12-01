import { webcrypto } from 'node:crypto';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SecureConversationPanel } from '../SecureConversationPanel';
import { SecureMessagingSession } from '@/security/e2ee/session';
import { generateDevice } from '@/security/e2ee/devices';
import { SecureRealtimeWorkspace } from '@/realtime/SecureRealtimeWorkspace';
import { FakeSocket, flush, proof } from '@/realtime/testing/authenticatedFixtures';
import type { DirectConversation } from '@/security/e2ee/model';

jest.mock('@/components/calls/DirectCallsRuntime', () => ({ useDirectCalls: jest.fn(() => null) }));
jest.setTimeout(20000);
beforeAll(() => Object.defineProperty(globalThis, 'crypto', { configurable: true, value: webcrypto }));
afterEach(() => { cleanup();jest.restoreAllMocks(); });

async function fixture() {
  let conversation: DirectConversation = { id: 'nickname-dm', type: 'direct', interactionAllowed: true, themeId: 'default', nicknames: {}, createdAt: '2026-11-30T00:00:00.000Z', updatedAt: '2026-11-30T00:00:00.000Z', participants: [
    { id: 'hiepdao-id', username: 'hiepdao', displayName: 'hiepdao', avatar: 'initials' },
    { id: 'bondao-id', username: 'bondao', displayName: 'bondao', avatar: 'initials' },
  ] };
  const session = new SecureMessagingSession({ actor: { id: 'hiepdao-id', username: 'hiepdao' }, request: jest.fn().mockResolvedValue({ conversationId: conversation.id, version: 0, items: [] }), realtimeAuth: jest.fn().mockResolvedValue(proof), dispose() {} });
  const device = await generateDevice('hiepdao-id');jest.spyOn(session, 'initialize').mockResolvedValue(device);
  const conversations = jest.spyOn(session.api, 'conversations').mockImplementation(async () => ({ items: [{ ...conversation, nicknames: { ...conversation.nicknames } }], nextCursor: null }));
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  jest.spyOn(session, 'prepare').mockImplementation(async () => ({ conversation, key, keyId: 'epoch', safetyNumber: '1234' }));
  jest.spyOn(session, 'history').mockResolvedValue({ items: [], nextCursor: null });jest.spyOn(session, 'pending').mockResolvedValue(null);jest.spyOn(session, 'isCachedMessageCurrent').mockResolvedValue(true);jest.spyOn(session, 'revalidate').mockResolvedValue(undefined);
  const save = jest.spyOn(session.api, 'updatePreferences').mockImplementation(async (_id, patch) => {
    const names = { ...conversation.nicknames };for (const [id, value] of Object.entries(patch.nicknames ?? {})) { if (value === null) delete names[id];else names[id] = value; }
    conversation = { ...conversation, nicknames: names };return conversation;
  });
  const sockets: FakeSocket[] = [];const live = new SecureRealtimeWorkspace(session, 'http://localhost:4177', (_url, options) => { const socket = new FakeSocket(options);sockets.push(socket);return socket; });
  jest.spyOn(live.pins, 'refresh').mockResolvedValue(undefined);jest.spyOn(live.reactions, 'refresh').mockResolvedValue(undefined);
  await live.refresh();live.transport.start();await flush();
  return { session, live, sockets, save, conversations, changeServer: (names: Record<string, string>) => { conversation = { ...conversation, nicknames: names, updatedAt: '2026-11-30T00:00:03.000Z' }; } };
}
const self = () => screen.getByRole('textbox', { name: /hiepdao.*@hiepdao/ });
const peer = () => screen.getByRole('textbox', { name: /bondao.*@bondao/ });

test('real Socket.IO presence/typing/update handlers and conversation refetch leave unsaved self/peer inputs mounted and unchanged', async () => {
  const f = await fixture();const view = render(<SecureConversationPanel session={f.session} live={f.live} selectedId="nickname-dm" onSelect={jest.fn()} displayName="hiepdao" />);
  try {
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Message to bondao' })).toBeEnabled());fireEvent.click(screen.getByRole('button', { name: 'Conversation settings' }));
    const node = self();fireEvent.change(node, { target: { value: 'hihihi' } });fireEvent.change(peer(), { target: { value: 'bonb draft' } });
    await act(async () => {
      const socket = f.sockets.at(-1)!;
      socket.fire('presence:update', { userId: 'bondao-id', status: 'online', timestamp: '2026-11-30T00:00:01.000Z' });
      socket.fire('typing:update', { conversationId: 'nickname-dm', userId: 'bondao-id', displayName: 'bondao', isTyping: true, timestamp: '2026-11-30T00:00:01.000Z' });await flush();
    });
    expect(f.live.getSnapshot().presence['bondao-id']?.status).toBe('online');expect(self()).toBe(node);expect(self()).toHaveValue('hihihi');expect(peer()).toHaveValue('bonb draft');
    const before = f.conversations.mock.calls.length;f.changeServer({ 'hiepdao-id': 'stale self', 'bondao-id': 'stale peer' });
    await act(async () => { f.sockets.at(-1)!.fire('conversation:updated', { conversationId: 'nickname-dm', updatedAt: '2026-11-30T00:00:02.000Z' });await flush(); });
    await waitFor(() => expect(f.conversations.mock.calls.length).toBeGreaterThan(before));expect(self()).toBe(node);expect(self()).toHaveValue('hihihi');expect(peer()).toHaveValue('bonb draft');expect(f.save).not.toHaveBeenCalled();
    await act(async () => { await f.live.refresh(); });expect(self()).toHaveValue('hihihi');expect(peer()).toHaveValue('bonb draft');
  } finally { view.unmount();f.live.dispose();f.session.dispose(); }
});

test('actual preference API failure retains both drafts; retry updates canonical v20-shaped conversation without resetting the form', async () => {
  const f = await fixture();const view = render(<SecureConversationPanel session={f.session} live={f.live} selectedId="nickname-dm" onSelect={jest.fn()} displayName="hiepdao" />);
  try {
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Message to bondao' })).toBeEnabled());fireEvent.click(screen.getByRole('button', { name: 'Conversation settings' }));fireEvent.change(self(), { target: { value: 'hihihi' } });fireEvent.change(peer(), { target: { value: 'bonb' } });
    f.save.mockRejectedValueOnce(new Error('Synthetic nickname save failure'));
    await act(async () => { fireEvent.submit(screen.getByRole('form', { name: 'Conversation nicknames' })); });
    expect(screen.getByText('Could not save conversation settings. Try again.')).toBeInTheDocument();expect(self()).toHaveValue('hihihi');expect(peer()).toHaveValue('bonb');
    await act(async () => { fireEvent.submit(screen.getByRole('form', { name: 'Conversation nicknames' })); });
    expect(f.save).toHaveBeenLastCalledWith('nickname-dm', { nicknames: { 'hiepdao-id': 'hihihi', 'bondao-id': 'bonb' }, operationId: expect.any(String) });
    expect(f.save.mock.calls[0]?.[1].operationId).toBe(f.save.mock.calls[1]?.[1].operationId);
    expect(self()).toHaveValue('hihihi');expect(peer()).toHaveValue('bonb');expect(screen.getByRole('heading', { name: 'Chat with bonb' })).toBeInTheDocument();
  } finally { view.unmount();f.live.dispose();f.session.dispose(); }
});

test('a remote shared change updates clean fields while preserving a dirty nickname draft', async () => {
  const f = await fixture();const view = render(<SecureConversationPanel session={f.session} live={f.live} selectedId="nickname-dm" onSelect={jest.fn()} displayName="hiepdao" />);
  try {
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Message to bondao' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Conversation settings' }));
    fireEvent.change(peer(), { target: { value: 'unsaved peer' } });
    f.changeServer({ 'hiepdao-id': 'shared self', 'bondao-id': 'remote peer' });
    await act(async () => { f.sockets.at(-1)!.fire('conversation:updated', { conversationId: 'nickname-dm', updatedAt: '2026-11-30T00:00:03.000Z' });await flush(); });
    await waitFor(() => expect(self()).toHaveValue('shared self'));
    expect(peer()).toHaveValue('unsaved peer');
    expect(screen.getByRole('heading', { name: 'Chat with remote peer' })).toBeInTheDocument();
  } finally { view.unmount();f.live.dispose();f.session.dispose(); }
});
