import { ApiError } from '@/api/sessionApi';
import type { MessageAttachment, VoiceMessageMetadata } from '@/messaging/messageModel';
import { voiceRoomPresenceHint } from '@/realtime/authenticatedProtocol';
import { PROFILE_AVATARS, type ProfileAvatarId } from '@/profiles/profileModel';
import { getAttachmentRule, sanitizeAttachmentName } from '../../../shared/attachmentPolicy';
import { VOICE_LIMITS } from '../../../shared/encryptedVoice';
import type {
  VoiceRoomPresenceEntry,
  VoiceRoomPresenceParticipant,
  VoiceRoomPresenceSnapshot,
} from '../../../shared/livekit';

export type { VoiceRoomPresenceEntry, VoiceRoomPresenceParticipant, VoiceRoomPresenceSnapshot };
export const EMPTY_VOICE_PRESENCE_SNAPSHOT: VoiceRoomPresenceSnapshot = Object.freeze({
  status: 'unavailable',
  rooms: {},
});

export const VOICE_CHAT_MAX_BODY_LENGTH = 2000;
export const VOICE_CHAT_PAGE_LIMIT = 50;

export interface VoiceRoomChatMessage {
  readonly id: string;
  readonly roomId: string;
  readonly sequence: number;
  readonly senderId: string;
  readonly senderName: string;
  readonly senderAvatar?: ProfileAvatarId | undefined;
  readonly senderAvatarUrl?: string | undefined;
  readonly body: string;
  readonly attachments?: readonly MessageAttachment[] | undefined;
  readonly voice?: VoiceMessageMetadata | undefined;
  readonly editedAt?: string | undefined;
  readonly deleted?: boolean | undefined;
  readonly deletedAt?: string | undefined;
  readonly createdAt: string;
}

export interface VoiceRoomChatMessageResponse {
  readonly roomId: string;
  readonly message: VoiceRoomChatMessage;
}

export interface VoiceRoomChatMutationResponse {
  readonly outcome: 'updated' | 'unchanged' | 'deleted' | 'duplicate';
  readonly roomId: string;
  readonly message: VoiceRoomChatMessage;
}

export interface VoiceRoomChatSendOptions {
  readonly attachmentIds?: readonly string[];
  readonly voiceAttachmentId?: string | null;
}

export interface VoiceRoomChatPage {
  readonly roomId: string;
  readonly items: readonly VoiceRoomChatMessage[];
  readonly hasMoreOlder: boolean;
  readonly hasMoreNewer: boolean;
  readonly oldestCursor: string | null;
  readonly newestCursor: string | null;
}

export interface VoiceRoomChatSendResponse {
  readonly outcome: 'created' | 'duplicate';
  readonly roomId: string;
  readonly message: VoiceRoomChatMessage;
}

export interface VoiceRoomChatRoomState {
  readonly items: readonly VoiceRoomChatMessage[];
  readonly loaded: boolean;
  readonly loading: boolean;
  readonly loadingOlder: boolean;
  readonly hasMoreOlder: boolean;
  readonly oldestCursor: string | null;
  readonly newestCursor: string | null;
  readonly unreadCount: number;
  readonly sending: boolean;
  readonly error: string | null;
  readonly sendError: string | null;
  readonly deleted: boolean;
}

export const EMPTY_VOICE_CHAT_ROOM_STATE: VoiceRoomChatRoomState = Object.freeze({
  items: [],
  loaded: false,
  loading: false,
  loadingOlder: false,
  hasMoreOlder: false,
  oldestCursor: null,
  newestCursor: null,
  unreadCount: 0,
  sending: false,
  error: null,
  sendError: null,
  deleted: false,
});

export type VoiceRoomRealtimeEvent =
  | { readonly type: 'message-new'; readonly roomId: string; readonly messageId: string; readonly sequence: number }
  | { readonly type: 'message-edited'; readonly roomId: string; readonly messageId: string; readonly sequence: number }
  | { readonly type: 'message-deleted'; readonly roomId: string; readonly messageId: string; readonly sequence: number }
  | { readonly type: 'room-deleted'; readonly roomId: string }
  | { readonly type: 'room-catalog-changed'; readonly roomId: string }
  | ({ readonly type: 'presence-updated' } & VoiceRoomPresenceSnapshot)
  | {
      readonly type: 'profile-updated';
      readonly userId: string;
      readonly displayName: string;
      readonly avatar: ProfileAvatarId;
      readonly avatarUrl: string | null;
    }
  | { readonly type: 'reconnected' };

export function parseVoiceRoomPresenceSnapshot(raw: unknown): VoiceRoomPresenceSnapshot {
  try { return voiceRoomPresenceHint(raw); }
  catch { return EMPTY_VOICE_PRESENCE_SNAPSHOT; }
}

export interface VoiceRealtimeBus {
  subscribe(listener: (event: VoiceRoomRealtimeEvent) => void): () => void;
  emit(event: VoiceRoomRealtimeEvent): void;
}

export function createVoiceRealtimeBus(): VoiceRealtimeBus {
  const listeners = new Set<(event: VoiceRoomRealtimeEvent) => void>();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit(event) {
      for (const listener of [...listeners]) {
        try {
          listener(event);
        } catch {
          /* Keep realtime dispatch resilient across independent subscribers. */
        }
      }
    },
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ApiError('invalid_response');
  return value as Record<string, unknown>;
}

const ROOM_UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

function expectedDownloadPath(roomId: string, attachmentId: string): string {
  return `/api/voice/rooms/${roomId}/attachments/${attachmentId}/download`;
}

export function parseVoiceRoomAttachment(value: unknown, expectedRoomId: string): MessageAttachment {
  const row = asRecord(value);
  if (
    typeof row.id !== 'string' || !ROOM_UUID.test(row.id) ||
    typeof row.name !== 'string' || !row.name.length ||
    typeof row.sizeBytes !== 'number' || !Number.isSafeInteger(row.sizeBytes) || row.sizeBytes < 1 || row.sizeBytes > 50 * 1024 * 1024 ||
    (row.type !== 'image' && row.type !== 'video' && row.type !== 'audio' && row.type !== 'file') ||
    typeof row.mimeType !== 'string' || !row.mimeType.length ||
    row.url !== expectedDownloadPath(expectedRoomId, row.id)
  ) {
    throw new ApiError('invalid_response');
  }
  let name: string;
  try {
    name = sanitizeAttachmentName(row.name);
  } catch {
    throw new ApiError('invalid_response');
  }
  const rule = getAttachmentRule(name);
  if (!rule) throw new ApiError('invalid_response');
  const validMime = rule.mimeTypes.includes(row.mimeType) || (row.mimeType === 'audio/webm' && /\.(webm|weba)$/i.test(name));
  if (!validMime) throw new ApiError('invalid_response');
  const validType = row.type === rule.kind || (row.type === 'audio' && /\.(webm|weba|m4a|ogg|wav|mp3)$/i.test(name));
  if (!validType) throw new ApiError('invalid_response');
  return {
    id: row.id,
    name,
    type: row.type,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    url: row.url,
  };
}

function parseVoiceRoomVoice(value: unknown, expectedRoomId: string): VoiceMessageMetadata {
  const row = asRecord(value);
  if (
    typeof row.durationSeconds !== 'number' ||
    !Number.isFinite(row.durationSeconds) ||
    row.durationSeconds <= 0 ||
    row.durationSeconds > VOICE_LIMITS.maxSeconds ||
    !row.attachment
  ) {
    throw new ApiError('invalid_response');
  }
  const attachment = parseVoiceRoomAttachment(row.attachment, expectedRoomId);
  if (attachment.type !== 'audio' || row.audioUrl !== attachment.url) {
    throw new ApiError('invalid_response');
  }
  return {
    audioUrl: row.audioUrl,
    durationSeconds: row.durationSeconds,
    attachment,
  };
}

const AVATAR_URL_PATTERN = /^\/api\/users\/[A-Za-z0-9._:-]+\/avatar(?:\?v=[A-Za-z0-9_-]+)?$/;

export function parseVoiceRoomChatMessage(value: unknown, expectedRoomId?: string): VoiceRoomChatMessage {
  const row = asRecord(value);
  if (
    typeof row.id !== 'string' || !row.id ||
    typeof row.roomId !== 'string' || !row.roomId ||
    (expectedRoomId && row.roomId !== expectedRoomId) ||
    typeof row.sequence !== 'number' || !Number.isSafeInteger(row.sequence) || row.sequence < 1 ||
    typeof row.senderId !== 'string' || !row.senderId ||
    typeof row.senderName !== 'string' || !row.senderName ||
    typeof row.body !== 'string' ||
    typeof row.createdAt !== 'string' || !Number.isFinite(Date.parse(row.createdAt))
  ) {
    throw new ApiError('invalid_response');
  }
  const roomId = row.roomId;
  const senderAvatar = PROFILE_AVATARS.some((preset) => preset.id === row.senderAvatar)
    ? (row.senderAvatar as ProfileAvatarId)
    : undefined;
  const senderAvatarUrl = typeof row.senderAvatarUrl === 'string' && AVATAR_URL_PATTERN.test(row.senderAvatarUrl)
    ? row.senderAvatarUrl
    : undefined;
  const deleted = row.deleted === true;
  const deletedAt = typeof row.deletedAt === 'string' && Number.isFinite(Date.parse(row.deletedAt))
    ? row.deletedAt
    : undefined;
  const editedAt = typeof row.editedAt === 'string' && Number.isFinite(Date.parse(row.editedAt))
    ? row.editedAt
    : undefined;

  if (deleted) {
    if (row.body.length > 0 || !deletedAt || row.attachments !== undefined || (row.voice !== undefined && row.voice !== null)) {
      throw new ApiError('invalid_response');
    }
    return {
      id: row.id,
      roomId,
      sequence: row.sequence,
      senderId: row.senderId,
      senderName: row.senderName,
      ...(senderAvatar ? { senderAvatar } : {}),
      ...(senderAvatarUrl ? { senderAvatarUrl } : {}),
      body: '',
      deleted: true,
      deletedAt,
      createdAt: row.createdAt,
    };
  }

  const attachments = row.attachments !== undefined
    ? (Array.isArray(row.attachments) ? row.attachments.map((item) => parseVoiceRoomAttachment(item, roomId)) : (() => { throw new ApiError('invalid_response'); })())
    : undefined;
  const voice = row.voice !== undefined && row.voice !== null
    ? parseVoiceRoomVoice(row.voice, roomId)
    : undefined;
  if (!row.body.length && !attachments?.length && !voice) {
    throw new ApiError('invalid_response');
  }
  return {
    id: row.id,
    roomId,
    sequence: row.sequence,
    senderId: row.senderId,
    senderName: row.senderName,
    ...(senderAvatar ? { senderAvatar } : {}),
    ...(senderAvatarUrl ? { senderAvatarUrl } : {}),
    body: row.body,
    ...(attachments?.length ? { attachments } : {}),
    ...(voice ? { voice } : {}),
    ...(editedAt ? { editedAt } : {}),
    createdAt: row.createdAt,
  };
}

export function parseVoiceRoomChatMessageResponse(value: unknown, expectedRoomId: string): VoiceRoomChatMessageResponse {
  const payload = asRecord(value);
  if (payload.roomId !== expectedRoomId) {
    throw new ApiError('invalid_response');
  }
  return {
    roomId: payload.roomId,
    message: parseVoiceRoomChatMessage(payload.message, expectedRoomId),
  };
}

export function parseVoiceRoomChatMutationResponse(
  value: unknown,
  expectedRoomId: string,
  allowedOutcomes: readonly VoiceRoomChatMutationResponse['outcome'][],
): VoiceRoomChatMutationResponse {
  const payload = asRecord(value);
  if (
    typeof payload.outcome !== 'string' ||
    !allowedOutcomes.includes(payload.outcome as VoiceRoomChatMutationResponse['outcome']) ||
    payload.roomId !== expectedRoomId
  ) {
    throw new ApiError('invalid_response');
  }
  return {
    outcome: payload.outcome as VoiceRoomChatMutationResponse['outcome'],
    roomId: payload.roomId,
    message: parseVoiceRoomChatMessage(payload.message, expectedRoomId),
  };
}

export function parseVoiceRoomChatPage(value: unknown, expectedRoomId: string): VoiceRoomChatPage {
  const page = asRecord(value);
  if (
    page.roomId !== expectedRoomId ||
    !Array.isArray(page.items) ||
    typeof page.hasMoreOlder !== 'boolean' ||
    typeof page.hasMoreNewer !== 'boolean' ||
    (page.oldestCursor !== null && typeof page.oldestCursor !== 'string') ||
    (page.newestCursor !== null && typeof page.newestCursor !== 'string')
  ) {
    throw new ApiError('invalid_response');
  }
  return {
    roomId: page.roomId,
    items: page.items.map((item) => parseVoiceRoomChatMessage(item, expectedRoomId)),
    hasMoreOlder: page.hasMoreOlder,
    hasMoreNewer: page.hasMoreNewer,
    oldestCursor: page.oldestCursor,
    newestCursor: page.newestCursor,
  };
}

export function parseVoiceRoomChatSendResponse(value: unknown, expectedRoomId: string): VoiceRoomChatSendResponse {
  const payload = asRecord(value);
  if ((payload.outcome !== 'created' && payload.outcome !== 'duplicate') || payload.roomId !== expectedRoomId) {
    throw new ApiError('invalid_response');
  }
  return {
    outcome: payload.outcome,
    roomId: payload.roomId,
    message: parseVoiceRoomChatMessage(payload.message, expectedRoomId),
  };
}

export function mergeVoiceRoomChatMessages(
  previous: readonly VoiceRoomChatMessage[],
  incoming: readonly VoiceRoomChatMessage[],
  expectedRoomId: string,
): VoiceRoomChatMessage[] {
  const byId = new Map<string, VoiceRoomChatMessage>();
  for (const item of previous) {
    if (item.roomId === expectedRoomId) byId.set(item.id, item);
  }
  for (const item of incoming) {
    if (item.roomId === expectedRoomId) byId.set(item.id, item);
  }
  return [...byId.values()].sort((a, b) => a.sequence - b.sequence || a.id.localeCompare(b.id));
}

export function createUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
