import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useAuth } from '@/auth/AuthProvider';
import { useLiveKitConnection } from '@/voice/useLiveKitConnection';
import { useLiveVoiceRoom, type LiveVoiceRoomController } from '@/voice/useLiveVoiceRoom';
import { useRoomPresence } from '@/voice/useRoomPresence';
import { GroupVoiceRoom, groupVoiceRoomsEnabled } from '../GroupVoiceRoom';
import { useRoomCatalog } from '@/voice/useRoomCatalog';
import type { RemoteGroup } from '@/groups/groupModel';
import type { SessionApi } from '@/api/sessionApi';
import type { AuthUser } from '@/auth/authModel';

jest.mock('@/auth/AuthProvider', () => ({ useAuth: jest.fn() }));
jest.mock('@/voice/useLiveKitConnection', () => ({ useLiveKitConnection: jest.fn() }));
jest.mock('@/voice/useLiveVoiceRoom', () => ({ useLiveVoiceRoom: jest.fn() }));
jest.mock('@/voice/useRoomPresence', () => ({ useRoomPresence: jest.fn() }));
jest.mock('@/voice/useRoomCatalog', () => ({ useRoomCatalog: jest.fn() }));
jest.mock('@/components/ui/Dialog', () => ({
  Dialog: ({ children, title }: { children: React.ReactNode; title: string }) => <div role="dialog" aria-label={title}>{children}</div>,
}));

const mockUseAuth = useAuth as jest.MockedFunction<typeof useAuth>;
const mockUseLiveKitConnection = useLiveKitConnection as jest.MockedFunction<typeof useLiveKitConnection>;
const mockUseLiveVoiceRoom = useLiveVoiceRoom as jest.MockedFunction<typeof useLiveVoiceRoom>;
const mockUseRoomPresence = useRoomPresence as jest.MockedFunction<typeof useRoomPresence>;
const mockUseRoomCatalog = useRoomCatalog as jest.MockedFunction<typeof useRoomCatalog>;

const user: AuthUser = { id: 'viewer', username: 'viewer', displayName: 'Viewer', avatar: 'initials', isDemo: false };
const api = {} as SessionApi;
const presentation = { open: true, onOpenChange: jest.fn(), onMediaBusy: jest.fn(), dock: null };

const group = (id: string, name = 'Ops Group'): RemoteGroup => ({
  id, name, description: null, historyPolicy: 'all', membershipRevision: 1, archived: false,
  createdAt: '2026-11-30T00:00:00.000Z', updatedAt: '2026-11-30T00:00:00.000Z', memberCount: 3, role: 'owner',
});
const firstId = '1b2c3d4e-5f60-4a1b-8c2d-3e4f5a6b7c8d';
const firstRoomId = 'groom-9904c523-728a-4c7f-9fdf-b84ed25ba098';
const secondRoomId = 'groom-9904c523-728a-4c7f-9fdf-b84ed25ba099';

function liveController(overrides: Partial<LiveVoiceRoomController> = {}): LiveVoiceRoomController {
  return {
    mode: 'live', status: 'disconnected', targetRoomId: null, joinedRoomId: null, canJoin: true,
    participants: [], streams: [], audio: [], microphoneEnabled: false, cameraEnabled: false, screenShareEnabled: false,
    needsPlayback: false, watchedStreamId: null, participantAudio: {},
    pending: { audio: false, video: false, screen: false },
    errors: { audio: null, video: null, screen: null },
    connectionError: null,
    join: jest.fn(), leave: jest.fn(), toggleDevice: jest.fn(), enablePlayback: jest.fn(),
    watchStream: jest.fn(), stopWatching: jest.fn(),
    setParticipantMuted: jest.fn(), toggleParticipantMuted: jest.fn(), setParticipantVolume: jest.fn(), resetParticipantVolume: jest.fn(),
    reportPlaybackBlocked: jest.fn(),
    ...overrides,
  } as unknown as LiveVoiceRoomController;
}

const presenceFor = (roomId: string) => ({
  snapshot: {
    status: 'available' as const,
    rooms: {
      [roomId]: { count: 1, participants: [{ id: 'peer', userId: 'peer', displayName: 'Peer Member', avatar: 'initials' as const, avatarUrl: null }] },
    },
  },
  loading: false,
  refresh: jest.fn(),
});

beforeEach(() => {
  process.env.NEXT_PUBLIC_LIVEKIT_ENABLED = 'true';
  process.env.NEXT_PUBLIC_VOICE_ROOMS_ENABLED = 'true';
  mockUseAuth.mockReturnValue({ user, mode: 'api', sessionVersion: 1, restoreSession: jest.fn() } as unknown as ReturnType<typeof useAuth>);
  mockUseLiveKitConnection.mockReturnValue({ service: { getSnapshot: () => ({ status: 'disconnected', roomId: null }) }, snapshot: null } as unknown as ReturnType<typeof useLiveKitConnection>);
  mockUseRoomPresence.mockImplementation((({ rooms }: { rooms: readonly { id: string }[] }) =>
    presenceFor(rooms[0]?.id ?? '')) as unknown as typeof useRoomPresence);
  mockUseRoomCatalog.mockImplementation((api, id) => ({
    rooms: api ? [{ id: id === firstId ? firstRoomId : secondRoomId, name: id === firstId ? 'Team room' : 'Quiet room',
      description: '', canManage: true }] : [],
    loaded: true, error: '', refresh: jest.fn(),
  }));
});

afterEach(() => {
  cleanup();
  jest.clearAllMocks();
  delete process.env.NEXT_PUBLIC_LIVEKIT_ENABLED;
  delete process.env.NEXT_PUBLIC_VOICE_ROOMS_ENABLED;
});

test('the group voice room gate requires both community voice switches', () => {
  expect(groupVoiceRoomsEnabled()).toBe(true);
  process.env.NEXT_PUBLIC_VOICE_ROOMS_ENABLED = 'false';
  expect(groupVoiceRoomsEnabled()).toBe(false);
  process.env.NEXT_PUBLIC_VOICE_ROOMS_ENABLED = 'true';
  process.env.NEXT_PUBLIC_LIVEKIT_ENABLED = 'false';
  expect(groupVoiceRoomsEnabled()).toBe(false);
});

test('group voice catalog uses a scoped room ID and exposes pre-join presence and room chat', () => {
  const controller = liveController();
  mockUseLiveVoiceRoom.mockReturnValue(controller);
  render(<GroupVoiceRoom api={api} group={group(firstId)} {...presentation} />);
  fireEvent.click(screen.getByRole('button', { name: /^Team room,/ }));
  expect(mockUseLiveVoiceRoom).toHaveBeenCalledWith(
    expect.anything(), user,
    [expect.objectContaining({ id: firstRoomId, name: 'Team room' })],
  );
  expect(mockUseRoomPresence).toHaveBeenCalledWith(expect.objectContaining({
    rooms: [expect.objectContaining({ id: firstRoomId })],
  }));
  expect(screen.getByRole('region', { name: 'Ops Group voice rooms' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Team room' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Join room' })).toBeEnabled();
  expect(within(screen.getByRole('list', { name: 'Active participants in Team room' })).getByText('Peer Member')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Open room chat' })).toBeEnabled();
});

test('closing the presentation and browsing another group keeps the joined room and its controls', async () => {
  const first = group(firstId);
  const second = group('2c3d4e5f-6a70-4b2c-9d3e-4f5a6b7c8d9e', 'Second Group');
  const dock = document.body.appendChild(document.createElement('div'));
  const controller = liveController();
  mockUseLiveVoiceRoom.mockReturnValue(controller);
  const view = render(<GroupVoiceRoom api={api} group={first} {...presentation} dock={dock} />);
  fireEvent.click(screen.getByRole('button', { name: /^Team room,/ }));
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Join room' })); });
  expect(controller.join).toHaveBeenCalledWith(firstRoomId);
  mockUseLiveVoiceRoom.mockReturnValue({ ...controller, targetRoomId: firstRoomId, joinedRoomId: firstRoomId, status: 'connected' });
  view.rerender(<GroupVoiceRoom api={api} group={second} {...presentation} dock={dock} open={false} />);
  expect(screen.getByRole('complementary', { name: /Active voice room/ })).toBeInTheDocument();
  expect(controller.leave).not.toHaveBeenCalled();
  view.rerender(<GroupVoiceRoom api={api} group={second} {...presentation} dock={dock} />);
  fireEvent.click(screen.getByRole('button', { name: /^Quiet room,/ }));
  expect(screen.getByRole('button', { name: 'Switch to this room' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Open active room' }));
  expect(screen.getByRole('heading', { name: 'Team room' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Leave room' }));
  expect(controller.leave).toHaveBeenCalledTimes(1);
  dock.remove();
});

test('without an authenticated user nothing renders', () => {
  mockUseAuth.mockReturnValue({ user: null, mode: 'api', sessionVersion: 1 } as unknown as ReturnType<typeof useAuth>);
  const { container } = render(<GroupVoiceRoom api={api} group={group('1b2c3d4e-5f60-4a1b-8c2d-3e4f5a6b7c8d')} {...presentation} />);
  expect(container).toBeEmptyDOMElement();
});
