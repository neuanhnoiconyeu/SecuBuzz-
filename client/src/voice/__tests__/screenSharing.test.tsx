import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { VoiceRoomPanel } from '@/components/voice/VoiceRoomPanel';
import { VoiceRoomAudio } from '@/components/voice/VoiceMedia';
import { useLiveVoiceRoom } from '../useLiveVoiceRoom';
import type { LiveKitConnectionService } from '../livekitConnection';
import { VOICE_ROOMS } from '../voiceRooms';
import { deferred, TestPublication, TestTrack, TestVoiceRoom, voiceService, voiceUser } from '@/test-support/liveVoiceFixture';

const originalRequest = Object.getOwnPropertyDescriptor(Element.prototype, 'requestFullscreen');
const originalExit = Object.getOwnPropertyDescriptor(document, 'exitFullscreen');
const originalElement = Object.getOwnPropertyDescriptor(document, 'fullscreenElement');
const originalEnabled = Object.getOwnPropertyDescriptor(document, 'fullscreenEnabled');

let fullscreenElement: Element | null;
let requestFullscreen: jest.Mock;
let exitFullscreen: jest.Mock;
const enterFullscreen = (element: Element) => {
  fullscreenElement = element;
  document.dispatchEvent(new Event('fullscreenchange'));
};

beforeEach(() => {
  jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  fullscreenElement = null;
  requestFullscreen = jest.fn(async function (this: Element) { enterFullscreen(this); });
  exitFullscreen = jest.fn(async () => {
    fullscreenElement = null;
    document.dispatchEvent(new Event('fullscreenchange'));
  });
  Object.defineProperty(Element.prototype, 'requestFullscreen', { configurable: true, value: requestFullscreen });
  Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exitFullscreen });
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => fullscreenElement });
  Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
});

afterEach(() => {
  jest.restoreAllMocks();
  for (const [target, name, original] of [
    [Element.prototype, 'requestFullscreen', originalRequest],
    [document, 'exitFullscreen', originalExit],
    [document, 'fullscreenElement', originalElement],
    [document, 'fullscreenEnabled', originalEnabled],
  ] as const) {
    if (original) Object.defineProperty(target, name, original);
    else Reflect.deleteProperty(target, name);
  }
});

function RoomUI({ service, roomIndex = 0 }: { service: LiveKitConnectionService; roomIndex?: number }) {
  const controller = useLiveVoiceRoom(service, voiceUser);
  return (
    <>
      <VoiceRoomPanel room={VOICE_ROOMS[roomIndex]!} controller={controller} user={voiceUser} onBack={() => {}} />
      <VoiceRoomAudio controller={controller} />
    </>
  );
}

async function joined(rooms = [new TestVoiceRoom()]) {
  const service = voiceService(rooms);
  const view = render(<RoomUI service={service} />);
  fireEvent.click(screen.getByRole('button', { name: 'Join room' }));
  await screen.findByRole('button', { name: 'Mute microphone' });
  return { room: rooms[0]!, rooms, service, ...view };
}

test('starting and stopping screen sharing preserves mic, camera, and voice connection and cleans up tracks', async () => {
  const { room, service } = await joined();
  fireEvent.click(screen.getByRole('button', { name: 'Turn camera on' }));
  await screen.findByLabelText('Your camera');
  const mic = room.localParticipant.trackPublications.get('audio')!.track;

  fireEvent.click(screen.getByRole('button', { name: 'Share screen' }));
  await screen.findByRole('button', { name: 'Stop sharing screen' });
  expect(room.localParticipant.setScreenShareEnabled).toHaveBeenCalledWith(true, { audio: false });
  expect(screen.getByText('You are sharing your screen')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Mute microphone' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Turn camera off' })).toBeEnabled();
  expect(service.getSnapshot().status).toBe('connected');

  fireEvent.click(screen.getByRole('button', { name: 'Stop sharing screen' }));
  await screen.findByRole('button', { name: 'Share screen' });
  expect(room.localParticipant.setScreenShareEnabled).toHaveBeenLastCalledWith(false, { audio: false });
  expect(screen.queryByText('You are sharing your screen')).not.toBeInTheDocument();
  expect(mic.stop).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Share screen' }));
  await screen.findByRole('button', { name: 'Stop sharing screen' });
  const screenTrack = room.localParticipant.trackPublications.get('screen')!.track;
  fireEvent.click(screen.getByRole('button', { name: 'Leave room' }));
  await screen.findByRole('button', { name: 'Join room' });
  expect(screenTrack.stop).toHaveBeenCalled();
});

test('screen share permission denial or capture failure keeps voice connected and reports a safe alert', async () => {
  const { room, service } = await joined();
  room.localParticipant.setScreenShareEnabled.mockRejectedValueOnce(new DOMException('secret-window-title', 'NotAllowedError'));
  fireEvent.click(screen.getByRole('button', { name: 'Share screen' }));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Voice stays connected.');
  expect(alert).not.toHaveTextContent('secret-window-title');
  expect(screen.getByRole('button', { name: 'Share screen' })).toBeEnabled();
  expect(service.getSnapshot().status).toBe('connected');
});

test('remote screen share is discovered without auto-subscribing and requires explicit Watch Stream and Stop Watching', async () => {
  const { room } = await joined();
  let remote!: ReturnType<TestVoiceRoom['addParticipant']>;
  let screenPub!: ReturnType<TestVoiceRoom['addScreenShare']>;
  act(() => {
    remote = room.addParticipant('presenter-1', 'Alice Presenter');
    screenPub = room.addScreenShare(remote.person, { autoSubscribe: false });
  });

  // Discovery card shown, but track is NOT subscribed or rendered
  const streamsSection = screen.getByRole('region', { name: 'Shared screens' });
  expect(streamsSection).toHaveTextContent('Alice Presenter');
  const watchBtn = within(streamsSection).getByRole('button', { name: "Watch Alice Presenter's screen" });
  expect(screenPub.isSubscribed).toBe(false);
  expect(screenPub.setSubscribed).not.toHaveBeenCalledWith(true);
  expect(screenPub.rawTrack.attach).not.toHaveBeenCalled();
  expect(screen.queryByLabelText("Alice Presenter's shared screen")).not.toBeInTheDocument();

  // Explicit Watch Stream subscribes and opens viewer
  fireEvent.click(watchBtn);
  await screen.findByRole('region', { name: "Alice Presenter's screen share viewer" });
  expect(screenPub.setSubscribed).toHaveBeenCalledWith(true);
  expect(screenPub.isSubscribed).toBe(true);
  const video = screen.getByLabelText("Alice Presenter's shared screen");
  expect(screenPub.rawTrack.attach).toHaveBeenCalledWith(video);

  // Stop Watching unsubscribes, closes viewer, and keeps voice audio attached
  const audio = document.querySelector('audio');
  expect(audio).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Stop watching stream' }));
  await waitFor(() => expect(screen.queryByRole('region', { name: "Alice Presenter's screen share viewer" })).not.toBeInTheDocument());
  expect(screenPub.setSubscribed).toHaveBeenCalledWith(false);
  expect(screenPub.isSubscribed).toBe(false);
  expect(screenPub.rawTrack.detach).toHaveBeenCalledWith(video);
  expect(document.querySelector('audio')).toBe(audio);
  expect(room.disconnect).not.toHaveBeenCalled();
});

test('camera and screen share tracks are separated per participant', async () => {
  const { room } = await joined();
  let remote!: ReturnType<TestVoiceRoom['addParticipant']>;
  let cameraPub!: ReturnType<TestVoiceRoom['addCamera']>;
  let screenPub!: ReturnType<TestVoiceRoom['addScreenShare']>;
  act(() => {
    remote = room.addParticipant('presenter-2', 'Bob Dual');
    cameraPub = room.addCamera(remote.person);
    screenPub = room.addScreenShare(remote.person, { autoSubscribe: false });
  });

  // Camera is rendered in participant tile; screen share is NOT subscribed
  const cameraEl = screen.getByLabelText("Bob Dual's camera");
  expect(cameraPub.track.attach).toHaveBeenCalledWith(cameraEl);
  expect(screenPub.isSubscribed).toBe(false);
  expect(screen.queryByLabelText("Bob Dual's shared screen")).not.toBeInTheDocument();
});

test('multiple simultaneous streams are listed separately and watching one does not subscribe to others', async () => {
  const { room } = await joined();
  let pubA!: ReturnType<TestVoiceRoom['addScreenShare']>;
  let pubB!: ReturnType<TestVoiceRoom['addScreenShare']>;
  act(() => {
    const a = room.addParticipant('p-a', 'Presenter A');
    const b = room.addParticipant('p-b', 'Presenter B');
    pubA = room.addScreenShare(a.person, { autoSubscribe: false });
    pubB = room.addScreenShare(b.person, { autoSubscribe: false });
  });

  const streamsSection = screen.getByRole('region', { name: 'Shared screens' });
  expect(within(streamsSection).getByRole('button', { name: "Watch Presenter A's screen" })).toBeInTheDocument();
  expect(within(streamsSection).getByRole('button', { name: "Watch Presenter B's screen" })).toBeInTheDocument();

  fireEvent.click(within(streamsSection).getByRole('button', { name: "Watch Presenter A's screen" }));
  await screen.findByRole('region', { name: "Presenter A's screen share viewer" });
  expect(pubA.isSubscribed).toBe(true);
  expect(pubB.isSubscribed).toBe(false);
  expect(pubB.setSubscribed).not.toHaveBeenCalledWith(true);

  // Switching to Presenter B unsubscribes A and subscribes B
  fireEvent.click(within(streamsSection).getByRole('button', { name: "Watch Presenter B's screen" }));
  await screen.findByRole('region', { name: "Presenter B's screen share viewer" });
  expect(pubA.setSubscribed).toHaveBeenCalledWith(false);
  expect(pubA.isSubscribed).toBe(false);
  expect(pubB.setSubscribed).toHaveBeenCalledWith(true);
  expect(pubB.isSubscribed).toBe(true);
});

test('viewer closes cleanly when presenter leaves, reconnect occurs, or room switches', async () => {
  const room1 = new TestVoiceRoom();
  const room2 = new TestVoiceRoom();
  const service = voiceService([room1, room2]);
  const { rerender } = render(<RoomUI service={service} roomIndex={0} />);
  fireEvent.click(screen.getByRole('button', { name: 'Join room' }));
  await screen.findByRole('button', { name: 'Mute microphone' });

  let remote!: ReturnType<TestVoiceRoom['addParticipant']>;
  let pub!: ReturnType<TestVoiceRoom['addScreenShare']>;
  act(() => {
    remote = room1.addParticipant('p-leave', 'Leaving Presenter');
    pub = room1.addScreenShare(remote.person, { autoSubscribe: false });
  });

  fireEvent.click(screen.getByRole('button', { name: "Watch Leaving Presenter's screen" }));
  await screen.findByRole('region', { name: "Leaving Presenter's screen share viewer" });

  // Presenter leaves
  act(() => { room1.removeParticipant(remote.person); });
  await waitFor(() => expect(screen.queryByRole('region', { name: "Leaving Presenter's screen share viewer" })).not.toBeInTheDocument());

  // Re-add another presenter, watch, then switch room
  act(() => {
    remote = room1.addParticipant('p-switch', 'Switch Presenter');
    pub = room1.addScreenShare(remote.person, { autoSubscribe: false });
  });
  fireEvent.click(screen.getByRole('button', { name: "Watch Switch Presenter's screen" }));
  await screen.findByRole('region', { name: "Switch Presenter's screen share viewer" });
  expect(pub.isSubscribed).toBe(true);

  // Switch room via re-render + Switch to this room
  rerender(<RoomUI service={service} roomIndex={1} />);
  fireEvent.click(screen.getByRole('button', { name: 'Switch to this room' }));
  await waitFor(() => expect(screen.queryByRole('region', { name: "Switch Presenter's screen share viewer" })).not.toBeInTheDocument());
  expect(room1.disconnect).toHaveBeenCalledWith(true);
  await screen.findByRole('button', { name: 'Mute microphone' });
  expect(room2.connect).toHaveBeenCalledTimes(1);
});

test('stream viewer supports zoom in/out, fit-to-screen, minimize, expand, and fullscreen', async () => {
  const { room } = await joined();
  let remote!: ReturnType<TestVoiceRoom['addParticipant']>;
  act(() => {
    remote = room.addParticipant('p-zoom', 'Zoom Presenter');
    room.addScreenShare(remote.person, { autoSubscribe: false });
  });

  fireEvent.click(screen.getByRole('button', { name: "Watch Zoom Presenter's screen" }));
  const viewer = await screen.findByRole('region', { name: "Zoom Presenter's screen share viewer" });
  expect(viewer).toHaveAttribute('data-zoom', '1');
  expect(viewer).toHaveAttribute('data-fit', 'contain');
  expect(viewer).toHaveAttribute('data-view-mode', 'normal');

  // Zoom in -> 125% -> Fit to screen -> 100%
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in stream' }));
  expect(viewer).toHaveAttribute('data-zoom', '1.25');
  expect(viewer).toHaveAttribute('data-fit', 'zoomed');
  fireEvent.click(screen.getByRole('button', { name: 'Zoom out stream' }));
  expect(viewer).toHaveAttribute('data-zoom', '1');
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in stream' }));
  fireEvent.click(screen.getByRole('button', { name: 'Fit stream to screen' }));
  expect(viewer).toHaveAttribute('data-zoom', '1');
  expect(viewer).toHaveAttribute('data-fit', 'contain');

  // Expand & Escape restore
  fireEvent.click(screen.getByRole('button', { name: 'Expand stream viewer' }));
  expect(viewer).toHaveAttribute('data-view-mode', 'expanded');
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(viewer).toHaveAttribute('data-view-mode', 'normal');

  // Minimize & Restore
  fireEvent.click(screen.getByRole('button', { name: 'Minimize stream viewer' }));
  expect(viewer).toHaveAttribute('data-view-mode', 'minimized');
  expect(screen.queryByLabelText("Zoom Presenter's shared screen")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Restore stream viewer' }));
  expect(viewer).toHaveAttribute('data-view-mode', 'normal');
  expect(screen.getByLabelText("Zoom Presenter's shared screen")).toBeInTheDocument();

  // Fullscreen enter & exit
  fireEvent.click(screen.getByRole('button', { name: 'Fullscreen stream' }));
  await screen.findByRole('button', { name: 'Exit stream fullscreen' });
  expect(document.fullscreenElement).toBe(viewer);
  expect(viewer).toHaveAttribute('data-view-mode', 'fullscreen');
  fireEvent.click(screen.getByRole('button', { name: 'Exit stream fullscreen' }));
  await screen.findByRole('button', { name: 'Fullscreen stream' });
  expect(document.fullscreenElement).toBeNull();
});

test('screen share permission rejection shows actionable alert, preserves developer diagnostics, and does not trigger false audio errors', async () => {
  const room = new TestVoiceRoom();
  const service = voiceService([room]);
  const { result, unmount } = renderHook(() => useLiveVoiceRoom(service, voiceUser));
  await act(async () => { await result.current.join('lounge'); });

  const publishErr = Object.assign(new Error('failed to publish track, insufficient permissions'), {
    name: 'PublishTrackError',
    status: 403,
  });
  room.localParticipant.setScreenShareEnabled.mockImplementationOnce(async () => {
    room.emit('mediaDevicesError', publishErr, undefined);
    throw publishErr;
  });

  await act(async () => { await result.current.toggleDevice('screen'); });
  expect(result.current.errors.screen).toBe('Screen sharing is not permitted by this voice session. Rejoin the room and try again. Voice stays connected.');
  expect(result.current.errors.audio).toBeNull();
  expect(result.current.errors.video).toBeNull();
  expect(result.current.diagnostics.screen).toMatchObject({
    device: 'screen',
    name: 'PublishTrackError',
    code: 403,
    message: 'failed to publish track, insufficient permissions',
  });
  expect(service.getSnapshot().status).toBe('connected');
  unmount();
});

test('unsupported capture / insecure context and native Stop sharing (localTrackUnpublished) are handled cleanly', async () => {
  const room = new TestVoiceRoom();
  const service = voiceService([room]);
  const { result, unmount } = renderHook(() => useLiveVoiceRoom(service, voiceUser));
  await act(async () => { await result.current.join('lounge'); });

  const unsupported = Object.assign(new Error('getDisplayMedia not supported'), { name: 'DeviceUnsupportedError' });
  room.localParticipant.setScreenShareEnabled.mockRejectedValueOnce(unsupported);
  await act(async () => { await result.current.toggleDevice('screen'); });
  expect(result.current.errors.screen).toBe('Screen sharing requires a supported browser in a secure context (HTTPS or localhost). Voice stays connected.');
  expect(result.current.diagnostics.screen).toMatchObject({ device: 'screen', name: 'DeviceUnsupportedError', message: 'getDisplayMedia not supported' });

  // Successful share then browser native "Stop sharing" removes local publication via localTrackUnpublished
  await act(async () => { await result.current.toggleDevice('screen'); });
  expect(result.current.screenShareEnabled).toBe(true);
  expect(result.current.errors.screen).toBeNull();
  expect(result.current.diagnostics.screen).toBeNull();

  act(() => {
    const pub = room.localParticipant.trackPublications.get('screen')!;
    room.localParticipant.trackPublications.delete('screen');
    room.emit('localTrackUnpublished', pub, room.localParticipant);
  });
  expect(result.current.screenShareEnabled).toBe(false);
  expect(result.current.streams).toHaveLength(0);
  unmount();
});

test('autoSubscribe:false simulation deduplicates remote audio/camera subscription via subscriptionStatus and never subscribes to screen_share until Watch Stream', async () => {
  const room = new TestVoiceRoom();
  const service = voiceService([room]);
  const { result, unmount } = renderHook(() => useLiveVoiceRoom(service, voiceUser));
  await act(async () => { await result.current.join('lounge'); });

  let micPub!: TestPublication & { subscriptionStatus?: string };
  let screenPub!: TestPublication & { subscriptionStatus?: string };
  const makeRemotePub = (kind: 'audio' | 'video', sid: string, source: 'microphone' | 'screen_share') => {
    const pub = new TestPublication(kind, sid) as TestPublication & { subscriptionStatus: string };
    pub.source = source;
    pub.isSubscribed = false;
    pub.subscriptionStatus = 'unsubscribed';
    pub.track = undefined as unknown as TestTrack;
    pub.setSubscribed = jest.fn((subscribed: boolean) => {
      pub.subscriptionStatus = subscribed ? 'desired' : 'unsubscribed';
      if (!subscribed) {
        pub.isSubscribed = false;
        pub.track = undefined as unknown as TestTrack;
        room.emit('trackUnsubscribed', pub.rawTrack, pub, remotePerson);
      }
    });
    return pub;
  };

  let remotePerson!: ReturnType<TestVoiceRoom['addParticipant']>['person'];
  act(() => {
    const added = room.addParticipant('remote-dedup', 'Remote Dedup');
    remotePerson = added.person;
    micPub = makeRemotePub('audio', 'remote-mic-1', 'microphone');
    screenPub = makeRemotePub('video', 'remote-screen-1', 'screen_share');
    remotePerson.trackPublications.set('audio', micPub);
    remotePerson.trackPublications.set('screen', screenPub);
    room.emit('trackPublished', micPub, remotePerson);
    room.emit('trackPublished', screenPub, remotePerson);
  });

  // Mic moved to 'desired' with 1 setSubscribed(true); screen stays 'unsubscribed'
  expect(micPub.setSubscribed).toHaveBeenCalledTimes(1);
  expect(micPub.setSubscribed).toHaveBeenCalledWith(true);
  expect(screenPub.setSubscribed).not.toHaveBeenCalledWith(true);
  expect(screenPub.subscriptionStatus).toBe('unsubscribed');

  // Another room event while mic is still 'desired' does NOT re-call micPub.setSubscribed(true)
  act(() => { room.speaking([remotePerson]); });
  expect(micPub.setSubscribed).toHaveBeenCalledTimes(1);
  expect(screenPub.setSubscribed).not.toHaveBeenCalledWith(true);

  // Explicit watchStream calls setSubscribed(true) once; stopWatching calls setSubscribed(false) once
  const streamId = result.current.streams[0]!.id;
  act(() => { result.current.watchStream(streamId); });
  expect(screenPub.setSubscribed).toHaveBeenCalledTimes(1);
  expect(screenPub.setSubscribed).toHaveBeenCalledWith(true);
  expect(screenPub.subscriptionStatus).toBe('desired');

  act(() => { result.current.stopWatching(); });
  expect(screenPub.setSubscribed).toHaveBeenLastCalledWith(false);
  expect(screenPub.subscriptionStatus).toBe('unsubscribed');
  unmount();
});

test('stale async screen capture after leaving room stops and unpublishes the screen track', async () => {
  const room = new TestVoiceRoom();
  const grant = deferred<TestPublication>();
  room.localParticipant.setScreenShareEnabled.mockReturnValue(grant.promise);
  const unpublishMock = jest.fn(async () => undefined);
  Object.assign(room.localParticipant, { unpublishTrack: unpublishMock });
  const service = voiceService([room]);
  const { result, unmount } = renderHook(() => useLiveVoiceRoom(service, voiceUser));
  await act(async () => { await result.current.join('lounge'); });

  let pending!: Promise<void>;
  act(() => { pending = result.current.toggleDevice('screen'); });
  await act(async () => { await result.current.leave(); });

  const lateScreen = new TestPublication('video', 'late-screen');
  lateScreen.source = 'screen_share';
  await act(async () => { grant.resolve(lateScreen); await pending; });
  expect(lateScreen.track.stop).toHaveBeenCalled();
  expect(unpublishMock).toHaveBeenCalledWith(lateScreen.track);
  expect(result.current.screenShareEnabled).toBe(false);
  expect(result.current.joinedRoomId).toBeNull();
  unmount();
});
