import type { Server as HttpServer } from 'node:http';
import type { Server as HttpsServer } from 'node:https';
import { Server, type DefaultEventsMap, type Namespace } from 'socket.io';
import { callAdapter, forEachLimited } from './adapterCall.ts';
import { mayReceive } from './authority.ts';
import { HandshakeAuthenticator, isAllowedOrigin } from './authentication.ts';
import { rememberBounded } from './bounded.ts';
import { ServerClock } from './clock.ts';
import { resolveRealtimeConfig, type RealtimeServerOptions } from './config.ts';
import type { AnyMessageEnvelope, KeyEpochSummary, PresencePreference } from './contracts.ts';
import { EventGate, onceAck } from './eventGate.ts';
import { parseMessageEnvelopeV2 } from '../e2ee/envelope.ts';
import { parseGroupMessageEnvelope } from '../e2ee/groupEnvelope.ts';
import { safeLog } from './logger.ts';
import { MessageRouter } from './messages.ts';
import { PresenceManager } from './presence.ts';
import { CLIENT_EVENT_NAMES, CLIENT_EVENTS, connectError, errorAck, SERVER_EVENTS, type ClientEventName, type KeysChangedEvent, type UserProfileUpdatedEvent, type VoiceRoomPresenceEvent } from './protocol.ts';
import { ReceiptRouter } from './receipts.ts';
import {
  ConnectionRegistry,
  createBuckets,
  type Connection,
  type RealtimeSocket,
  type RealtimeSocketData,
  type UserState,
} from './registry.ts';
import { conversationRoom, isConversationRoom, RoomManager } from './rooms.ts';
import { TypingRouter } from './typing.ts';
import { BuzzRouter } from './buzz.ts';
import { resolveDirectCallOptions } from '../calls/config.ts';
import { DirectCallRouter } from '../calls/router.ts';
import { CALL_CLIENT_EVENTS, CALL_CLIENT_EVENT_NAMES, callError, type CallClientEventName } from '../calls/protocol.ts';
import { isCallSyncBody, parseCallAction, parseInitiateCall } from '../calls/validation.ts';
import type { DirectCallMediaAuthorization } from '../calls/config.ts';
import type { RealtimeActor } from './contracts.ts';
import { isScopedGroupVoiceRoomId } from '../../../shared/livekit.ts';
import {
  isDisplayName,
  isIdentifier,
  parseIdentifierList,
  parseMessageEnvelope,
  parsePresenceBody,
  parseReadBody,
  parseSessionCheck,
  parseTypingBody,
} from './validation.ts';

type RealtimeIo = Server<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, RealtimeSocketData>;
type RealtimeNamespace = Namespace<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, RealtimeSocketData>;

export interface RealtimeStats {
  readonly callSignaling: 'disabled' | 'enabled';
  readonly activeCalls: number;
  readonly retainedCalls: number;
  readonly mode: 'fail-closed' | 'ready';
  readonly messageDelivery: 'disabled' | 'enabled';
  readonly closing: boolean;
  readonly connections: number;
  readonly users: number;
  readonly sessions: number;
  readonly pendingHandshakes: number;
  readonly conversationRooms: number;
  readonly presenceSubscriptions: number;
  readonly typingEntries: number;
  readonly pendingAcks: number;
  readonly pendingDeliveryAcks: number;
  readonly inFlightSends: number;
}

/** In-process API for the Database Team's auth, membership and profile integrations. */
export interface RealtimeServerHandle {
  authorizeCallMedia(actor: RealtimeActor, callId: string, connectionId: string): Promise<DirectCallMediaAuthorization>;
  /** Disconnects every connection of a session (logout, revocation). Returns the number closed. */
  revokeSession(sessionId: string): number;
  /** Disconnects every connection of a user (suspension, deletion). */
  disconnectUser(userId: string): number;
  /**
   * Closes connections of `userId` whose bound group device is no longer active (device revocation).
   * Per-delivery authorization still fails closed on its own; this makes revocation prompt.
   * Returns the number of connections closed.
   */
  revalidateGroupDevices(userId: string): Promise<number>;
  /** Re-queries the authorizer for a connected user and applies grant, block and presence changes. */
  refreshUserAccess(userId: string): Promise<boolean>;
  /** Immediately removes one conversation grant from a connected user, without calling the authorizer. */
  revokeConversationAccess(userId: string, conversationId: string): boolean;
  /** Profile integration point for away/busy/invisible. */
  setPresencePreference(userId: string, preference: PresencePreference): void;
  /** Emits `conversation:updated` to the conversation room. Never changes membership. */
  notifyConversationUpdated(conversationId: string, update?: { readonly displayName?: string }): number;
  notifyGroupPreferencesUpdated(conversationId: string): Promise<number>;
  /**
   * Re-queries the authorizer for every connected user (a social change such as a block, unfriend or
   * new conversation). Returns the number of users whose access was refreshed. Never grants on failure.
   */
  refreshAllAccess(): Promise<number>;
  /**
   * Emits `conversation:keys-changed` to room members. Each recipient's payload comes from the
   * authorizer's `currentKeyEpoch`, so an account the key owner would refuse receives nothing. It is
   * a process-local hint, not a durable feed: a client that was offline learns of changes by fetching
   * the key directory. Returns the number of sockets emitted to.
   */
  notifyKeysChanged(conversationId: string): Promise<number>;
  /** Server-only post-commit hint; each connected recipient is freshly authorized. */
  notifyMessageDeleted(conversationId: string, messageId: string): Promise<number>;
  notifyMessageEdited(conversationId:string,messageId:string):Promise<number>;
  notifyPinsChanged(conversationId: string): Promise<number>;
  notifyReactionsChanged(conversationId: string, messageId: string): Promise<number>;
  notifyVoiceRoomMessage(roomId: string, messageId: string, sequence: number): Promise<number>;
  notifyVoiceRoomMessageEdited(roomId: string, messageId: string, sequence: number): Promise<number>;
  notifyVoiceRoomMessageDeleted(roomId: string, messageId: string, sequence: number): Promise<number>;
  notifyVoiceRoomDeleted(roomId: string): Promise<number>;
  notifyVoiceRoomCatalogChanged(roomId: string): Promise<number>;
  notifyVoiceRoomPresence(presence: VoiceRoomPresenceEvent): Promise<number>;
  notifyUserProfileUpdated(profile: UserProfileUpdatedEvent): Promise<number>;
  getStats(): RealtimeStats;
  /** Stops accepting handshakes and closes every transport. Leaves the HTTP server open. Idempotent. */
  close(): Promise<void>;
}

const MAX_TIMER_MS = 2_147_483_647;
const PRESENCE_PREFERENCES = new Set<PresencePreference>(['available', 'away', 'busy', 'invisible']);
const attachedServers = new WeakSet<HttpServer | HttpsServer>();

function invalidArgument(name: string): never {
  throw new TypeError(`Invalid ${name}.`);
}

function waitFor(predicate: () => boolean, timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    const started = Date.now();
    const check = () => {
      if (predicate() || Date.now() - started >= timeoutMs) return resolve();
      setTimeout(check, 10).unref();
    };
    check();
  });
}

/**
 * Attaches the SecuBuzz realtime server to an existing Node.js HTTP(S) server.
 * Throws if the options are invalid or the same server was already attached.
 */
export function attachRealtimeServer(httpServer: HttpServer | HttpsServer, options: RealtimeServerOptions): RealtimeServerHandle {
  if (attachedServers.has(httpServer)) throw new Error('A realtime server is already attached to this HTTP server.');
  const config = resolveRealtimeConfig(options);
  const directCallOptions = resolveDirectCallOptions(options.directCalls);
  const { limits, timing, logger } = config;
  const clock = new ServerClock(limits.maxTrackedTimestampKeys);
  const registry = new ConnectionRegistry();
  const revokedSessions = new Map<string, number>();
  let closing = false;
  let closed: Promise<void> | null = null;
  let revalidating = false;
  /**
   * Orders authorizer snapshots against revocations. A snapshot whose queries started before a
   * revocation (or before a newer snapshot) must not re-grant what was removed in the meantime.
   */
  let accessSequence = 0;
  const beginAccessLoad = (): number => ++accessSequence;
  const tombstoneTtlMs = timing.handshakeTimeoutMs + timing.adapterTimeoutMs + 5_000;
  /** userId → conversationId → removal recorded at `sequence`. */
  const grantTombstones = new Map<string, Map<string, { sequence: number; at: number }>>();

  const io: RealtimeIo = new Server<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, RealtimeSocketData>(httpServer, {
    path: config.path,
    serveClient: false,
    transports: ['polling', 'websocket'],
    allowEIO3: false,
    cookie: false,
    maxHttpBufferSize: limits.maxPayloadBytes,
    pingInterval: timing.pingIntervalMs,
    pingTimeout: timing.pingTimeoutMs,
    connectTimeout: timing.handshakeTimeoutMs + 2_000,
    // Credentialed CORS for the polling transport: only exact allowlisted origins are reflected.
    cors: {
      origin: (origin, callback) => callback(null, isAllowedOrigin(config, origin)),
      credentials: true,
      methods: ['GET', 'POST'],
    },
    // WebSocket upgrades are not covered by CORS, so every new engine session checks Origin here.
    allowRequest: (request, callback) => callback(null, !closing && isAllowedOrigin(config, request.headers.origin)),
  });
  attachedServers.add(httpServer);
  const nsp: RealtimeNamespace = io.of(config.namespace);
  if (config.namespace !== '/') io.of('/').use((_socket, next) => next(connectError('REALTIME_UNAVAILABLE')));

  const isSessionRevoked = (sessionId: string): boolean => {
    const revokedAt = revokedSessions.get(sessionId);
    return revokedAt !== undefined && clock.nowMs() - revokedAt < timing.revokedSessionTtlMs;
  };

  const terminate = (connection: Connection, reason: string): void => {
    if (connection.closed) return;
    safeLog(logger, 'info', 'realtime.connection.terminated', { reason });
    connection.socket.disconnect(true);
    // `disconnect` normally runs cleanup synchronously; this covers a socket that was already closing.
    cleanup(connection, reason);
  };

  const gate = new EventGate(config, terminate);
  const buzz = new BuzzRouter(config, registry, clock, gate, options.buzzConversationResolver);
  const typing = new TypingRouter(nsp, registry, clock, timing.typingTtlMs);
  const rooms = new RoomManager((user, conversationId) => {
    const first = user.connections.values().next();
    if (!first.done) typing.clearUserInConversation(first.value.actor, conversationId);
    calls.recheckUser(user.userId);
  });
  const presence = new PresenceManager(config, registry, clock);
  // A bound store said this connection's session/proof is no longer valid: close it. The client
  // reconnects and the handshake then reports the precise authentication error.
  const onSessionInvalid = (connection: Connection): void => terminate(connection, 'session_invalid');
  const receipts = new ReceiptRouter(config, registry, clock, gate, onSessionInvalid);
  const messages = new MessageRouter(config, registry, clock, gate, receipts, nsp.adapter, {
    onSessionInvalid,
    // Cached authority proved stale for this user: re-read it now instead of waiting for the sweep.
    onStaleAuthority: (userId) => void refreshUserAccess(userId),
  });
  const authenticator = new HandshakeAuthenticator({
    config, registry, clock, isClosing: () => closing, isSessionRevoked, beginAccessLoad,
  });

  const recordTombstones = (userId: string, conversationIds: readonly string[], sequence: number): void => {
    if (conversationIds.length === 0) return;
    const entries = grantTombstones.get(userId) ?? new Map<string, { sequence: number; at: number }>();
    for (const id of conversationIds) {
      const latest = Math.max(sequence, entries.get(id)?.sequence ?? Number.NEGATIVE_INFINITY);
      rememberBounded(entries, id, { sequence: latest, at: clock.nowMs() }, limits.maxConversationsPerUser);
    }
    rememberBounded(grantTombstones, userId, entries, limits.maxRevokedSessions);
  };

  const pruneTombstones = (): void => {
    const oldest = clock.nowMs() - tombstoneTtlMs;
    for (const [userId, entries] of [...grantTombstones]) {
      for (const [id, entry] of [...entries]) if (entry.at < oldest) entries.delete(id);
      if (entries.size === 0) grantTombstones.delete(userId);
    }
  };

  const applyBlocked = (user: UserState, next: ReadonlySet<string>): void => {
    const { added, removed } = registry.replaceBlocked(user, next);
    calls.recheckUser(user.userId);
    for (const other of added) presence.revokePair(user.userId, other);
    for (const other of removed) {
      for (const connection of registry.user(other)?.connections ?? []) void presence.refilter(connection);
    }
  };

  /**
   * Applies an authorizer snapshot unless a newer one is already in effect. Conversations revoked
   * after the snapshot's queries started are excluded. Returns false for a stale snapshot.
   */
  const applySnapshot = (user: UserState, conversationIds: readonly string[], blockedUserIds: readonly string[], loadedSequence: number): boolean => {
    if (loadedSequence <= user.snapshotSequence) return false;
    const tombstones = grantTombstones.get(user.userId);
    const granted = conversationIds.filter((id) => {
      const removal = tombstones?.get(id);
      return removal === undefined || removal.sequence < loadedSequence;
    });
    const { removed } = rooms.applyGrants(user, new Set(granted));
    recordTombstones(user.userId, removed, loadedSequence);
    applyBlocked(user, new Set(blockedUserIds));
    user.snapshotSequence = loadedSequence;
    return true;
  };

  const scheduleExpiry = (connection: Connection): void => {
    if (connection.expiryTimer) clearTimeout(connection.expiryTimer);
    connection.expiryTimer = null;
    if (connection.closed) return;
    const delay = connection.expiresAt - clock.nowMs();
    if (delay <= 0) {
      terminate(connection, 'session_expired');
      return;
    }
    connection.expiryTimer = setTimeout(() => {
      connection.expiryTimer = null;
      scheduleExpiry(connection);
    }, Math.min(delay, MAX_TIMER_MS));
    connection.expiryTimer.unref();
  };

  function cleanup(connection: Connection, reason: string): void {
    if (connection.closed) return;
    connection.closed = true;
    if (connection.expiryTimer) clearTimeout(connection.expiryTimer);
    connection.expiryTimer = null;
    // Typing cleanup needs the user's block state, so it runs before the registry detaches the user.
    typing.clearConnection(connection);
    presence.removeConnection(connection);
    const { lastForUser } = registry.detach(connection);
    calls.connectionClosed(connection);
    if (lastForUser) presence.publishStatus(connection.actor.userId);
    safeLog(logger, 'info', 'realtime.connection.closed', { reason, connections: registry.connectionCount });
  }

  const refreshUserAccess = async (userId: string): Promise<boolean> => {
    const user = registry.user(userId);
    const authorizer = config.authorizer;
    const first = user?.connections.values().next();
    if (!user || !authorizer || closing || !first || first.done) return false;
    const actor = first.value.actor;
    const listConversationIds = authorizer.listConversationIds.bind(authorizer);
    const listBlockedUserIds = authorizer.listBlockedUserIds.bind(authorizer);
    const loadedSequence = beginAccessLoad();
    const [conversations, blocked] = await Promise.all([
      callAdapter(() => listConversationIds(actor), timing.adapterTimeoutMs),
      callAdapter(() => listBlockedUserIds(actor), timing.adapterTimeoutMs),
    ]);
    if (closing || registry.user(userId) !== user || loadedSequence <= user.snapshotSequence) return false;
    const conversationIds = conversations.ok ? parseIdentifierList(conversations.value, limits.maxConversationsPerUser) : null;
    const blockedUserIds = blocked.ok ? parseIdentifierList(blocked.value, limits.maxBlockedUsersPerUser) : null;
    if (!conversationIds || !blockedUserIds) {
      // Keep the last verified grants: nothing is granted on failure, explicit revocation stays immediate.
      safeLog(logger, 'warn', 'realtime.access.refresh_failed', {
        conversations: conversations.ok ? (conversationIds ? 'ok' : 'malformed') : conversations.reason,
        blocks: blocked.ok ? (blockedUserIds ? 'ok' : 'malformed') : blocked.reason,
      });
      return false;
    }
    applySnapshot(user, conversationIds, blockedUserIds, loadedSequence);
    await Promise.all([...user.connections].map((connection) => presence.refilter(connection)));
    return true;
  };

  const calls = new DirectCallRouter({ config, options: directCallOptions, registry, clock, gate, refreshAccess: refreshUserAccess });

  const revalidate = async (): Promise<void> => {
    if (revalidating || closing) return;
    revalidating = true;
    try {
      const resolver = config.sessionResolver;
      if (resolver?.checkSession) {
        const checkSession = resolver.checkSession.bind(resolver);
        await forEachLimited(registry.sessionReferences(), 8, async (reference) => {
          const result = await callAdapter(() => checkSession(Object.freeze({ ...reference })), timing.adapterTimeoutMs);
          if (closing) return;
          const check = result.ok ? parseSessionCheck(result.value) : null;
          if (!check) {
            safeLog(logger, 'warn', 'realtime.session.check_failed', { outcome: result.ok ? 'malformed' : result.reason });
            return;
          }
          for (const connection of registry.sessionConnections(reference.sessionId)) {
            if (check.status === 'active') {
              connection.expiresAt = check.expiresAt.getTime();
              scheduleExpiry(connection);
            } else {
              terminate(connection, check.status === 'expired' ? 'session_expired' : 'session_revoked');
            }
          }
          if (check.status === 'revoked') rememberBounded(revokedSessions, reference.sessionId, clock.nowMs(), limits.maxRevokedSessions);
        });
      }
      await forEachLimited(registry.allUsers().map((user) => user.userId), 8, async (userId) => {
        await refreshUserAccess(userId);
      });
    } finally {
      revalidating = false;
    }
  };

  const refreshAllAccess = async (): Promise<number> => {
    let refreshed = 0;
    await forEachLimited(registry.allUsers().map((user) => user.userId), 8, async (userId) => {
      if (await refreshUserAccess(userId)) refreshed += 1;
    });
    return refreshed;
  };

  /** Only a canonical epoch summary reaches the wire; anything else from the authorizer is dropped. */
  const parseEpochSummary = (value: unknown): KeyEpochSummary | null | undefined | 'malformed' => {
    if (value === undefined || value === null) return value;
    if (typeof value !== 'object') return 'malformed';
    const { keyId, epoch } = value as { keyId?: unknown; epoch?: unknown };
    return isIdentifier(keyId) && typeof epoch === 'number' && Number.isSafeInteger(epoch) && epoch >= 1
      ? { keyId, epoch }
      : 'malformed';
  };

  const VALID_PROFILE_AVATARS = new Set(['initials', 'smile', 'star', 'rocket', 'cat']);
  const VALID_AVATAR_PATH = /^\/api\/users\/[A-Za-z0-9._:-]+\/avatar(?:\?v=[A-Za-z0-9_-]+)?$/;
  const notifyVoiceRoomMessageEvent = async (
    eventName: typeof SERVER_EVENTS.voiceRoomMessageNew | typeof SERVER_EVENTS.voiceRoomMessageEdited | typeof SERVER_EVENTS.voiceRoomMessageDeleted,
    roomId: string,
    messageId: string,
    sequence: number,
  ): Promise<number> => {
    if (!isIdentifier(roomId) || !isIdentifier(messageId) || !Number.isSafeInteger(sequence) || sequence < 1) {
      invalidArgument('voice room message');
    }
    const checkAccess = config.authorizer?.canAccessVoiceRoom?.bind(config.authorizer);
    if (closing || !checkAccess) return 0;
    const connections = [...registry.allConnections()];
    let emitted = 0;
    await forEachLimited(connections, 8, async (connection) => {
      if (connection.closed || closing) return;
      const result = await callAdapter(() => checkAccess(connection.actor, roomId), config.timing.adapterTimeoutMs);
      if (!result.ok || result.value !== true || connection.closed || closing) return;
      connection.socket.emit(eventName, { roomId, messageId, sequence });
      emitted += 1;
    });
    return emitted;
  };

  const notifyKeysChanged = async (conversationId: string): Promise<number> => {
    const authorizer = config.authorizer;
    const currentKeyEpoch = authorizer?.currentKeyEpoch?.bind(authorizer);
    const members = nsp.adapter.rooms.get(conversationRoom(conversationId));
    if (!currentKeyEpoch || !members || members.size === 0 || closing) return 0;
    const byUser = new Map<string, Connection[]>();
    for (const socketId of [...members]) {
      const connection = registry.connection(socketId);
      if (!connection || connection.closed) continue;
      const list = byUser.get(connection.actor.userId) ?? [];
      list.push(connection);
      byUser.set(connection.actor.userId, list);
    }
    let emitted = 0;
    // One authorization decision per account; every socket of that account shares it.
    await forEachLimited([...byUser.values()], 8, async (connections) => {
      const actor = connections[0]!.actor;
      const result = await callAdapter(() => currentKeyEpoch(actor, conversationId), timing.adapterTimeoutMs);
      if (!result.ok || closing) {
        if (!result.ok) safeLog(logger, 'warn', 'realtime.keys_changed.unavailable', { outcome: result.reason });
        return;
      }
      const summary = parseEpochSummary(result.value);
      // `undefined`: the key owner refuses this account. `malformed`: never forward unvalidated data.
      if (summary === undefined || summary === 'malformed') return;
      const event: KeysChangedEvent = { conversationId, currentEpoch: summary === null ? null : { keyId: summary.keyId, epoch: summary.epoch } };
      for (const connection of connections) {
        if (connection.closed || !connection.user.conversations.has(conversationId)) continue;
        connection.socket.emit(SERVER_EVENTS.conversationKeysChanged, event);
        emitted += 1;
      }
    });
    return emitted;
  };

  const reply = (ack: ((response: unknown) => void) | null, response: unknown): void => {
    if (ack) onceAck(ack)(response);
  };

  const onBuzz = async (connection: Connection, args: unknown[]): Promise<void> => {
    const parts = gate.split(connection, args, 'required');
    if (!parts) return;
    if (!gate.admit(connection, 'send') || connection.pendingAcks >= limits.maxPendingAcksPerConnection) return reply(parts.ack, errorAck('rate_limited'));
    const body = parseTypingBody(parts.body);
    if (!body) { gate.invalid(connection, 'buzz_body'); return reply(parts.ack, errorAck('invalid_payload')); }
    connection.pendingAcks++;
    try { reply(parts.ack, await buzz.handle(connection, body.conversationId)); }
    catch { reply(parts.ack, errorAck('unavailable')); }
    finally { connection.pendingAcks--; }
  };

  const onTyping = (connection: Connection, args: unknown[], isTyping: boolean): void => {
    const event: ClientEventName = isTyping ? CLIENT_EVENTS.typingStart : CLIENT_EVENTS.typingStop;
    const parts = gate.split(connection, args, 'forbidden');
    if (!parts || !gate.admit(connection, 'typing')) return;
    const body = parseTypingBody(parts.body);
    if (!body) {
      gate.invalid(connection, 'typing_body');
      return;
    }
    if (!connection.user.conversations.has(body.conversationId)) return;
    if (!config.securityPolicy?.evaluateEvent && !config.authorizer?.isGroupConversation) {
      typing.handle(connection, body.conversationId, isTyping);
      return;
    }
    // Keep start/stop ordering while an asynchronous policy decides.
    connection.typingChain = connection.typingChain.then(async () => {
      const decision = await gate.evaluate(connection, event, parts.body, { conversationId: body.conversationId });
      if (decision !== 'allow' || connection.closed) return;
      const classify = config.authorizer?.isGroupConversation?.bind(config.authorizer);
      const scope = classify ? await callAdapter(() => classify(connection.actor, body.conversationId), timing.adapterTimeoutMs) : null;
      if (scope && !scope.ok) return;
      if (!scope?.value) {
        // DATA rechecks cached direct grants too, including a block or revocation
        // that committed while the event was being processed.
        if (!classify || await mayReceive(config, connection, body.conversationId)) typing.handle(connection, body.conversationId, isTyping);
        return;
      }
      if (!(await mayReceive(config, connection, body.conversationId))) return;
      const subscribed = nsp.adapter.rooms.get(conversationRoom(body.conversationId));
      if (!subscribed) return;
      const payload = { conversationId: body.conversationId, userId: connection.actor.userId,
        displayName: connection.actor.displayName, isTyping, timestamp: clock.next(JSON.stringify(['typing', body.conversationId, connection.actor.userId])) };
      await forEachLimited([...subscribed], 8, async id => {
        const target = registry.connection(id);
        if (!target || target.actor.userId === connection.actor.userId ||
          registry.isBlockedPair(connection.actor.userId, target.actor.userId) ||
          !(await mayReceive(config, target, body.conversationId)) || connection.closed || closing) return;
        target.socket.volatile.emit(SERVER_EVENTS.typingUpdate, payload);
      });
    });
  };

  const onPresenceSubscribe = (connection: Connection, args: unknown[]): void => {
    const parts = gate.split(connection, args, 'forbidden');
    if (!parts || !gate.admit(connection, 'presence')) return;
    const body = parsePresenceBody(parts.body, limits.maxPresenceSubjects);
    if (!body) {
      gate.invalid(connection, 'presence_body');
      return;
    }
    if (!config.securityPolicy?.evaluateEvent) {
      void presence.subscribe(connection, body.userIds);
      return;
    }
    // Policy decisions are serialized so a later request always reaches `subscribe` later and wins.
    connection.presenceChain = connection.presenceChain.then(async () => {
      const decision = await gate.evaluate(connection, CLIENT_EVENTS.presenceSubscribe, parts.body, { subjectCount: body.userIds.length });
      if (decision === 'allow' && !connection.closed) void presence.subscribe(connection, body.userIds);
    });
  };

  const onRead = async (connection: Connection, args: unknown[]): Promise<void> => {
    const parts = gate.split(connection, args, 'required');
    if (!parts) return;
    if (!gate.admit(connection, 'read')) return reply(parts.ack, errorAck('rate_limited'));
    const body = parseReadBody(parts.body);
    if (!body) {
      gate.invalid(connection, 'read_body');
      return reply(parts.ack, errorAck('invalid_payload'));
    }
    if (connection.pendingAcks >= limits.maxPendingAcksPerConnection) return reply(parts.ack, errorAck('rate_limited'));
    connection.pendingAcks += 1;
    try {
      reply(parts.ack, await receipts.handleRead(connection, body, parts.body));
    } catch {
      reply(parts.ack, errorAck('unavailable'));
    } finally {
      connection.pendingAcks -= 1;
    }
  };

  const onSend = async (connection: Connection, args: unknown[]): Promise<void> => {
    const parts = gate.split(connection, args, 'required');
    if (!parts) return;
    if (!gate.admit(connection, 'send')) return reply(parts.ack, errorAck('rate_limited'));
    // A connection with a bound store is a real account: only an encrypted version-2 (direct) or
    // version-3 (group) envelope is accepted. There is no version-1 fallback on such a connection.
    const version = typeof parts.body === 'object' && parts.body !== null && 'encryption' in parts.body
      ? (parts.body as { encryption?: { version?: unknown } }).encryption?.version : undefined;
    const envelope: AnyMessageEnvelope | null = connection.store
      ? version === 3
        ? parseGroupMessageEnvelope(parts.body)
        : parseMessageEnvelopeV2(parts.body, limits)
      : parseMessageEnvelope(parts.body, limits);
    if (!envelope) {
      gate.invalid(connection, 'send_body');
      return reply(parts.ack, errorAck('invalid_payload'));
    }
    if (connection.pendingAcks >= limits.maxPendingAcksPerConnection) return reply(parts.ack, errorAck('rate_limited'));
    connection.pendingAcks += 1;
    try {
      reply(parts.ack, await messages.handleSend(connection, envelope, parts.body));
    } catch {
      reply(parts.ack, errorAck('unavailable'));
    } finally {
      connection.pendingAcks -= 1;
    }
  };

  const onCall = async (connection: Connection, event: CallClientEventName, args: unknown[]): Promise<void> => {
    const parts = gate.split(connection, args, 'required');
    if (!parts) return;
    // Reuse the existing connection-wide and send budgets, including pending callback limits.
    if (!gate.admit(connection, 'send') || connection.pendingAcks >= limits.maxPendingAcksPerConnection) return reply(parts.ack, callError('rate_limited'));
    const initiate = event === CALL_CLIENT_EVENTS.initiate ? parseInitiateCall(parts.body) : null;
    const action = event !== CALL_CLIENT_EVENTS.initiate && event !== CALL_CLIENT_EVENTS.sync ? parseCallAction(parts.body) : null;
    if (event === CALL_CLIENT_EVENTS.initiate ? !initiate : event === CALL_CLIENT_EVENTS.sync ? !isCallSyncBody(parts.body) : !action) {
      gate.invalid(connection, 'call_body'); return reply(parts.ack, callError('invalid_payload'));
    }
    connection.pendingAcks += 1;
    try {
      const result = event === CALL_CLIENT_EVENTS.initiate ? await calls.initiate(connection, initiate!, parts.body)
        : event === CALL_CLIENT_EVENTS.sync ? await calls.sync(connection, parts.body) : await calls.action(connection, event, action!.callId, parts.body);
      reply(parts.ack, result);
    } catch { reply(parts.ack, callError('unavailable')); }
    finally { connection.pendingAcks -= 1; }
  };

  const onConnection = (socket: RealtimeSocket): void => {
    const grant = socket.data.realtime;
    if (!grant || closing) {
      socket.disconnect(true);
      return;
    }
    const { actor } = grant;
    if (isSessionRevoked(actor.sessionId) || grant.expiresAt <= clock.nowMs() ||
      registry.connectionCount >= limits.maxConnections || registry.connectionsForUser(actor.userId) >= limits.maxConnectionsPerUser) {
      safeLog(logger, 'warn', 'realtime.connection.rejected_late', {});
      socket.disconnect(true);
      return;
    }
    const now = clock.nowMs();
    const { user, created } = registry.ensureUser(actor.userId);
    // The newest authorizer snapshot wins for every connection of the user; a stale handshake
    // snapshot is ignored and the new connection joins the grants already in effect.
    applySnapshot(user, grant.conversationIds, grant.blockedUserIds, grant.loadedSequence);
    const connection: Connection = {
      id: socket.id,
      socket,
      actor,
      user,
      connectedAt: now,
      buckets: createBuckets(config.rates, () => clock.nowMs()),
      store: grant.store,
      groupDeviceKeyId: grant.groupDeviceKeyId,
      expiresAt: grant.expiresAt,
      expiryTimer: null,
      closed: false,
      pendingAcks: 0,
      pendingDeliveryAcks: 0,
      presenceRequested: [],
      presenceAuthorized: new Set(),
      presenceGeneration: 0,
      typingChain: Promise.resolve(),
      presenceChain: Promise.resolve(),
    };
    // The stored preference is applied before the first publish so an invisible account is never
    // announced online. With other connections already open, the in-memory value is newer.
    if (created && grant.presencePreference) presence.setPreference(actor.userId, grant.presencePreference);
    registry.attach(connection);
    rooms.joinConnection(connection);

    socket.onAny((event: unknown) => {
      if (typeof event !== 'string' || (!CLIENT_EVENT_NAMES.has(event) && !CALL_CLIENT_EVENT_NAMES.has(event))) gate.invalid(connection, 'unknown_event');
    });
    socket.on(CLIENT_EVENTS.typingStart, (...args: unknown[]) => onTyping(connection, args, true));
    socket.on(CLIENT_EVENTS.typingStop, (...args: unknown[]) => onTyping(connection, args, false));
    socket.on(CLIENT_EVENTS.presenceSubscribe, (...args: unknown[]) => onPresenceSubscribe(connection, args));
    socket.on(CLIENT_EVENTS.messageRead, (...args: unknown[]) => void onRead(connection, args));
    socket.on(CLIENT_EVENTS.messageSend, (...args: unknown[]) => void onSend(connection, args));
    socket.on(CLIENT_EVENTS.buzzSend, (...args: unknown[]) => void onBuzz(connection, args));
    for (const event of Object.values(CALL_CLIENT_EVENTS)) socket.on(event, (...args: unknown[]) => void onCall(connection, event, args));
    socket.on('disconnect', (reason: string) => cleanup(connection, reason));

    scheduleExpiry(connection);
    if (created) presence.publishStatus(actor.userId);
    safeLog(logger, 'info', 'realtime.connection.opened', { connections: registry.connectionCount, users: registry.userCount });
  };

  nsp.use(authenticator.middleware);
  nsp.on('connection', onConnection);

  const intervals: NodeJS.Timeout[] = [
    setInterval(() => presence.refreshAll(), timing.presenceRefreshIntervalMs),
    setInterval(() => {
      typing.sweep();
      pruneTombstones();
    }, Math.max(50, Math.floor(timing.typingTtlMs / 2))),
  ];
  if (timing.revalidationIntervalMs > 0) intervals.push(setInterval(() => void revalidate(), timing.revalidationIntervalMs));
  for (const interval of intervals) interval.unref();

  const ready = Boolean(config.sessionResolver && config.authorizer);
  safeLog(logger, ready ? 'info' : 'warn', 'realtime.started', {
    mode: ready ? 'ready' : 'fail-closed',
    messageDelivery: messages.deliveryEnabled ? 'enabled' : 'disabled',
    callSignaling: calls.enabled ? 'enabled' : 'disabled',
    path: config.path,
    namespace: config.namespace,
    allowedOrigins: config.allowedOrigins.size,
  });

  const notifyAuthorizedMetadata = async (conversationId: string, event: string, payload: object): Promise<number> => {
    const members = nsp.adapter.rooms.get(conversationRoom(conversationId));
    if (!members || closing) return 0;
    let emitted = 0;
    await forEachLimited([...members], 8, async socketId => {
      const connection = registry.connection(socketId);
      if (!connection || connection.closed || !(await mayReceive(config, connection, conversationId)) || closing) return;
      connection.socket.emit(event, payload); emitted++;
    });
    return emitted;
  };
  return {
    authorizeCallMedia(actor, callId, connectionId) { return calls.authorizeMedia(actor, callId, connectionId); },
    revokeSession(sessionId) {
      if (!isIdentifier(sessionId)) invalidArgument('sessionId');
      rememberBounded(revokedSessions, sessionId, clock.nowMs(), limits.maxRevokedSessions);
      const connections = registry.sessionConnections(sessionId);
      for (const connection of connections) terminate(connection, 'session_revoked');
      return connections.length;
    },
    disconnectUser(userId) {
      if (!isIdentifier(userId)) invalidArgument('userId');
      const connections = [...(registry.user(userId)?.connections ?? [])];
      for (const connection of connections) terminate(connection, 'user_disconnected');
      return connections.length;
    },
    async revalidateGroupDevices(userId) {
      if (!isIdentifier(userId)) invalidArgument('userId');
      const authorizer = config.authorizer;
      if (!authorizer?.groupDeviceActive) return 0;
      const bound = [...(registry.user(userId)?.connections ?? [])]
        .filter((connection) => connection.groupDeviceKeyId !== null);
      let closed = 0;
      for (const connection of bound) {
        if (connection.closed || connection.groupDeviceKeyId === null) continue;
        let active: boolean;
        try {
          active = await authorizer.groupDeviceActive(connection.actor, connection.groupDeviceKeyId);
        } catch {
          // A failed check is not proof of revocation: leave the connection to the fail-closed
          // per-delivery authorization instead of mass-disconnecting on a transient error.
          safeLog(config.logger, 'warn', 'realtime.device.revalidation_failed', {});
          continue;
        }
        if (!active) { terminate(connection, 'device_revoked'); closed += 1; }
      }
      return closed;
    },
    refreshUserAccess(userId) {
      if (!isIdentifier(userId)) invalidArgument('userId');
      return refreshUserAccess(userId);
    },
    revokeConversationAccess(userId, conversationId) {
      if (!isIdentifier(userId)) invalidArgument('userId');
      if (!isIdentifier(conversationId)) invalidArgument('conversationId');
      // Recorded even for users who are not connected, so an in-flight handshake cannot re-grant it.
      recordTombstones(userId, [conversationId], beginAccessLoad());
      const user = registry.user(userId);
      return user ? rooms.revoke(user, conversationId) : false;
    },
    setPresencePreference(userId, preference) {
      if (!isIdentifier(userId)) invalidArgument('userId');
      if (!PRESENCE_PREFERENCES.has(preference)) invalidArgument('preference');
      presence.setPreference(userId, preference);
    },
    notifyConversationUpdated(conversationId, update = {}) {
      if (!isIdentifier(conversationId)) invalidArgument('conversationId');
      if (update.displayName !== undefined && !isDisplayName(update.displayName)) invalidArgument('displayName');
      const room = conversationRoom(conversationId);
      const recipients = nsp.adapter.rooms.get(room)?.size ?? 0;
      if (recipients === 0 || closing) return 0;
      nsp.to(room).emit(SERVER_EVENTS.conversationUpdated, {
        conversationId,
        ...(update.displayName !== undefined ? { displayName: update.displayName } : {}),
        updatedAt: clock.next(JSON.stringify(['conversation', conversationId])),
      });
      return recipients;
    },
    refreshAllAccess,
    notifyGroupPreferencesUpdated(conversationId) {
      if (!isIdentifier(conversationId)) invalidArgument('conversationId');
      return notifyAuthorizedMetadata(conversationId, SERVER_EVENTS.conversationUpdated,
        { conversationId, updatedAt: clock.next(JSON.stringify(['conversation', conversationId])) });
    },
    notifyKeysChanged(conversationId) {
      if (!isIdentifier(conversationId)) invalidArgument('conversationId');
      return notifyKeysChanged(conversationId);
    },
    async notifyMessageDeleted(conversationId, messageId) {
      if (!isIdentifier(conversationId) || !isIdentifier(messageId)) invalidArgument('message identity');
      return notifyAuthorizedMetadata(conversationId, SERVER_EVENTS.messageDeleted, { conversationId, messageId });
    },
    async notifyMessageEdited(conversationId,messageId){
      if(!isIdentifier(conversationId)||!isIdentifier(messageId))invalidArgument('message identity');
      return notifyAuthorizedMetadata(conversationId,SERVER_EVENTS.messageEdited,{conversationId,messageId});
    },
    async notifyPinsChanged(conversationId) {
      if (!isIdentifier(conversationId)) invalidArgument('conversationId');
      return notifyAuthorizedMetadata(conversationId, SERVER_EVENTS.pinsChanged, { conversationId });
    },
    async notifyReactionsChanged(conversationId, messageId) {
      if (!isIdentifier(conversationId) || !isIdentifier(messageId)) invalidArgument('message identity');
      return notifyAuthorizedMetadata(conversationId, SERVER_EVENTS.reactionsChanged, { conversationId, messageId });
    },
    notifyVoiceRoomMessage(roomId, messageId, sequence) {
      return notifyVoiceRoomMessageEvent(SERVER_EVENTS.voiceRoomMessageNew, roomId, messageId, sequence);
    },
    notifyVoiceRoomMessageEdited(roomId, messageId, sequence) {
      return notifyVoiceRoomMessageEvent(SERVER_EVENTS.voiceRoomMessageEdited, roomId, messageId, sequence);
    },
    notifyVoiceRoomMessageDeleted(roomId, messageId, sequence) {
      return notifyVoiceRoomMessageEvent(SERVER_EVENTS.voiceRoomMessageDeleted, roomId, messageId, sequence);
    },
    async notifyUserProfileUpdated(profile) {
      if (
        !isIdentifier(profile.userId) ||
        !isDisplayName(profile.displayName) ||
        !VALID_PROFILE_AVATARS.has(profile.avatar) ||
        (profile.avatarUrl !== null && !VALID_AVATAR_PATH.test(profile.avatarUrl))
      ) {
        invalidArgument('user profile');
      }
      if (closing) return 0;
      const nowMs = clock.nowMs();
      const payload: UserProfileUpdatedEvent = {
        userId: profile.userId,
        displayName: profile.displayName,
        avatar: profile.avatar,
        avatarUrl: profile.avatarUrl,
      };
      const eligible: Connection[] = [];
      const candidateIds = new Set<string>();
      for (const connection of registry.allConnections()) {
        if (connection.closed || isSessionRevoked(connection.actor.sessionId) || connection.expiresAt <= nowMs) continue;
        if (connection.actor.userId !== profile.userId && registry.isBlockedPair(profile.userId, connection.actor.userId)) continue;
        eligible.push(connection);
        candidateIds.add(connection.actor.userId);
      }
      if (eligible.length === 0) return 0;
      let allowedIds: ReadonlySet<string> = candidateIds;
      const filterProfileViewers = config.authorizer?.filterProfileViewers?.bind(config.authorizer);
      if (filterProfileViewers) {
        const result = await callAdapter(() => filterProfileViewers(profile.userId, [...candidateIds]), timing.adapterTimeoutMs);
        if (!result.ok || closing || !Array.isArray(result.value)) {
          if (!result.ok) safeLog(logger, 'warn', 'realtime.profile_updated.unavailable', { outcome: result.reason });
          return 0;
        }
        allowedIds = new Set(result.value.filter((id): id is string => typeof id === 'string'));
      }
      let emitted = 0;
      for (const connection of eligible) {
        if (connection.closed || isSessionRevoked(connection.actor.sessionId) || connection.expiresAt <= clock.nowMs()) continue;
        if (connection.actor.userId !== profile.userId && registry.isBlockedPair(profile.userId, connection.actor.userId)) continue;
        if (!allowedIds.has(connection.actor.userId)) continue;
        connection.socket.emit(SERVER_EVENTS.userProfileUpdated, payload);
        emitted += 1;
      }
      return emitted;
    },
    async notifyVoiceRoomDeleted(roomId) {
      if (!isIdentifier(roomId)) invalidArgument('roomId');
      if (closing || !config.authorizer?.canAccessVoiceRoom) return 0;
      const nowMs = clock.nowMs();
      let emitted = 0;
      for (const connection of registry.allConnections()) {
        if (connection.closed || isSessionRevoked(connection.actor.sessionId) || connection.expiresAt <= nowMs) continue;
        if (isScopedGroupVoiceRoomId(roomId)) {
          const access = await callAdapter(() => config.authorizer!.canAccessVoiceRoom!(connection.actor, roomId, { includeDeleted: true }), config.timing.adapterTimeoutMs);
          if (!access.ok || access.value !== true || connection.closed || closing || isSessionRevoked(connection.actor.sessionId)) continue;
        }
        connection.socket.emit(SERVER_EVENTS.voiceRoomDeleted, { roomId });
        emitted += 1;
      }
      return emitted;
    },
    async notifyVoiceRoomCatalogChanged(roomId) {
      if (!isScopedGroupVoiceRoomId(roomId)) return 0;
      const check = config.authorizer?.canAccessVoiceRoom?.bind(config.authorizer);
      if (!check || closing) return 0;
      let emitted = 0;
      await forEachLimited([...registry.allConnections()], 8, async connection => {
        if (connection.closed || isSessionRevoked(connection.actor.sessionId) || connection.expiresAt <= clock.nowMs()) return;
        const access = await callAdapter(() => check(connection.actor, roomId), config.timing.adapterTimeoutMs);
        if (!access.ok || access.value !== true || connection.closed || closing || isSessionRevoked(connection.actor.sessionId)) return;
        connection.socket.emit(SERVER_EVENTS.voiceRoomCatalogChanged, { roomId });
        emitted++;
      });
      return emitted;
    },
    async notifyVoiceRoomPresence(presenceSnapshot) {
      if (closing) return 0;
      const canAccess = config.authorizer?.canAccessVoiceRoom?.bind(config.authorizer);
      const stamp = presenceSnapshot.version ? { version: presenceSnapshot.version } : {};
      const nowMs = clock.nowMs();
      let emitted = 0;
      for (const connection of registry.allConnections()) {
        if (connection.closed || isSessionRevoked(connection.actor.sessionId) || connection.expiresAt <= nowMs) continue;
        if (presenceSnapshot.status !== 'available') {
          connection.socket.emit(SERVER_EVENTS.voiceRoomPresence, { status: 'unavailable', rooms: {}, ...stamp });
          emitted += 1;
          continue;
        }
        const viewerId = connection.actor.userId;
        const rooms: Record<string, { readonly count: number; readonly participants: VoiceRoomPresenceEvent['rooms'][string]['participants'] }> = {};
        for (const [roomId, entry] of Object.entries(presenceSnapshot.rooms)) {
          if (!isIdentifier(roomId) || !canAccess) continue;
          const access = await callAdapter(() => canAccess(connection.actor, roomId), timing.adapterTimeoutMs);
          if (!access.ok || access.value !== true) continue;
          const participants = entry.participants.filter((person) =>
            !person.userId || person.userId === viewerId || !registry.isBlockedPair(viewerId, person.userId));
          rooms[roomId] = { count: participants.length, participants };
        }
        if (closing || connection.closed || isSessionRevoked(connection.actor.sessionId) || connection.expiresAt <= clock.nowMs()) continue;
        connection.socket.emit(SERVER_EVENTS.voiceRoomPresence, { status: 'available', rooms, ...stamp });
        emitted += 1;
      }
      return emitted;
    },
    getStats() {
      let conversationRooms = 0;
      for (const room of nsp.adapter.rooms.keys()) if (isConversationRoom(room)) conversationRooms += 1;
      let pendingAcks = 0;
      let pendingDeliveryAcks = 0;
      for (const connection of registry.allConnections()) {
        pendingAcks += connection.pendingAcks;
        pendingDeliveryAcks += connection.pendingDeliveryAcks;
      }
      return {
        callSignaling: calls.enabled ? 'enabled' : 'disabled', activeCalls: calls.activeCount, retainedCalls: calls.retainedCount,
        mode: ready ? 'ready' : 'fail-closed',
        messageDelivery: messages.deliveryEnabled ? 'enabled' : 'disabled',
        closing,
        connections: registry.connectionCount,
        users: registry.userCount,
        sessions: registry.sessionCount,
        pendingHandshakes: registry.pendingHandshakes,
        conversationRooms,
        presenceSubscriptions: presence.subscriptionCount,
        typingEntries: typing.entryCount,
        pendingAcks,
        pendingDeliveryAcks,
        inFlightSends: messages.inFlightCount,
      };
    },
    close() {
      if (closed) return closed;
      closing = true;
      closed = (async () => {
        for (const interval of intervals) clearInterval(interval);
        calls.close();
        // Transport close (not a server disconnect packet), so clients may reconnect to another instance.
        for (const connection of registry.allConnections()) connection.socket.conn.close();
        io.engine.close();
        await waitFor(() => registry.connectionCount === 0, timing.shutdownTimeoutMs);
        for (const connection of registry.allConnections()) cleanup(connection, 'shutdown');
        nsp.removeAllListeners('connection');
        typing.clear();
        buzz.clear();
        presence.clear();
        messages.clear();
        revokedSessions.clear();
        grantTombstones.clear();
        clock.clear();
        safeLog(logger, 'info', 'realtime.stopped', {});
      })();
      return closed;
    },
  };
}
