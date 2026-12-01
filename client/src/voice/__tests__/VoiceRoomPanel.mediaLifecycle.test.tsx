import { act, cleanup, render, screen } from '@testing-library/react';
import { VoiceRoomPanel } from '@/components/voice/VoiceRoomPanel';
import type { VoiceRoomChatController } from '../useVoiceRoomChat';
import type { VoiceRoomsController } from '../useVoiceRooms';
import type { AuthUser } from '@/auth/authModel';
import { EMPTY_VOICE_CHAT_ROOM_STATE } from '../voiceChatTypes';
import { voiceWav } from '../../../test/voiceAudioFixture.cjs';

const user: AuthUser = { id: 'viewer', username: 'viewer', displayName: 'Viewer', avatar: 'initials', isDemo: false };
const attachment = { id: 'audio-file', name: 'voice.wav', type: 'audio' as const, mimeType: 'audio/wav', sizeBytes: 32044, url: '/fixture/voice.wav' };
const bytes = () => new Blob([voiceWav()], { type: 'audio/wav' });
type Loader = VoiceRoomChatController['downloadAttachmentBlob'];
const makeLoader = () => jest.fn<ReturnType<Loader>, Parameters<Loader>>(async () => bytes());
const saved = [Object.getOwnPropertyDescriptor(globalThis, 'OfflineAudioContext'), Object.getOwnPropertyDescriptor(URL, 'createObjectURL'), Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL')];
let number = 0;
const create = jest.fn(() => `blob:room-media-${++number}`), revoke = jest.fn();
function props(loader: VoiceRoomChatController['downloadAttachmentBlob'], roomId = 'lounge', viewer = user, draft = '') {
  const message = { id: 'voice-message', roomId, sequence: 1, senderId: 'peer', senderName: 'Peer', body: '', createdAt: '2026-11-29T00:00:00Z', voice: { audioUrl: '', durationSeconds: 1, attachment } };
  const chat = { downloadAttachmentBlob: loader, byRoomId: { [roomId]: { ...EMPTY_VOICE_CHAT_ROOM_STATE, loaded: true, items: [message] } }, draftsByRoomId: { [roomId]: draft },
    uploadAttachment: jest.fn(), sendMessage: jest.fn(), editMessage: jest.fn(), deleteMessage: jest.fn(), setDraft: jest.fn(), loadOlder: jest.fn(), reconcileNew: jest.fn(), loadInitial: jest.fn(),
  } as unknown as VoiceRoomChatController;
  const controller: VoiceRoomsController = { mode: 'local-preview', joinedRoomId: null, join: jest.fn(), leave: jest.fn(), toggleDevice: jest.fn(), streams: { audio: null, video: null }, pending: { audio: false, video: false }, errors: { audio: null, video: null } };
  return { room: { id: roomId, name: 'Lounge', description: '' }, controller, user: viewer, onBack: jest.fn(), chatOpen: true, chatEnabled: true, chat, profileDirectory: { peer: { displayName: 'Peer' } } };
}
beforeAll(() => {
  Object.defineProperty(globalThis, 'OfflineAudioContext', { configurable: true, value: class { async decodeAudioData() { return { duration: 1, numberOfChannels: 1 }; } } });
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: create });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revoke });
});
beforeEach(() => {
  create.mockClear(); revoke.mockClear();
  jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  jest.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
});
afterEach(() => { cleanup(); jest.restoreAllMocks(); });
afterAll(() => {
  ([[globalThis, 'OfflineAudioContext'], [URL, 'createObjectURL'], [URL, 'revokeObjectURL']] as const).forEach(([target, key], i) => {
    const descriptor = saved[i]; if (descriptor) Object.defineProperty(target, key, descriptor); else Reflect.deleteProperty(target, key);
  });
});
test('unrelated room parent renders keep the player, playback position and Blob URLs without downloading again', async () => {
  const loader = makeLoader(); const view = render(<VoiceRoomPanel {...props(loader)} />);
  const player = await screen.findByLabelText('Voice message from Peer') as HTMLAudioElement;
  const url = player.src; player.currentTime = .4; const urlCount = create.mock.calls.length;
  for (let i = 0; i < 12; i++) view.rerender(<VoiceRoomPanel {...props(loader, 'lounge', user, `Draft ${i}`)} />);
  expect(loader).toHaveBeenCalledTimes(1); expect(create).toHaveBeenCalledTimes(urlCount); expect(revoke).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Voice message from Peer')).toBe(player); expect(player.src).toBe(url); expect(player.currentTime).toBe(.4);
  expect(screen.queryByText('Loading voice message?')).not.toBeInTheDocument(); expect(player.pause).not.toHaveBeenCalled();
  view.unmount(); expect(player.pause).toHaveBeenCalled(); expect(player).not.toHaveAttribute('src');
  for (const result of create.mock.results) expect(revoke).toHaveBeenCalledWith(result.value);
});
test('room and account loader changes invalidate the source and actual unmount releases it', async () => {
  const loader = makeLoader(); const view = render(<VoiceRoomPanel {...props(loader)} />);
  const first = await screen.findByLabelText('Voice message from Peer'); const firstUrl = first.getAttribute('src');
  view.rerender(<VoiceRoomPanel {...props(loader, 'study-room')} />);
  await act(async () => {}); expect(loader).toHaveBeenCalledTimes(2); expect(loader.mock.calls[1]?.[0]).toBe('study-room'); expect(revoke).toHaveBeenCalledWith(firstUrl);
  const oldUrl = (await screen.findByLabelText('Voice message from Peer')).getAttribute('src'); const nextLoader = makeLoader();
  view.rerender(<VoiceRoomPanel {...props(nextLoader, 'study-room', { ...user, id: 'other-viewer' })} />);
  const currentPlayer = await screen.findByLabelText('Voice message from Peer'); expect(nextLoader).toHaveBeenCalledTimes(1); expect(revoke).toHaveBeenCalledWith(oldUrl);
  expect(currentPlayer).not.toHaveAttribute('src', oldUrl); view.unmount();
  for (const result of create.mock.results) expect(revoke).toHaveBeenCalledWith(result.value);
});
test('late attachment responses from a previous account cannot replace the current player', async () => {
  let resolve!: (blob: Blob) => void;
  const oldLoader = jest.fn<ReturnType<Loader>, Parameters<Loader>>((_room, _attachment, _signal) => new Promise<Blob>(done => { resolve = done; }));
  const view = render(<VoiceRoomPanel {...props(oldLoader)} />); const signal = oldLoader.mock.calls[0]![2] as AbortSignal;
  const nextLoader = makeLoader(); view.rerender(<VoiceRoomPanel {...props(nextLoader, 'lounge', { ...user, id: 'next-viewer' })} />);
  const player = await screen.findByLabelText('Voice message from Peer'); const url = player.getAttribute('src'); expect(signal.aborted).toBe(true);
  await act(async () => resolve(bytes())); expect(screen.getByLabelText('Voice message from Peer')).toBe(player); expect(player).toHaveAttribute('src', url);
  expect(nextLoader).toHaveBeenCalledTimes(1);
});
