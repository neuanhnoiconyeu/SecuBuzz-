import type { SessionApi } from '@/api/sessionApi';
import { AuthenticatedSocketIoClient } from '@/realtime/AuthenticatedSocketIoClient';
import type { GroupMessageEnvelope } from './groupCrypto';
import type { PersistenceAck } from '@/security/e2ee/session';

export interface GroupRealtimeHandlers {
  /** Must authenticate/decrypt before returning true; false withholds the delivery receipt. */
  onMessage(envelope: GroupMessageEnvelope): Promise<boolean> | boolean;
  onKeysChanged(): void;
  onDeleted(): void;
  onUpdated(): void;
  onConnection(connected: boolean): void;
}

export interface GroupRealtimeOptions {
  /**
   * Signs the authenticated handshake's group-device possession proof. Without it the server
   * withholds group delivery for this connection (fail closed); direct messaging is unaffected.
   */
  readonly groupDeviceProof?: (csrfToken: string) => Promise<{ groupDeviceKeyId: string; signature: string } | null>;
}

/** One authenticated socket for one group chat. The server grants group rooms from DATA's active
 *  membership; this class only scopes which group events the page accepts. */
export class GroupRealtime {
  private readonly client: AuthenticatedSocketIoClient;
  private groupId: string | null = null;
  private disposed = false;

  constructor(api: SessionApi, origin: string, handlers: GroupRealtimeHandlers, options: GroupRealtimeOptions = {}) {
    this.client = new AuthenticatedSocketIoClient(api, {
      connection: status => { if (!this.disposed) handlers.onConnection(status === 'connected'); },
      message: async () => false,
      groupMessage: async envelope => this.disposed ? false : handlers.onMessage(envelope),
      keys: () => { if (!this.disposed) handlers.onKeysChanged(); },
      receipt: () => {},
      typing: () => {},
      presence: () => {},
      updated: () => { if (!this.disposed) handlers.onUpdated(); },
      deleted: () => { if (!this.disposed) handlers.onDeleted(); },
    }, origin, undefined, options.groupDeviceProof);
  }

  get connected(): boolean { return !this.disposed && this.client.connected; }

  connect(groupId: string): void {
    if (this.disposed) return;
    const changed = this.groupId !== groupId;
    this.groupId = groupId;
    this.client.setGroupScopes([groupId]);
    if (changed && this.client.connected) this.client.refreshRooms();
    else this.client.start();
  }

  /** Stop accepting group events locally after a 404/removal. The server also revokes the room. */
  revoke(): void {
    this.groupId = null;
    this.client.setGroupScopes([]);
  }

  reconnect(): void { if (!this.disposed) this.client.reconnect(); }

  send(envelope: GroupMessageEnvelope): Promise<PersistenceAck> {
    if (this.disposed || !this.client.connected) return Promise.reject(new Error('Group realtime is offline.'));
    return this.client.sendGroup(envelope);
  }

  dispose(): void { this.disposed = true; this.groupId = null; this.client.dispose(); }
}
