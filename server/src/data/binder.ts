import type {
  BoundConnection,
  ConnectionBinder,
  ConnectionCredentials,
  MessageStore,
  ReceiptOutcome,
  ReceiptRecord,
  RealtimeActor,
  StoreMessageOutcome,
  StoreMessageRequest,
  StoredMessageRef,
} from '../realtime/contracts.ts';
import { dataContext, dataErrorCode, type DataApplication, type DataContext } from './types.ts';

/**
 * DATA charges its per-user and per-source write budget in its REST routers, not inside the service
 * methods that `bindStore` exposes. A socket write must be charged too, or opening several sockets
 * would multiply the budget DATA grants a user. An exhausted budget throws DATA's own `RATE_LIMITED`.
 */
interface Rate { rate(operation: 'submit' | 'read', context: DataContext, source: string): void }

function metered(store: MessageStore, owner: Rate, context: DataContext, source: string): MessageStore {
  return {
    findMessage(conversationId: string, messageId: string): Promise<StoredMessageRef | null> {
      return store.findMessage(conversationId, messageId);
    },
    async recordReceipt(receipt: ReceiptRecord): Promise<ReceiptOutcome> {
      owner.rate('read', context, source);
      return store.recordReceipt(receipt);
    },
    async storeMessage(request: StoreMessageRequest): Promise<StoreMessageOutcome> {
      owner.rate('submit', context, source);
      return store.storeMessage(request);
    },
  };
}

/**
 * Binds one authenticated socket to DATA authority.
 *
 * The session cookie already resolved to `actor`. The handshake CSRF token is verified by DATA's own
 * `auth.csrfProof` against THAT session, and the proof's session and user must equal the actor, so a
 * token from another account or session is never accepted. The returned store is DATA's
 * `messaging.bindStore(context, proof)`: DATA re-verifies the session and the proof on every call, so
 * a logout or revocation stops writes even while the socket is open.
 *
 * A missing, malformed or foreign token returns `null` (the handshake is rejected as UNAUTHORIZED).
 * Any other failure throws, which fails the handshake closed as REALTIME_UNAVAILABLE.
 */
export function createDataConnectionBinder(application: DataApplication): ConnectionBinder {
  return {
    async bind(actor: RealtimeActor, credentials: ConnectionCredentials): Promise<BoundConnection | null> {
      if (credentials.csrfToken === null) return null;
      let proof: ReturnType<DataApplication['auth']['csrfProof']>;
      try {
        proof = application.auth.csrfProof(credentials.sessionToken, null, credentials.csrfToken);
      } catch (error) {
        if (dataErrorCode(error) === 'CSRF_INVALID') return null;
        throw error;
      }
      if (proof.type !== 'session') return null;
      const session = proof as { sessionId?: unknown; userId?: unknown };
      if (session.sessionId !== actor.sessionId || session.userId !== actor.userId) return null;
      const context = dataContext(actor);
      // OD-19: a handshake may carry a group-device possession proof. It is verified by DATA's group
      // key service against the active device directory and the just-validated CSRF challenge; a
      // provided-but-invalid claim rejects the handshake rather than degrading to user-only access.
      let groupDeviceKeyId: string | null = null;
      if (credentials.groupDevice) {
        const groupKeys = application.groupKeys;
        if (!groupKeys || typeof groupKeys.realtimeDevice !== 'function' || credentials.csrfToken === null) return null;
        const verified = groupKeys.realtimeDevice(context, proof as Parameters<NonNullable<DataApplication['groupKeys']>['realtimeDevice']>[1], {
          groupDeviceKeyId: credentials.groupDevice.groupDeviceKeyId,
          signature: credentials.groupDevice.signature,
          csrfToken: credentials.csrfToken,
        });
        if (!verified || typeof verified.groupDeviceKeyId !== 'string') return null;
        groupDeviceKeyId = verified.groupDeviceKeyId;
      }
      const source = credentials.remoteAddress || 'unknown';
      const direct = metered(application.messaging.bindStore(context,
        proof as Parameters<DataApplication['messaging']['bindStore']>[1]), application.messaging, context, source);
      const groups = application.groupMessages;
      if (!groups) return { store: direct, groupDeviceKeyId };
      const group = metered(groups.bindStore(context,
        proof as Parameters<NonNullable<DataApplication['groupMessages']>['bindStore']>[1]), groups, context, source);
      const store: MessageStore = {
        findMessage(conversationId: string, messageId: string) {
          return groups.isGroupConversation(context, conversationId) ? group.findMessage(conversationId, messageId)
            : direct.findMessage(conversationId, messageId);
        },
        recordReceipt(receipt: ReceiptRecord) {
          return groups.isGroupConversation(context, receipt.conversationId) ? group.recordReceipt(receipt)
            : direct.recordReceipt(receipt);
        },
        storeMessage(request: StoreMessageRequest) {
          const conversationId = request.envelope.conversationId;
          return groups.isGroupConversation(context, conversationId) ? group.storeMessage(request)
            : direct.storeMessage(request);
        },
      };
      return { store, groupDeviceKeyId };
    },
  };
}
