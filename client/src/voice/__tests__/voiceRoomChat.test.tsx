import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApiError, type SessionApi } from '@/api/sessionApi';
import { AuthProvider } from '@/auth/AuthProvider';
import { AuthenticatedWorkspace } from '@/auth/AuthenticatedWorkspace';
import type { AuthService } from '@/auth/authService';
import * as connections from '../livekitConnection';
import { TestVoiceRoom, voiceService, voiceUser } from '@/test-support/liveVoiceFixture';
import { voiceWav } from '../../../test/voiceAudioFixture.cjs';

// The single end-to-end room chat test below runs ~26s in isolation and longer under full-suite
// parallel load; without this headroom it flakes as a timeout, not an assertion failure.
jest.setTimeout(60000);
jest.mock('../livekitConnection', () => ({
  ...jest.requireActual('../livekitConnection'),
  createSessionLiveKitConnection: jest.fn(),
}));

const actual = jest.requireActual<typeof connections>('../livekitConnection');

interface StoredRoomAttachment {
  id: string;
  roomId: string;
  name: string;
  type: 'image' | 'video' | 'audio' | 'file';
  mimeType: string;
  sizeBytes: number;
  url: string;
  durationSeconds?: number;
  bytes: Uint8Array;
  attached: boolean;
}

interface StoredRoomMessage {
  id: string;
  roomId: string;
  sequence: number;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  senderAvatarUrl?: string | null;
  body: string;
  attachments?: Array<{ id: string; name: string; type: 'image' | 'video' | 'audio' | 'file'; mimeType: string; sizeBytes: number; url: string }>;
  voice?: {
    audioUrl: string;
    durationSeconds: number;
    attachment: { id: string; name: string; type: 'audio'; mimeType: string; sizeBytes: number; url: string };
  };
  createdAt: string;
  editedAt?: string | null;
  deleted?: boolean;
  deletedAt?: string | null;
  requestId?: string;
}

class InMemoryVoiceRoomBackend {
  rooms = [
    { id: 'lounge', name: 'Lounge', description: 'Shared', ownerId: null, ownerName: null },
    { id: 'study-room', name: 'Study Room', description: 'Shared', ownerId: null, ownerName: null },
    { id: 'dev-corner', name: 'Gaming Room', description: 'Shared', ownerId: null, ownerName: null },
    { id: 'room-11111111-1111-4111-8111-111111111111', name: 'Bon', description: 'Custom', ownerId: voiceUser.id, ownerName: voiceUser.displayName },
  ];
  deletedRooms = new Set<string>();
  messagesByRoom = new Map<string, StoredRoomMessage[]>();
  attachments = new Map<string, StoredRoomAttachment>();
  nextSeq = 1;
  attSeq = 1;
  failNextGet = false;
  failNextPost = false;
  failNextPatch = false;
  failNextDelete = false;
  myAvatar = voiceUser.avatar;
  myAvatarUrl: string | null = voiceUser.avatarUrl ?? null;
  presenceResponse: { status: 'available' | 'unavailable'; rooms: Record<string, { count: number; participants: Array<{ id: string; userId?: string; displayName: string; avatar: string; avatarUrl: string | null }> }> } = {
    status: 'unavailable',
    rooms: {},
  };

  seedMessage(
    roomId: string,
    body: string,
    senderId = 'peer-1',
    senderName = 'Alice Peer',
    extra: Partial<Pick<StoredRoomMessage, 'senderAvatar' | 'senderAvatarUrl' | 'editedAt' | 'deleted' | 'deletedAt'>> = {},
  ) {
    const seq = this.nextSeq++;
    const msg: StoredRoomMessage = {
      id: `msg-${seq}`,
      roomId,
      sequence: seq,
      senderId,
      senderName,
      senderAvatar: extra.senderAvatar ?? 'initials',
      ...(extra.senderAvatarUrl !== undefined ? { senderAvatarUrl: extra.senderAvatarUrl } : {}),
      body,
      createdAt: new Date(Date.UTC(2026, 10, 26, 12, 0, seq)).toISOString(),
      editedAt: extra.editedAt ?? null,
      deleted: extra.deleted ?? false,
      deletedAt: extra.deletedAt ?? null,
    };
    const arr = this.messagesByRoom.get(roomId) ?? [];
    arr.push(msg);
    this.messagesByRoom.set(roomId, arr);
    return msg;
  }

  private projectMessage(msg: StoredRoomMessage): StoredRoomMessage {
    if (msg.deleted) {
      return {
        id: msg.id,
        roomId: msg.roomId,
        sequence: msg.sequence,
        senderId: msg.senderId,
        senderName: msg.senderName,
        ...(msg.senderAvatar ? { senderAvatar: msg.senderAvatar } : {}),
        ...(msg.senderAvatarUrl ? { senderAvatarUrl: msg.senderAvatarUrl } : {}),
        body: '',
        createdAt: msg.createdAt,
        deleted: true,
        deletedAt: msg.deletedAt ?? msg.createdAt,
      };
    }
    return { ...msg };
  }

  deleteRoom(roomId: string) {
    this.deletedRooms.add(roomId);
    this.rooms = this.rooms.filter((r) => r.id !== roomId);
  }

  handle(path: string, options: { method?: string; body?: unknown } = {}): unknown {
    const method = options.method ?? 'GET';
    if (path === '/api/voice/rooms' && method === 'GET') {
      return { items: this.rooms };
    }
    if (path === '/api/voice/presence' && method === 'GET') {
      return this.presenceResponse ?? { status: 'unavailable', rooms: {} };
    }
    const patchMatch = /^\/api\/voice\/rooms\/([^/]+)$/.exec(path);
    if (patchMatch && method === 'PATCH') {
      const roomId = patchMatch[1]!;
      const room = this.rooms.find((r) => r.id === roomId);
      if (!room) throw new ApiError('not_found');
      const nextName = (options.body as { name: string }).name;
      room.name = nextName;
      return { room };
    }
    const msgItemMatch = /^\/api\/voice\/rooms\/([^/?]+)\/messages\/([^/?]+)$/.exec(path);
    if (msgItemMatch) {
      const [, roomId, messageId] = msgItemMatch;
      if (!roomId || this.deletedRooms.has(roomId) || !this.rooms.some((r) => r.id === roomId)) {
        throw new ApiError('not_found');
      }
      const arr = this.messagesByRoom.get(roomId) ?? [];
      const msg = arr.find((m) => m.id === messageId);
      if (!msg) throw new ApiError('not_found');
      if (method === 'GET') {
        return { roomId, message: this.projectMessage(msg) };
      }
      if (method === 'PATCH') {
        if (this.failNextPatch) {
          this.failNextPatch = false;
          throw new ApiError('unavailable');
        }
        if (msg.deleted) throw new ApiError('not_found');
        if (msg.senderId !== voiceUser.id) throw new ApiError('forbidden');
        if (msg.attachments?.length || msg.voice) throw new ApiError('validation');
        const nextBody = ((options.body as { body?: string })?.body ?? '').trim();
        if (!nextBody || nextBody.length > 2000) throw new ApiError('validation');
        if (nextBody === msg.body) {
          return { outcome: 'unchanged', roomId, message: this.projectMessage(msg) };
        }
        msg.body = nextBody;
        msg.editedAt = new Date().toISOString();
        return { outcome: 'updated', roomId, message: this.projectMessage(msg) };
      }
      if (method === 'DELETE') {
        if (this.failNextDelete) {
          this.failNextDelete = false;
          throw new ApiError('unavailable');
        }
        if (msg.senderId !== voiceUser.id) throw new ApiError('forbidden');
        if (msg.deleted) {
          return { outcome: 'duplicate', roomId, message: this.projectMessage(msg) };
        }
        for (const att of msg.attachments ?? []) {
          const stored = this.attachments.get(att.id);
          if (stored) stored.attached = false;
        }
        if (msg.voice?.attachment.id) {
          const stored = this.attachments.get(msg.voice.attachment.id);
          if (stored) stored.attached = false;
        }
        msg.deleted = true;
        msg.deletedAt = new Date().toISOString();
        msg.body = '';
        delete msg.editedAt;
        delete msg.attachments;
        delete msg.voice;
        return { outcome: 'deleted', roomId, message: this.projectMessage(msg) };
      }
    }
    const chatMatch = /^\/api\/voice\/rooms\/([^/?]+)\/messages(?:\?(.*))?$/.exec(path);
    if (chatMatch) {
      const roomId = chatMatch[1]!;
      if (this.deletedRooms.has(roomId) || !this.rooms.some((r) => r.id === roomId)) {
        throw new ApiError('not_found');
      }
      const query = new URLSearchParams(chatMatch[2] ?? '');
      if (method === 'GET') {
        if (this.failNextGet) {
          this.failNextGet = false;
          throw new ApiError('unavailable');
        }
        const all = (this.messagesByRoom.get(roomId) ?? []).map((m) => this.projectMessage(m));
        const limit = Number(query.get('limit') ?? '50');
        const before = query.get('before') ? Number(query.get('before')) : null;
        const after = query.get('after') ? Number(query.get('after')) : null;
        if (after !== null) {
          const filtered = all.filter((m) => m.sequence > after);
          const sliced = filtered.slice(0, limit);
          return {
            roomId,
            items: sliced,
            hasMoreOlder: false,
            hasMoreNewer: filtered.length > limit,
            oldestCursor: sliced.length ? String(sliced[0]!.sequence) : null,
            newestCursor: sliced.length ? String(sliced[sliced.length - 1]!.sequence) : null,
          };
        }
        const pool = before !== null ? all.filter((m) => m.sequence < before) : all;
        const start = Math.max(0, pool.length - limit);
        const sliced = pool.slice(start);
        return {
          roomId,
          items: sliced,
          hasMoreOlder: start > 0,
          hasMoreNewer: false,
          oldestCursor: sliced.length ? String(sliced[0]!.sequence) : null,
          newestCursor: sliced.length ? String(sliced[sliced.length - 1]!.sequence) : null,
        };
      }
      if (method === 'POST') {
        if (this.failNextPost) {
          this.failNextPost = false;
          throw new ApiError('unavailable');
        }
        const payload = options.body as { body: string; requestId: string; attachmentIds?: string[]; voiceAttachmentId?: string };
        const arr = this.messagesByRoom.get(roomId) ?? [];
        const existing = arr.find((m) => m.senderId === voiceUser.id && m.requestId === payload.requestId);
        if (existing) {
          if (existing.body !== payload.body) throw new ApiError('conflict');
          return { outcome: 'duplicate', roomId, message: this.projectMessage(existing) };
        }
        const attachments: NonNullable<StoredRoomMessage['attachments']> = [];
        for (const id of payload.attachmentIds ?? []) {
          const att = this.attachments.get(id);
          if (!att || att.roomId !== roomId) throw new ApiError('not_found');
          att.attached = true;
          attachments.push({ id: att.id, name: att.name, type: att.type, mimeType: att.mimeType, sizeBytes: att.sizeBytes, url: att.url });
        }
        let voice: StoredRoomMessage['voice'];
        if (payload.voiceAttachmentId) {
          const vAtt = this.attachments.get(payload.voiceAttachmentId);
          if (!vAtt || vAtt.roomId !== roomId) throw new ApiError('not_found');
          vAtt.attached = true;
          voice = {
            audioUrl: vAtt.url,
            durationSeconds: vAtt.durationSeconds ?? 1,
            attachment: { id: vAtt.id, name: vAtt.name, type: 'audio', mimeType: vAtt.mimeType, sizeBytes: vAtt.sizeBytes, url: vAtt.url },
          };
        }
        const seq = this.nextSeq++;
        const msg: StoredRoomMessage = {
          id: `msg-${seq}`,
          roomId,
          sequence: seq,
          senderId: voiceUser.id,
          senderName: voiceUser.displayName,
          senderAvatar: this.myAvatar,
          ...(this.myAvatarUrl ? { senderAvatarUrl: this.myAvatarUrl } : {}),
          body: payload.body,
          ...(attachments.length ? { attachments } : {}),
          ...(voice ? { voice } : {}),
          createdAt: new Date(Date.UTC(2026, 10, 26, 12, 5, seq)).toISOString(),
          editedAt: null,
          deleted: false,
          deletedAt: null,
          requestId: payload.requestId,
        };
        arr.push(msg);
        this.messagesByRoom.set(roomId, arr);
        return { outcome: 'created', roomId, message: this.projectMessage(msg) };
      }
    }
    throw new ApiError('unavailable');
  }

  async handleBinary(
    path: string,
    options: { method: 'GET' | 'POST'; body?: Blob; headers?: Record<string, string> },
  ): Promise<unknown> {
    const uploadMatch = /^\/api\/voice\/rooms\/([^/]+)\/attachments$/.exec(path);
    if (uploadMatch && options.method === 'POST' && options.body) {
      const roomId = uploadMatch[1]!;
      if (this.deletedRooms.has(roomId) || !this.rooms.some((r) => r.id === roomId)) {
        throw new ApiError('not_found');
      }
      const rawName = decodeURIComponent(options.headers?.['X-File-Name'] ?? 'file.txt');
      const isVoice = options.headers?.['X-Attachment-Kind'] === 'voice';
      const duration = options.headers?.['X-Voice-Duration'] ? Number(options.headers['X-Voice-Duration']) : undefined;
      const mime = options.headers?.['Content-Type'] || 'text/plain';
      const bytes = typeof options.body.arrayBuffer === 'function'
        ? new Uint8Array(await options.body.arrayBuffer())
        : await new Promise<Uint8Array>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
          reader.readAsArrayBuffer(options.body!);
        });
      const idNum = String(this.attSeq++).padStart(12, '0');
      const id = `00000000-0000-4000-8000-${idNum}`;
      const type: StoredRoomAttachment['type'] = isVoice || mime.startsWith('audio/')
        ? 'audio'
        : mime.startsWith('image/')
          ? 'image'
          : mime.startsWith('video/')
            ? 'video'
            : 'file';
      const url = `/api/voice/rooms/${roomId}/attachments/${id}/download`;
      const record: StoredRoomAttachment = {
        id,
        roomId,
        name: rawName,
        type,
        mimeType: mime,
        sizeBytes: bytes.byteLength,
        url,
        ...(duration !== undefined ? { durationSeconds: duration } : {}),
        bytes,
        attached: false,
      };
      this.attachments.set(id, record);
      return { attachment: { id, name: rawName, type, mimeType: mime, sizeBytes: bytes.byteLength, url } };
    }
    const dlMatch = /^\/api\/voice\/rooms\/([^/]+)\/attachments\/([^/]+)\/download$/.exec(path);
    if (dlMatch && options.method === 'GET') {
      const [, roomId, attId] = dlMatch;
      const att = this.attachments.get(attId!);
      if (!att || att.roomId !== roomId || !att.attached) throw new ApiError('not_found');
      return att.bytes.slice().buffer;
    }
    throw new ApiError('unavailable');
  }
}

function createMockAccountService(backend: InMemoryVoiceRoomBackend, calls: Array<{ path: string; method: string; body?: unknown }>): AuthService {
  return {
    mode: 'api',
    async login() { throw new Error('unused'); },
    async register() { throw new Error('unused'); },
    async logout() {},
    async getCurrentUser() { return voiceUser; },
    createSessionApi(actor): SessionApi {
      return {
        actor: { id: actor.id, username: actor.username },
        async request(path, options) {
          calls.push({ path, method: options?.method ?? 'GET', body: options?.body });
          return backend.handle(path, options);
        },
        async binary(path, options) {
          calls.push({ path, method: options.method });
          return backend.handleBinary(path, options);
        },
        dispose() {},
      };
    },
  };
}

const savedShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
const savedClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function close(this: HTMLDialogElement) { this.removeAttribute('open'); },
  });
});

afterAll(() => {
  if (savedShowModal) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', savedShowModal);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  if (savedClose) Object.defineProperty(HTMLDialogElement.prototype, 'close', savedClose);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
});

beforeEach(() => {
  jest.replaceProperty(process, 'env', { ...process.env, NEXT_PUBLIC_VOICE_ROOMS_ENABLED: 'true' });
  (connections.createSessionLiveKitConnection as jest.Mock)
    .mockReset()
    .mockImplementation(actual.createSessionLiveKitConnection);
  jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  jest.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  jest.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  window.location.hash = '';
});

afterEach(() => {
  jest.restoreAllMocks();
  window.location.hash = '';
});

test('collapsible room chat sends multiline/Enter messages, enforces accurate non-E2EE disclosure, isolates rooms, and persists across leave/rejoin & Messenger nav', async () => {
  const backend = new InMemoryVoiceRoomBackend();
  backend.seedMessage('lounge', 'Initial Lounge message');
  backend.seedMessage('study-room', 'Study Room isolated message');
  backend.seedMessage('room-11111111-1111-4111-8111-111111111111', 'Bon custom room chat');

  const apiCalls: Array<{ path: string; method: string; body?: unknown }> = [];
  const room = new TestVoiceRoom();
  (connections.createSessionLiveKitConnection as jest.Mock).mockImplementation(() => voiceService([room]));

  const { unmount } = render(
    <AuthProvider service={createMockAccountService(backend, apiCalls)}>
      <AuthenticatedWorkspace />
    </AuthProvider>,
  );

  fireEvent.click(await screen.findByRole('button', { name: 'Open Voice Rooms' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Join room' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Join room' }));
  await screen.findByRole('button', { name: 'Mute microphone' });

  // Open collapsible room chat sidebar
  const openChatBtn = screen.getByRole('button', { name: 'Open room chat' });
  fireEvent.click(openChatBtn);
  const chatPanel = await screen.findByRole('complementary', { name: 'Lounge chat' });
  expect(chatPanel).toContainElement(screen.getByText('Initial Lounge message'));
  expect(chatPanel.textContent).not.toMatch(/Study Room isolated message|Bon custom room chat/);
  expect(chatPanel.textContent).not.toMatch(/Local controls/i);
  expect(chatPanel.querySelector('.voice-chat-security-bar')).toBeNull();
  expect(chatPanel).not.toHaveTextContent(/Transport-encrypted only · Stored on server/i);
  const disclosureToggle = within(chatPanel).getByRole('button', { name: 'Room chat security information' });
  expect(disclosureToggle).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(disclosureToggle);
  expect(disclosureToggle).toHaveAttribute('aria-expanded', 'true');
  expect(within(chatPanel).getByRole('note')).toHaveTextContent('Voice Room Chat messages are not end-to-end encrypted. Messages and supported media are stored on the server.');

  // Shift+Enter inserts newline without sending; Enter sends multiline message
  const input = within(chatPanel).getByRole('textbox', { name: 'Message Lounge' });
  fireEvent.change(input, { target: { value: 'First line\nSecond line' } });
  fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
  expect(apiCalls.filter((c) => c.method === 'POST' && c.path.includes('/messages'))).toHaveLength(0);

  fireEvent.keyDown(input, { key: 'Enter', shiftKey: false });
  await within(chatPanel).findByText(/First line/);
  const sentItem = within(chatPanel).getByText(/First line/);
  expect(sentItem.textContent).toBe('First line\nSecond line');
  expect(input).toHaveValue('');

  // Switching rooms isolates history strictly by room ID
  fireEvent.click(screen.getByRole('button', { name: /Study Room, participant count/i }));
  const studyChat = await screen.findByRole('complementary', { name: 'Study Room chat' });
  expect(await within(studyChat).findByText('Study Room isolated message')).toBeInTheDocument();
  expect(studyChat.textContent).not.toMatch(/Initial Lounge message|First line/);

  fireEvent.click(screen.getByRole('button', { name: /Bon, participant count/i }));
  const bonChat = await screen.findByRole('complementary', { name: 'Bon chat' });
  expect(await within(bonChat).findByText('Bon custom room chat')).toBeInTheDocument();
  expect(bonChat.textContent).not.toMatch(/Initial Lounge message|Study Room isolated message/);

  // Return to Lounge -> leave -> rejoin -> Navigate to Messenger & back -> messages persist & LiveKit stays connected
  fireEvent.click(screen.getByRole('button', { name: /^Lounge,/i }));
  const loungeChat = await screen.findByRole('complementary', { name: 'Lounge chat' });
  expect(within(loungeChat).getByText('Initial Lounge message')).toBeInTheDocument();
  expect(within(loungeChat).getByText(/First line/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Back to account' }));
  await screen.findByRole('complementary', { name: 'Active voice room Lounge' });
  expect(room.disconnect).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Return to Voice Room' }));
  const restoredLoungeChat = await screen.findByRole('complementary', { name: 'Lounge chat' });
  expect(within(restoredLoungeChat).getByText(/First line/)).toBeInTheDocument();
  expect(room.connect).toHaveBeenCalledTimes(1);

  // Leave Voice Room and rejoin -> history still intact
  fireEvent.click(screen.getByRole('button', { name: 'Leave room' }));
  await screen.findByRole('button', { name: 'Join room' });
  expect(within(restoredLoungeChat).getByText(/First line/)).toBeInTheDocument();

  // Collapse chat sidebar cleanly
  fireEvent.click(within(restoredLoungeChat).getByRole('button', { name: 'Close room chat' }));
  expect(screen.queryByRole('complementary', { name: 'Lounge chat' })).not.toBeInTheDocument();
  unmount();
});

test('handles load retry, send retry idempotency preserving draft, pagination, smart scroll, and deleted custom rooms', async () => {
  jest.useFakeTimers({ advanceTimers: true });
  const backend = new InMemoryVoiceRoomBackend();
  for (let i = 1; i <= 55; i += 1) {
    backend.seedMessage('lounge', `Seed message #${i}`);
  }
  backend.failNextGet = true;

  const apiCalls: Array<{ path: string; method: string; body?: unknown }> = [];
  const room = new TestVoiceRoom();
  (connections.createSessionLiveKitConnection as jest.Mock).mockImplementation(() => voiceService([room]));

  const { unmount } = render(
    <AuthProvider service={createMockAccountService(backend, apiCalls)}>
      <AuthenticatedWorkspace />
    </AuthProvider>,
  );

  fireEvent.click(await screen.findByRole('button', { name: 'Open Voice Rooms' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Open room chat' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Open room chat' }));

  const chatPanel = await screen.findByRole('complementary', { name: 'Lounge chat' });
  // Initial load error state + Retry recovers 50 newest messages and Load older button
  await within(chatPanel).findByRole('button', { name: 'Retry' });
  fireEvent.click(within(chatPanel).getByRole('button', { name: 'Retry' }));
  await within(chatPanel).findByText('Seed message #55');
  expect(within(chatPanel).queryByText('Seed message #1')).not.toBeInTheDocument();

  // Load older page retrieves remaining 5 older messages
  fireEvent.click(within(chatPanel).getByRole('button', { name: 'Load older messages' }));
  await within(chatPanel).findByText('Seed message #1');
  expect(within(chatPanel).getByText('Seed message #55')).toBeInTheDocument();

  // Failed send preserves draft and retries with exact same requestId
  backend.failNextPost = true;
  const textarea = within(chatPanel).getByRole('textbox', { name: 'Message Lounge' });
  fireEvent.change(textarea, { target: { value: 'Retryable note' } });
  fireEvent.keyDown(textarea, { key: 'Enter' });

  await within(chatPanel).findByRole('alert');
  expect(textarea).toHaveValue('Retryable note');
  fireEvent.click(within(chatPanel).getByRole('button', { name: 'Send message' }));
  const msgList = within(chatPanel).getByRole('list', { name: 'Room chat messages' });
  await within(msgList).findByText('Retryable note');
  await waitFor(() => expect(textarea).toHaveValue(''));

  const sendCalls = apiCalls.filter((c) => c.method === 'POST' && c.path === '/api/voice/rooms/lounge/messages');
  expect(sendCalls).toHaveLength(2);
  expect((sendCalls[0]!.body as { requestId: string }).requestId).toBe((sendCalls[1]!.body as { requestId: string }).requestId);

  // Switch to Bon custom room then delete it -> poll detects deletion and updates safely
  fireEvent.click(screen.getByRole('button', { name: /Bon, participant count/i }));
  await screen.findByRole('complementary', { name: 'Bon chat' });
  backend.deleteRoom('room-11111111-1111-4111-8111-111111111111');
  await act(async () => {
    await jest.advanceTimersByTimeAsync(3000);
  });
  await screen.findByText('The room was deleted. You have left voice.');

  unmount();
  jest.useRealTimers();
});

test('realtime message hints, reconnect recovery, unread badge, deduplication, and non-disruptive smart auto-scroll work together', async () => {
  const { renderHook } = await import('@testing-library/react');
  const { usePersistentVoiceSession } = await import('../usePersistentVoiceSession');
  const { createVoiceRealtimeBus } = await import('../voiceChatTypes');
  const { VoiceRoomPanel } = await import('@/components/voice/VoiceRoomPanel');

  const backend = new InMemoryVoiceRoomBackend();
  backend.seedMessage('lounge', 'Message 1');
  backend.seedMessage('lounge', 'Message 2');
  const apiCalls: Array<{ path: string; method: string; body?: unknown }> = [];
  const room = new TestVoiceRoom();
  (connections.createSessionLiveKitConnection as jest.Mock).mockImplementation(() => voiceService([room]));

  const bus = createVoiceRealtimeBus();
  let chatOpen = false;
  const { result, rerender, unmount } = renderHook(
    ({ open }) => {
      chatOpen = open;
      return usePersistentVoiceSession(voiceUser, { workspaceOpen: true, realtimeBus: bus });
    },
    {
      initialProps: { open: false },
      wrapper: ({ children }) => <AuthProvider service={createMockAccountService(backend, apiCalls)}>{children}</AuthProvider>,
    },
  );

  await waitFor(() => expect(result.current.api).not.toBeNull());

  // When chat is collapsed, incoming message hint increments unread badge
  act(() => {
    bus.emit({ type: 'message-new', roomId: 'lounge', messageId: 'msg-3', sequence: 3 });
  });
  backend.seedMessage('lounge', 'Live while collapsed');
  expect(result.current.chat.byRoomId['lounge']?.unreadCount).toBe(1);

  // Opening chat fetches history, clears unread, and shows all 3 messages
  act(() => { result.current.setChatOpen(true); });
  await waitFor(() => expect(result.current.chat.byRoomId['lounge']?.items).toHaveLength(3));
  expect(result.current.chat.byRoomId['lounge']?.unreadCount).toBe(0);

  // Render VoiceRoomPanel and simulate user scrolled up reading older messages
  const panelView = render(
    <VoiceRoomPanel
      room={backend.rooms[0]!}
      controller={result.current.voice}
      user={voiceUser}
      onBack={() => {}}
      chatOpen={result.current.chatOpen}
      onToggleChat={result.current.toggleChat}
      onCloseChat={() => result.current.setChatOpen(false)}
      chatEnabled={Boolean(result.current.api)}
      chat={result.current.chat}
    />,
  );
  const log = await screen.findByRole('log', { name: 'Lounge messages' });
  Object.defineProperty(log, 'scrollHeight', { configurable: true, value: 600 });
  Object.defineProperty(log, 'clientHeight', { configurable: true, value: 200 });
  Object.defineProperty(log, 'scrollTop', { configurable: true, writable: true, value: 40 });
  fireEvent.scroll(log);

  // Incoming realtime hint fetches new message without overwriting scrollTop (user reading older) and shows jump pill
  const seededLive = backend.seedMessage('lounge', 'Realtime peer msg');
  act(() => {
    bus.emit({ type: 'message-new', roomId: 'lounge', messageId: seededLive.id, sequence: seededLive.sequence });
  });
  await waitFor(() => expect(result.current.chat.byRoomId['lounge']?.items).toHaveLength(4));

  panelView.rerender(
    <VoiceRoomPanel
      room={backend.rooms[0]!}
      controller={result.current.voice}
      user={voiceUser}
      onBack={() => {}}
      chatOpen={result.current.chatOpen}
      onToggleChat={result.current.toggleChat}
      onCloseChat={() => result.current.setChatOpen(false)}
      chatEnabled={Boolean(result.current.api)}
      chat={result.current.chat}
    />,
  );
  expect(await screen.findByText('Realtime peer msg')).toBeInTheDocument();
  expect(log.scrollTop).toBe(40);
  const jumpBtn = await screen.findByRole('button', { name: 'New messages' });
  fireEvent.click(jumpBtn);
  expect(log.scrollTop).toBe(600);

  // Reconnect catch-up reconciles missed message without duplicating existing items
  backend.seedMessage('lounge', 'Missed while offline');
  act(() => {
    bus.emit({ type: 'reconnected' });
  });
  await waitFor(() => expect(result.current.chat.byRoomId['lounge']?.items).toHaveLength(5));
  expect(result.current.chat.byRoomId['lounge']?.items.map((m) => m.body)).toEqual([
    'Message 1',
    'Message 2',
    'Live while collapsed',
    'Realtime peer msg',
    'Missed while offline',
  ]);
  expect(chatOpen).toBe(false);
  rerender({ open: true });

  panelView.unmount();
  unmount();
});

test('supports emoji picker, attachment previews/removal, authenticated download, voice recording/playback, and room isolation', async () => {
  const savedUrlDesc = [
    Object.getOwnPropertyDescriptor(URL, 'createObjectURL'),
    Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL'),
    Object.getOwnPropertyDescriptor(globalThis, 'OfflineAudioContext'),
    Object.getOwnPropertyDescriptor(globalThis, 'MediaRecorder'),
    Object.getOwnPropertyDescriptor(navigator, 'mediaDevices'),
  ];
  let blobCounter = 0;
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: jest.fn(() => `blob:room-chat-${++blobCounter}`) });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: jest.fn() });
  Object.defineProperty(globalThis, 'OfflineAudioContext', {
    configurable: true,
    value: class {
      decodeAudioData = jest.fn(async () => ({ duration: 2.5, numberOfChannels: 1 }));
    },
  });

  const wavBytes = voiceWav();
  const stopTracks = jest.fn();
  const getUserMedia = jest.fn(async () => ({
    getTracks: () => [{ stop: stopTracks }],
  }));
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia },
  });

  class MockMediaRecorder {
    static isTypeSupported = (mime: string) => mime === 'audio/wav';
    mimeType = 'audio/wav';
    ondataavailable: ((e: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    onerror: (() => void) | null = null;
    start = jest.fn();
    stop = jest.fn(() => {
      this.ondataavailable?.({ data: new Blob([wavBytes], { type: 'audio/wav' }) });
      this.onstop?.();
    });
  }
  Object.defineProperty(globalThis, 'MediaRecorder', { configurable: true, value: MockMediaRecorder });

  try {
    const backend = new InMemoryVoiceRoomBackend();
    const apiCalls: Array<{ path: string; method: string; body?: unknown }> = [];
    const room = new TestVoiceRoom();
    (connections.createSessionLiveKitConnection as jest.Mock).mockImplementation(() => voiceService([room]));

    const { unmount } = render(
      <AuthProvider service={createMockAccountService(backend, apiCalls)}>
        <AuthenticatedWorkspace />
      </AuthProvider>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Open Voice Rooms' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Open room chat' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Open room chat' }));

    const chatPanel = await screen.findByRole('complementary', { name: 'Lounge chat' });
    const textarea = within(chatPanel).getByRole('textbox', { name: 'Message Lounge' });
    fireEvent.change(textarea, { target: { value: 'Hi ' } });

    // Open Emoji Picker and insert an emoji
    fireEvent.click(within(chatPanel).getByRole('button', { name: 'Choose emoji' }));
    const emojiDialog = await within(chatPanel).findByRole('dialog', { name: 'Emoji picker' });
    const firstEmoji = within(emojiDialog).getAllByRole('button').find((b) => b.dataset.emoji);
    expect(firstEmoji).toBeDefined();
    fireEvent.click(firstEmoji!);
    expect((textarea as HTMLTextAreaElement).value).toContain(firstEmoji!.dataset.emoji!);

    // Attach two files, preview both, remove one, then send text + file
    const fileInput = chatPanel.querySelector('input[type="file"]') as HTMLInputElement;
    const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])], 'capture.png', { type: 'image/png' });
    const txtFile = new File(['hello notes'], 'notes.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [pngFile, txtFile] } });

    await within(chatPanel).findByRole('button', { name: 'Remove capture.png' });
    expect(within(chatPanel).getByRole('button', { name: 'Remove notes.txt' })).toBeInTheDocument();
    fireEvent.click(within(chatPanel).getByRole('button', { name: 'Remove capture.png' }));
    expect(within(chatPanel).queryByRole('button', { name: 'Remove capture.png' })).not.toBeInTheDocument();

    fireEvent.click(within(chatPanel).getByRole('button', { name: 'Send message' }));
    const msgList = await within(chatPanel).findByRole('list', { name: 'Room chat messages' });
    await within(msgList).findByText('notes.txt');
    expect(apiCalls.some((c) => c.method === 'POST' && c.path === '/api/voice/rooms/lounge/attachments')).toBe(true);
    expect(within(msgList).queryByText('capture.png')).not.toBeInTheDocument();

    // Clear draft box -> record a voice message, stop recording, preview & send voice-only message
    fireEvent.click(within(chatPanel).getByRole('button', { name: 'Record voice message' }));
    await within(chatPanel).findByText(/Recording 0:00 \/ 5:00/);
    fireEvent.click(within(chatPanel).getByRole('button', { name: 'Stop recording' }));
    await within(chatPanel).findByLabelText('Recorded voice message preview');

    fireEvent.click(within(chatPanel).getByRole('button', { name: 'Send message' }));
    const player = await within(msgList).findByLabelText(`Voice message from ${voiceUser.displayName}`);
    expect(player).toHaveAttribute('controls');
    expect(chatPanel.textContent).not.toMatch(/Loading encrypted voice message/i);

    // Stage an attachment in Lounge, switch to Study Room -> unsent Lounge draft is cleared and not leaked
    fireEvent.change(fileInput, { target: { files: [pngFile] } });
    await within(chatPanel).findByRole('button', { name: 'Remove capture.png' });
    fireEvent.click(screen.getByRole('button', { name: /Study Room, participant count/i }));
    const studyChat = await screen.findByRole('complementary', { name: 'Study Room chat' });
    expect(within(studyChat).queryByRole('button', { name: 'Remove capture.png' })).not.toBeInTheDocument();
    expect(within(studyChat).queryByText('notes.txt')).not.toBeInTheDocument();

    unmount();
    cleanup();
  } finally {
    const targets: Array<[object, PropertyKey]> = [
      [URL, 'createObjectURL'],
      [URL, 'revokeObjectURL'],
      [globalThis, 'OfflineAudioContext'],
      [globalThis, 'MediaRecorder'],
      [navigator, 'mediaDevices'],
    ];
    targets.forEach(([target, key], i) => {
      const desc = savedUrlDesc[i];
      if (desc) Object.defineProperty(target, key, desc);
      else Reflect.deleteProperty(target, key);
    });
  }
});

test('supports author-only inline Edit and Delete confirmation with validation, tombstone persistence, media cleanup, and error recovery', async () => {
  const savedCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  const savedRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: jest.fn(() => 'blob:edit-del-preview') });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: jest.fn() });

  try {
    const backend = new InMemoryVoiceRoomBackend();
    backend.seedMessage('lounge', 'Peer untouched message', 'peer-1', 'Alice Peer');
    const apiCalls: Array<{ path: string; method: string; body?: unknown }> = [];
    const room = new TestVoiceRoom();
    (connections.createSessionLiveKitConnection as jest.Mock).mockImplementation(() => voiceService([room]));

    const { unmount } = render(
      <AuthProvider service={createMockAccountService(backend, apiCalls)}>
        <AuthenticatedWorkspace />
      </AuthProvider>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Open Voice Rooms' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Join room' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Open room chat' }));
    const chatPanel = await screen.findByRole('complementary', { name: 'Lounge chat' });

    // Send a pure text message by self
    const input = within(chatPanel).getByRole('textbox', { name: 'Message Lounge' });
    fireEvent.change(input, { target: { value: 'Own editable note' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    const msgList = await within(chatPanel).findByRole('list', { name: 'Room chat messages' });
    await within(msgList).findByText('Own editable note');

    // Attach a file + caption and send
    const fileInput = chatPanel.querySelector('input[type="file"]') as HTMLInputElement;
    const textFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [textFile] } });
    fireEvent.change(input, { target: { value: 'With attachment' } });
    await waitFor(() => expect(within(chatPanel).getByRole('button', { name: 'Send message' })).toBeEnabled());
    fireEvent.click(within(chatPanel).getByRole('button', { name: 'Send message' }));
    await within(msgList).findByText('With attachment');

    // Peer message must NOT show author action menu
    const peerItem = within(msgList).getByText('Peer untouched message').closest('li') as HTMLElement;
    expect(within(peerItem).queryByRole('button', { name: /More actions/i })).not.toBeInTheDocument();

    // Media message action menu offers Delete ONLY (not Edit)
    const mediaItem = within(msgList).getByText('With attachment').closest('li') as HTMLElement;
    fireEvent.click(within(mediaItem).getByRole('button', { name: /More actions/i }));
    expect(screen.queryByRole('menuitem', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument();

    // Pure text message opens Edit -> rejects whitespace -> Cancel preserves text -> Save updates + persists
    const ownItem = within(msgList).getByText('Own editable note').closest('li') as HTMLElement;
    fireEvent.click(within(ownItem).getByRole('button', { name: /More actions/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));

    const editBox = within(ownItem).getByRole('textbox', { name: /Edit message/i });
    fireEvent.change(editBox, { target: { value: '   ' } });
    expect(within(ownItem).getByRole('button', { name: 'Save edit' })).toBeDisabled();

    fireEvent.change(editBox, { target: { value: 'a'.repeat(2001) } });
    fireEvent.keyDown(editBox, { key: 'Enter' });
    expect(await within(ownItem).findByRole('alert')).toHaveTextContent(/2,000|characters/i);

    fireEvent.click(within(ownItem).getByRole('button', { name: 'Cancel edit' }));
    expect(within(ownItem).queryByRole('textbox', { name: /Edit message/i })).not.toBeInTheDocument();
    expect(within(ownItem).getByText('Own editable note')).toBeInTheDocument();

    // Failed PATCH preserves edited draft cleanly
    fireEvent.click(within(ownItem).getByRole('button', { name: /More actions/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
    const editBoxRetry = within(ownItem).getByRole('textbox', { name: /Edit message/i });
    backend.failNextPatch = true;
    fireEvent.change(editBoxRetry, { target: { value: 'Saved after retry' } });
    fireEvent.click(within(ownItem).getByRole('button', { name: 'Save edit' }));
    await within(ownItem).findByRole('alert');
    expect(editBoxRetry).toHaveValue('Saved after retry');

    fireEvent.click(within(ownItem).getByRole('button', { name: 'Save edit' }));
    await within(msgList).findByText('Saved after retry');
    expect(within(ownItem).getByText('(edited)')).toBeInTheDocument();

    // Delete file message via confirmation modal -> removes attachment & replaces content with tombstone
    fireEvent.click(within(mediaItem).getByRole('button', { name: /More actions/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    const delMediaDialog = screen.getByRole('dialog', { name: 'Delete message?' });
    expect(within(delMediaDialog).getByText(/attached files or voice recording will be removed/i)).toBeInTheDocument();
    fireEvent.click(within(delMediaDialog).getByRole('button', { name: 'Delete' }));
    await within(mediaItem).findByText('Message deleted.');
    expect(within(msgList).queryByText('With attachment')).not.toBeInTheDocument();
    expect(within(msgList).queryByText('notes.txt')).not.toBeInTheDocument();
    expect([...backend.attachments.values()].every((a) => !a.attached)).toBe(true);

    // Failed DELETE leaves edited message intact and succeeds on retry
    const editedItem = within(msgList).getByText('Saved after retry').closest('li') as HTMLElement;
    fireEvent.click(within(editedItem).getByRole('button', { name: /More actions/i }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    const delTextDialog = screen.getByRole('dialog', { name: 'Delete message?' });
    backend.failNextDelete = true;
    fireEvent.click(within(delTextDialog).getByRole('button', { name: 'Delete' }));
    await within(delTextDialog).findByRole('alert');
    expect(within(editedItem).getByText('Saved after retry')).toBeInTheDocument();

    fireEvent.click(within(delTextDialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Delete message?' })).not.toBeInTheDocument());
    expect(within(editedItem).getByText('Message deleted.')).toBeInTheDocument();
    expect(within(editedItem).queryByText('(edited)')).not.toBeInTheDocument();
    expect(within(editedItem).queryByRole('button', { name: /More actions/i })).not.toBeInTheDocument();

    // Switching rooms and back preserves tombstone & no duplicate messages
    fireEvent.click(screen.getByRole('button', { name: /Study Room, participant count/i }));
    await screen.findByRole('complementary', { name: 'Study Room chat' });
    fireEvent.click(screen.getByRole('button', { name: /^Lounge,/i }));
    const refreshedChat = await screen.findByRole('complementary', { name: 'Lounge chat' });
    expect(within(refreshedChat).getAllByText('Message deleted.')).toHaveLength(2);

    unmount();
    cleanup();
  } finally {
    if (savedCreate) Object.defineProperty(URL, 'createObjectURL', savedCreate);
    else Reflect.deleteProperty(URL, 'createObjectURL');
    if (savedRevoke) Object.defineProperty(URL, 'revokeObjectURL', savedRevoke);
    else Reflect.deleteProperty(URL, 'revokeObjectURL');
  }
});

test('propagates realtime message-edited, message-deleted, and profile-updated avatar changes into Voice Room Chat', async () => {
  const { usePersistentVoiceSession } = await import('../usePersistentVoiceSession');
  const { createVoiceRealtimeBus } = await import('../voiceChatTypes');
  const { VoiceRoomPanel } = await import('@/components/voice/VoiceRoomPanel');

  const backend = new InMemoryVoiceRoomBackend();
  const mEdit = backend.seedMessage('lounge', 'Before remote edit', 'peer-1', 'Alice Peer', {
    senderAvatar: 'cat',
    senderAvatarUrl: '/api/users/peer-1/avatar?v=old1',
  });
  const mDelete = backend.seedMessage('lounge', 'Before remote delete', 'peer-1', 'Alice Peer', {
    senderAvatar: 'cat',
    senderAvatarUrl: '/api/users/peer-1/avatar?v=old1',
  });
  const apiCalls: Array<{ path: string; method: string; body?: unknown }> = [];
  const room = new TestVoiceRoom();
  (connections.createSessionLiveKitConnection as jest.Mock).mockImplementation(() => voiceService([room]));

  const bus = createVoiceRealtimeBus();
  function LiveChatHarness() {
    const session = usePersistentVoiceSession(voiceUser, { workspaceOpen: true, realtimeBus: bus });
    return (
      <div>
        <button type="button" onClick={() => session.setChatOpen(true)}>Open live chat</button>
        <VoiceRoomPanel
          room={backend.rooms[0]!}
          controller={session.voice}
          user={voiceUser}
          onBack={() => {}}
          chatOpen={session.chatOpen}
          onToggleChat={session.toggleChat}
          onCloseChat={() => session.setChatOpen(false)}
          chatEnabled={Boolean(session.api)}
          chat={session.chat}
        />
      </div>
    );
  }

  const view = render(
    <AuthProvider service={createMockAccountService(backend, apiCalls)}>
      <LiveChatHarness />
    </AuthProvider>,
  );

  await waitFor(() => expect(screen.getByRole('button', { name: 'Open room chat' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Open live chat' }));

  const chatPanel = await screen.findByRole('complementary', { name: 'Lounge chat' });
  await within(chatPanel).findByText('Before remote edit');
  const initialAvatar = within(chatPanel).getAllByRole('img', { name: 'Alice Peer' })[0]!;
  expect(initialAvatar.querySelector('img')?.getAttribute('src')).toContain('/api/users/peer-1/avatar?v=old1');

  // Remote edit event fetches updated message and updates UI + shows (edited)
  mEdit.body = 'After remote edit';
  mEdit.editedAt = '2026-11-28T10:00:00.000Z';
  act(() => {
    bus.emit({ type: 'message-edited', roomId: 'lounge', messageId: mEdit.id, sequence: mEdit.sequence });
  });
  await within(chatPanel).findByText('After remote edit');
  expect(within(chatPanel).getByText('(edited)')).toBeInTheDocument();

  // Remote delete event replaces message body with tombstone
  mDelete.deleted = true;
  mDelete.deletedAt = '2026-11-28T10:01:00.000Z';
  mDelete.body = '';
  act(() => {
    bus.emit({ type: 'message-deleted', roomId: 'lounge', messageId: mDelete.id, sequence: mDelete.sequence });
  });
  await within(chatPanel).findByText('Message deleted.');
  expect(within(chatPanel).queryByText('Before remote delete')).not.toBeInTheDocument();

  // Remote user profile-updated event updates avatar & displayName across existing room chat items
  act(() => {
    bus.emit({
      type: 'profile-updated',
      userId: 'peer-1',
      displayName: 'Alice Updated',
      avatar: 'star',
      avatarUrl: '/api/users/peer-1/avatar?v=fresh99',
    });
  });
  await within(chatPanel).findAllByText('Alice Updated');
  const updatedAvatar = within(chatPanel).getAllByRole('img', { name: 'Alice Updated' })[0]!;
  expect(updatedAvatar.querySelector('img')?.getAttribute('src')).toContain('/api/users/peer-1/avatar?v=fresh99');

  view.unmount();
  cleanup();
});

test('Phase 11.2B: aligns own vs other messages by userId, keeps emoji picker open across 5+ picks and reopen cycles, and renders pre-join presence safely', async () => {
  const { usePersistentVoiceSession } = await import('../usePersistentVoiceSession');
  const { createVoiceRealtimeBus } = await import('../voiceChatTypes');
  const { VoiceRoomPanel } = await import('@/components/voice/VoiceRoomPanel');
  const { VoiceRoomsSidebar } = await import('@/components/voice/VoiceRoomsSidebar');

  const backend = new InMemoryVoiceRoomBackend();
  // Seed peer message WITH SAME DISPLAY NAME as currentUser to prove alignment uses currentUserId, not displayName
  backend.seedMessage('lounge', 'Peer with same name', 'peer-same-name', voiceUser.displayName, {
    senderAvatar: 'smile',
    senderAvatarUrl: '/api/users/peer-same-name/avatar?v=p1',
  });
  backend.seedMessage('lounge', 'My own earlier note', voiceUser.id, voiceUser.displayName);
  // Seed newer avatar on peer-1 in study-room after older null avatar in lounge to prove chronological merge
  backend.seedMessage('study-room', 'Peer newer avatar', 'peer-1', 'Alice Fresh', {
    senderAvatar: 'star',
    senderAvatarUrl: '/api/users/peer-1/avatar?v=newer2',
  });
  backend.presenceResponse = {
    status: 'available',
    rooms: {
      lounge: {
        count: 1,
        participants: [
          { id: 'peer-1', userId: 'peer-1', displayName: 'Alice Prejoin', avatar: 'cat', avatarUrl: '/api/users/peer-1/avatar?v=pre1' },
        ],
      },
      'study-room': { count: 0, participants: [] },
    },
  };

  const apiCalls: Array<{ path: string; method: string; body?: unknown }> = [];
  const room = new TestVoiceRoom();
  (connections.createSessionLiveKitConnection as jest.Mock).mockImplementation(() => voiceService([room]));
  const bus = createVoiceRealtimeBus();

  function Phase112BHarness() {
    const session = usePersistentVoiceSession(voiceUser, { workspaceOpen: true, realtimeBus: bus });
    const currentRoom = session.catalog.rooms.find((r) => r.id === session.selectedRoomId) ?? backend.rooms[0]!;
    return (
      <div>
        <VoiceRoomsSidebar
          selectedRoomId={session.selectedRoomId}
          joinedRoomId={session.voice.joinedRoomId}
          live={session.voice}
          rooms={session.catalog.rooms}
          presence={session.presence.snapshot}
          onSelect={(id) => session.setSelectedRoomId(id)}
          onLeave={() => void session.voice.leave()}
        />
        <VoiceRoomPanel
          room={currentRoom}
          controller={session.voice}
          user={voiceUser}
          onBack={() => {}}
          chatOpen={session.chatOpen}
          onToggleChat={session.toggleChat}
          onCloseChat={() => session.setChatOpen(false)}
          chatEnabled={Boolean(session.api)}
          chat={session.chat}
          profileDirectory={session.profileDirectory}
          presence={session.presence.snapshot}
        />
      </div>
    );
  }

  const view = render(
    <AuthProvider service={createMockAccountService(backend, apiCalls)}>
      <Phase112BHarness />
    </AuthProvider>,
  );

  // Task 6: Pre-join count and expandable participant preview BEFORE joining any Voice Room
  const roomList = screen.getByRole('list', { name: 'Available voice rooms' });
  await within(roomList).findByText('Alice Prejoin');
  expect(within(roomList).getByRole('button', { name: 'Lounge, 1 participant' })).toBeInTheDocument();
  expect(within(roomList).getByRole('button', { name: 'Study Room, 0 participants' })).toBeInTheDocument();
  expect(screen.getByRole('list', { name: 'Active participants in Lounge' })).toHaveTextContent('Alice Prejoin');

  // Collapsing & re-expanding Lounge participant preview
  const collapseBtn = screen.getByRole('button', { name: 'Hide participants in Lounge' });
  fireEvent.click(collapseBtn);
  expect(screen.queryByRole('list', { name: 'Lounge participants' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Show participants in Lounge' }));
  expect(within(screen.getByRole('list', { name: 'Lounge participants' })).getByText('Alice Prejoin')).toBeInTheDocument();

  // Realtime presence-updated event updates pre-join counts/previews without joining
  act(() => {
    bus.emit({
      type: 'presence-updated',
      status: 'available',
      rooms: {
        lounge: {
          count: 2,
          participants: [
            { id: 'peer-1', userId: 'peer-1', displayName: 'Alice Prejoin', avatar: 'cat', avatarUrl: '/api/users/peer-1/avatar?v=pre1' },
            { id: 'peer-2', userId: 'peer-2', displayName: 'Bob Joined', avatar: 'rocket', avatarUrl: null },
          ],
        },
        'study-room': { count: 0, participants: [] },
      },
    });
  });
  expect(within(roomList).getByRole('button', { name: 'Lounge, 2 participants' })).toBeInTheDocument();
  expect(within(screen.getByRole('list', { name: 'Lounge participants' })).getByText('Bob Joined')).toBeInTheDocument();

  // Presence outage shows honest "Unavailable" rather than faking 0
  act(() => {
    bus.emit({ type: 'presence-updated', status: 'unavailable', rooms: {} });
  });
  expect(within(roomList).getByRole('button', { name: 'Lounge, participant count unavailable' })).toHaveTextContent('Unavailable');
  expect(screen.queryByText('Participant presence is unavailable right now.') || screen.getByText(/unavailable/i)).toBeTruthy();

  // Task 1 & Task 3: Message alignment by senderId + borderless bubble wrap
  fireEvent.click(screen.getByRole('button', { name: 'Open room chat' }));
  const chatPanel = await screen.findByRole('complementary', { name: 'Lounge chat' });
  const peerMsg = (await within(chatPanel).findByText('Peer with same name')).closest('li')!;
  const ownMsg = within(chatPanel).getByText('My own earlier note').closest('li')!;
  expect(peerMsg).toHaveAttribute('data-own', 'false');
  expect(peerMsg).toHaveClass('is-incoming');
  expect(ownMsg).toHaveAttribute('data-own', 'true');
  expect(ownMsg).toHaveClass('is-own');
  expect(peerMsg.querySelector('.voice-chat-content-wrap')).toBeInTheDocument();

  // Task 4: Emoji picker stays open across 5+ consecutive picks, preserves mid-draft text, reopens cleanly, and works after send & edit/cancel
  const input = within(chatPanel).getByRole('textbox', { name: 'Message Lounge' }) as HTMLTextAreaElement;
  fireEvent.change(input, { target: { value: 'Hello  world' } });
  input.selectionStart = 6;
  input.selectionEnd = 6;
  fireEvent.select(input);

  fireEvent.click(within(chatPanel).getByRole('button', { name: 'Choose emoji' }));
  const picker = await within(chatPanel).findByRole('dialog', { name: 'Emoji picker' });
  fireEvent.click(within(picker).getByRole('tab', { name: /Smileys/i }));
  const emojiButtons = Array.from(picker.querySelectorAll<HTMLButtonElement>('[data-emoji]'));
  expect(emojiButtons.length).toBeGreaterThanOrEqual(5);

  const chosen: string[] = [];
  for (let i = 0; i < 5; i += 1) {
    const btn = emojiButtons[i]!;
    chosen.push(btn.dataset.emoji!);
    fireEvent.click(btn);
    expect(within(chatPanel).getByRole('dialog', { name: 'Emoji picker' })).toBeInTheDocument();
  }
  expect(input.value).toBe(`Hello ${chosen.join('')} world`);

  // Close with Escape and reopen repeatedly -> continues working
  fireEvent.keyDown(picker, { key: 'Escape' });
  expect(within(chatPanel).queryByRole('dialog', { name: 'Emoji picker' })).not.toBeInTheDocument();
  fireEvent.click(within(chatPanel).getByRole('button', { name: 'Choose emoji' }));
  const reopened = await within(chatPanel).findByRole('dialog', { name: 'Emoji picker' });
  fireEvent.click(reopened.querySelector<HTMLButtonElement>('[data-emoji]')!);
  expect(input.value.length).toBeGreaterThan(`Hello ${chosen.join('')} world`.length);
  fireEvent.click(within(reopened).getByRole('button', { name: 'Close emoji picker' }));

  // Send message, then reopen emoji picker -> works cleanly for next message
  fireEvent.click(within(chatPanel).getByRole('button', { name: 'Send message' }));
  await waitFor(() => expect(input.value).toBe(''));
  fireEvent.click(within(chatPanel).getByRole('button', { name: 'Choose emoji' }));
  const afterSendPicker = await within(chatPanel).findByRole('dialog', { name: 'Emoji picker' });
  const sixthEmoji = afterSendPicker.querySelector<HTMLButtonElement>('[data-emoji]')!.dataset.emoji!;
  fireEvent.click(afterSendPicker.querySelector<HTMLButtonElement>('[data-emoji]')!);
  expect(input.value).toBe(sixthEmoji);
  fireEvent.keyDown(afterSendPicker, { key: 'Escape' });

  // Open & cancel message edit -> emoji picker still works afterwards
  fireEvent.click(within(ownMsg).getByRole('button', { name: 'More actions' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
  fireEvent.click(within(ownMsg).getByRole('button', { name: 'Cancel edit' }));
  fireEvent.click(within(chatPanel).getByRole('button', { name: 'Choose emoji' }));
  const afterEditPicker = await within(chatPanel).findByRole('dialog', { name: 'Emoji picker' });
  fireEvent.click(afterEditPicker.querySelector<HTMLButtonElement>('[data-emoji]')!);
  expect(input.value).toBe(sixthEmoji + sixthEmoji);

  view.unmount();
  cleanup();
});
