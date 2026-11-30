import { useState } from 'react';
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { VoiceRoomPanel } from '@/components/voice/VoiceRoomPanel';
import { VoiceRoomsSidebar } from '@/components/voice/VoiceRoomsSidebar';
import { VoiceRoomAudio } from '@/components/voice/VoiceMedia';
import { VOICE_ROOMS } from '../voiceRooms';
import { useLiveVoiceRoom } from '../useLiveVoiceRoom';
import type { LiveKitConnectionService } from '../livekitConnection';
import { TestVoiceRoom, voiceService, voiceUser } from '@/test-support/liveVoiceFixture';

interface MockAudioGraph {
  context: {
    state: AudioContextState;
    destination: object;
    resume: jest.Mock<Promise<void>, []>;
    close: jest.Mock<Promise<void>, []>;
    createMediaStreamSource: jest.Mock;
    createGain: jest.Mock;
  };
  sources: Array<{ connect: jest.Mock; disconnect: jest.Mock }>;
  gains: Array<{ gain: { value: number }; connect: jest.Mock; disconnect: jest.Mock }>;
}

function installMockAudioContext(): MockAudioGraph {
  const sources: MockAudioGraph['sources'] = [];
  const gains: MockAudioGraph['gains'] = [];
  const context: MockAudioGraph['context'] = {
    state: 'running',
    destination: {},
    resume: jest.fn(async () => { context.state = 'running'; }),
    close: jest.fn(async () => { context.state = 'closed'; }),
    createMediaStreamSource: jest.fn(() => {
      const node = { connect: jest.fn(), disconnect: jest.fn() };
      sources.push(node);
      return node;
    }),
    createGain: jest.fn(() => {
      const node = { gain: { value: 1 }, connect: jest.fn(), disconnect: jest.fn() };
      gains.push(node);
      return node;
    }),
  };
  Object.defineProperty(window, 'AudioContext', {
    configurable: true,
    writable: true,
    value: jest.fn(() => context),
  });
  return { context, sources, gains };
}

const originalAudioContext = Object.getOwnPropertyDescriptor(window, 'AudioContext');

beforeEach(() => {
  jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
  if (originalAudioContext) Object.defineProperty(window, 'AudioContext', originalAudioContext);
  else Reflect.deleteProperty(window, 'AudioContext');
});

function RoomUI({ service }: { service: LiveKitConnectionService }) {
  const controller = useLiveVoiceRoom(service, voiceUser);
  const [selected, setSelected] = useState('lounge');
  return (
    <>
      <VoiceRoomsSidebar
        live={controller}
        selectedRoomId={selected}
        joinedRoomId={controller.joinedRoomId}
        onSelect={setSelected}
        onLeave={() => void controller.leave()}
      />
      <VoiceRoomPanel
        room={VOICE_ROOMS.find((entry) => entry.id === selected)!}
        controller={controller}
        user={voiceUser}
        onBack={() => {}}
      />
      <VoiceRoomAudio controller={controller} />
    </>
  );
}

async function setupJoinedRoom(rooms = [new TestVoiceRoom()]) {
  const service = voiceService(rooms);
  const view = render(<RoomUI service={service} />);
  fireEvent.click(screen.getByRole('button', { name: 'Join room' }));
  await screen.findByRole('button', { name: 'Mute microphone' });
  return { room: rooms[0]!, rooms, service, ...view };
}

test('opens/closes remote participant audio menu via button, right-click, outside pointerdown, and Escape without showing "Local controls" or local user options', async () => {
  const { room } = await setupJoinedRoom();
  act(() => { room.addParticipant('alice-id', 'Alice Voice'); });

  // Local user must NOT expose audio options trigger
  expect(screen.queryByRole('button', { name: `Audio options for ${voiceUser.displayName}` })).not.toBeInTheDocument();

  const triggers = screen.getAllByRole('button', { name: 'Audio options for Alice Voice' });
  expect(triggers.length).toBeGreaterThanOrEqual(1);
  const tileTrigger = triggers[0]!;
  expect(tileTrigger).toHaveAttribute('aria-haspopup', 'dialog');
  expect(tileTrigger).toHaveAttribute('aria-expanded', 'false');

  // Open via explicit button
  fireEvent.click(tileTrigger);
  const dialog = screen.getByRole('dialog', { name: 'Audio options for Alice Voice' });
  expect(dialog).toBeInTheDocument();
  expect(tileTrigger).toHaveAttribute('aria-expanded', 'true');
  expect(dialog).toHaveTextContent('Alice Voice');
  expect(dialog.textContent).not.toMatch(/Local controls/i);
  expect(within(dialog).getByRole('button', { name: 'Mute for Me' })).toHaveAttribute('aria-pressed', 'false');
  const slider = within(dialog).getByRole('slider', { name: 'User volume for Alice Voice' });
  expect(slider).toHaveAttribute('min', '0');
  expect(slider).toHaveAttribute('max', '200');
  expect(slider).toHaveAttribute('step', '5');
  expect(slider).toHaveValue('100');
  expect(slider).toHaveAttribute('aria-valuetext', '100%');
  expect(within(dialog).getByRole('button', { name: 'Reset Volume to 100%' })).toBeDisabled();

  // Close with Escape and verify focus returns to trigger
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog', { name: 'Audio options for Alice Voice' })).not.toBeInTheDocument();
  expect(tileTrigger).toHaveFocus();

  // Open via right-click on participant tile, then close via outside pointerdown
  const tile = document.querySelector<HTMLElement>('[data-participant-id="alice-id"]')!;
  fireEvent.contextMenu(tile);
  expect(screen.getByRole('dialog', { name: 'Audio options for Alice Voice' })).toBeInTheDocument();
  fireEvent.pointerDown(document.body);
  expect(screen.queryByRole('dialog', { name: 'Audio options for Alice Voice' })).not.toBeInTheDocument();
});

test('supports independent per-user volume (0-200% step 5), Web Audio GainNode amplification > 100%, Mute/Unmute restoring previous volume, and Reset without muting remote mic', async () => {
  const mockAudio = installMockAudioContext();
  const { room } = await setupJoinedRoom();
  let alice!: ReturnType<TestVoiceRoom['addParticipant']>;
  act(() => {
    alice = room.addParticipant('alice-id', 'Alice');
    room.addParticipant('bob-id', 'Bob');
  });

  const audioElements = Array.from(document.querySelectorAll<HTMLAudioElement>('audio'));
  expect(audioElements).toHaveLength(2);
  const [aliceAudioEl, bobAudioEl] = audioElements as [HTMLAudioElement, HTMLAudioElement];
  // Default 100% playback uses element natively without allocating AudioContext prematurely
  expect(aliceAudioEl.volume).toBe(1);
  expect(aliceAudioEl.muted).toBe(false);
  expect(bobAudioEl.volume).toBe(1);
  expect(bobAudioEl.muted).toBe(false);
  expect(mockAudio.context.createGain).not.toHaveBeenCalled();

  // Open Alice's menu and adjust volume to 150% -> triggers GainNode pipeline with 1.5 gain and mutes raw element to prevent duplicate playback
  fireEvent.click(screen.getAllByRole('button', { name: 'Audio options for Alice' })[0]!);
  const aliceDialog = screen.getByRole('dialog', { name: 'Audio options for Alice' });
  const aliceSlider = within(aliceDialog).getByRole('slider', { name: 'User volume for Alice' });
  fireEvent.change(aliceSlider, { target: { value: '150' } });

  expect(aliceDialog).toHaveTextContent('150%');
  expect(mockAudio.context.createMediaStreamSource).toHaveBeenCalledTimes(1);
  expect(mockAudio.context.createGain).toHaveBeenCalledTimes(1);
  expect(mockAudio.gains[0]!.gain.value).toBe(1.5);
  expect(aliceAudioEl.muted).toBe(true);
  expect(aliceAudioEl.volume).toBe(0);
  // Bob stays completely unaffected at 100%
  expect(bobAudioEl.volume).toBe(1);
  expect(bobAudioEl.muted).toBe(false);

  // Set Alice to 200%
  fireEvent.change(aliceSlider, { target: { value: '200' } });
  expect(mockAudio.gains[0]!.gain.value).toBe(2);

  // Mute for Me on Alice -> sets GainNode to 0, shows local muted indicator, preserves 200% slider & does NOT change Alice's remote microphone state
  fireEvent.click(within(aliceDialog).getByRole('button', { name: 'Mute for Me' }));
  expect(mockAudio.gains[0]!.gain.value).toBe(0);
  expect(within(aliceDialog).getByRole('button', { name: 'Unmute for Me' })).toHaveAttribute('aria-pressed', 'true');
  expect(aliceSlider).toHaveValue('200');
  expect(document.querySelector('[data-participant-id="alice-id"]')).toHaveAttribute('data-local-muted', 'true');
  expect(screen.getAllByLabelText('Muted for you').length).toBeGreaterThanOrEqual(1);
  expect(alice.person.isMicrophoneEnabled).toBe(true);
  expect(within(document.querySelector<HTMLElement>('[data-participant-id="alice-id"]')!).getByLabelText('Microphone on')).toBeInTheDocument();

  // Unmute for Me restores previous 200% gain
  fireEvent.click(within(aliceDialog).getByRole('button', { name: 'Unmute for Me' }));
  expect(mockAudio.gains[0]!.gain.value).toBe(2);
  expect(document.querySelector('[data-participant-id="alice-id"]')).not.toHaveAttribute('data-local-muted', 'true');

  // Reset Volume to 100%
  fireEvent.click(within(aliceDialog).getByRole('button', { name: 'Reset Volume to 100%' }));
  expect(aliceSlider).toHaveValue('100');
  expect(mockAudio.gains[0]!.gain.value).toBe(1);

  // Adjust Bob to 0% independently without marking Mute for Me
  fireEvent.click(screen.getAllByRole('button', { name: 'Audio options for Bob' })[0]!);
  const bobDialog = screen.getByRole('dialog', { name: 'Audio options for Bob' });
  fireEvent.change(within(bobDialog).getByRole('slider', { name: 'User volume for Bob' }), { target: { value: '0' } });
  expect(bobAudioEl.volume).toBe(0);
  expect(bobAudioEl.muted).toBe(true);
  expect(within(bobDialog).getByRole('button', { name: 'Mute for Me' })).toHaveAttribute('aria-pressed', 'false');
});

test('preserves participant audio settings across reconnect in same room, resets on room switch, and cleans up Web Audio nodes & listeners', async () => {
  const mockAudio = installMockAudioContext();
  const room1 = new TestVoiceRoom();
  const room2 = new TestVoiceRoom();
  const { unmount } = await setupJoinedRoom([room1, room2]);

  let alice!: ReturnType<TestVoiceRoom['addParticipant']>;
  act(() => { alice = room1.addParticipant('stable-alice', 'Alice OldName'); });

  // Boost Alice to 175%
  fireEvent.click(screen.getAllByRole('button', { name: 'Audio options for Alice OldName' })[0]!);
  fireEvent.change(screen.getByRole('slider', { name: 'User volume for Alice OldName' }), { target: { value: '175' } });
  expect(mockAudio.gains[0]!.gain.value).toBe(1.75);

  // Temporary disconnect -> audio node disconnects cleanly and context closes
  act(() => { room1.removeParticipant(alice.person); });
  await waitFor(() => expect(mockAudio.sources[0]!.disconnect).toHaveBeenCalled());
  expect(mockAudio.gains[0]!.disconnect).toHaveBeenCalled();
  expect(mockAudio.context.close).toHaveBeenCalledTimes(1);

  // Reconnect with same identity (even if renamed) in same room -> preference 175% is restored
  mockAudio.context.state = 'running';
  act(() => { alice = room1.addParticipant('stable-alice', 'Alice NewName'); });
  await waitFor(() => expect(mockAudio.gains).toHaveLength(2));
  expect(mockAudio.gains[1]!.gain.value).toBe(1.75);
  expect(document.querySelector('[data-participant-id="stable-alice"]')).toHaveTextContent('175%');

  // Switch rooms -> settings reset cleanly & old audio nodes disconnect
  fireEvent.click(screen.getByRole('button', { name: /Study Room/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Switch to this room' }));
  await waitFor(() => expect(room2.connect).toHaveBeenCalledTimes(1));
  expect(mockAudio.sources[1]!.disconnect).toHaveBeenCalled();
  expect(mockAudio.gains[1]!.disconnect).toHaveBeenCalled();

  act(() => { room2.addParticipant('stable-alice', 'Alice NewName'); });
  expect(document.querySelector('[data-participant-id="stable-alice"]')).not.toHaveTextContent('175%');
  expect(document.querySelector<HTMLAudioElement>('audio')!.volume).toBe(1);

  unmount();
  expect(room2.listenerCount('participantConnected')).toBe(0);
});

test('local microphone tracks stay untouched and Phase 2 selective screen sharing coexists with per-user audio controls', async () => {
  const room = new TestVoiceRoom();
  const service = voiceService([room]);
  const { result, unmount } = renderHook(() => useLiveVoiceRoom(service, voiceUser));
  await act(async () => { await result.current.join('lounge'); });

  let presenter!: ReturnType<TestVoiceRoom['addParticipant']>;
  let screenPub!: ReturnType<TestVoiceRoom['addScreenShare']>;
  act(() => {
    presenter = room.addParticipant('presenter-id', 'Presenter');
    screenPub = room.addScreenShare(presenter.person, { autoSubscribe: false });
  });

  // Trying to mute/adjust local participant has no effect
  const localId = room.localParticipant.identity;
  act(() => {
    result.current.setParticipantMuted(localId, true);
    result.current.setParticipantVolume(localId, 200);
  });
  expect(result.current.participantAudio[localId]).toBeUndefined();

  // Mute & adjust remote presenter audio without subscribing to their screen share
  act(() => {
    result.current.setParticipantVolume('presenter-id', 135);
    result.current.toggleParticipantMuted('presenter-id');
  });
  expect(result.current.participantAudio['presenter-id']).toEqual({ muted: true, volume: 135 });
  expect(screenPub.isSubscribed).toBe(false);
  expect(screenPub.setSubscribed).not.toHaveBeenCalledWith(true);

  // Explicit Watch Stream subscribes screen track while preserving presenter's audio settings
  const streamId = result.current.streams[0]!.id;
  act(() => { result.current.watchStream(streamId); });
  expect(screenPub.setSubscribed).toHaveBeenCalledWith(true);
  expect(result.current.participantAudio['presenter-id']).toEqual({ muted: true, volume: 135 });

  // Unmute restores 135% while watching stream, Stop Watching unsubscribes screen track
  act(() => {
    result.current.toggleParticipantMuted('presenter-id');
    result.current.stopWatching();
  });
  expect(result.current.participantAudio['presenter-id']).toEqual({ muted: false, volume: 135 });
  expect(screenPub.setSubscribed).toHaveBeenLastCalledWith(false);
  unmount();
});
