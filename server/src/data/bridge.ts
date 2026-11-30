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
  const tokenHandler=createLiveKitHttpHandler({config:livekit,allowedOrigins:config.origins,sessionCookieName:config.sessionCookie,
    ...(communityRoomsEnabled && data.voiceRooms ? {authorizeCatalogRoom:async(actor,id)=>{
      try{return Boolean(data.voiceRooms!.authorize({userId:actor.userId,sessionId:actor.sessionId},id));}catch{return false;}
    }} : {}),
    ...(communityRoomsEnabled && communityMedia ? {prepareCatalogRoom:async(actor,id)=>{
      await communityMedia.createRoom({name:catalogRoomName(id),maxParticipants:32,emptyTimeout:300,departureTimeout:30});
      try { if (data.voiceRooms?.authorize({userId:actor.userId,sessionId:actor.sessionId},id)) return true; } catch { /* Session/catalog changed during room creation. */ }
      // A deleted room may have been created after its first cleanup. Never issue a token.
      if (data.voiceRooms?.deleted().some(room=>room.id===id)) await communityMedia.deleteRoom(catalogRoomName(id));
      return false;
    }} : {}),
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
      if (actor && typeof data.voiceRooms.list === 'function') {
        try {
          return data.voiceRooms.list({ userId: actor.userId, sessionId: actor.sessionId }).items.map((item) => item.id);
        } catch {
          return [];
        }
      }
      if (typeof data.voiceRooms.ids === 'function') {
        try {
          return data.voiceRooms.ids();
        } catch {
          return [];
        }
      }
      const deleted = new Set(data.voiceRooms.deleted().map((item) => item.id));
      return ['lounge', 'study-room', 'dev-corner'].filter((id) => !deleted.has(id));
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
  const presenceCanPoll = Boolean(
    communityMedia &&
    typeof communityMedia.listRooms === 'function' &&
    typeof communityMedia.listParticipants === 'function',
  );
  const presenceInterval = presenceCanPoll ? setInterval(() => { void syncPresence(); }, 2500) : null;
  presenceInterval?.unref();
  const roomSweep = roomService ? setInterval(() => { void reap(); }, 2000) : null;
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
        data.voiceRooms?.setCleanup(null);
        data.setDirectCallTokenHandler?.(null);
        data.setVoicePresenceHandler?.(null);
        await realtime.close();
      })();
      return closing;
    },
  };
}
