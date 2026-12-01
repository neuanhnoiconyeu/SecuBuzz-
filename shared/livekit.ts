/** Public wire contract only. LiveKit signing credentials must never enter this module. */
export const LIVEKIT_TOKEN_PATH = '/api/voice/token';
export const LIVEKIT_PRESENCE_PATH = '/api/voice/presence';
export const LIVEKIT_CALL_TOKEN_PATH = '/api/calls/token';
export const LIVEKIT_CALL_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export const LIVEKIT_ROOM_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

/**
 * Group-scoped voice rooms reuse the catalog token path with a reserved `group-<uuid>` room-id
 * namespace. Community rooms are `lounge|study-room|dev-corner|room-<uuid>`, so the prefixes
 * never collide. Authorization is group membership, not a VoiceRooms catalog row.
 */
export const GROUP_VOICE_ROOM_PREFIX = 'group-';

export function groupVoiceRoomId(groupId: string): string {
  return `${GROUP_VOICE_ROOM_PREFIX}${groupId}`;
}

/** Returns the group id when `roomId` is a well-formed group voice room id, otherwise null. */
export function parseGroupVoiceRoomId(roomId: string): string | null {
  if (!roomId.startsWith(GROUP_VOICE_ROOM_PREFIX)) return null;
  const groupId = roomId.slice(GROUP_VOICE_ROOM_PREFIX.length);
  return LIVEKIT_CALL_ID.test(groupId) ? groupId : null;
}

export function isGroupVoiceRoomId(roomId: string): boolean {
  return parseGroupVoiceRoomId(roomId) !== null || isScopedGroupVoiceRoomId(roomId);
}

export function isScopedGroupVoiceRoomId(roomId: string): boolean {
  return roomId.startsWith('groom-') && LIVEKIT_CALL_ID.test(roomId.slice(6));
}

export type VoicePresenceAvatar = 'initials' | 'smile' | 'star' | 'rocket' | 'cat';

export interface VoiceRoomPresenceParticipant {
  readonly id: string;
  readonly userId?: string | undefined;
  readonly displayName: string;
  readonly avatar: VoicePresenceAvatar;
  readonly avatarUrl: string | null;
}

export interface VoiceRoomPresenceEntry {
  readonly count: number;
  readonly participants: readonly VoiceRoomPresenceParticipant[];
}

export interface VoiceRoomPresenceSnapshot {
  readonly status: 'available' | 'unavailable';
  readonly rooms: Record<string, VoiceRoomPresenceEntry>;
  readonly version?: VoiceRoomPresenceVersion;
}

/** Process epoch plus monotonic collection sequence orders REST and realtime snapshots. */
export interface VoiceRoomPresenceVersion {
  readonly epoch: string;
  readonly sequence: number;
}

export function parseVoiceRoomPresenceVersion(value: unknown): VoiceRoomPresenceVersion | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Invalid presence version');
  const version = value as Record<string, unknown>;
  if (Object.keys(version).sort().join(',') !== 'epoch,sequence' || typeof version.epoch !== 'string' ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(version.epoch) ||
      !Number.isSafeInteger(version.sequence) || (version.sequence as number) < 1) throw new TypeError('Invalid presence version');
  return { epoch: version.epoch, sequence: version.sequence as number };
}

export interface LiveKitConnectionDetails {
  roomId: string;
  roomName: string;
  participantIdentity: string;
  serverUrl: string;
  token: string;
  expiresAt: string;
  peerIdentity?: string;
}

/** Plain WebSockets are allowed only for loopback development. */
export function parseLiveKitUrl(value: unknown, allowLoopback: boolean): string | null {
  if (typeof value !== 'string' || !value || value !== value.trim() || /[\\\u0000-\u0020\u007f]/u.test(value)) return null;
  try {
    const url = new URL(value);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash ||
        (url.protocol !== 'wss:' && !(allowLoopback && local && url.protocol === 'ws:'))) return null;
    return url.href;
  } catch { return null; }
}
