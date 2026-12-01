import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { ParticipantInfo_State, type RoomServiceClient } from 'livekit-server-sdk';
import {
  LIVEKIT_PRESENCE_PATH,
  isGroupVoiceRoomId,
  type VoicePresenceAvatar,
  type VoiceRoomPresenceEntry,
  type VoiceRoomPresenceParticipant,
  type VoiceRoomPresenceSnapshot,
  type VoiceRoomPresenceVersion,
} from '../../../shared/livekit.ts';
import { callAdapter } from '../realtime/adapterCall.ts';
import { normalizeOrigin } from '../realtime/config.ts';
import type { RealtimeActor, SessionResolver } from '../realtime/contracts.ts';
import { COOKIE_NAME, extractSessionCookie } from '../realtime/cookies.ts';
import { isDemoIdentity, isIdentifier, parseSessionResolution } from '../realtime/validation.ts';
import { catalogRoomName, type LiveKitConfig } from './config.ts';

const VALID_AVATARS = new Set<VoicePresenceAvatar>(['initials', 'smile', 'star', 'rocket', 'cat']);
const VALID_AVATAR_URL = /^\/api\/users\/[A-Za-z0-9._:-]+\/avatar(?:\?v=[A-Za-z0-9_-]+)?$/;

export interface VoiceUserVisualIdentity {
  readonly displayName: string;
  readonly avatar: VoicePresenceAvatar;
  readonly avatarUrl: string | null;
}

export interface LiveKitPresenceServiceOptions {
  readonly config: LiveKitConfig;
  readonly roomService?: Partial<Pick<RoomServiceClient, 'listRooms' | 'listParticipants'>> | null;
  readonly listRoomIds: (actor?: RealtimeActor) => readonly string[];
  readonly resolveUserIdentity?: (userId: string) => VoiceUserVisualIdentity | null;
  readonly isBlocked?: (viewerUserId: string, otherUserId: string) => boolean;
  readonly timeoutMs?: number;
}

export interface VoicePresenceHttpOptions {
  readonly presence: LiveKitPresenceService;
  readonly allowedOrigins: readonly string[];
  readonly sessionCookieName?: string;
  readonly sessionResolver?: SessionResolver;
  readonly resolveTransportSecurity?: (request: IncomingMessage) => boolean;
  readonly adapterTimeoutMs?: number;
}

export interface LiveKitPresenceService {
  collect(): Promise<{
    readonly status: 'available' | 'unavailable';
    readonly rooms: Readonly<Record<string, VoiceRoomPresenceEntry>>;
    readonly signature: string;
    readonly version: VoiceRoomPresenceVersion;
  }>;
  project(
    collected: { readonly status: 'available' | 'unavailable'; readonly rooms: Readonly<Record<string, VoiceRoomPresenceEntry>>; readonly version?: VoiceRoomPresenceVersion },
    viewerUserId?: string | null,
    allowedRoomIds?: readonly string[],
  ): VoiceRoomPresenceSnapshot;
  snapshotForViewer(actor: RealtimeActor): Promise<VoiceRoomPresenceSnapshot>;
}

function parseParticipantMeta(raw: string | undefined): {
  userId?: string;
  avatar?: VoicePresenceAvatar;
  avatarUrl?: string | null;
} {
  if (!raw || raw.length > 1024) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const record = parsed as Record<string, unknown>;
    const userId = typeof record.userId === 'string' && isIdentifier(record.userId) ? record.userId : undefined;
    const avatar = typeof record.avatar === 'string' && VALID_AVATARS.has(record.avatar as VoicePresenceAvatar)
      ? (record.avatar as VoicePresenceAvatar)
      : undefined;
    const avatarUrl = typeof record.avatarUrl === 'string' && VALID_AVATAR_URL.test(record.avatarUrl)
      ? record.avatarUrl
      : record.avatarUrl === null ? null : undefined;
    return {
      ...(userId ? { userId } : {}),
      ...(avatar ? { avatar } : {}),
      ...(avatarUrl !== undefined ? { avatarUrl } : {}),
    };
  } catch {
    return {};
  }
}

async function withTimeout<T>(work: () => Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      work(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('LiveKit presence request timed out.')), timeoutMs);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function createLiveKitPresenceService(options: LiveKitPresenceServiceOptions): LiveKitPresenceService {
  const timeoutMs = options.timeoutMs ?? 2_500;
  const epoch = randomUUID();
  let sequence = 0;
  let inFlight: ReturnType<LiveKitPresenceService['collect']> | null = null;

  async function collectRooms(roomIds: readonly string[]): Promise<{
    readonly status: 'available' | 'unavailable';
    readonly rooms: Readonly<Record<string, VoiceRoomPresenceEntry>>;
    readonly signature: string;
  }> {
    const service = options.roomService;
    if (
      !options.config.directCallsReady ||
      !service ||
      typeof service.listRooms !== 'function' ||
      typeof service.listParticipants !== 'function'
    ) {
      return { status: 'unavailable', rooms: {}, signature: 'unavailable' };
    }

    const byLkName = new Map<string, string>();
    for (const roomId of roomIds) byLkName.set(catalogRoomName(roomId), roomId);
    const rooms: Record<string, VoiceRoomPresenceEntry> = {};
    for (const roomId of roomIds) rooms[roomId] = { count: 0, participants: [] };

    if (roomIds.length === 0) {
      return { status: 'available', rooms, signature: 'available:{}' };
    }

    try {
      const listed = await withTimeout(() => service.listRooms!([...byLkName.keys()]), timeoutMs);
      if (!Array.isArray(listed)) return { status: 'unavailable', rooms: {}, signature: 'unavailable' };

      const activeRooms = listed.filter((room) => {
        if (!room || typeof room.name !== 'string') throw new Error('Invalid LiveKit room');
        return byLkName.has(room.name);
      });

      const resolvedRooms = await withTimeout(
        () => Promise.all(activeRooms.map(async (room) => ({
          roomId: byLkName.get(room.name)!,
          participants: await service.listParticipants!(room.name),
        }))),
        timeoutMs,
      );

      for (const entry of resolvedRooms) {
        if (!Array.isArray(entry.participants)) throw new Error('Invalid LiveKit participant list');
        const byKey = new Map<string, VoiceRoomPresenceParticipant>();
        let unverifiable = false;
        for (const rawParticipant of entry.participants) {
          if (rawParticipant?.state === ParticipantInfo_State.DISCONNECTED) continue;
          const identity = typeof rawParticipant?.identity === 'string' ? rawParticipant.identity : '';
          if (!identity) throw new Error('Invalid LiveKit participant');
          const meta = parseParticipantMeta(typeof rawParticipant.metadata === 'string' ? rawParticipant.metadata : undefined);
          const userId = meta.userId;
          // Old tokens lack userId metadata. Their names cannot be filtered by account/block policy.
          // Omit that room instead of leaking raw names or falsely confirming zero occupants.
          if (!userId && options.resolveUserIdentity) { unverifiable = true; break; }
          const freshProfile = userId ? options.resolveUserIdentity?.(userId) ?? null : null;
          // If a tracked userId belongs to a disabled/deleted account, omit them.
          if (userId && options.resolveUserIdentity && !freshProfile) continue;
          const rawName = typeof rawParticipant.name === 'string' ? rawParticipant.name.trim().slice(0, 160) : '';
          const displayName = (freshProfile?.displayName || rawName || `Participant ${identity.slice(0, 8)}`).slice(0, 160);
          const avatar = freshProfile?.avatar ?? meta.avatar ?? 'initials';
          const avatarUrl = freshProfile ? freshProfile.avatarUrl : (meta.avatarUrl ?? null);
          const stableKey = userId ?? identity;
          byKey.set(stableKey, {
            id: stableKey,
            ...(userId ? { userId } : {}),
            displayName,
            avatar,
            avatarUrl,
          });
        }
        if (unverifiable) { delete rooms[entry.roomId]; continue; }
        const participants = [...byKey.values()].sort((a, b) =>
          a.displayName.localeCompare(b.displayName) || a.id.localeCompare(b.id));
        rooms[entry.roomId] = { count: participants.length, participants };
      }

      return { status: 'available', rooms, signature: `available:${JSON.stringify(rooms)}` };
    } catch {
      return { status: 'unavailable', rooms: {}, signature: 'unavailable' };
    }
  }

  function collectRaw(): ReturnType<LiveKitPresenceService['collect']> {
    const collected = collectRooms(options.listRoomIds())
      .catch(() => ({ status: 'unavailable' as const, rooms: {}, signature: 'unavailable' }));
    return collected.then(result => ({ ...result, version: { epoch, sequence: ++sequence } }))
      .finally(() => { inFlight = null; });
  }

  function collect(): ReturnType<LiveKitPresenceService['collect']> {
    if (inFlight) return inFlight;
    inFlight = collectRaw();
    return inFlight;
  }

  function project(
    collected: { readonly status: 'available' | 'unavailable'; readonly rooms: Readonly<Record<string, VoiceRoomPresenceEntry>>; readonly version?: VoiceRoomPresenceVersion },
    viewerUserId?: string | null,
    allowedRoomIds?: readonly string[],
  ): VoiceRoomPresenceSnapshot {
    const stamp = collected.version ? { version: collected.version } : {};
    if (collected.status !== 'available') {
      return { status: 'unavailable', rooms: {}, ...stamp };
    }
    const allowedSet = allowedRoomIds ? new Set(allowedRoomIds) : null;
    const rooms: Record<string, VoiceRoomPresenceEntry> = {};
    for (const [roomId, entry] of Object.entries(collected.rooms)) {
      if (allowedSet && !allowedSet.has(roomId)) continue;
      const participants = viewerUserId && options.isBlocked
        ? entry.participants.filter((person) =>
          !person.userId || person.userId === viewerUserId || !options.isBlocked!(viewerUserId, person.userId))
        : entry.participants;
      rooms[roomId] = { count: participants.length, participants };
    }
    return { status: 'available', rooms, ...stamp };
  }

  async function snapshotForViewer(actor: RealtimeActor): Promise<VoiceRoomPresenceSnapshot> {
    const collected = await collect();
    const allowedRoomIds = options.listRoomIds(actor);
    const groupRoomIds = allowedRoomIds.filter(isGroupVoiceRoomId);
    if (groupRoomIds.length === 0) return project(collected, actor.userId, allowedRoomIds);
    // Group-scoped rooms are collected per viewer and never enter the shared broadcast cache.
    const groupRooms = await collectRooms(groupRoomIds);
    if (groupRooms.status !== 'available') {
      // Omit group rooms honestly instead of reporting a false zero occupancy.
      return project(collected, actor.userId, allowedRoomIds.filter((id) => !isGroupVoiceRoomId(id)));
    }
    return project(
      {
        status: collected.status,
        rooms: { ...collected.rooms, ...groupRooms.rooms },
        version: collected.version,
      },
      actor.userId,
      allowedRoomIds,
    );
  }

  return { collect, project, snapshotForViewer };
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  if (response.destroyed || response.headersSent) return;
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'private, no-store',
    'x-content-type-options': 'nosniff',
  });
  response.end(JSON.stringify(body));
}

export function createVoicePresenceHttpHandler(options: VoicePresenceHttpOptions) {
  const origins = new Set(options.allowedOrigins.map(normalizeOrigin));
  const cookieName = options.sessionCookieName ?? 'secubuzz_session';
  const timeout = options.adapterTimeoutMs ?? 4_000;
  if (!COOKIE_NAME.test(cookieName) || !Number.isSafeInteger(timeout) || timeout < 1 || timeout > 4_000) {
    throw new TypeError('Invalid voice presence HTTP configuration.');
  }

  return async (request: IncomingMessage, response: ServerResponse): Promise<boolean> => {
    const path = (request as IncomingMessage & { originalUrl?: string }).originalUrl ?? request.url ?? '';
    if (path.split('?')[0] !== LIVEKIT_PRESENCE_PATH) return false;
    const reject = (status: number, error: string): true => { sendJson(response, status, { error }); return true; };

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.setHeader('allow', 'GET, HEAD');
      return reject(405, 'method_not_allowed');
    }

    const originHeader = request.headers.origin;
    if (originHeader !== undefined && (!origins.has(originHeader) || request.headers['sec-fetch-site'] === 'cross-site')) {
      return reject(403, 'origin_denied');
    }
    if (request.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(request.headers['sec-fetch-site'])) {
      return reject(403, 'origin_denied');
    }

    const cookie = extractSessionCookie(request.headers.cookie, cookieName);
    if (cookie.status !== 'present') return reject(401, 'authentication_required');

    const resolver = options.sessionResolver;
    if (!resolver) return reject(503, 'authentication_unavailable');

    const origin = originHeader ?? options.allowedOrigins[0] ?? '';
    const secure = options.resolveTransportSecurity
      ? options.resolveTransportSecurity(request)
      : 'encrypted' in request.socket && request.socket.encrypted === true;
    const resolutionResult = await callAdapter(() => resolver.resolveSession({
      sessionToken: cookie.value,
      origin,
      remoteAddress: request.socket.remoteAddress ?? '',
      userAgent: request.headers['user-agent'] ?? null,
      secure,
      receivedAt: new Date(),
    }), timeout);
    const resolution = resolutionResult.ok ? parseSessionResolution(resolutionResult.value) : null;
    if (!resolution) return reject(503, 'authentication_unavailable');
    if (
      resolution.status !== 'authenticated' ||
      resolution.session.expiresAt.getTime() <= Date.now() + 1_000 ||
      isDemoIdentity(resolution.session.userId)
    ) {
      return reject(401, 'authentication_required');
    }

    const actor: RealtimeActor = Object.freeze({
      userId: resolution.session.userId,
      sessionId: resolution.session.sessionId,
      displayName: resolution.session.displayName,
    });
    const snapshot = await options.presence.snapshotForViewer(actor);
    sendJson(response, 200, snapshot);
    return true;
  };
}
