import type { SessionApi } from '@/api/sessionApi';
import { E2eeError, type SecurityErrorCode } from '@/security/e2ee/model';
import type { SecureMessagingSession } from '@/security/e2ee/session';
import { GroupApi, type GroupStoredMessage } from './groupApi';
import {
  createGroupEpoch, decryptGroupMessage, encryptGroupMessage, generateGroupDevice, openGroupEpoch,
  openGroupEpochForRecipient, parseGroupEpoch, registrationOf, validateGroupDevice, verifyEpoch,
  type GroupDeviceIdentity, type GroupDeviceRecord, type GroupKeyEpoch, type GroupKeyMaterial, type GroupKeyState,
  type GroupMessageEnvelope,
} from './groupCrypto';

export type GroupSubmit = (envelope: import('./groupCrypto').GroupMessageEnvelope) =>
  Promise<{ conversationId: string; messageId: string; status: 'sent'; timestamp: string }>;

export interface GroupDecryptedRow {
  message: GroupStoredMessage;
  text: string | null;
  error: string | null;
  errorCode?: SecurityErrorCode;
}

interface CachedEpoch { epoch: GroupKeyEpoch; key: CryptoKey; nonceKey: CryptoKey }

const epochKey = (conversationId: string, keyId: string) => JSON.stringify([conversationId, keyId]);

function retryable(error: unknown): boolean {
  return error instanceof E2eeError
    ? ['stale_epoch', 'recipient_missing', 'missing_key'].includes(error.code)
    : false;
}

/** One browser's group messaging state. Keys stay in this browser; the server never receives a group key. */
export class GroupMessagingSession {
  readonly api: GroupApi;
  private initialization: Promise<GroupDeviceIdentity> | undefined;
  private readonly materials = new Map<string, GroupKeyMaterial>();

  constructor(private readonly secure: SecureMessagingSession, session: SessionApi) {
    this.api = new GroupApi(session);
  }

  private store() { return this.secure.store; }

  initialize(): Promise<GroupDeviceIdentity> {
    if (!this.initialization) {
      this.initialization = this.loadOrCreate().catch((error: unknown) => { this.initialization = undefined; throw error; });
    }
    return this.initialization;
  }

  private async loadOrCreate(): Promise<GroupDeviceIdentity> {
    // The group key is certified by the enrolled direct P-256 device, so group messaging reuses
    // the existing explicit-enrollment UX and never creates a direct identity silently.
    const direct = await this.secure.initialize();
    const cached = await this.store().get<GroupDeviceIdentity>('group-device');
    if (cached && cached.directDeviceKeyId === direct.deviceKeyId) {
      await validateGroupDevice(cached, direct.userId, direct);
      return cached;
    }
    const candidate = await generateGroupDevice(direct.userId, direct);
    const registered = await this.api.registerDevice(registrationOf(candidate));
    if (registered.groupDeviceKeyId !== candidate.groupDeviceKeyId || registered.userId !== direct.userId) throw new E2eeError('invalid_proof');
    await this.store().put('group-device', '', candidate);
    await this.cacheDevice(registered);
    return candidate;
  }

  private async cacheDevice(device: GroupDeviceRecord): Promise<void> {
    await this.store().put('group-verified-device', device.groupDeviceKeyId, device);
  }

  private async cacheDevices(devices: GroupDeviceRecord[]): Promise<void> {
    for (const device of devices) await this.cacheDevice(device);
  }

  private async deviceFor(senderId: string, groupDeviceKeyId: string, state: GroupKeyState | null): Promise<GroupDeviceRecord> {
    const live = state?.devices.find(device => device.groupDeviceKeyId === groupDeviceKeyId);
    if (live) { if (live.userId !== senderId) throw new E2eeError('invalid_proof'); return live; }
    const cached = await this.store().get<GroupDeviceRecord>('group-verified-device', groupDeviceKeyId);
    if (!cached || cached.userId !== senderId) throw new E2eeError('missing_key');
    return cached;
  }

  async state(groupId: string): Promise<GroupKeyState> {
    const identity = await this.initialize();
    const state = await this.api.state(groupId);
    await this.cacheDevices(state.devices);
    if (!state.devices.some(device => device.groupDeviceKeyId === identity.groupDeviceKeyId)) throw new E2eeError('device_revoked');
    return state;
  }

  private async open(epoch: GroupKeyEpoch, state: GroupKeyState, identity: GroupDeviceIdentity): Promise<GroupKeyMaterial> {
    const material = await openGroupEpoch(epoch, identity, state.devices, state.participantIds);
    this.materials.set(epochKey(state.conversationId, epoch.keyId), material);
    await this.store().put<CachedEpoch>('group-epoch', epochKey(state.conversationId, epoch.keyId),
      { epoch: material.epoch, key: material.key, nonceKey: material.nonceKey });
    return material;
  }

  async prepare(groupId: string): Promise<GroupKeyMaterial> {
    const identity = await this.initialize();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const state = await this.state(groupId);
      const current = state.currentEpoch && state.epoch ? state.epoch : null;
      if (current) {
        try {
          if (current.membershipRevision === state.membershipRevision) {
            const material = await this.open(current, state, identity);
            if (material.epoch.membershipRevision === state.membershipRevision) return material;
          }
        } catch (error) {
          if (!(error instanceof E2eeError) || !['missing_key', 'invalid_proof'].includes(error.code)) throw error;
        }
      }
      try {
        const created = await createGroupEpoch(state, identity);
        const published = await this.api.publish(groupId, created.body);
        if (published.membershipRevision !== state.membershipRevision) throw new E2eeError('stale_epoch');
        return await this.open(published, state, identity);
      } catch (error) {
        if (attempt === 0 && retryable(error)) continue;
        throw error;
      }
    }
    throw new E2eeError('stale_epoch');
  }

  private async materialFor(groupId: string, keyId: string, state: GroupKeyState | null, identity: GroupDeviceIdentity): Promise<GroupKeyMaterial> {
    const cacheKey = epochKey(groupId, keyId);
    const memory = this.materials.get(cacheKey);
    if (memory) return memory;
    const stored = await this.store().get<CachedEpoch>('group-epoch', cacheKey);
    if (stored) {
      const epoch = parseGroupEpoch(stored.epoch, groupId);
      const material = { epoch, key: stored.key, nonceKey: stored.nonceKey };
      this.materials.set(cacheKey, material); return material;
    }
    const epoch = await this.api.epoch(groupId, keyId);
    const creator = await this.deviceFor(epoch.creatorUserId, epoch.creatorGroupDeviceKeyId, state);
    const material = await openGroupEpochForRecipient(epoch, identity, creator);
    this.materials.set(cacheKey, material);
    await this.store().put<CachedEpoch>('group-epoch', cacheKey, { epoch: material.epoch, key: material.key, nonceKey: material.nonceKey });
    return material;
  }

  async hasPending(groupId: string): Promise<boolean> {
    return (await this.store().get('group-pending', groupId)) !== undefined;
  }

  async send(groupId: string, displayName: string, text: string, messageId?: string,
    submit?: GroupSubmit): Promise<GroupStoredMessage | null> {
    const identity = await this.initialize();
    if (await this.store().get('group-pending', groupId)) throw new E2eeError('pending_message');
    const material = await this.prepare(groupId);
    const envelopeId = messageId ?? crypto.randomUUID();
    const envelope = await encryptGroupMessage(material, identity, groupId, displayName, text, envelopeId,
      iv => this.store().reserveNonce(`group:${groupId}:${material.epoch.keyId}`, iv));
    const reserved = await this.store().putIfAbsent('group-pending', groupId, envelope);
    if (reserved.id !== envelope.id) throw new E2eeError('pending_message');
    try {
      if (submit) {
        const ack = await submit(envelope);
        if (ack.conversationId !== groupId || ack.messageId !== envelope.id || ack.status !== 'sent') throw new E2eeError('invalid_message');
        await this.store().remove('group-pending', groupId);
        return null;
      }
      const stored = await this.api.submit(envelope);
      await this.store().remove('group-pending', groupId);
      return stored;
    } catch (error) {
      // Identity/idempotency and stale-state refusals mean the exact bytes can never commit under
      // this epoch. Keep the pending record only for an uncertain transport failure.
      const failure = error as { code?: string; permanent?: boolean };
      if (error instanceof E2eeError || failure.code === 'stale_state' || failure.permanent === true) {
        await this.store().remove('group-pending', groupId);
      }
      throw error;
    }
  }

  async retryPending(groupId: string, submit?: GroupSubmit): Promise<GroupStoredMessage | null> {
    const pending = await this.store().get<unknown>('group-pending', groupId);
    if (pending === undefined) return null;
    const envelope = pending as GroupMessageEnvelope;
    if (envelope.conversationId !== groupId) {
      await this.store().remove('group-pending', groupId);
      throw new E2eeError('storage_corrupt');
    }
    // A state read failure is transient: keep the exact encrypted envelope for a later retry.
    const state = await this.state(groupId).catch(() => null);
    if (!state) throw new E2eeError('pending_stale');
    // No current epoch means the exact bytes can never commit under this conversation state.
    if (!state.currentEpoch) {
      await this.store().remove('group-pending', groupId);
      throw new E2eeError('pending_stale');
    }
    try {
      if (submit) {
        const ack = await submit(envelope);
        if (ack.conversationId !== groupId || ack.messageId !== envelope.id || ack.status !== 'sent') throw new E2eeError('invalid_message');
        await this.store().remove('group-pending', groupId);
        return null;
      }
      const stored = await this.api.submit(envelope);
      await this.store().remove('group-pending', groupId);
      return stored;
    } catch (error) {
      // Mirror send(): identity/idempotency and stale-state refusals are permanent for these exact
      // bytes, so the pending record must not wedge the composer. Uncertain transport failures keep
      // the envelope for another retry; nonce reservations are never released.
      const failure = error as { code?: string; permanent?: boolean };
      if (error instanceof E2eeError || failure.code === 'stale_state' || failure.permanent === true) {
        await this.store().remove('group-pending', groupId);
      }
      throw error;
    }
  }

  /** Explicit user discard of an unconfirmed pending message. Nonce reservations are intentionally retained. */
  async discardPending(groupId: string): Promise<void> {
    await this.store().remove('group-pending', groupId);
  }

  /** Authenticate and decrypt one realtime envelope before any delivery acknowledgement. */
  async decryptIncoming(envelope: GroupMessageEnvelope): Promise<void> {
    const identity = await this.initialize();
    const state = await this.state(envelope.conversationId);
    const material = await this.materialFor(envelope.conversationId, envelope.encryption.keyId, state, identity);
    const sender = await this.deviceFor(envelope.senderId, envelope.encryption.senderGroupDeviceKeyId, state);
    await decryptGroupMessage(material, envelope, sender, state.participantIds);
  }

  async history(groupId: string, cursor?: string): Promise<{ items: GroupDecryptedRow[]; nextCursor: string | null }> {
    const identity = await this.initialize();
    const state = await this.state(groupId).catch(() => null);
    const result = await this.api.history(groupId, cursor);
    const items = await Promise.all(result.items.map(async (message): Promise<GroupDecryptedRow> => {
      if (message.state === 'deleted') return { message, text: null, error: null };
      try {
        if (!message.encryption) throw new E2eeError('missing_key');
        const material = await this.materialFor(groupId, message.encryption.keyId, state, identity);
        const sender = await this.deviceFor(message.senderId, message.encryption.senderGroupDeviceKeyId, state);
        const participants = state?.participantIds ?? [message.senderId, identity.userId];
        const text = await decryptGroupMessage(material, {
          id: message.id, conversationId: groupId, senderId: message.senderId, senderName: message.senderName,
          timestamp: message.timestamp, type: message.type, encryption: message.encryption,
        }, sender, participants);
        return { message, text, error: null };
      } catch (error) {
        return {
          message, text: null,
          error: error instanceof E2eeError ? error.message : 'Unable to decrypt this group message.',
          ...(error instanceof E2eeError ? { errorCode: error.code } : {}),
        };
      }
    }));
    return { items, nextCursor: result.nextCursor };
  }

  async remove(groupId: string, message: GroupStoredMessage): Promise<GroupStoredMessage> {
    return this.api.remove(groupId, message.storageId);
  }

  /** True when the current epoch already covers this exact device set. */
  async canSend(groupId: string): Promise<boolean> {
    try {
      const identity = await this.initialize();
      const state = await this.state(groupId);
      if (!state.currentEpoch) return false;
      return await verifyEpoch(state.epoch ?? await this.api.epoch(groupId, state.currentEpoch.keyId), state.devices, state.participantIds)
        .then(() => state.devices.some(device => device.groupDeviceKeyId === identity.groupDeviceKeyId));
    } catch { return false; }
  }

  dispose(): void { this.initialization = undefined; this.materials.clear(); }
}
