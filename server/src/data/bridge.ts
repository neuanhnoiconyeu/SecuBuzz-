import type { Server as HttpServer } from 'node:http';
import type { Server as HttpsServer } from 'node:https';
import { DEFAULT_LIMITS, type RealtimeServerOptions, type TransportEvidence } from '../realtime/config.ts';
import type { RealtimeLogger } from '../realtime/contracts.ts';
import { attachRealtimeServer, type RealtimeServerHandle } from '../realtime/server.ts';
import { createDataAuthorizer } from './authorizer.ts';
import { createDataConnectionBinder } from './binder.ts';
import { observeDataChanges } from './changes.ts';
import { assertDataApplication, DataBridgeError } from './types.ts';
import {createDataCallResolver} from './calls.ts';
import {loadLiveKitConfig,createDirectCallMediaLifecycle,createLiveKitHttpHandler,createLiveKitPresenceService,createVoicePresenceHttpHandler,type LiveKitConfig} from '../livekit/index.ts';
import type { VoicePresenceAvatar } from '../../../shared/livekit.ts';
import {extractSessionCookie} from '../realtime/cookies.ts';
import type {DirectCallOptions} from '../calls/config.ts';
import { catalogRoomName } from '../livekit/config.ts';
import { groupVoiceRoomId, isScopedGroupVoiceRoomId, parseGroupVoiceRoomId } from '../../../shared/livekit.ts';

/** Session revalidation and grant refresh period. Also the worst-case staleness of typing and presence grants. */
export const DATA_REVALIDATION_INTERVAL_MS = 15_000;

export interface DataRealtimeOptions {
  readonly livekit?:LiveKitConfig;
  readonly directCalls?:Omit<DirectCallOptions,'conversationResolver'>;
  readonly logger?: RealtimeLogger;
  readonly path?: string;
  readonly namespace?: string;
  readonly limits?: RealtimeServerOptions['limits'];
  readonly rates?: RealtimeServerOptions['rates'];
  readonly timing?: RealtimeServerOptions['timing'];
  readonly securityPolicy?: RealtimeServerOptions['securityPolicy'];
  /** Set to `false` to skip observing DATA's HTTP mutations (logout, block, device and epoch changes). Default `true`. */
  readonly observeChanges?: boolean;
  /** Independent community Voice Room activation; direct calls do not imply it. */
  readonly voiceRoomsEnabled?: boolean;
  readonly legacyVoiceRoomsEnabled?: boolean;
}

export interface DataRealtime {
  readonly realtime: RealtimeServerHandle;
  /** Stops observing DATA and closes every realtime connection. The HTTP server and DATA stay open. */
  close(): Promise<void>;
}

const normalizeIp = (value: string): string => value.replace(/^::ffff:/, '');
const isLoopback = (value: string): boolean => ['127.0.0.1', '::1'].includes(normalizeIp(value));

/**
 * Mirrors DATA's `secureRequest(req, config)` so the realtime handshake and DATA's REST API agree on
 * what counts as secure transport: direct TLS, or `X-Forwarded-Proto: https` from an exactly-listed
 * trusted proxy peer, or the explicit local-development opt-in on a loopback peer.
 */
export function transportSecurityFor(config: { readonly allowHttpLocal: boolean; readonly trustedProxyIps: readonly string[] }): (evidence: TransportEvidence) => boolean {
  const trusted = new Set(config.trustedProxyIps.map(normalizeIp));
  return ({ remoteAddress, encrypted, forwardedProto }) =>
    encrypted === true ||
    (trusted.has(normalizeIp(remoteAddress)) && forwardedProto === 'https') ||
    (config.allowHttpLocal && isLoopback(remoteAddress));
}

/**
 * Mounts the realtime server on the HTTP server that serves DATA's API and wires it to DATA's own
 * authentication, authorization, key verification and persistence. There is no second session
 * store, verifier or database: every decision is a call into the `application` object.
 *
 * `application` is the result of DATA's `startServer()` or `createApp()`. It is validated here, and a
 * DATA that lacks a documented method throws {@link DataBridgeError} instead of starting half-working.
 */
export function attachRealtimeToData(httpServer: HttpServer | HttpsServer, application: unknown, options: DataRealtimeOptions = {}): DataRealtime {
  const data = assertDataApplication(application);
  const { config } = data.auth;
  const maxConversations = options.limits?.maxConversationsPerUser ?? DEFAULT_LIMITS.maxConversationsPerUser;
  const maxBlockedUsers = options.limits?.maxBlockedUsersPerUser ?? DEFAULT_LIMITS.maxBlockedUsersPerUser;
  const authorizer = createDataAuthorizer(data, { maxConversations, maxBlockedUsers });
  const logger = options.logger;
  const livekit=options.livekit??loadLiveKitConfig(process.env);
  // Direct calls and community voice rooms are independent features. Enabling LiveKit for
  // direct calls must not expose the community catalog token/room path.
  const communityRoomsEnabled = options.voiceRoomsEnabled === true;
  const legacyVoiceRoomsEnabled = options.legacyVoiceRoomsEnabled !== false;
  if(livekit.directCallsReady&&!data.setDirectCallTokenHandler)throw new DataBridgeError('DATA does not expose the authenticated direct-call token integration.');
  if (options.observeChanges !== undefined && typeof options.observeChanges !== 'boolean') {
    throw new DataBridgeError('observeChanges must be a boolean.');
  }

  const realtime = attachRealtimeServer(httpServer, {
    allowedOrigins: config.origins,
    sessionCookieName: config.sessionCookie,
    sessionResolver: data.adapters.sessionResolver as NonNullable<RealtimeServerOptions['sessionResolver']>,
    connectionBinder: createDataConnectionBinder(data),
    resolveTransportSecurity: transportSecurityFor(config),
    authorizer,
    buzzConversationResolver: createDataCallResolver(data),
    ...(livekit.directCallsReady||options.directCalls?{directCalls:{...options.directCalls,conversationResolver:createDataCallResolver(data),
      ...(options.directCalls?.media?{media:options.directCalls.media}:livekit.directCallsReady?{media:createDirectCallMediaLifecycle(livekit)}:{})}}:{}),
    ...(options.path !== undefined ? { path: options.path } : {}),
    ...(options.namespace !== undefined ? { namespace: options.namespace } : {}),
    ...(options.limits !== undefined ? { limits: options.limits } : {}),
    ...(options.rates !== undefined ? { rates: options.rates } : {}),
    ...(options.securityPolicy !== undefined ? { securityPolicy: options.securityPolicy } : {}),
    ...(logger !== undefined ? { logger } : {}),
    timing: { revalidationIntervalMs: DATA_REVALIDATION_INTERVAL_MS, ...options.timing },
  });

  const communityMedia = communityRoomsEnabled && livekit.directCallsReady && data.voiceRooms ? livekit.createRoomService() : null;
  const groupMediaGrants = new Map<string, Map<string, {
    actor: { userId: string; sessionId: string }; groupId: string; roomId: string; retainUntil: number;
  }>>();
  const groupMediaAllowed = (actor: { userId: string; sessionId: string }, groupId: string) => {
    try {
      return data.auth.checkSession(actor).status === 'active' &&
        Boolean(data.groupMessages?.realtimeConversationIds(actor).includes(groupId));
    } catch { return false; }
  };
  const tokenHandler=createLiveKitHttpHandler({config:livekit,allowedOrigins:config.origins,sessionCookieName:config.sessionCookie,
    ...(communityRoomsEnabled && data.voiceRooms ? {authorizeCatalogRoom:async(actor,id)=>{
      try{
        // Group-scoped rooms authorize on active group membership, not the community catalog.
        // They fail closed when group messaging is unavailable on this DATA.
        const groupId = parseGroupVoiceRoomId(id);
        if (groupId) return legacyVoiceRoomsEnabled && groupMediaAllowed(actor, groupId);
        return Boolean(data.voiceRooms!.authorize({userId:actor.userId,sessionId:actor.sessionId},id));
      }catch{return false;}
    }} : {}),
    ...(communityRoomsEnabled && communityMedia ? {prepareCatalogRoom:async(actor,id)=>{
      await communityMedia.createRoom({name:catalogRoomName(id),maxParticipants:32,emptyTimeout:300,departureTimeout:30});
      const groupId = parseGroupVoiceRoomId(id);
      if (groupId) {
        // Membership may have changed while the room was being created; re-authorize.
        return legacyVoiceRoomsEnabled && groupMediaAllowed(actor, groupId);
      }
      try { if (data.voiceRooms?.authorize({userId:actor.userId,sessionId:actor.sessionId},id)) return true; } catch { /* Session/catalog changed during room creation. */ }
      // A deleted room may have been created after its first cleanup. Never issue a token.
      if (data.voiceRooms?.deleted().some(room=>room.id===id)) await communityMedia.deleteRoom(catalogRoomName(id));
      return false;
    }} : {}),
    onCatalogTokenIssued: (actor, details) => {
      if (isScopedGroupVoiceRoomId(details.roomId)) {
        if (!data.voiceRooms?.recordMediaGrant) throw new Error('Group room grants unavailable');
        data.voiceRooms.recordMediaGrant(actor, details.roomId, details.participantIdentity, Date.parse(details.expiresAt) + 45000);
        return;
      }
      const groupId = parseGroupVoiceRoomId(details.roomId);
      if (!groupId || !communityMedia) return;
      const grants = groupMediaGrants.get(details.roomName) ?? new Map();
      grants.set(details.participantIdentity, {
        actor: { userId: actor.userId, sessionId: actor.sessionId }, groupId, roomId: details.roomId,
        retainUntil: Date.parse(details.expiresAt) + 5000,
      });
      groupMediaGrants.set(details.roomName, grants);
    },
    catalogParticipantMetadata: async (actor) => {
      try {
        const { profile } = data.social.ownProfile({ userId: actor.userId, sessionId: actor.sessionId });
        return JSON.stringify({
          userId: actor.userId,
          ...(typeof profile.avatar === 'string' ? { avatar: profile.avatar } : {}),
          ...(typeof profile.avatarUrl === 'string' ? { avatarUrl: profile.avatarUrl } : {}),
        });
      } catch {
        return JSON.stringify({ userId: actor.userId });
      }
    },
    sessionResolver:data.adapters.sessionResolver as NonNullable<RealtimeServerOptions['sessionResolver']>,authorizer,directCalls:realtime,
    resolveTransportSecurity:request=>transportSecurityFor(config)({remoteAddress:request.socket.remoteAddress??'',encrypted:'encrypted' in request.socket&&request.socket.encrypted===true,
      forwardedProto:typeof request.headers['x-forwarded-proto']==='string'?request.headers['x-forwarded-proto']:null}),
    verifyCsrf:async(request,actor)=>{
      const cookie=extractSessionCookie(request.headers.cookie,config.sessionCookie),token=request.headers['x-csrf-token'];
      if(cookie.status!=='present'||typeof token!=='string')return false;
      const proof=data.auth.csrfProof(cookie.value,null,token);
      return proof.type==='session'&&'sessionId'in proof&&proof.sessionId===actor.sessionId&&'userId'in proof&&proof.userId===actor.userId;
    }});
  const resolvePresenceUser = (userId: string) => {
    try {
      const row = data.social.repository.active(userId) as {
        display_name?: unknown;
        username?: unknown;
        avatar?: unknown;
        avatar_sha256?: unknown;
      } | null;
      if (!row) return null;
      const displayName =
        typeof row.display_name === 'string' && row.display_name.trim()
          ? row.display_name.trim()
          : typeof row.username === 'string' && row.username.trim()
            ? row.username.trim()
            : '';
      if (!displayName) return null;
      const avatar = (['initials', 'smile', 'star', 'rocket', 'cat'].includes(String(row.avatar))
        ? row.avatar
        : 'initials') as VoicePresenceAvatar;
      const avatarUrl =
        typeof row.avatar_sha256 === 'string' && /^[a-f0-9]{12,64}$/i.test(row.avatar_sha256)
          ? `/api/users/${userId}/avatar?v=${row.avatar_sha256.slice(0, 12)}`
          : null;
      return { displayName, avatar, avatarUrl };
    } catch {
      return null;
    }
  };
  const presenceService = createLiveKitPresenceService({
    config: livekit,
    roomService: communityMedia,
    listRoomIds: (actor) => {
      if (!data.voiceRooms) return [];
      let ids: readonly string[];
      if (actor && typeof data.voiceRooms.list === 'function') {
        try {
          ids = data.voiceRooms.list({ userId: actor.userId, sessionId: actor.sessionId }).items.map((item) => item.id);
        } catch {
          ids = [];
        }
      } else if (typeof data.voiceRooms.ids === 'function') {
        try {
          ids = data.voiceRooms.ids();
        } catch {
          ids = [];
        }
      } else {
        const deleted = new Set(data.voiceRooms.deleted().map((item) => item.id));
        ids = ['lounge', 'study-room', 'dev-corner'].filter((id) => !deleted.has(id));
      }
      // Group-scoped rooms are per-viewer only: the actor-less broadcast list stays community-only.
      if (actor && legacyVoiceRoomsEnabled && data.groupMessages) {
        try {
          const groupRooms = data.groupMessages.realtimeConversationIds({ userId: actor.userId, sessionId: actor.sessionId })
            .map(groupVoiceRoomId);
          ids = [...ids, ...groupRooms];
        } catch { /* Group rooms fail closed. */ }
      }
      if (actor && data.voiceRooms.groupIds) {
        try { ids = [...ids, ...data.voiceRooms.groupIds(actor)]; }
        catch { /* Membership or session is no longer available. */ }
      }
      return ids;
    },
    resolveUserIdentity: resolvePresenceUser,
    isBlocked: (viewerUserId, otherUserId) => {
      try { return data.social.repository.isBlocked(viewerUserId, otherUserId); }
      catch { return true; }
    },
  });
  const presenceHttpHandler = createVoicePresenceHttpHandler({
    presence: presenceService,
    allowedOrigins: config.origins,
    sessionCookieName: config.sessionCookie,
    sessionResolver: data.adapters.sessionResolver as NonNullable<RealtimeServerOptions['sessionResolver']>,
    resolveTransportSecurity: request => transportSecurityFor(config)({
      remoteAddress: request.socket.remoteAddress ?? '',
      encrypted: 'encrypted' in request.socket && request.socket.encrypted === true,
      forwardedProto: typeof request.headers['x-forwarded-proto'] === 'string' ? request.headers['x-forwarded-proto'] : null,
    }),
  });
  data.setVoicePresenceHandler?.(presenceHttpHandler);

  let stopped = false;
  const presenceTimers = new Set<NodeJS.Timeout>();
  let lastPresenceSignature: string | null = null;
  let lastPresenceSentAt = 0;
  let presenceSyncing = false;
  const syncPresence = async () => {
    if (stopped || presenceSyncing || realtime.getStats().connections === 0) return;
    presenceSyncing = true;
    try {
      const collected = await presenceService.collect();
      if (stopped) return;
      // A bounded heartbeat supplies unchanged initial snapshots to new/reconnected viewers
      // and lets clients stop their per-viewer fallback polling while realtime is healthy.
      if (collected.signature !== lastPresenceSignature || Date.now() - lastPresenceSentAt >= 10_000) {
        lastPresenceSignature = collected.signature;
        lastPresenceSentAt = Date.now();
        await realtime.notifyVoiceRoomPresence(presenceService.project(collected));
      }
    } catch {
      /* Presence notifications never abort the realtime host. */
    } finally {
      presenceSyncing = false;
    }
  };
  const schedulePresenceBurst = () => {
    if (stopped || !communityMedia) return;
    for (const delayMs of [300, 1000, 2500]) {
      const timer = setTimeout(() => {
        presenceTimers.delete(timer);
        void syncPresence();
      }, delayMs);
      timer.unref();
      presenceTimers.add(timer);
    }
  };
  data.setDirectCallTokenHandler?.(async (req, res) => {
    const handled = await tokenHandler(req, res);
    if (handled && res.statusCode === 200) schedulePresenceBurst();
    return handled;
  });

  // Tombstones survive process restarts. Reap again through the short token admission
  // window: LiveKit JWTs already issued cannot be individually revoked.
  const removedRooms = new Set<string>();
  const roomService = communityMedia;
  const cleanupRoom = async (id: string) => {
    if (!roomService) return;
    try { await roomService.deleteRoom(catalogRoomName(id)); }
    catch (error) { if ((error as {code?:string})?.code !== 'not_found') throw new Error('Voice room cleanup is unavailable.'); }
  };
  data.voiceRooms?.setCleanup(cleanupRoom);
  let reaping = false;
  const reap = async () => {
    if (reaping || stopped || !roomService) return; reaping = true;
    try { for (const room of data.voiceRooms!.deleted()) {
      if (stopped) break;
      if (!removedRooms.has(room.id) || Date.parse(room.deletedAt) > Date.now() - 60_000) {
        try { await cleanupRoom(room.id); removedRooms.add(room.id); } catch { /* Retry on the next sweep; never reopen admission. */ }
      }
    } } finally { reaping = false; }
  };
  // LiveKit validates admission JWTs itself. Recheck running group participants
  // against DATA, including participants that retry with a still-valid token.
  let checkingGroupMedia = false;
  const checkGroupMedia = async () => {
    if (checkingGroupMedia || stopped || !roomService || typeof roomService.removeParticipant !== 'function') return;
    checkingGroupMedia = true;
    try {
      const rooms = new Map(groupMediaGrants);
      const durableRooms = new Set<string>();
      for (const grant of data.voiceRooms?.mediaGrants?.() ?? []) {
        const name = catalogRoomName(grant.roomId);
        const grants = rooms.get(name) ?? new Map();
        durableRooms.add(name);
        grants.set(grant.identity, { actor: { userId: grant.userId, sessionId: grant.sessionId },
          groupId: grant.groupId, roomId: grant.roomId, retainUntil: grant.retainUntil });
        rooms.set(name, grants);
      }
      await Promise.all([...rooms].map(async ([name, grants]) => {
        let participants: Awaited<ReturnType<typeof roomService.listParticipants>>;
        try { participants = await roomService.listParticipants(name); }
        catch (failure) {
          if ((failure as { code?: string })?.code !== 'not_found') return;
          participants = [];
        }
        if (stopped) return;
        const now = Date.now();
        const present = new Set(participants.map(participant => participant.identity));
        await Promise.all(participants.map(async participant => {
          const grant = grants.get(participant.identity);
          let allowed = false;
          if (grant) {
            try {
              allowed = isScopedGroupVoiceRoomId(grant.roomId)
                ? data.voiceRooms?.authorize(grant.actor, grant.roomId)?.groupId === grant.groupId
                : groupMediaAllowed(grant.actor, grant.groupId);
            } catch { /* Session or membership was revoked. */ }
          }
          if (grant && allowed) {
            if (durableRooms.has(name)) {
              if (grant.retainUntil < now + 15_000) {
                try { data.voiceRooms?.recordMediaGrant?.(grant.actor, grant.roomId, participant.identity, now + 45_000); }
                catch { /* Recheck authorization and retry on the next sweep. */ }
              }
            } else grant.retainUntil = Math.max(grant.retainUntil, now + 45_000);
            return;
          }
          try { await roomService.removeParticipant(name, participant.identity); }
          catch { /* Retry eviction on the next sweep. */ }
        }));
        for (const [identity, grant] of grants) {
          if (!present.has(identity) && grant.retainUntil <= now) {
            if (durableRooms.has(name)) data.voiceRooms?.removeMediaGrant?.(grant.roomId, identity, now);
            else grants.delete(identity);
          }
        }
        if (grants.size === 0) groupMediaGrants.delete(name);
      }));
    } catch { /* Recovery is retried on the next sweep. */ }
    finally { checkingGroupMedia = false; }
  };
  const presenceCanPoll = Boolean(
    communityMedia &&
    typeof communityMedia.listRooms === 'function' &&
    typeof communityMedia.listParticipants === 'function',
  );
  const presenceInterval = presenceCanPoll ? setInterval(() => { void syncPresence(); }, 2500) : null;
  presenceInterval?.unref();
  const roomSweep = roomService ? setInterval(() => { void reap(); void checkGroupMedia(); }, 2000) : null;
  roomSweep?.unref(); void reap();

  const observer = options.observeChanges === false
    ? null
    : observeDataChanges(httpServer, realtime, {
      logger: logger ?? { log: () => undefined },
      authorizer,
    });

  let closing: Promise<void> | null = null;
  return {
    realtime,
    close() {
      closing ??= (async () => {
        observer?.dispose();
        stopped = true;
        for (const timer of presenceTimers) clearTimeout(timer);
        presenceTimers.clear();
        if (presenceInterval) clearInterval(presenceInterval);
        if (roomSweep) clearInterval(roomSweep);
        groupMediaGrants.clear();
        data.voiceRooms?.setCleanup(null);
        data.setDirectCallTokenHandler?.(null);
        data.setVoicePresenceHandler?.(null);
        await realtime.close();
      })();
      return closing;
    },
  };
}
