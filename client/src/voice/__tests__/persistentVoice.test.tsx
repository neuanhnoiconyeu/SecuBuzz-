import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AuthProvider, useAuth } from '@/auth/AuthProvider';
import { AuthenticatedWorkspace } from '@/auth/AuthenticatedWorkspace';
import type { AuthService } from '@/auth/authService';
import * as connections from '../livekitConnection';
import { TestVoiceRoom, voiceService, voiceUser } from '@/test-support/liveVoiceFixture';

jest.setTimeout(20000);
jest.mock('../livekitConnection', () => ({
  ...jest.requireActual('../livekitConnection'),
  createSessionLiveKitConnection: jest.fn(),
}));

const actual = jest.requireActual<typeof connections>('../livekitConnection');
const originalAudioContext = Object.getOwnPropertyDescriptor(window, 'AudioContext');

interface MockAudioGraph {
  context: {
    state: AudioContextState;
    destination: object;
    resume: jest.Mock<Promise<void>, []>;
    close: jest.Mock<Promise<void>, []>;
    createMediaStreamSource: jest.Mock;
    createGain: jest.Mock;
  };
  gains: Array<{ gain: { value: number }; connect: jest.Mock; disconnect: jest.Mock }>;
  constructorMock: jest.Mock;
}

function installMockAudioContext(): MockAudioGraph {
  const gains: MockAudioGraph['gains'] = [];
  const context: MockAudioGraph['context'] = {
    state: 'running',
    destination: {},
    resume: jest.fn(async () => { context.state = 'running'; }),
    close: jest.fn(async () => { context.state = 'closed'; }),
    createMediaStreamSource: jest.fn(() => ({ connect: jest.fn(), disconnect: jest.fn() })),
    createGain: jest.fn(() => {
      const node = { gain: { value: 1 }, connect: jest.fn(), disconnect: jest.fn() };
      gains.push(node);
      return node;
    }),
  };
  const constructorMock = jest.fn(() => context);
  Object.defineProperty(window, 'AudioContext', {
    configurable: true,
    writable: true,
    value: constructorMock,
  });
  return { context, gains, constructorMock };
}

function createAccountService(): AuthService & { triggerInvalidation(): void } {
  let signedIn = true;
  const listeners = new Set<() => void>();
  return {
    mode: 'api',
    async login() { throw new Error('unused'); },
    async register() { throw new Error('unused'); },
    async logout() { signedIn = false; },
    async getCurrentUser() { return signedIn ? voiceUser : null; },
    subscribeToInvalidation(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    triggerInvalidation() {
      signedIn = false;
      listeners.forEach((listener) => listener());
    },
  };
}

beforeEach(() => {
  jest.replaceProperty(process, 'env', { ...process.env, NEXT_PUBLIC_VOICE_ROOMS_ENABLED: 'true' });
  (connections.createSessionLiveKitConnection as jest.Mock)
    .mockReset()
    .mockImplementation(actual.createSessionLiveKitConnection);
  jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  window.location.hash = '';
});

afterEach(() => {
  jest.restoreAllMocks();
  window.location.hash = '';
  if (originalAudioContext) Object.defineProperty(window, 'AudioContext', originalAudioContext);
  else Reflect.deleteProperty(window, 'AudioContext');
});

test('persists Voice Room connection, screen share watch state, and GainNode audio across Messenger tabs without duplicate audio or connections', async () => {
  const audioGraph = installMockAudioContext();
  const room = new TestVoiceRoom();
  (connections.createSessionLiveKitConnection as jest.Mock).mockImplementation(() => voiceService([room]));

  const { unmount } = render(
    <AuthProvider service={createAccountService()}>
      <AuthenticatedWorkspace />
    </AuthProvider>,
  );

  // No mini panel before joining
  await screen.findByRole('button', { name: 'Open Voice Rooms' });
  expect(screen.queryByRole('complementary', { name: /Active voice room/i })).not.toBeInTheDocument();

  // Open Voice Rooms, join Lounge, watch Alice's screen, and boost Alice volume to 150%
  fireEvent.click(screen.getByRole('button', { name: 'Open Voice Rooms' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Join room' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Join room' }));
  await screen.findByRole('button', { name: 'Mute microphone' });
  expect(room.connect).toHaveBeenCalledTimes(1);

  let alice!: ReturnType<TestVoiceRoom['addParticipant']>;
  let screenPub!: ReturnType<TestVoiceRoom['addScreenShare']>;
  act(() => {
    alice = room.addParticipant('alice-id', 'Alice');
    screenPub = room.addScreenShare(alice.person, { autoSubscribe: false });
  });

  // Watch Alice's screen explicitly
  fireEvent.click(screen.getByRole('button', { name: "Watch Alice's screen" }));
  await screen.findByRole('button', { name: 'Stop watching stream' });
  expect(screenPub.setSubscribed).toHaveBeenCalledWith(true);

  // Adjust Alice volume to 150% via per-user audio menu
  fireEvent.click(screen.getAllByRole('button', { name: 'Audio options for Alice' })[0]!);
  const menu = screen.getByRole('dialog', { name: 'Audio options for Alice' });
  fireEvent.change(within(menu).getByRole('slider', { name: 'User volume for Alice' }), { target: { value: '150' } });
  expect(audioGraph.constructorMock).toHaveBeenCalledTimes(1);
  expect(audioGraph.context.createGain).toHaveBeenCalledTimes(1);
  expect(audioGraph.gains[0]!.gain.value).toBe(1.5);

  const audioElementsBefore = document.querySelectorAll('audio').length;
  expect(audioElementsBefore).toBe(1);

  // Navigate back to Messenger
  fireEvent.click(screen.getByRole('button', { name: 'Back to account' }));
  await screen.findByRole('button', { name: 'Open Voice Rooms' });

  // Active LiveKit room and audio pipeline stay alive with zero duplication
  expect(room.disconnect).not.toHaveBeenCalled();
  expect(alice.publication.track.detach).not.toHaveBeenCalled();
  expect(screenPub.setSubscribed).not.toHaveBeenCalledWith(false);
  expect(document.querySelectorAll('audio')).toHaveLength(1);
  expect(audioGraph.constructorMock).toHaveBeenCalledTimes(1);
  expect(audioGraph.context.createGain).toHaveBeenCalledTimes(1);
  expect(audioGraph.gains[0]!.gain.value).toBe(1.5);

  // Mini panel appears in Messenger
  const miniPanel = screen.getByRole('complementary', { name: 'Active voice room Lounge' });
  expect(within(miniPanel).getByText('Lounge')).toBeInTheDocument();
  expect(within(miniPanel).getByText(/Connected · 2 people/)).toBeInTheDocument();

  // Navigate across Messenger sections while staying connected
  fireEvent.click(screen.getByRole('button', { name: 'Friends' }));
  expect(screen.getByRole('complementary', { name: 'Active voice room Lounge' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'AI Hub' }));
  expect(screen.getByRole('complementary', { name: 'Active voice room Lounge' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Security' }));
  expect(screen.getByRole('complementary', { name: 'Active voice room Lounge' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Chats' }));

  // Toggle mic directly from mini panel
  fireEvent.click(within(miniPanel).getByRole('button', { name: 'Mute microphone' }));
  await within(miniPanel).findByRole('button', { name: 'Unmute microphone' });
  fireEvent.click(within(miniPanel).getByRole('button', { name: 'Unmute microphone' }));
  await within(miniPanel).findByRole('button', { name: 'Mute microphone' });

  // Return to Voice Room -> mini panel hides, same room/screen watch/volume intact, no second connect
  fireEvent.click(within(miniPanel).getByRole('button', { name: 'Return to Voice Room' }));
  await screen.findByRole('button', { name: 'Leave room' });
  expect(screen.queryByRole('complementary', { name: 'Active voice room Lounge' })).not.toBeInTheDocument();
  expect(room.connect).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Stop watching stream' })).toBeInTheDocument();
  expect(audioGraph.constructorMock).toHaveBeenCalledTimes(1);
  expect(audioGraph.context.createGain).toHaveBeenCalledTimes(1);
  expect(audioGraph.gains[0]!.gain.value).toBe(1.5);

  fireEvent.click(screen.getAllByRole('button', { name: 'Audio options for Alice' })[0]!);
  const reopenedMenu = screen.getByRole('dialog', { name: 'Audio options for Alice' });
  expect(within(reopenedMenu).getByRole('slider', { name: 'User volume for Alice' })).toHaveValue('150');

  unmount();
});

test('supports local screen-share indicator, Return to Voice Room over room preview, room switching, and leaving from mini panel', async () => {
  const firstRoom = new TestVoiceRoom();
  const secondRoom = new TestVoiceRoom();
  const service = voiceService([firstRoom, secondRoom]);
  (connections.createSessionLiveKitConnection as jest.Mock).mockReturnValue(service);

  const { unmount } = render(
    <AuthProvider service={createAccountService()}>
      <AuthenticatedWorkspace />
    </AuthProvider>,
  );

  fireEvent.click(await screen.findByRole('button', { name: 'Open Voice Rooms' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Join room' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Join room' }));
  await screen.findByRole('button', { name: 'Mute microphone' });

  // Start local screen share, preview Study Room without joining, then return to Messenger
  fireEvent.click(screen.getByRole('button', { name: 'Share screen' }));
  await screen.findByRole('button', { name: 'Stop sharing screen' });
  fireEvent.click(screen.getByRole('button', { name: /Study Room, participant count/i }));
  expect(screen.getByRole('button', { name: 'Switch to this room' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Back to account' }));
  const miniPanel = await screen.findByRole('complementary', { name: 'Active voice room Lounge' });
  expect(within(miniPanel).getByText('Sharing')).toBeInTheDocument();

  // Clicking Return to Voice Room focuses the joined room (Lounge), not the Study Room preview
  fireEvent.click(within(miniPanel).getByRole('button', { name: 'Return to Voice Room' }));
  await screen.findByRole('heading', { name: 'Lounge' });
  expect(screen.getByRole('button', { name: 'Stop sharing screen' })).toBeInTheDocument();

  // Intentionally switch to Gaming Room, navigate to Messenger, then leave from mini panel
  fireEvent.click(screen.getByRole('button', { name: /Gaming Room, participant count/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Switch to this room' }));
  await waitFor(() => expect(secondRoom.connect).toHaveBeenCalledTimes(1));
  expect(firstRoom.disconnect).toHaveBeenCalledWith(true);

  fireEvent.click(screen.getByRole('button', { name: 'Back to account' }));
  const gamingMiniPanel = await screen.findByRole('complementary', { name: 'Active voice room Gaming Room' });
  fireEvent.click(within(gamingMiniPanel).getByRole('button', { name: 'Leave room' }));

  await waitFor(() => {
    expect(secondRoom.disconnect).toHaveBeenCalledWith(true);
    expect(screen.queryByRole('complementary', { name: /Active voice room/i })).not.toBeInTheDocument();
  });
  expect(secondRoom.listenerCount('participantConnected')).toBe(0);

  unmount();
});

test('Sign Out and auth invalidation cleanly tear down an active persistent Voice Room from Messenger view', async () => {
  const audioGraph1 = installMockAudioContext();
  const room1 = new TestVoiceRoom();
  const service1 = voiceService([room1]);
  (connections.createSessionLiveKitConnection as jest.Mock).mockReturnValue(service1);
  const authService1 = createAccountService();

  const view1 = render(
    <AuthProvider service={authService1}>
      <AuthenticatedWorkspace />
    </AuthProvider>,
  );

  fireEvent.click(await screen.findByRole('button', { name: 'Open Voice Rooms' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Join room' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Join room' }));
  await screen.findByRole('button', { name: 'Mute microphone' });
  const mic1 = room1.localParticipant.trackPublications.get('audio')!.track;
  let alice1!: ReturnType<TestVoiceRoom['addParticipant']>;
  act(() => { alice1 = room1.addParticipant('alice-1', 'Alice'); });
  fireEvent.click(screen.getAllByRole('button', { name: 'Audio options for Alice' })[0]!);
  fireEvent.change(screen.getByRole('slider', { name: 'User volume for Alice' }), { target: { value: '125' } });
  expect(audioGraph1.constructorMock).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('button', { name: 'Back to account' }));
  await screen.findByRole('complementary', { name: 'Active voice room Lounge' });

  // Sign out while Voice Mini Panel is active in Messenger
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  await waitFor(() => expect(room1.disconnect).toHaveBeenCalledWith(true));
  expect(mic1.stop).toHaveBeenCalled();
  expect(alice1.publication.track.detach).toHaveBeenCalled();
  expect(room1.listenerCount('participantConnected')).toBe(0);
  expect(audioGraph1.context.close).toHaveBeenCalled();
  expect(screen.queryByRole('complementary', { name: /Active voice room/i })).not.toBeInTheDocument();
  view1.unmount();

  // Also verify external session invalidation tears down persistent Voice Room
  const audioGraph2 = installMockAudioContext();
  const room2 = new TestVoiceRoom();
  const service2 = voiceService([room2]);
  (connections.createSessionLiveKitConnection as jest.Mock).mockReturnValue(service2);
  const authService2 = createAccountService();

  const view2 = render(
    <AuthProvider service={authService2}>
      <AuthenticatedWorkspace />
    </AuthProvider>,
  );

  fireEvent.click(await screen.findByRole('button', { name: 'Open Voice Rooms' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Join room' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Join room' }));
  await screen.findByRole('button', { name: 'Mute microphone' });
  const mic2 = room2.localParticipant.trackPublications.get('audio')!.track;
  act(() => { room2.addParticipant('alice-2', 'Alice'); });
  fireEvent.click(screen.getAllByRole('button', { name: 'Audio options for Alice' })[0]!);
  fireEvent.change(screen.getByRole('slider', { name: 'User volume for Alice' }), { target: { value: '140' } });

  fireEvent.click(screen.getByRole('button', { name: 'Back to account' }));
  await screen.findByRole('complementary', { name: 'Active voice room Lounge' });

  act(() => { authService2.triggerInvalidation(); });
  await waitFor(() => expect(room2.disconnect).toHaveBeenCalledWith(true));
  expect(mic2.stop).toHaveBeenCalled();
  expect(room2.listenerCount('participantConnected')).toBe(0);
  expect(audioGraph2.context.close).toHaveBeenCalled();
  view2.unmount();
});

test('live avatar and profile updates propagate across Profile, MiniPanel, VoiceRoom participant tiles, and Room Chat without reconnecting LiveKit', async () => {
  const { createVoiceRealtimeBus } = await import('../voiceChatTypes');
  const { VoiceRoomsWorkspace } = await import('@/components/voice/VoiceRoomsWorkspace');
  const { VoiceMiniPanel } = await import('@/components/voice/VoiceMiniPanel');
  const { usePersistentVoiceSession } = await import('../usePersistentVoiceSession');
  const { renderHook } = await import('@testing-library/react');

  const audioGraph = installMockAudioContext();
  const room = new TestVoiceRoom();
  (connections.createSessionLiveKitConnection as jest.Mock).mockImplementation(() => voiceService([room]));

  const bus = createVoiceRealtimeBus();
  let currentProfile = {
    ...voiceUser,
    statusMessage: '',
    presencePreference: 'away' as const,
  };
  const roomMessages: Array<Record<string, unknown>> = [];

  const mockSessionApi: import('@/api/sessionApi').SessionApi = {
    actor: { id: voiceUser.id, username: voiceUser.username },
    async request(path, options) {
      if (path === '/api/voice/rooms') {
        return { items: [{ id: 'lounge', name: 'Lounge', description: 'Shared', ownerId: null, ownerName: null }] };
      }
      if (path.startsWith('/api/voice/rooms/lounge/messages') && (options?.method ?? 'GET') === 'GET') {
        return { roomId: 'lounge', items: roomMessages, hasMoreOlder: false, hasMoreNewer: false, oldestCursor: null, newestCursor: null };
      }
      if (path === '/api/voice/rooms/lounge/messages' && options?.method === 'POST') {
        const msg = {
          id: 'msg-avatar-1',
          roomId: 'lounge',
          sequence: 1,
          senderId: voiceUser.id,
          senderName: currentProfile.displayName,
          senderAvatar: currentProfile.avatar,
          ...(currentProfile.avatarUrl ? { senderAvatarUrl: currentProfile.avatarUrl } : {}),
          body: (options.body as { body: string }).body,
          createdAt: new Date().toISOString(),
          editedAt: null,
          deleted: false,
          deletedAt: null,
        };
        roomMessages.push(msg);
        return { outcome: 'created', roomId: 'lounge', message: msg };
      }
      return {};
    },
    dispose() {},
  };

  const authService: AuthService = {
    mode: 'api',
    async login() { throw new Error('unused'); },
    async register() { throw new Error('unused'); },
    async logout() {},
    async getCurrentUser() { return voiceUser; },
    createSessionApi: () => mockSessionApi,
  };

  function InnerHarness({ userState }: { userState: typeof voiceUser }) {
    const session = usePersistentVoiceSession(userState, { workspaceOpen: true, realtimeBus: bus });
    return (
      <div>
        <VoiceRoomsWorkspace user={userState} onClose={() => {}} onLogout={async () => true} isLoggingOut={false} logoutError={null} session={session} />
        <VoiceMiniPanel session={session} user={userState} onReturnToRoom={() => {}} />
      </div>
    );
  }

  function Harness({ userState }: { userState: typeof voiceUser }) {
    const auth = useAuth();
    if (!auth.user) return null;
    return <InnerHarness userState={userState} />;
  }

  let latestUser = { ...voiceUser };
  const view = render(
    <AuthProvider service={authService}>
      <Harness userState={latestUser} />
    </AuthProvider>,
  );

  // Join Lounge and add Alice with initial avatar metadata + GainNode audio
  await waitFor(() => expect(screen.getByRole('button', { name: 'Open room chat' })).toBeEnabled());
  await waitFor(() => expect(screen.getByRole('button', { name: 'Join room' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Join room' }));
  await waitFor(() => expect(screen.getAllByRole('button', { name: 'Mute microphone' }).length).toBeGreaterThan(0));

  let alice!: ReturnType<TestVoiceRoom['addParticipant']>;
  act(() => {
    alice = room.addParticipant('alice-lk-id', 'Alice');
    (alice.person as unknown as { metadata?: string }).metadata = JSON.stringify({
      userId: 'alice-user-1',
      avatar: 'star',
      avatarUrl: '/api/users/alice-user-1/avatar?v=alice1',
    });
    room.emit('participantMetadataChanged', (alice.person as unknown as { metadata?: string }).metadata, alice.person);
  });

  // Check remote participant tile renders initial Alice avatarUrl
  const stage = document.querySelector('.voice-stage') as HTMLElement;
  const tileBefore = await waitFor(() => {
    const el = stage.querySelector('[data-participant-id="alice-lk-id"]');
    if (!el) throw new Error('Alice participant tile not rendered');
    return el as HTMLElement;
  });
  expect(within(tileBefore).getByRole('img', { name: 'Alice' }).querySelector('img')?.getAttribute('src')).toContain('/api/users/alice-user-1/avatar?v=alice1');

  // Seed own room message and open Room Chat
  fireEvent.click(screen.getByRole('button', { name: 'Open room chat' }));
  const chatPanel = await screen.findByRole('complementary', { name: 'Lounge chat' });
  const input = within(chatPanel).getByRole('textbox', { name: 'Message Lounge' });
  fireEvent.change(input, { target: { value: 'Checking avatar live' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  await within(chatPanel).findByText('Checking avatar live');

  // Local user updates avatar URL -> rerender synced user without disconnecting LiveKit or closing AudioContext
  latestUser = { ...latestUser, displayName: 'Updated Self', avatarUrl: '/api/users/real-user/avatar?v=self99' };
  currentProfile = { ...currentProfile, displayName: 'Updated Self', avatarUrl: '/api/users/real-user/avatar?v=self99' };
  view.rerender(
    <AuthProvider service={authService}>
      <Harness userState={latestUser} />
    </AuthProvider>,
  );

  // Also emit live realtime profile-updated events for self & Alice + LiveKit metadata change
  act(() => {
    (alice.person as unknown as { metadata?: string }).metadata = JSON.stringify({
      userId: 'alice-user-1',
      avatar: 'star',
      avatarUrl: '/api/users/alice-user-1/avatar?v=alice2',
    });
    room.emit('participantMetadataChanged', (alice.person as unknown as { metadata?: string }).metadata, alice.person);
    bus.emit({
      type: 'profile-updated',
      userId: voiceUser.id,
      displayName: 'Updated Self',
      avatar: voiceUser.avatar,
      avatarUrl: '/api/users/real-user/avatar?v=self99',
    });
  });

  // Verify local tile, Alice tile, MiniPanel, and Room Chat message updated seamlessly without duplicate room.connect or AudioContext reset
  const localTile = stage.querySelector('[aria-label="Updated Self"]') as HTMLElement;
  expect(localTile).not.toBeNull();
  expect(within(localTile).getByRole('img', { name: 'Updated Self' }).querySelector('img')?.getAttribute('src')).toContain('/api/users/real-user/avatar?v=self99');
  const tileAfter = stage.querySelector('[data-participant-id="alice-lk-id"]') as HTMLElement;
  expect(within(tileAfter).getByRole('img', { name: 'Alice' }).querySelector('img')?.getAttribute('src')).toContain('/api/users/alice-user-1/avatar?v=alice2');
  const chatAvatar = within(chatPanel).getByRole('img', { name: 'Updated Self' });
  expect(chatAvatar.querySelector('img')?.getAttribute('src')).toContain('/api/users/real-user/avatar?v=self99');
  const miniPanel = screen.getByRole('complementary', { name: 'Active voice room Lounge' });
  expect(within(miniPanel).getByRole('img', { name: 'Updated Self' }).querySelector('img')?.getAttribute('src')).toContain('/api/users/real-user/avatar?v=self99');

  expect(room.connect).toHaveBeenCalledTimes(1);
  expect(room.disconnect).not.toHaveBeenCalled();
  expect(audioGraph.context.close).not.toHaveBeenCalled();
  expect(renderHook).toBeDefined();

  view.unmount();
});
