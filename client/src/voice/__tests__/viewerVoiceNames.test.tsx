import { useEffect } from 'react';
import { act, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { ApiError, type SessionApi } from '@/api/sessionApi';
import type { AuthUser } from '@/auth/authModel';
import type { AuthService } from '@/auth/authService';
import { AuthProvider } from '@/auth/AuthProvider';
import { VoiceParticipantTile } from '@/components/voice/VoiceParticipantTile';
import type { VoiceParticipant } from '../useLiveVoiceRoom';
import { VoiceRoomsWorkspace } from '@/components/voice/VoiceRoomsWorkspace';
import { deferred } from '@/test-support/liveVoiceFixture';
import { usePersistentVoiceSession } from '../usePersistentVoiceSession';
import { useViewerVoiceNames } from '../useViewerVoiceNames';
import { applyViewerVoiceNames, loadViewerVoiceNames, notifyViewerNicknamesChanged, resolveViewerVoiceNames, VIEWER_NICKNAMES_CHANGED } from '../viewerVoiceNames';

const actor = (id: string): AuthUser => ({ id, username: 'same-username', displayName: 'Same display name', avatar: 'initials', isDemo: false });
const entry = (nickname: string | null, userId = 'bob-id', conversationId = 'dm-ab') => ({ conversationId, userId, nickname });
const page = (viewerId: string, items: unknown[] = [], nextCursor: string | null = null) => ({ viewerId, items, nextCursor });
function apiFor(id: string, request: SessionApi['request']): SessionApi {
  return { actor: actor(id), request: jest.fn(request), dispose: jest.fn() };
}

test('resolves shared self and peer labels, falling back to canonical for ambiguous conversations', () => {
  expect(resolveViewerVoiceNames('alice-id', [
    entry(' hiha '), entry('hiha', 'bob-id', 'second-dm'), entry('self', 'alice-id'),
    entry('First', 'ambiguous-id'), entry('Second', 'ambiguous-id', 'different-dm'),
    entry('x'.repeat(41), 'long-id'), entry('Bad\u202ename', 'bidi-id'), entry('Bad\ud800', 'surrogate-id'),
    entry('  ', 'blank-id'), { ...entry('valid', 'untrusted-id'), updatedBy: 'another-viewer' },
  ])).toEqual({ 'bob-id': 'hiha', 'alice-id': 'self' });
  expect(resolveViewerVoiceNames('alice-id', [
    entry('Self alias', 'alice-id'), entry(null, 'alice-id', 'other-dm'),
    entry('Bob alias'), entry(null, 'bob-id', 'other-dm'),
  ])).toEqual({});
  expect(resolveViewerVoiceNames('alice-id', [])).toEqual({});
});

test('reads all authenticated pages, including empty pages, before resolving ambiguous labels', async () => {
  const api = apiFor('alice-id', async (path) => path.includes('cursor=second')
    ? page('alice-id', [entry('Other alias'), entry('Carol alias', 'carol-id')])
    : page('alice-id', [entry('hiha')], 'second'));
  expect(await loadViewerVoiceNames(api, new AbortController().signal)).toEqual({ 'carol-id': 'Carol alias' });
  expect(api.request).toHaveBeenCalledWith('/api/conversations?contractVersion=2&voiceLabels=1&limit=50&cursor=second', expect.objectContaining({ signal: expect.any(AbortSignal) }));
  const emptyFirst = apiFor('alice-id', async (path) => path.includes('cursor=next') ? page('alice-id', [entry('hiha')]) : page('alice-id', [], 'next'));
  expect(await loadViewerVoiceNames(emptyFirst, new AbortController().signal)).toEqual({ 'bob-id': 'hiha' });
});

test.each([26, 50])('Voice labels accept both participant entries from %i conversations', async count => {
  const items = Array.from({ length: count }, (_, index) => [
    entry(null, 'alice-id', `dm-${index}`), entry(`Peer ${index}`, `peer-${index}`, `dm-${index}`),
  ]).flat();
  const api = apiFor('alice-id', async () => page('alice-id', items));
  const names = await loadViewerVoiceNames(api, new AbortController().signal);
  expect(names).toEqual(Object.fromEntries(Array.from({ length: count }, (_, index) => [`peer-${index}`, `Peer ${index}`])));
  expect(api.request).toHaveBeenCalledTimes(1);
});

test('Voice labels paginate after a full 100-entry page before choosing a shared self alias', async () => {
  const first = Array.from({ length: 50 }, (_, index) => [
    entry('Shared self alias', 'alice-id', `dm-${index}`), entry(`Peer ${index}`, `peer-${index}`, `dm-${index}`),
  ]).flat();
  const api = apiFor('alice-id', async path => path.includes('cursor=next')
    ? page('alice-id', [entry(null, 'alice-id', 'dm-50'), entry('Last peer', 'peer-50', 'dm-50')])
    : page('alice-id', first, 'next'));
  const names = await loadViewerVoiceNames(api, new AbortController().signal);
  expect(Object.keys(names)).toHaveLength(51);
  expect(names['peer-0']).toBe('Peer 0');
  expect(names['peer-50']).toBe('Last peer');
  expect(names['alice-id']).toBeUndefined();
  expect(api.request).toHaveBeenCalledWith('/api/conversations?contractVersion=2&voiceLabels=1&limit=50&cursor=next',
    expect.objectContaining({ signal: expect.any(AbortSignal) }));
});

test('Voice labels reject more than two participant entries per requested conversation', async () => {
  const items = Array.from({ length: 101 }, (_, index) => entry(`Peer ${index}`, `peer-${index}`, `dm-${index}`));
  const api = apiFor('alice-id', async () => page('alice-id', items));
  await expect(loadViewerVoiceNames(api, new AbortController().signal)).rejects.toMatchObject({ code: 'invalid_response' });
});

test.each([
  page('another-viewer', [entry('Private to someone else')]),
  { items: [{ id: 'dm-ab', nicknames: { 'bob-id': 'Shared DM value' } }], nextCursor: null },
  { ...page('alice-id'), nextCursor: 'bad cursor' },
])('rejects wrong-viewer, legacy/shared or malformed DTOs without importing private labels: %#', async (response) => {
  const api = apiFor('alice-id', async () => response);
  await expect(loadViewerVoiceNames(api, new AbortController().signal)).rejects.toMatchObject({ code: 'invalid_response' });
});

test('incomplete, cyclic and aborted lookups cannot select a nickname from a partial snapshot', async () => {
  const api = apiFor('alice-id', async (path) => {
    if (path.includes('cursor=next')) throw new ApiError('unavailable');
    return page('alice-id', [entry('Partial alias')], 'next');
  });
  await expect(loadViewerVoiceNames(api, new AbortController().signal)).rejects.toMatchObject({ code: 'unavailable' });
  const cyclic = apiFor('alice-id', async () => page('alice-id', [entry('Partial alias')], 'repeat'));
  await expect(loadViewerVoiceNames(cyclic, new AbortController().signal)).rejects.toMatchObject({ code: 'invalid_response' });
  let cursor = 0;
  const bounded = apiFor('alice-id', async () => page('alice-id', [entry('Partial alias')], `page-${++cursor}`));
  await expect(loadViewerVoiceNames(bounded, new AbortController().signal)).rejects.toMatchObject({ code: 'resource_limit' });
  expect(bounded.request).toHaveBeenCalledTimes(20);
  const controller = new AbortController();
  controller.abort();
  await expect(loadViewerVoiceNames(apiFor('alice-id', async () => page('alice-id', [entry('Old alias')])), controller.signal)).rejects.toMatchObject({ code: 'cancelled' });
});

test('nickname overlays preserve canonical profiles and avatars while applying unambiguous self and peer aliases', () => {
  const original = Object.freeze({
    'alice-id': Object.freeze({ displayName: 'Alice Profile', avatar: 'cat' as const }),
    'bob-id': Object.freeze({ displayName: 'Bob Profile', avatarUrl: '/api/users/bob-id/avatar?v=123' }),
    'carol-id': Object.freeze({ displayName: 'Carol Account' }),
  });
  const result = applyViewerVoiceNames(original, 'alice-id', { 'alice-id': 'Self alias', 'bob-id': 'hiha' });
  expect(result['bob-id']).toEqual({ displayName: 'hiha', avatarUrl: '/api/users/bob-id/avatar?v=123' });
  expect(result['alice-id']).toEqual({ displayName: 'Self alias', avatar: 'cat' });
  expect(result['carol-id']).toEqual(original['carol-id']);
  expect(original['bob-id'].displayName).toBe('Bob Profile');
  expect(applyViewerVoiceNames(original, 'alice-id', {})['bob-id']?.displayName).toBe('Bob Profile');
});

test('a shared self nickname reaches the local Voice Room participant tile without changing the account profile', () => {
  const viewer = actor('alice-id');
  const directory = applyViewerVoiceNames({ 'alice-id': { displayName: viewer.displayName } }, viewer.id, { 'alice-id': 'Room alias' });
  const local: VoiceParticipant = { id: 'local', userId: viewer.id, name: viewer.displayName, isLocal: true,
    microphoneEnabled: true, cameraEnabled: false, speaking: false, video: null };
  render(<VoiceParticipantTile person={local} user={viewer} profileDirectory={directory} />);
  expect(screen.getByText('Room alias')).toBeInTheDocument();
  expect(viewer.displayName).toBe('Same display name');
});

test('same-document nickname updates refresh only their viewer and contain no alias payload', async () => {
  let name = 'hiha';
  const api = apiFor('alice-id', async () => page('alice-id', [entry(name)]));
  const { result, unmount } = renderHook(() => useViewerVoiceNames(api, true));
  await waitFor(() => expect(result.current['bob-id']).toBe('hiha'));
  const events: unknown[] = [];
  const listener = (event: Event) => events.push((event as CustomEvent).detail);
  window.addEventListener(VIEWER_NICKNAMES_CHANGED, listener);
  try {
    const calls = (api.request as jest.Mock).mock.calls.length;
    act(() => notifyViewerNicknamesChanged('carol-id'));
    expect(api.request).toHaveBeenCalledTimes(calls);
    name = 'Updated local nickname';
    act(() => notifyViewerNicknamesChanged('alice-id'));
    await waitFor(() => expect(result.current['bob-id']).toBe(name));
    expect(events).toEqual([{ viewerId: 'carol-id' }, { viewerId: 'alice-id' }]);
  } finally {
    window.removeEventListener(VIEWER_NICKNAMES_CHANGED, listener);
    unmount();
  }
});

test('account switches clear the old map immediately and discard late responses from the previous viewer', async () => {
  const late = deferred<unknown>();
  let call = 0;
  const alice = apiFor('alice-id', async () => ++call === 1 ? page('alice-id', [entry('Alice alias')]) : late.promise);
  const carol = apiFor('carol-id', async () => page('carol-id', [entry('Carol alias')]));
  const { result, rerender, unmount } = renderHook(({ api }) => useViewerVoiceNames(api, true), { initialProps: { api: alice } });
  await waitFor(() => expect(result.current['bob-id']).toBe('Alice alias'));
  act(() => notifyViewerNicknamesChanged('alice-id'));
  rerender({ api: carol });
  expect(result.current).toEqual({});
  await waitFor(() => expect(result.current['bob-id']).toBe('Carol alias'));
  await act(async () => late.resolve(page('alice-id', [entry('Late private alias')])));
  expect(result.current['bob-id']).toBe('Carol alias');
  unmount();
});

test('unsupported deployed backends fall back without querying shared nicknames or storing local aliases', async () => {
  const api = apiFor('alice-id', async () => { throw new ApiError('validation'); });
  const storage = jest.spyOn(Storage.prototype, 'setItem');
  const { result, unmount } = renderHook(() => useViewerVoiceNames(api, true));
  await waitFor(() => expect(api.request).toHaveBeenCalledTimes(1));
  expect(result.current).toEqual({});
  expect(api.request).toHaveBeenCalledWith('/api/conversations?contractVersion=2&voiceLabels=1&limit=50', expect.anything());
  expect(storage).not.toHaveBeenCalled();
  unmount();
  storage.mockRestore();
});

test('different viewers see their own labels consistently in chat and participant previews, using verified user IDs only', async () => {
  const message = Object.freeze({ id: 'message-1', roomId: 'lounge', sequence: 1, senderId: 'bob-id', senderName: 'Bob Account', body: 'Hello', createdAt: '2026-11-29T00:00:00.000Z' });
  const presence = Object.freeze({ status: 'available' as const, rooms: { lounge: { count: 2, participants: [
    { id: 'livekit-bob', userId: 'bob-id', displayName: 'Bob Account', avatar: 'initials' as const, avatarUrl: null },
    { id: 'bob-id', displayName: 'Unverified account label', avatar: 'initials' as const, avatarUrl: null },
  ] } } });
  const makeApi = (id: string, name: string | null) => apiFor(id, async (path) => {
    if (path.startsWith('/api/conversations?')) return page(id, name ? [entry(name)] : []);
    if (path === '/api/voice/rooms') return { items: [{ id: 'lounge', name: 'Lounge', description: '', ownerId: null, ownerName: null }] };
    if (path === '/api/voice/presence') return presence;
    if (path === '/api/voice/rooms/lounge/messages?limit=50') return { roomId: 'lounge', items: [message], hasMoreOlder: false, hasMoreNewer: false, oldestCursor: '1', newestCursor: '1' };
    throw new Error(`Unexpected fixture request: ${path}`);
  });
  function View({ user }: { user: AuthUser }) {
    const session = usePersistentVoiceSession(user);
    const { setChatOpen } = session;
    useEffect(() => setChatOpen(true), [setChatOpen]);
    return <VoiceRoomsWorkspace user={user} session={session} onClose={() => {}} onLogout={async () => true} isLoggingOut={false} logoutError={null} />;
  }
  const view = (api: SessionApi) => {
    const user = actor(api.actor.id);
    const service: AuthService = {
      mode: 'api', async getCurrentUser() { return user; }, createSessionApi: () => api,
      async login() { throw new Error('unused'); }, async register() { throw new Error('unused'); }, async logout() {},
    };
    return <AuthProvider key={user.id} service={service}><View user={user} /></AuthProvider>;
  };
  const { rerender, unmount } = render(view(makeApi('alice-id', 'hiha')));
  try {
    const assertLabels = async (label: string) => {
      const chat = await screen.findByRole('complementary', { name: 'Lounge chat' });
      await within(chat).findByText(label, {}, { timeout: 1000 });
      expect(within(screen.getByRole('list', { name: 'Lounge participants' })).getByText(label)).toBeInTheDocument();
      expect(within(screen.getByRole('list', { name: 'Active participants in Lounge' })).getByText(label)).toBeInTheDocument();
      expect(screen.getAllByText('Unverified account label')).toHaveLength(2);
    };
    await assertLabels('hiha');
    rerender(view(makeApi('carol-id', 'Carol local name')));
    await assertLabels('Carol local name');
    expect(screen.queryByText('hiha')).not.toBeInTheDocument();
    rerender(view(makeApi('dave-id', null)));
    await assertLabels('Bob Account');
    expect(screen.queryByText('Carol local name')).not.toBeInTheDocument();
    expect(message.senderName).toBe('Bob Account');
    expect(presence.rooms.lounge.participants[0]?.displayName).toBe('Bob Account');
  } finally { unmount(); }
});


test('hiepdao/bondao: historical hihia is not imported; explicit private save refreshes chat, participants and owner locally', async () => {
  const viewer: AuthUser = { id: 'hiepdao-id', username: 'hiepdao', displayName: 'hiepdao', avatar: 'initials', isDemo: false };
  const peerId = 'bondao-id'; let privateSaved = false;
  const message = Object.freeze({ id: 'reported-message', roomId: 'lounge', sequence: 1, senderId: peerId, senderName: 'bondao', body: 'Reported peer message', createdAt: '2026-11-29T00:00:00.000Z' });
  const api = apiFor(viewer.id, async path => {
    if (path.startsWith('/api/conversations?')) return page(viewer.id, privateSaved ? [entry('hihia', peerId, 'reported-dm')] : []);
    if (path === '/api/voice/rooms') return { items: [{ id: 'lounge', name: 'Lounge', description: '', ownerId: peerId, ownerName: 'bondao' }] };
    if (path === '/api/voice/presence') return { status: 'available', rooms: { lounge: { count: 1, participants: [{ id: 'verified-livekit-id', userId: peerId, displayName: 'bondao', avatar: 'initials', avatarUrl: null }] } } };
    if (path === '/api/voice/rooms/lounge/messages?limit=50') return { roomId: 'lounge', items: [message], hasMoreOlder: false, hasMoreNewer: false, oldestCursor: '1', newestCursor: '1' };
    throw new Error(`Unexpected fixture request: ${path}`);
  });
  const peer: VoiceParticipant = { id: 'verified-livekit-id', userId: peerId, name: 'bondao', isLocal: false, microphoneEnabled: true, cameraEnabled: false, speaking: false, video: null };
  function View() {
    const session = usePersistentVoiceSession(viewer);
    const { setChatOpen } = session;
    useEffect(() => setChatOpen(true), [setChatOpen]);
    return <><VoiceRoomsWorkspace user={viewer} session={session} onClose={() => {}} onLogout={async () => true} isLoggingOut={false} logoutError={null} />
      <div data-testid="joined-participant"><VoiceParticipantTile person={peer} user={viewer} profileDirectory={session.profileDirectory} /></div></>;
  }
  const service: AuthService = { mode: 'api', async getCurrentUser() { return viewer; }, createSessionApi: () => api,
    async login() { throw new Error('unused'); }, async register() { throw new Error('unused'); }, async logout() {} };
  const { unmount } = render(<AuthProvider service={service}><View /></AuthProvider>);
  try {
    const chat = await screen.findByRole('complementary', { name: 'Lounge chat' });
    await within(chat).findByText('bondao');
    expect(within(screen.getByRole('list', { name: 'Lounge participants' })).getByText('bondao')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Active participants in Lounge' })).getByText('bondao')).toBeInTheDocument();
    expect(within(screen.getByTestId('joined-participant')).getByText('bondao')).toBeInTheDocument();
    expect(screen.getByText(/Owner: bondao/)).toBeInTheDocument(); expect(screen.queryByText('hihia')).not.toBeInTheDocument();
    // Fixture-only explicit private save; historical ownership is never reassigned.
    privateSaved = true;
    act(() => notifyViewerNicknamesChanged('another-viewer'));
    expect(within(chat).getByText('bondao')).toBeInTheDocument();
    act(() => notifyViewerNicknamesChanged(viewer.id));
    await within(chat).findByText('hihia');
    expect(within(screen.getByRole('list', { name: 'Lounge participants' })).getByText('hihia')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Active participants in Lounge' })).getByText('hihia')).toBeInTheDocument();
    expect(within(screen.getByTestId('joined-participant')).getByText('hihia')).toBeInTheDocument();
    expect(screen.getByText(/Owner: hihia/)).toBeInTheDocument(); expect(message.senderName).toBe('bondao');
    expect(screen.getByText('hiepdao', { selector: '.voice-workspace-user-name' })).toBeInTheDocument();
  } finally { unmount(); }
});
