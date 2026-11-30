import { decode, exact, identifier, parseEnvelope, timestamp } from '@/security/e2ee/protocol';
import type { EnvelopeV2 } from '@/security/e2ee/model';
import { parseGroupEnvelope, type GroupMessageEnvelope } from '@/groups/groupCrypto';
import type { PersistenceAck } from '@/security/e2ee/session';
import type { BuzzEvent } from '../../../shared/buzz';
import { parseVoiceRoomPresenceVersion } from '../../../shared/livekit';

export function buzzEvent(input: unknown): BuzzEvent {
  const r = exact(input, ['id', 'conversationId', 'userId', 'displayName', 'timestamp']);
  identifier(r.id); identifier(r.conversationId); identifier(r.userId); timestamp(r.timestamp);
  if (typeof r.displayName !== 'string' || !r.displayName.trim() || r.displayName.length > 160 || /[\u0000-\u001f\u007f-\u009f]/u.test(r.displayName)) throw new Error('Invalid Buzz');
  return r as unknown as BuzzEvent;
}

export const ACK_CODES = ['invalid_payload', 'unauthorized_conversation', 'rate_limited', 'unavailable',
  'message_not_found', 'actor_mismatch', 'idempotency_conflict', 'recipient_keys_unavailable', 'policy_denied'] as const;
export type SocketFailureCode = typeof ACK_CODES[number];
const failures: Record<SocketFailureCode, string> = {
  invalid_payload: 'Permanently rejected: the encrypted payload was invalid.',
  unauthorized_conversation: 'Conversation access changed. Refresh your conversations.',
  rate_limited: 'Retryable: wait before retrying the same encrypted message.',
  unavailable: 'Retryable: persistence is unconfirmed. Reconcile the same encrypted message.',
  message_not_found: 'The message is no longer available.',
  actor_mismatch: 'Permanently rejected: the message does not match this session.',
  idempotency_conflict: 'Permanently rejected: this message ID has conflicting content. Check history.',
  recipient_keys_unavailable: 'Recipient keys changed or are unavailable. Verify keys and reconcile history before retrying.',
  policy_denied: 'Your session security check failed. Sign in again.',
};
export class SocketFailure extends Error {
  readonly retryable: boolean;
  readonly permanent: boolean;
  constructor(readonly code: SocketFailureCode) {
    super(failures[code]); this.name = 'SocketFailure'; this.retryable = code === 'unavailable' || code === 'rate_limited';
    this.permanent = ['invalid_payload', 'actor_mismatch', 'idempotency_conflict'].includes(code);
  }
}
export interface Receipt { conversationId: string; messageId: string; userId: string; status: 'delivered' | 'read'; timestamp: string }
export interface TypingUpdate { conversationId: string; userId: string; displayName: string; isTyping: boolean; timestamp: string }
export interface PresenceUpdate { userId: string; status: 'online' | 'away' | 'busy' | 'offline' | 'unknown'; timestamp: string }
export interface KeysChanged { conversationId: string; currentEpoch: { keyId: string; epoch: number } | null }
export interface MessageDeleted { conversationId: string; messageId: string }
export interface VoiceRoomMessageHint { roomId: string; messageId: string; sequence: number }
export interface VoiceRoomDeletedHint { roomId: string }
export interface VoiceRoomPresenceParticipantHint {
  id: string;
  userId?: string;
  displayName: string;
  avatar: 'initials' | 'smile' | 'star' | 'rocket' | 'cat';
  avatarUrl: string | null;
}
export interface VoiceRoomPresenceEntryHint {
  count: number;
  participants: VoiceRoomPresenceParticipantHint[];
}
export interface VoiceRoomPresenceHint {
  status: 'available' | 'unavailable';
  rooms: Record<string, VoiceRoomPresenceEntryHint>;
  version?: import('../../../shared/livekit').VoiceRoomPresenceVersion;
}
export interface UserProfileUpdated {
  userId: string;
  displayName: string;
  avatar: 'initials' | 'smile' | 'star' | 'rocket' | 'cat';
  avatarUrl: string | null;
}
export function voiceRoomMessageHint(input: unknown): VoiceRoomMessageHint {
  const value = exact(input, ['roomId', 'messageId', 'sequence']);
  identifier(value.roomId); identifier(value.messageId);
  if (!Number.isSafeInteger(value.sequence) || (value.sequence as number) < 1) throw new Error('Invalid voice room sequence');
  return value as unknown as VoiceRoomMessageHint;
}
export function voiceRoomDeletedHint(input: unknown): VoiceRoomDeletedHint {
  const value = exact(input, ['roomId']);
  identifier(value.roomId);
  return value as unknown as VoiceRoomDeletedHint;
}
export function voiceRoomPresenceHint(input: unknown): VoiceRoomPresenceHint {
  const keys = input && typeof input === 'object' && Object.prototype.hasOwnProperty.call(input, 'version')
    ? ['status', 'rooms', 'version'] : ['status', 'rooms'];
  const value = exact(input, keys);
  const version = parseVoiceRoomPresenceVersion(value.version);
  const stamp = version ? { version } : {};
  if (!['available', 'unavailable'].includes(value.status as string)) throw new Error('Invalid voice room presence status');
  if (!value.rooms || typeof value.rooms !== 'object' || Array.isArray(value.rooms)) throw new Error('Invalid voice room presence rooms');
  if (value.status === 'unavailable') return { status: 'unavailable', rooms: {}, ...stamp };
  const rooms: Record<string, VoiceRoomPresenceEntryHint> = {};
  for (const [roomId, rawEntry] of Object.entries(value.rooms as Record<string, unknown>)) {
    identifier(roomId);
    const entry = exact(rawEntry, ['count', 'participants']);
    if (!Number.isSafeInteger(entry.count) || (entry.count as number) < 0 || !Array.isArray(entry.participants)) {
      throw new Error('Invalid voice room presence entry');
    }
    const participants: VoiceRoomPresenceParticipantHint[] = [];
    for (const rawPerson of entry.participants) {
      if (!rawPerson || typeof rawPerson !== 'object' || Array.isArray(rawPerson)) throw new Error('Invalid voice participant');
      const obj = rawPerson as Record<string, unknown>;
      const allowed = Object.prototype.hasOwnProperty.call(obj, 'userId')
        ? ['id', 'userId', 'displayName', 'avatar', 'avatarUrl']
        : ['id', 'displayName', 'avatar', 'avatarUrl'];
      const person = exact(rawPerson, allowed);
      identifier(person.id);
      if (person.userId !== undefined) identifier(person.userId);
      if (typeof person.displayName !== 'string' || !person.displayName.trim() || person.displayName.length > 160 || /[\u0000-\u001f\u007f-\u009f]/u.test(person.displayName)) {
        throw new Error('Invalid participant displayName');
      }
      if (!['initials', 'smile', 'star', 'rocket', 'cat'].includes(person.avatar as string)) {
        throw new Error('Invalid participant avatar');
      }
      if (person.avatarUrl !== null && (typeof person.avatarUrl !== 'string' || !/^\/api\/users\/[A-Za-z0-9._:-]+\/avatar(?:\?v=[A-Za-z0-9_-]+)?$/.test(person.avatarUrl))) {
        throw new Error('Invalid participant avatarUrl');
      }
      participants.push({
        id: person.id as string,
        ...(person.userId !== undefined ? { userId: person.userId as string } : {}),
        displayName: person.displayName,
        avatar: person.avatar as VoiceRoomPresenceParticipantHint['avatar'],
        avatarUrl: person.avatarUrl,
      });
    }
    if (entry.count !== participants.length || new Set(participants.map(person => person.id)).size !== participants.length) {
      throw new Error('Invalid voice room participant count');
    }
    rooms[roomId] = { count: participants.length, participants };
  }
  return { status: 'available', rooms, ...stamp };
}
export function userProfileUpdated(input: unknown): UserProfileUpdated {
  const value = exact(input, ['userId', 'displayName', 'avatar', 'avatarUrl']);
  identifier(value.userId);
  if (typeof value.displayName !== 'string' || !value.displayName.trim() || value.displayName.length > 160 || /[\u0000-\u001f\u007f-\u009f]/u.test(value.displayName)) {
    throw new Error('Invalid profile displayName');
  }
  if (!['initials', 'smile', 'star', 'rocket', 'cat'].includes(value.avatar as string)) {
    throw new Error('Invalid profile avatar');
  }
  if (value.avatarUrl !== null && (typeof value.avatarUrl !== 'string' || !/^\/api\/users\/[A-Za-z0-9._:-]+\/avatar(?:\?v=[A-Za-z0-9_-]+)?$/.test(value.avatarUrl))) {
    throw new Error('Invalid profile avatarUrl');
  }
  return value as unknown as UserProfileUpdated;
}
export function pinsChanged(input: unknown): { conversationId: string } {
  const value=exact(input,['conversationId']);identifier(value.conversationId);return value as unknown as {conversationId:string};
}

export function messageDeleted(input: unknown): MessageDeleted {
  const value = exact(input, ['conversationId', 'messageId']); identifier(value.conversationId); identifier(value.messageId);
  return value as unknown as MessageDeleted;
}

export function errorAck(input: unknown): void {
  if (input && typeof input === 'object' && 'status' in input && input.status === 'error') {
    const r = exact(input, ['status', 'code']);
    if (!ACK_CODES.includes(r.code as SocketFailureCode)) throw new SocketFailure('unavailable');
    throw new SocketFailure(r.code as SocketFailureCode);
  }
}
export function persistenceAck(input: unknown, sent: { id: string; conversationId: string }): PersistenceAck {
  errorAck(input); const r = exact(input, ['conversationId', 'messageId', 'status', 'timestamp']);
  if (r.conversationId !== sent.conversationId || r.messageId !== sent.id || r.status !== 'sent') throw new SocketFailure('unavailable');
  timestamp(r.timestamp); return r as unknown as PersistenceAck;
}
export function incomingEnvelope(input: unknown): EnvelopeV2 {
  const r = exact(input, ['id', 'conversationId', 'senderId', 'senderName', 'timestamp', 'type', 'encryption', 'deliveryStatus']);
  if (r.deliveryStatus !== 'sent') throw new Error('Invalid event');
  const { deliveryStatus: _status, ...envelope } = r; return parseEnvelope(envelope);
}
export function incomingGroupEnvelope(input: unknown): GroupMessageEnvelope {
  const r = exact(input, ['id', 'conversationId', 'senderId', 'senderName', 'timestamp', 'type', 'encryption', 'deliveryStatus']);
  if (r.deliveryStatus !== 'sent') throw new Error('Invalid event');
  const { deliveryStatus: _status, ...envelope } = r;
  return parseGroupEnvelope(envelope);
}
export function receipt(input: unknown, status: Receipt['status']): Receipt {
  const r = exact(input, ['conversationId', 'messageId', 'userId', 'status', 'timestamp']);
  identifier(r.conversationId); identifier(r.messageId); identifier(r.userId); timestamp(r.timestamp);
  if (r.status !== status) throw new Error('Invalid receipt'); return r as unknown as Receipt;
}
export function typingUpdate(input: unknown): TypingUpdate {
  const r = exact(input, ['conversationId', 'userId', 'displayName', 'isTyping', 'timestamp']);
  identifier(r.conversationId); identifier(r.userId); timestamp(r.timestamp);
  if (typeof r.isTyping !== 'boolean' || typeof r.displayName !== 'string' || !r.displayName.trim() || r.displayName.length > 160 || /[\u0000-\u001f\u007f-\u009f]/u.test(r.displayName)) throw new Error('Invalid typing');
  return r as unknown as TypingUpdate;
}
export function presenceUpdate(input: unknown): PresenceUpdate {
  const r = exact(input, ['userId', 'status', 'timestamp']); identifier(r.userId); timestamp(r.timestamp);
  if (!['online', 'away', 'busy', 'offline', 'unknown'].includes(r.status as string)) throw new Error('Invalid presence');
  return r as unknown as PresenceUpdate;
}
export function keysChanged(input: unknown): KeysChanged {
  const r = exact(input, ['conversationId', 'currentEpoch']); identifier(r.conversationId);
  if (r.currentEpoch !== null) { const e = exact(r.currentEpoch, ['keyId', 'epoch']); decode(e.keyId, 16);
    if (!Number.isSafeInteger(e.epoch) || (e.epoch as number) < 1 || (e.epoch as number) > 1e9) throw new Error('Invalid epoch'); }
  return r as unknown as KeysChanged;
}
