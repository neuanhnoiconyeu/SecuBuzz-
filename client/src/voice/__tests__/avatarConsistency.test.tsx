import { useEffect, type ComponentProps, type ReactNode } from 'react';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { AuthProvider } from '@/auth/AuthProvider';
import type { AuthService } from '@/auth/authService';
import type { SessionApi } from '@/api/sessionApi';
import { VoiceRoomsSidebar } from '@/components/voice/VoiceRoomsSidebar';
import { VoiceRoomPanel } from '@/components/voice/VoiceRoomPanel';
import { VoiceMiniPanel } from '@/components/voice/VoiceMiniPanel';
import { VoiceParticipantAvatar } from '@/components/voice/VoiceParticipantTile';
import { TestVoiceRoom, voiceService, voiceUser } from '@/test-support/liveVoiceFixture';
import { useLiveVoiceRoom } from '../useLiveVoiceRoom';
import { usePersistentVoiceSession, type PersistentVoiceSession } from '../usePersistentVoiceSession';
import { createVoiceRealtimeBus } from '../voiceChatTypes';

jest.setTimeout(15_000);

const room = { id: 'lounge', name: 'Lounge', description: '', ownerId: null, ownerName: null };
const oldPhoto = '/api/users/bob/avatar?v=old', newPhoto = '/api/users/bob/avatar?v=new';
const person = { id: 'hashed-session', userId: 'bob', displayName: 'Same Name', avatar: 'initials' as const, avatarUrl: oldPhoto };

test('sidebar and selected-room previews resolve updated photos and removals by verified user ID', () => {
  const service = voiceService([]);
  type Directory = ComponentProps<typeof VoiceRoomsSidebar>['profileDirectory'];
  function View({ directory }: { directory: Directory }) {
    const live = useLiveVoiceRoom(service, voiceUser);
    const presence = { status: 'available' as const, rooms: { lounge: { count: 2, participants: [person, { ...person, id: 'bob', userId: undefined }] } } };
    return <>
      <VoiceRoomsSidebar rooms={[room]} selectedRoomId="lounge" joinedRoomId={null} live={live} presence={presence} profileDirectory={directory} onSelect={() => {}} onLeave={() => {}} />
      <VoiceRoomPanel room={room} controller={live} user={voiceUser} presence={presence} profileDirectory={directory} onBack={() => {}} />
    </>;
  }
  const { container, rerender } = render(<View directory={{ bob: { avatarUrl: newPhoto } }} />);
  expect(container.querySelectorAll(`img[src="${newPhoto}"]`)).toHaveLength(2);
  expect(container.querySelectorAll(`img[src="${oldPhoto}"]`)).toHaveLength(2); // No user ID: no account inference from name or SDK identity.
  rerender(<View directory={{ bob: { avatarUrl: null } }} />);
  expect(container.querySelectorAll('img')).toHaveLength(2);
});

test('historical messages with no avatar field do not erase valid SDK photos; profile events replace or remove photos', async () => {
  const bus = createVoiceRealtimeBus();
  let presence: unknown = { status: 'unavailable', rooms: {} };
  const message = { id: 'legacy', roomId: 'lounge', sequence: 1, senderId: 'bob', senderName: 'Same Name', body: 'hello', createdAt: '2024-11-29T12:00:00Z' };
  const api: SessionApi = { actor: voiceUser, dispose() {}, request: jest.fn(async path => {
    if (path === '/api/voice/rooms') return { items: [room] };
    if (path === '/api/voice/presence') return presence;
    if (path.startsWith('/api/conversations?')) return { viewerId: voiceUser.id, items: [], nextCursor: null };
    if (path.includes('/messages?')) return { roomId: 'lounge', items: [message], hasMoreOlder: false, hasMoreNewer: false, oldestCursor: '1', newestCursor: '1' };
    throw new Error('Unexpected fixture path');
  }) };
  const service: AuthService = { mode: 'api', getCurrentUser: async () => voiceUser, createSessionApi: () => api,
    async login() { throw new Error('unused'); }, async register() { throw new Error('unused'); }, async logout() {} };
  const wrapper = ({ children }: { children: ReactNode }) => <AuthProvider service={service}>{children}</AuthProvider>;
  const { result } = renderHook(() => {
    const session = usePersistentVoiceSession(voiceUser, { realtimeBus: bus });
    const { setChatOpen } = session;
    useEffect(() => setChatOpen(true), [setChatOpen]);
    return session;
  }, { wrapper });
  await waitFor(() => expect(result.current.profileDirectory.bob).toBeDefined());
  expect(result.current.profileDirectory.bob?.avatarUrl).toBeUndefined();
  act(() => bus.emit({ type: 'profile-updated', userId: 'bob', displayName: 'Same Name', avatar: 'cat', avatarUrl: newPhoto }));
  expect(result.current.profileDirectory.bob?.avatarUrl).toBe(newPhoto);
  act(() => bus.emit({ type: 'profile-updated', userId: 'bob', displayName: 'Same Name', avatar: 'cat', avatarUrl: null }));
  expect(result.current.profileDirectory.bob?.avatarUrl).toBeNull();
  // A missed profile event during disconnect is recovered from the next authoritative snapshot.
  presence = { status: 'available', rooms: { lounge: { count: 1, participants: [{ ...person, avatarUrl: newPhoto }] } } };
  act(() => bus.emit({ type: 'reconnected' }));
  await waitFor(() => expect(result.current.profileDirectory.bob?.avatarUrl).toBe(newPhoto));
});

test('connected participant and mini panel photos update without reconnecting LiveKit', async () => {
  const sdk = new TestVoiceRoom(), service = voiceService([sdk]);
  function View({ photo }: { photo: string | null }) {
    const user = { ...voiceUser, avatarUrl: photo };
    const live = useLiveVoiceRoom(service, user);
    const session = { voice: live, catalog: { rooms: [room] } } as unknown as PersistentVoiceSession;
    const remote = { id: 'hash', userId: 'bob', name: 'Same Name', avatarUrl: oldPhoto, isLocal: false,
      microphoneEnabled: false, cameraEnabled: false, speaking: false, video: null };
    return <>
      <button onClick={() => void live.join('lounge')}>Connect fixture</button>
      <VoiceParticipantAvatar person={remote} user={user} profileDirectory={{ bob: { avatarUrl: photo } }} />
      <VoiceMiniPanel session={session} user={user} onReturnToRoom={() => {}} />
    </>;
  }
  const { container, rerender } = render(<View photo={newPhoto} />);
  fireEvent.click(screen.getByRole('button', { name: 'Connect fixture' }));
  await screen.findByRole('complementary', { name: 'Active voice room Lounge' });
  expect(container.querySelectorAll(`img[src="${newPhoto}"]`)).toHaveLength(2);
  rerender(<View photo={null} />);
  expect(container.querySelectorAll('img')).toHaveLength(0);
  expect(sdk.connect).toHaveBeenCalledTimes(1);
});
