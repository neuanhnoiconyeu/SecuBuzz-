import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthProvider } from '@/auth/AuthProvider';
import { AuthenticatedWorkspace } from '@/auth/AuthenticatedWorkspace';
import type { AuthService } from '@/auth/authService';
import * as connections from '../livekitConnection';
import { TestVoiceRoom, voiceService, voiceUser } from '@/test-support/liveVoiceFixture';
// Timing budget: these cases render the full messenger; the 5 s Jest default was exceeded under full-suite load (Linux C4 evidence, T-5B-37).
jest.setTimeout(20000);

jest.mock('../livekitConnection', () => ({ ...jest.requireActual('../livekitConnection'), createSessionLiveKitConnection: jest.fn() }));

const originalVoiceRoomsFlag = process.env.NEXT_PUBLIC_VOICE_ROOMS_ENABLED;
beforeAll(() => { process.env.NEXT_PUBLIC_VOICE_ROOMS_ENABLED = 'true'; });
afterAll(() => { if (originalVoiceRoomsFlag === undefined) delete process.env.NEXT_PUBLIC_VOICE_ROOMS_ENABLED; else process.env.NEXT_PUBLIC_VOICE_ROOMS_ENABLED = originalVoiceRoomsFlag; });

function account() {
  return { mode: 'api', getCurrentUser: async () => voiceUser, login: jest.fn(), register: jest.fn(), logout: jest.fn().mockResolvedValue(undefined) } satisfies AuthService;
}
beforeEach(() => {
  const actual = jest.requireActual<typeof connections>('../livekitConnection');
  (connections.createSessionLiveKitConnection as jest.Mock).mockReset().mockImplementation(actual.createSessionLiveKitConnection);
  jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test('a real account can browse the room catalog while unavailable without receiving demo participants', async () => {
  const auth = account();
  render(<AuthProvider service={auth}><AuthenticatedWorkspace /></AuthProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Open Voice Rooms' }));
  await screen.findByRole('heading', { name: 'Lounge' });
  expect(screen.getByRole('button', { name: 'Join room' })).toBeDisabled();
  expect(screen.queryByText('Ava Morgan')).not.toBeInTheDocument();
  expect(screen.queryByRole('list', { name: 'Room participants' })).not.toBeInTheDocument();
  const roomList = screen.getByRole('list', { name: 'Available voice rooms' });
  expect(roomList.children).toHaveLength(3);
  expect(roomList).toHaveTextContent('Lounge');
  expect(roomList).toHaveTextContent('Study Room');
  expect(roomList).toHaveTextContent('Gaming Room');
  expect(roomList).not.toHaveTextContent('Dev Corner');
  expect(screen.getAllByRole('status').some(status => status.textContent?.includes('Live voice unavailable'))).toBe(true);
});

test('the account view preserves active room media across messenger navigation until leave', async () => {
  const room = new TestVoiceRoom();
  const service = voiceService([room]);
  const factory = (connections.createSessionLiveKitConnection as jest.Mock).mockReturnValue(service);
  const { unmount } = render(<AuthProvider service={account()}><AuthenticatedWorkspace /></AuthProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Open Voice Rooms' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Join room' })).toBeEnabled());
  expect(factory).toHaveBeenCalledWith(expect.objectContaining({ id: voiceUser.id, isDemo: false }), 'api', expect.any(Function));
  fireEvent.click(screen.getByRole('button', { name: 'Join room' }));
  await screen.findByRole('button', { name: 'Mute microphone' });
  expect(room.connect).toHaveBeenCalledTimes(1);
  const microphone = room.localParticipant.trackPublications.get('audio')!.track;
  let remote!: ReturnType<TestVoiceRoom['addParticipant']>;
  act(() => { remote = room.addParticipant(); });
  expect(remote.publication.track.attach).toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Back to account' }));
  await screen.findByRole('button', { name: 'Open Voice Rooms' });
  expect(room.disconnect).not.toHaveBeenCalled();
  expect(microphone.stop).not.toHaveBeenCalled();
  expect(remote.publication.track.detach).not.toHaveBeenCalled();
  expect(room.listenerCount('participantConnected')).toBe(1);

  expect(screen.getByRole('complementary', { name: 'Active voice room Lounge' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Mute microphone' }));
  await screen.findByRole('button', { name: 'Unmute microphone' });

  fireEvent.click(screen.getByRole('button', { name: 'Return to Voice Room' }));
  await screen.findByRole('button', { name: 'Leave room' });
  expect(screen.queryByRole('complementary', { name: 'Active voice room Lounge' })).not.toBeInTheDocument();
  expect(room.connect).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Unmute microphone' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Leave room' }));
  await waitFor(() => expect(room.disconnect).toHaveBeenCalledWith(true));
  expect(microphone.stop).toHaveBeenCalled();
  expect(remote.publication.track.detach).toHaveBeenCalled();
  expect(room.listenerCount('participantConnected')).toBe(0);
  unmount();
});

test('logout unmounts the voice session and releases microphone tracks and listeners', async () => {
  const room = new TestVoiceRoom(); const service = voiceService([room]);
  (connections.createSessionLiveKitConnection as jest.Mock).mockReturnValue(service);
  const auth = account();
  render(<AuthProvider service={auth}><AuthenticatedWorkspace /></AuthProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Open Voice Rooms' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Join room' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Join room' }));
  await screen.findByRole('button', { name: 'Mute microphone' });
  const track = room.localParticipant.trackPublications.get('audio')!.track;
  fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }));
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Lounge' })).not.toBeInTheDocument());
  expect(auth.logout).toHaveBeenCalledTimes(1); expect(track.stop).toHaveBeenCalled();
  expect(room.disconnect).toHaveBeenCalledWith(true); expect(room.listenerCount('activeSpeakersChanged')).toBe(0);
});

test('compact layout: panel header, control bar and nav bar are present and controls are accessible', async () => {
  render(<AuthProvider service={account()}><AuthenticatedWorkspace /></AuthProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Open Voice Rooms' }));
  await screen.findByRole('heading', { name: 'Lounge' });
  // Nav bar contains Back and Sign Out
  expect(screen.getByRole('button', { name: 'Back to account' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Sign Out' })).toBeInTheDocument();
  // Panel header: room name as heading, connection state shown
  expect(screen.getByRole('heading', { name: 'Lounge', level: 1 })).toBeInTheDocument();
  // Footer control buttons: Mute, Camera, Leave are present (disabled when not joined)
  expect(screen.getByRole('button', { name: 'Unmute microphone' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Turn camera on' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Leave room' })).toBeInTheDocument();
  // A device disclosure note is always present in the footer
  expect(document.querySelector('.voice-controls-note')).toBeInTheDocument();
  // Part A layout cleanup: redundant welcome copy, duplicated status banner, and duplicated participant list are absent
  const mainRoomPanel = document.querySelector<HTMLElement>('.voice-room-panel')!;
  expect(mainRoomPanel).not.toHaveTextContent(/You’re in good company|A little room to yourself|Drop in\. Make yourself at home/i);
  expect(mainRoomPanel).not.toHaveTextContent(/Shared with all signed-in users|Shared with signed-in users/i);
  expect(document.querySelector('.voice-room-management')).not.toBeInTheDocument();
  expect(document.querySelector('.voice-room-intro')).not.toBeInTheDocument();
  expect(document.querySelector('.voice-waiting')).not.toBeInTheDocument();
  expect(document.querySelector('.voice-participants')).not.toBeInTheDocument();
  expect(document.querySelector('.voice-participant-pill')).toBeInTheDocument();
  // Room list sidebar still shows all three default rooms
  const roomList = screen.getByRole('list', { name: 'Available voice rooms' });
  expect(roomList).toHaveTextContent('Lounge');
  expect(roomList).toHaveTextContent('Study Room');
  expect(roomList).toHaveTextContent('Gaming Room');
});

test('compact layout: switching rooms updates the heading and preserves the control bar', async () => {
  render(<AuthProvider service={account()}><AuthenticatedWorkspace /></AuthProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Open Voice Rooms' }));
  await screen.findByRole('heading', { name: 'Lounge' });
  fireEvent.click(screen.getByRole('button', { name: /Study Room/i }));
  expect(screen.getByRole('heading', { name: 'Study Room', level: 1 })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Unmute microphone' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Leave room' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Gaming Room/i }));
  expect(screen.getByRole('heading', { name: 'Gaming Room', level: 1 })).toBeInTheDocument();
});
