import type { IncomingMessage, Server as HttpServer, ServerResponse } from 'node:http';
import type { Server as HttpsServer } from 'node:https';
import type { PresencePreference, RealtimeActor, RealtimeAuthorizer, RealtimeLogger } from '../realtime/contracts.ts';
import type { RealtimeServerHandle } from '../realtime/server.ts';
import { isDisplayName, isIdentifier } from '../realtime/validation.ts';

/**
 * Turns committed DATA mutations into realtime effects.
 *
 * DATA exposes no durable change feed and no event emitter, so the bridge observes the same HTTP
 * server DATA is mounted on. Effects require a successful post-commit response. Unsend and pin hints
 * require DATA's complete confirmation body, even if the HTTP connection closes before `finish`. Nothing is read
 * from request bodies: effects use DATA's own authenticated request state (`req.auth`, `req.csrfProof`),
 * its response, and its authorization services.
 *
 * These effects are HINTS that accelerate what the periodic revalidation and per-operation checks
 * already guarantee. They are process-local: a mutation made through a different DATA process is
 * not seen here, and nothing is queued for clients that are offline (they reconcile from DATA).
 */

type Change =
  | { readonly kind: 'logout' }
  | { readonly kind: 'social' }
  | { readonly kind: 'profile' }
  | { readonly kind: 'avatar' }
  | { readonly kind: 'keys-actor'; readonly revoked?: boolean }
  | { readonly kind: 'message-deleted'; readonly storageId: string }
  | { readonly kind: 'message-edited'; readonly storageId:string }
  | { readonly kind: 'group-message-edited'; readonly storageId: string }
  | { readonly kind: 'pins'; readonly storageId: string }
  | { readonly kind: 'reactions'; readonly storageId: string }
  | { readonly kind: 'keys-epoch'; readonly conversationId: string }
  | { readonly kind: 'nicknames'; readonly conversationId: string }
  | { readonly kind: 'group-preferences'; readonly conversationId: string }
  | { readonly kind: 'voice-room-message'; readonly roomId: string }
  | { readonly kind: 'voice-room-message-edited'; readonly roomId: string }
  | { readonly kind: 'voice-room-message-deleted'; readonly roomId: string }
  | { readonly kind: 'voice-room-catalog' }
  | { readonly kind: 'voice-room-deleted'; readonly roomId: string };

const CONVERSATION_ID = /^[A-Za-z0-9._:@-]{1,1024}$/;
const VOICE_ROOM_ID = /^(?:lounge|study-room|dev-corner|g?room-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/;
const VOICE_CATALOG_CREATE = /^\/api\/voice\/rooms\/?$/i;
const VOICE_CATALOG_RENAME = /^\/api\/voice\/rooms\/groom-[a-f0-9-]{36}\/?$/i;
const PREFERENCES: ReadonlySet<string> = new Set(['available', 'away', 'busy', 'invisible']);

/** Express matches fixed path segments case-insensitively and ignores one trailing slash; so does this. */
const ROUTES: ReadonlyArray<{ readonly method: string; readonly pattern: RegExp; readonly statuses: readonly number[]; readonly build: (match: RegExpExecArray) => Change | null }> = [
  {method:'PATCH',pattern:/^\/api\/conversations\/([^/]+)\/preferences\/?$/i,statuses:[200],build:match=>{
    try{const id=decodeURIComponent(match[1]??'');return CONVERSATION_ID.test(id)?{kind:'nicknames',conversationId:id}:null;}catch{return null;}
  }},
  {method:'PATCH',pattern:/^\/api\/conversations\/([^/]+)\/group-preferences\/?$/i,statuses:[200],build:match=>{
    try{const id=decodeURIComponent(match[1]??'');return CONVERSATION_ID.test(id)?{kind:'group-preferences',conversationId:id}:null;}catch{return null;}
  }},
  {method:'PATCH',pattern:/^\/api\/messages\/([^/]+)\/?$/i,statuses:[200],build:match=>{
    try{const id=decodeURIComponent(match[1]??'');return isIdentifier(id)?{kind:'message-edited',storageId:id}:null;}catch{return null;}
  }},
  {
    method:'POST',pattern:/^\/api\/messages\/([^/]+)\/reaction\/?$/i,statuses:[200],
    build:match=>{try{const id=decodeURIComponent(match[1]??'');return isIdentifier(id)?{kind:'reactions',storageId:id}:null;}catch{return null;}},
  },
  {
    method: 'POST', pattern: /^\/api\/messages\/([^/]+)\/pin\/?$/i, statuses: [200],
    build: match => { try { const id=decodeURIComponent(match[1] ?? ''); return isIdentifier(id) ? {kind:'pins',storageId:id} : null; } catch { return null; } },
  },
  {
    method: 'DELETE', pattern: /^\/api\/messages\/([^/]+)\/?$/i, statuses: [200],
    build: match => {
      try { const id = decodeURIComponent(match[1] ?? ''); return isIdentifier(id) ? { kind: 'message-deleted', storageId: id } : null; }
      catch { return null; }
    },
  },
  { method: 'POST', pattern: /^\/api\/auth\/logout\/?$/i, statuses: [204], build: () => ({ kind: 'logout' }) },
  { method: 'POST', pattern: /^\/api\/blocks\/?$/i, statuses: [204], build: () => ({ kind: 'social' }) },
  { method: 'DELETE', pattern: /^\/api\/blocks\/[^/]+\/?$/i, statuses: [204], build: () => ({ kind: 'social' }) },
  { method: 'POST', pattern: /^\/api\/friends\/requests\/[^/]+\/accept\/?$/i, statuses: [200], build: () => ({ kind: 'social' }) },
  { method: 'DELETE', pattern: /^\/api\/friends\/(?!requests(?:\/|$))[^/]+\/?$/i, statuses: [204], build: () => ({ kind: 'social' }) },
  { method: 'POST', pattern: /^\/api\/conversations\/dm\/?$/i, statuses: [200, 201], build: () => ({ kind: 'social' }) },
  { method: 'PATCH', pattern: /^\/api\/users\/me\/?$/i, statuses: [200], build: () => ({ kind: 'profile' }) },
  { method: 'POST', pattern: /^\/api\/users\/me\/avatar\/?$/i, statuses: [200], build: () => ({ kind: 'avatar' }) },
  { method: 'DELETE', pattern: /^\/api\/users\/me\/avatar\/?$/i, statuses: [200], build: () => ({ kind: 'avatar' }) },
  { method: 'POST', pattern: /^\/api\/keys\/devices\/?$/i, statuses: [201], build: () => ({ kind: 'keys-actor' }) },
  { method: 'POST', pattern: /^\/api\/keys\/devices\/[^/]+\/revoke\/?$/i, statuses: [200], build: () => ({ kind: 'keys-actor', revoked: true }) },
  { method: 'POST', pattern: /^\/api\/keys\/group-devices\/?$/i, statuses: [201], build: () => ({ kind: 'keys-actor' }) },
  { method: 'POST', pattern: /^\/api\/groups\/?$/i, statuses: [200, 201], build: () => ({ kind: 'social' }) },
  { method: 'POST', pattern: /^\/api\/groups\/invitations\/[^/]+\/accept\/?$/i, statuses: [200], build: () => ({ kind: 'social' }) },
  { method: 'POST', pattern: /^\/api\/groups\/[^/]+\/members\/?$/i, statuses: [201], build: () => ({ kind: 'social' }) },
  { method: 'DELETE', pattern: /^\/api\/groups\/[^/]+\/members\/[^/]+\/?$/i, statuses: [204], build: () => ({ kind: 'social' }) },
  { method: 'POST', pattern: /^\/api\/groups\/[^/]+\/leave\/?$/i, statuses: [204], build: () => ({ kind: 'social' }) },
  { method: 'POST', pattern: /^\/api\/groups\/[^/]+\/transfer\/?$/i, statuses: [200], build: () => ({ kind: 'social' }) },
  { method: 'POST', pattern: /^\/api\/groups\/[^/]+\/archive\/?$/i, statuses: [200], build: () => ({ kind: 'social' }) },
  {
    method: 'POST',
    pattern: /^\/api\/groups\/([^/]+)\/keys\/epochs\/?$/i,
    statuses: [201],
    build: (match) => {
      let id: string;
      try { id = decodeURIComponent(match[1] ?? ''); } catch { return null; }
      return CONVERSATION_ID.test(id) ? { kind: 'keys-epoch', conversationId: id } : null;
    },
  },
  {
    method: 'PATCH',
    pattern: /^\/api\/groups\/[^/]+\/messages\/([^/]+)\/?$/i,
    statuses: [200],
    build: match => isIdentifier(match[1]) ? { kind: 'group-message-edited', storageId: match[1] } : null,
  },
  {
    method: 'DELETE', pattern: /^\/api\/groups\/[^/]+\/messages\/([^/]+)\/?$/i,
    statuses: [200],
    build: (match) => {
      try { const id = decodeURIComponent(match[1] ?? ''); return isIdentifier(id) ? { kind: 'message-deleted', storageId: id } : null; }
      catch { return null; }
    },
  },
  {
    method: 'POST',
    pattern: /^\/api\/conversations\/([^/]+)\/keys\/epochs\/?$/i,
    statuses: [201],
    build: (match) => {
      let id: string;
      try {
        id = decodeURIComponent(match[1] ?? '');
      } catch {
        return null;
      }
      return CONVERSATION_ID.test(id) ? { kind: 'keys-epoch', conversationId: id } : null;
    },
  },
  {
    method: 'POST',
    pattern: /^\/api\/voice\/rooms\/([^/]+)\/messages\/?$/i,
    statuses: [201],
    build: (match) => {
      let id: string;
      try { id = decodeURIComponent(match[1] ?? ''); } catch { return null; }
      return VOICE_ROOM_ID.test(id) ? { kind: 'voice-room-message', roomId: id } : null;
    },
  },
  {
    method: 'PATCH',
    pattern: /^\/api\/voice\/rooms\/([^/]+)\/messages\/[a-f0-9-]{36}\/?$/i,
    statuses: [200],
    build: (match) => {
      let id: string;
      try { id = decodeURIComponent(match[1] ?? ''); } catch { return null; }
      return VOICE_ROOM_ID.test(id) ? { kind: 'voice-room-message-edited', roomId: id } : null;
    },
  },
  {
    method: 'DELETE',
    pattern: /^\/api\/voice\/rooms\/([^/]+)\/messages\/[a-f0-9-]{36}\/?$/i,
    statuses: [200],
    build: (match) => {
      let id: string;
      try { id = decodeURIComponent(match[1] ?? ''); } catch { return null; }
      return VOICE_ROOM_ID.test(id) ? { kind: 'voice-room-message-deleted', roomId: id } : null;
    },
  },
  {
    method: 'POST', pattern: VOICE_CATALOG_CREATE, statuses: [201], build: () => ({ kind: 'voice-room-catalog' }),
  },
  {
    method: 'PATCH', pattern: VOICE_CATALOG_RENAME, statuses: [200], build: () => ({ kind: 'voice-room-catalog' }),
  },
  {
    method: 'DELETE', pattern: /^\/api\/voice\/rooms\/([^/]+)\/?$/i,
    statuses: [204],
    build: (match) => {
      let id: string;
      try { id = decodeURIComponent(match[1] ?? ''); } catch { return null; }
      return VOICE_ROOM_ID.test(id) ? { kind: 'voice-room-deleted', roomId: id } : null;
    },
  },
];

function classify(method: string | undefined, url: string | undefined, status: number): Change | null {
  if (method === undefined || url === undefined) return null;
  const question = url.indexOf('?');
  const path = question === -1 ? url : url.slice(0, question);
  for (const route of ROUTES) {
    if (route.method !== method || !route.statuses.includes(status)) continue;
    const match = route.pattern.exec(path);
    if (match) return route.build(match);
  }
  return null;
}

/** Runs `work` over `items` with at most `limit` in flight. Never rejects. */
async function eachLimited<Item>(items: readonly Item[], limit: number, work: (item: Item) => Promise<unknown>): Promise<void> {
  let next = 0;
  const lanes = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      if (item !== undefined) await work(item).catch(() => undefined);
    }
  });
  await Promise.all(lanes);
}

type RealtimeEffects = Pick<RealtimeServerHandle, 'revokeSession' | 'refreshAllAccess' | 'notifyKeysChanged' | 'setPresencePreference' | 'notifyMessageDeleted' | 'notifyMessageEdited' | 'notifyPinsChanged' | 'notifyReactionsChanged' | 'notifyConversationUpdated' | 'revalidateGroupDevices'> & {
  notifyGroupPreferencesUpdated?: RealtimeServerHandle['notifyGroupPreferencesUpdated'];
  notifyVoiceRoomMessage?: RealtimeServerHandle['notifyVoiceRoomMessage'];
  notifyVoiceRoomMessageEdited?: RealtimeServerHandle['notifyVoiceRoomMessageEdited'];
  notifyVoiceRoomMessageDeleted?: RealtimeServerHandle['notifyVoiceRoomMessageDeleted'];
  notifyVoiceRoomCatalogChanged?: RealtimeServerHandle['notifyVoiceRoomCatalogChanged'];
  notifyVoiceRoomDeleted?: RealtimeServerHandle['notifyVoiceRoomDeleted'];
  notifyUserProfileUpdated?: RealtimeServerHandle['notifyUserProfileUpdated'];
};

export interface ChangeObserverOptions {
  readonly logger: RealtimeLogger;
  readonly authorizer: RealtimeAuthorizer;
  /** Coalesces bursts of social mutations into one refresh. */
  readonly refreshDebounceMs?: number;
  /** Parallel `conversation:keys-changed` computations after a device change. */
  readonly keyNotifyConcurrency?: number;
}

export interface ChangeObserver {
  dispose(): void;
}

interface AuthenticatedRequest {
  readonly auth?: { readonly userId?: unknown; readonly sessionId?: unknown; readonly user?: { readonly displayName?: unknown } };
  readonly csrfProof?: { readonly type?: unknown; readonly sessionId?: unknown; readonly userId?: unknown };
}

export function observeDataChanges(
  server: HttpServer | HttpsServer,
  effects: RealtimeEffects,
  options: ChangeObserverOptions,
): ChangeObserver {
  const { logger, authorizer } = options;
  const debounceMs = options.refreshDebounceMs ?? 50;
  const keyConcurrency = options.keyNotifyConcurrency ?? 4;
  let disposed = false;
  let timer: NodeJS.Timeout | null = null;
  let running = false;
  let again = false;

  const warn = (event: string, reason: string): void => logger.log('warn', event, { reason });

  const runRefresh = async (): Promise<void> => {
    timer = null;
    running = true;
    try {
      await effects.refreshAllAccess();
    } catch {
      warn('realtime.data.refresh_failed', 'error');
    } finally {
      running = false;
      if (again && !disposed) {
        again = false;
        scheduleRefresh();
      }
    }
  };

  function scheduleRefresh(): void {
    if (disposed) return;
    if (running) {
      again = true;
      return;
    }
    if (timer) return;
    timer = setTimeout(() => void runRefresh(), debounceMs);
    timer.unref();
  }

  const actorOf = (request: AuthenticatedRequest): RealtimeActor | null => {
    const auth = request.auth;
    if (!auth || typeof auth.userId !== 'string' || typeof auth.sessionId !== 'string') return null;
    const name = auth.user?.displayName;
    return Object.freeze({ userId: auth.userId, sessionId: auth.sessionId, displayName: typeof name === 'string' ? name : '' });
  };

  const notifyActorConversations = async (actor: RealtimeActor): Promise<void> => {
    const ids = await authorizer.listConversationIds(actor);
    await eachLimited(ids, keyConcurrency, (id) => effects.notifyKeysChanged(id));
  };

  const applyPreference = async (actor: RealtimeActor): Promise<void> => {
    const load = authorizer.presencePreference?.bind(authorizer);
    if (!load) return;
    const value = await load(actor);
    if (value !== null && PREFERENCES.has(value)) effects.setPresencePreference(actor.userId, value as PresencePreference);
  };

  const notifyPublicProfile = (actorId: string, responseBody: Buffer | undefined): void => {
    if (!responseBody || !effects.notifyUserProfileUpdated) return;
    const parsed = JSON.parse(responseBody.toString('utf8')) as { profile?: Record<string, unknown> };
    const profile = parsed?.profile;
    if (!profile || profile.id !== actorId || !isDisplayName(profile.displayName) || typeof profile.avatar !== 'string') return;
    const rawUrl = profile.avatarUrl;
    const avatarUrl = rawUrl === undefined || rawUrl === null ? null
      : typeof rawUrl === 'string' && /^\/api\/users\/[A-Za-z0-9._:-]+\/avatar(?:\?v=[A-Za-z0-9_-]+)?$/.test(rawUrl) ? rawUrl : 'invalid';
    if (avatarUrl === 'invalid') return;
    void effects.notifyUserProfileUpdated({ userId: actorId, displayName: profile.displayName, avatar: profile.avatar, avatarUrl });
  };

  const apply = (change: Change, request: AuthenticatedRequest, responseBody?: Buffer): void => {
    switch (change.kind) {
      case 'group-preferences': {
        const actor=actorOf(request),proof=request.csrfProof;
        if(!actor||proof?.type!=='session'||proof.sessionId!==actor.sessionId||proof.userId!==actor.userId||!responseBody)return;
        const body=JSON.parse(responseBody.toString('utf8')) as {preferences?:{id?:unknown};changed?:unknown};
        if(body.preferences?.id===change.conversationId&&body.changed===true)
          void effects.notifyGroupPreferencesUpdated?.(change.conversationId).catch(()=>warn('realtime.data.group_preferences_notify_failed','error'));
        return;
      }
      case 'nicknames': {
        const actor=actorOf(request),proof=request.csrfProof;
        if(!actor||proof?.type!=='session'||proof.sessionId!==actor.sessionId||proof.userId!==actor.userId||!responseBody)return;
        const body=JSON.parse(responseBody.toString('utf8')) as {conversation?:Record<string,unknown>;nicknameChangeCount?:unknown};
        if(body.conversation?.id!==change.conversationId||!Number.isInteger(body.nicknameChangeCount)||
          (body.nicknameChangeCount as number)<1||(body.nicknameChangeCount as number)>2)return;
        effects.notifyConversationUpdated(change.conversationId);return;
      }
      case 'message-edited':{
        const actor=actorOf(request),proof=request.csrfProof;
        if(!actor||proof?.type!=='session'||proof.sessionId!==actor.sessionId||proof.userId!==actor.userId||!responseBody)return;
        const body=JSON.parse(responseBody.toString('utf8')) as {outcome?:unknown;edit?:Record<string,unknown>},e=body.edit;
        if(!['created','duplicate'].includes(body.outcome as string)||!e||e.storageId!==change.storageId||e.senderId!==actor.userId||!isIdentifier(e.conversationId)||!isIdentifier(e.messageId)||!Number.isInteger(e.revision)||(e.revision as number)<1||typeof e.proofHash!=='string'||!/^[0-9a-f]{64}$/.test(e.proofHash))return;
        void effects.notifyMessageEdited(e.conversationId,e.messageId).catch(()=>warn('realtime.data.edit_notify_failed','error'));return;
      }
      case 'group-message-edited': {
        const actor=actorOf(request), proof=request.csrfProof;
        if (!actor || proof?.type!=='session' || proof.sessionId!==actor.sessionId || proof.userId!==actor.userId || !responseBody) return;
        const body=JSON.parse(responseBody.toString('utf8')) as { outcome?: unknown; edit?: Record<string, unknown> };
        const edit=body.edit;
        if (body.outcome!=='updated' || !edit || edit.storageId!==change.storageId || !isIdentifier(edit.conversationId) || !isIdentifier(edit.messageId)) return;
        void effects.notifyMessageEdited(edit.conversationId,edit.messageId).catch(()=>warn('realtime.data.edit_notify_failed','error'));
        return;
      }
      case 'reactions': {
        const actor=actorOf(request),proof=request.csrfProof;
        if(!actor||proof?.type!=='session'||proof.sessionId!==actor.sessionId||proof.userId!==actor.userId||!responseBody)return;
        const body=JSON.parse(responseBody.toString('utf8')) as Record<string,unknown>;
        if(body.storageId!==change.storageId||body.userId!==actor.userId||!isIdentifier(body.conversationId)||!isIdentifier(body.messageId)||!Number.isSafeInteger(body.version)||!Number.isSafeInteger(body.revision))return;
        void effects.notifyReactionsChanged(body.conversationId,body.messageId).catch(()=>warn('realtime.data.reactions_notify_failed','error'));return;
      }
      case 'pins': {
        const actor=actorOf(request),proof=request.csrfProof;
        if(!actor||proof?.type!=='session'||proof.sessionId!==actor.sessionId||proof.userId!==actor.userId||!responseBody)return;
        const body=JSON.parse(responseBody.toString('utf8')) as Record<string,unknown>;
        if(body.storageId!==change.storageId||!isIdentifier(body.conversationId)||!isIdentifier(body.messageId)||typeof body.pinned!=='boolean'||!Number.isSafeInteger(body.version)||(body.version as number)<0||!isIdentifier(body.operationId))return;
        void effects.notifyPinsChanged(body.conversationId).catch(()=>warn('realtime.data.pins_notify_failed','error')); return;
      }
      case 'message-deleted': {
        const actor = actorOf(request), proof = request.csrfProof;
        if (!actor || proof?.type !== 'session' || proof.sessionId !== actor.sessionId || proof.userId !== actor.userId || !responseBody) return;
        // Read only DATA's own post-commit response, never a request body or raw database.
        // The hint is not a deletion grant: clients still fetch authorized durable history.
        const body = JSON.parse(responseBody.toString('utf8')) as { message?: Record<string, unknown> };
        const message = body?.message;
        if (!message || message.storageId !== change.storageId || message.senderId !== actor.userId || message.state !== 'deleted' || message.encryption !== null ||
          !isIdentifier(message.conversationId) || !isIdentifier(message.id) ||
          typeof message.deletedAt !== 'string' || !Number.isFinite(Date.parse(message.deletedAt)) || !Number.isSafeInteger(message.revision) || (message.revision as number) < 1) return;
        void effects.notifyMessageDeleted(message.conversationId, message.id).catch(() => warn('realtime.data.message_notify_failed', 'error'));
        return;
      }
      case 'logout': {
        const proof = request.csrfProof;
        if (proof?.type === 'session' && typeof proof.sessionId === 'string') effects.revokeSession(proof.sessionId);
        return;
      }
      case 'social':
        scheduleRefresh();
        return;
      case 'profile': {
        const actor = actorOf(request);
        if (actor) {
          void applyPreference(actor).catch(() => warn('realtime.data.preference_failed', 'error'));
          notifyPublicProfile(actor.userId, responseBody);
        }
        return;
      }
      case 'avatar': {
        const actor = actorOf(request);
        if (actor) notifyPublicProfile(actor.userId, responseBody);
        return;
      }
      case 'keys-actor': {
        const actor = actorOf(request);
        if (actor) {
          void notifyActorConversations(actor).catch(() => warn('realtime.data.keys_notify_failed', 'error'));
          // A device revocation must promptly close sockets bound to that device. Per-delivery
          // authorization also fails closed, so this is a promptness hint, not the only control.
          if (change.revoked) {
            void effects.revalidateGroupDevices(actor.userId).catch(() => warn('realtime.data.device_revalidate_failed', 'error'));
          }
        }
        return;
      }
      case 'keys-epoch':
        void effects.notifyKeysChanged(change.conversationId).catch(() => warn('realtime.data.keys_notify_failed', 'error'));
        return;
      case 'voice-room-message':
      case 'voice-room-message-edited':
      case 'voice-room-message-deleted': {
        const actor = actorOf(request), proof = request.csrfProof;
        if (!actor || proof?.type !== 'session' || proof.sessionId !== actor.sessionId || proof.userId !== actor.userId || !responseBody) return;
        const parsed = JSON.parse(responseBody.toString('utf8')) as { outcome?: unknown; roomId?: unknown; message?: Record<string, unknown> };
        const msg = parsed?.message;
        const expectedOutcome = change.kind === 'voice-room-message' ? 'created' : change.kind === 'voice-room-message-edited' ? 'updated' : 'deleted';
        if (parsed?.outcome !== expectedOutcome || parsed.roomId !== change.roomId || !msg ||
          msg.roomId !== change.roomId || msg.senderId !== actor.userId || !isIdentifier(msg.id) ||
          !Number.isSafeInteger(msg.sequence) || (msg.sequence as number) < 1) return;
        const notify = change.kind === 'voice-room-message'
          ? effects.notifyVoiceRoomMessage
          : change.kind === 'voice-room-message-edited'
            ? effects.notifyVoiceRoomMessageEdited
            : effects.notifyVoiceRoomMessageDeleted;
        void notify?.(change.roomId, msg.id, msg.sequence as number).catch(() => warn('realtime.data.voice_chat_notify_failed', 'error'));
        return;
      }
      case 'voice-room-catalog': {
        const actor = actorOf(request), proof = request.csrfProof;
        if (!actor || proof?.type !== 'session' || proof.sessionId !== actor.sessionId || proof.userId !== actor.userId || !responseBody) return;
        const { room } = JSON.parse(responseBody.toString('utf8')) as { room?: { id?: unknown } };
        if (typeof room?.id !== 'string' || !room.id.startsWith('groom-') || !VOICE_ROOM_ID.test(room.id)) return;
        void effects.notifyVoiceRoomCatalogChanged?.(room.id).catch(() => warn('realtime.data.voice_catalog_notify_failed', 'error'));
        return;
      }
      case 'voice-room-deleted': {
        const actor = actorOf(request), proof = request.csrfProof;
        if (!actor || proof?.type !== 'session' || proof.sessionId !== actor.sessionId || proof.userId !== actor.userId) return;
        void effects.notifyVoiceRoomDeleted?.(change.roomId).catch(() => warn('realtime.data.voice_room_notify_failed', 'error'));
        return;
      }
    }
  };

  // Runs before DATA's own listener so the method and URL are captured before Express rewrites `req.url`.
  const onRequest = (request: IncomingMessage, response: ServerResponse): void => {
    if (disposed) return;
    const method = request.method;
    const url = request.url;
    if (url === undefined || !/^\/api\//i.test(url) || method === undefined || method === 'GET' || method === 'HEAD') return;
    // Bound capture to small lifecycle/pin/reaction confirmation receipts, never ciphertext histories.
    // A committed mutation still counts if its HTTP connection closes before the
    // caller receives it. Failed mutations and other HTTP traffic produce no hint.
    const observeMessage = (['DELETE','PATCH'].includes(method) && /^\/api\/messages\/[^/?]+\/?(?:\?.*)?$/i.test(url)) ||
      (method === 'PATCH' && /^\/api\/groups\/[^/?]+\/messages\/[^/?]+\/?$/i.test(url)) ||
      (method === 'POST' && /^\/api\/messages\/[^/?]+\/(?:pin|reaction)\/?(?:\?.*)?$/i.test(url)) ||
      (method === 'POST' && /^\/api\/voice\/rooms\/[^/?]+\/messages\/?$/i.test(url)) ||
      (method === 'POST' && VOICE_CATALOG_CREATE.test(url.split('?')[0] ?? '')) ||
      (method === 'PATCH' && VOICE_CATALOG_RENAME.test(url)) ||
      (['PATCH','DELETE'].includes(method) && /^\/api\/voice\/rooms\/[^/?]+\/messages\/[^/?]+\/?$/i.test(url)) ||
      (method === 'PATCH' && /^\/api\/users\/me\/?$/i.test(url)) ||
      (method === 'PATCH' && /^\/api\/conversations\/[^/?]+\/(?:group-)?preferences\/?(?:\?.*)?$/i.test(url)) ||
      (['POST','DELETE'].includes(method) && /^\/api\/users\/me\/avatar\/?$/i.test(url));
    let chunks: Buffer[] = [], size = 0;
    if (observeMessage) {
      const capture = (chunk: unknown, encoding: unknown) => {
        if (size > 16_384) return;
        const bytes = typeof chunk === 'string' ? Buffer.from(chunk, typeof encoding === 'string' && Buffer.isEncoding(encoding) ? encoding : 'utf8')
          : chunk instanceof Uint8Array ? Buffer.from(chunk) : null;
        if (!bytes) return;
        size += bytes.length;
        if (size > 16_384) chunks = []; else chunks.push(bytes);
      };
      const write = response.write, end = response.end;
      response.write = function(this: ServerResponse, chunk: unknown, ...args: unknown[]) { capture(chunk, args[0]); return Reflect.apply(write, this, [chunk, ...args]); } as typeof response.write;
      response.end = function(this: ServerResponse, chunk?: unknown, ...args: unknown[]) { capture(chunk, args[0]); return Reflect.apply(end, this, [chunk, ...args]); } as typeof response.end;
    }
    let observed = false;
    const afterResponse = () => {
      if (observed) return; observed = true;
      if (disposed) return;
      try {
        const change = classify(method, url, response.statusCode);
        if (change) apply(change, request as unknown as AuthenticatedRequest, observeMessage && size <= 16_384 ? Buffer.concat(chunks) : undefined);
      } catch {
        warn('realtime.data.observe_failed', 'error');
      }
    };
    response.once('finish', afterResponse);
    if (observeMessage) response.once('close', afterResponse);
  };
  server.prependListener('request', onRequest);

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      server.off('request', onRequest);
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}
