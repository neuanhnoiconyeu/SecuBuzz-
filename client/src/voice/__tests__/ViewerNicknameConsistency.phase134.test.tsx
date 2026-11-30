import { useEffect } from 'react';
import { act, render, screen, within } from '@testing-library/react';
import { AuthProvider } from '@/auth/AuthProvider';
import type { AuthUser } from '@/auth/authModel';
import type { AuthService } from '@/auth/authService';
import type { SessionApi } from '@/api/sessionApi';
import { usePersistentVoiceSession } from '../usePersistentVoiceSession';
import { notifyViewerNicknamesChanged } from '../viewerVoiceNames';
import { VoiceRoomsWorkspace } from '@/components/voice/VoiceRoomsWorkspace';
import { VoiceParticipantTile } from '@/components/voice/VoiceParticipantTile';
import type { VoiceParticipant } from '../useLiveVoiceRoom';

function fixture(viewerName: 'hiepdao' | 'bondao', alias: string | null, store?: Map<string, Record<string, string>>) {
  const peerName = viewerName === 'hiepdao' ? 'bondao' : 'hiepdao';
  const user: AuthUser = { id: `${viewerName}-id`, username: viewerName, displayName: viewerName, avatar: 'initials', isDemo: false };
  const peer: VoiceParticipant = { id: 'verified-livekit-peer', userId: `${peerName}-id`, name: peerName, isLocal: false, microphoneEnabled: true, cameraEnabled: false, speaking: false, video: null };
  const items = ['old', 'new'].map((age, i) => ({ id: age, roomId: 'lounge', sequence: i + 1, senderId: peer.userId!, senderName: peerName, body: `${age} message body`, createdAt: `2026-11-29T00:00:0${i}.000Z` }));
  items.push({ id: 'own', roomId: 'lounge', sequence: 3, senderId: user.id, senderName: user.displayName, body: 'Own body', createdAt: '2026-11-29T00:00:03.000Z' });
  const request = jest.fn(async (path: string) => {
    if (path.startsWith('/api/conversations?')) {
      const local = store ? store.get(user.id)?.[peer.userId!] ?? null : alias;
      return { viewerId: user.id, items: local ? [{ conversationId: 'direct-fixture', userId: peer.userId, nickname: local }] : [], nextCursor: null };
    }
    if (path === '/api/voice/rooms') return { items: [{ id: 'lounge', name: 'Lounge', description: '', ownerId: peer.userId, ownerName: peer.name }] };
    if (path === '/api/voice/presence') return { status: 'available', rooms: { lounge: { count: 1, participants: [{ id: peer.id, userId: peer.userId, displayName: peer.name, avatar: 'initials', avatarUrl: null }] } } };
    if (path === '/api/voice/rooms/lounge/messages?limit=50') return { roomId: 'lounge', items, hasMoreOlder: false, hasMoreNewer: false, oldestCursor: '1', newestCursor: '3' };
    throw new Error(`Unexpected isolated request: ${path}`);
  });
  const api: SessionApi = { actor: user, request, dispose: jest.fn() };
  const service: AuthService = { mode: 'api', async getCurrentUser() { return user; }, createSessionApi: () => api,
    async login() { throw new Error('unused'); }, async register() { throw new Error('unused'); }, async logout() {} };
  function View() {
    const session = usePersistentVoiceSession(user); const { setChatOpen } = session;
    useEffect(() => setChatOpen(true), [setChatOpen]);
    return <><VoiceRoomsWorkspace user={user} session={session} onClose={() => {}} onLogout={async () => true} isLoggingOut={false} logoutError={null} />
      <div data-testid="joined"><VoiceParticipantTile person={peer} user={user} profileDirectory={session.profileDirectory} /></div>
      <div data-testid="unverified"><VoiceParticipantTile person={{ ...peer, userId: undefined }} user={user} profileDirectory={session.profileDirectory} /></div></>;
  }
  return { api, items, user, peerName, element: <AuthProvider service={service}><View /></AuthProvider> };
}

test.each([
  ['hiepdao', 'bonb', 'bonb'],
  ['bondao', null, 'hiepdao'],
] as const)('current projection for %s resolves old/new chat, member lists, joined tile and owner consistently', async (viewer, alias, label) => {
  const f = fixture(viewer, alias); const view = render(f.element);
  try {
    const chat = await screen.findByRole('complementary', { name: 'Lounge chat' });
    await within(chat).findByText('old message body');
    for (const id of ['old', 'new']) expect(chat.querySelector(`[data-message-id="${id}"] .voice-chat-author`)).toHaveTextContent(label);
    expect(chat.querySelector('[data-message-id="own"] .voice-chat-author')).toHaveTextContent(viewer);
    expect(within(screen.getByRole('list', { name: 'Lounge participants' })).getByText(label)).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Active participants in Lounge' })).getByText(label)).toBeInTheDocument();
    expect(within(screen.getByTestId('joined')).getByText(label)).toBeInTheDocument();
    expect(within(screen.getByTestId('unverified')).getByText(f.peerName)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`Owner: ${label}`))).toBeInTheDocument();
    expect(screen.getByText(viewer, { selector: '.voice-workspace-user-name' })).toBeInTheDocument();
    const calls = jest.mocked(f.api.request).mock.calls.length;
    act(() => notifyViewerNicknamesChanged('wrong-viewer')); expect(f.api.request).toHaveBeenCalledTimes(calls);
    act(() => notifyViewerNicknamesChanged(f.user.id));
    await act(async () => {});
    expect(chat.querySelector('[data-message-id="old"] .voice-chat-author')).toHaveTextContent(label);
    expect(f.items[0]!.senderName).toBe(f.peerName);
  } finally { view.unmount(); }
});

test('bondao can display an independently owned hip alias across every peer surface when that authenticated projection exists', async () => {
  const f = fixture('bondao', 'hip'); const view = render(f.element);
  try {
    const chat = await screen.findByRole('complementary', { name: 'Lounge chat' });await within(chat).findByText('old message body');
    expect(chat.querySelector('[data-message-id="old"] .voice-chat-author')).toHaveTextContent('hip');
    expect(chat.querySelector('[data-message-id="new"] .voice-chat-author')).toHaveTextContent('hip');
    expect(within(screen.getByRole('list', { name: 'Lounge participants' })).getByText('hip')).toBeInTheDocument();
    expect(within(screen.getByTestId('joined')).getByText('hip')).toBeInTheDocument();expect(screen.getByText(/Owner: hip/)).toBeInTheDocument();
    expect(chat.querySelector('[data-message-id="own"] .voice-chat-author')).toHaveTextContent('bondao');
  } finally { view.unmount(); }
});


test('two private self/peer maps survive independent edits, refresh and viewer switches across old/new labels', async () => {
  const store = new Map<string, Record<string, string>>([
    ['hiepdao-id', { 'hiepdao-id': 'hip', 'bondao-id': 'bonb' }],
    ['bondao-id', { 'hiepdao-id': 'Hiep for B', 'bondao-id': 'B self' }],
  ]);
  const assertPeer = async (label: string) => {
    const chat = await screen.findByRole('complementary', { name: 'Lounge chat' });await within(chat).findByText('old message body');
    expect(chat.querySelector('[data-message-id="old"] .voice-chat-author')).toHaveTextContent(label);
    expect(chat.querySelector('[data-message-id="new"] .voice-chat-author')).toHaveTextContent(label);
    expect(within(screen.getByRole('list', { name: 'Lounge participants' })).getByText(label)).toBeInTheDocument();
    expect(within(screen.getByTestId('joined')).getByText(label)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`Owner: ${label}`))).toBeInTheDocument();
  };
  const a = fixture('hiepdao', null, store);let view = render(a.element);await assertPeer('bonb');
  store.set('bondao-id', { 'hiepdao-id': 'Hiep for B updated', 'bondao-id': 'B changed self' });
  act(() => notifyViewerNicknamesChanged(a.user.id));await act(async () => {});await assertPeer('bonb');
  expect(store.get('hiepdao-id')).toEqual({ 'hiepdao-id': 'hip', 'bondao-id': 'bonb' });view.unmount();
  const b = fixture('bondao', null, store);view = render(b.element);await assertPeer('Hiep for B updated');
  store.set('hiepdao-id', { 'bondao-id': 'bonb updated' });act(() => notifyViewerNicknamesChanged(b.user.id));await act(async () => {});await assertPeer('Hiep for B updated');
  expect(screen.getByText('bondao', { selector: '.voice-workspace-user-name' })).toBeInTheDocument();view.unmount();
  view = render(fixture('hiepdao', null, store).element);await assertPeer('bonb updated');
  expect(screen.queryByText('Hiep for B updated')).not.toBeInTheDocument();view.unmount();
});
