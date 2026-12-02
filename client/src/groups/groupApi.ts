import type { SessionApi } from '@/api/sessionApi';
import { GROUP_EDIT_LIMIT, parseGroupEditProof, type GroupEditProof } from '../../../shared/groupMessageEdits';
import type { GroupRegistration } from './groupCrypto';
import {
  parseGroupDeviceRecord, parseGroupEnvelope, parseGroupEpoch, parseGroupKeyState,
  type GroupDeviceRecord, type GroupKeyEpoch, type GroupKeyState, type GroupMessageEnvelope,
} from './groupCrypto';

const part = (value: string) => encodeURIComponent(value);
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid group response.');
  return value as Record<string, unknown>;
};
const exact = (value: unknown, keys: string[]): Record<string, unknown> => {
  const record = object(value);
  if (Reflect.ownKeys(record).length !== keys.length || keys.some(key => !Object.prototype.hasOwnProperty.call(record, key))) throw new Error('Invalid group response.');
  return record;
};

export interface GroupStoredMessage {
  storageId: string; id: string; conversationId: string; senderId: string; senderName: string; timestamp: string;
  type: 'text'; encryption: GroupMessageEnvelope['encryption'] | null; storedAt: string; updatedAt: string;
  sequence: number; revision: number; state: 'active' | 'deleted'; deletedAt: string | null;
  edit?: { proofs: GroupEditProof[]; envelope: GroupMessageEnvelope };
}
export type GroupEditRequest = { proof: GroupEditProof; envelope: GroupMessageEnvelope };

export class GroupApi {
  constructor(readonly session: SessionApi) {}

  async registerDevice(body: GroupRegistration): Promise<GroupDeviceRecord> {
    const response = exact(await this.session.request('/api/keys/group-devices', { method: 'POST', body, status: [200, 201] }), ['device']);
    return parseGroupDeviceRecord(response.device);
  }

  async ownDevices(): Promise<GroupDeviceRecord[]> {
    const response = exact(await this.session.request('/api/keys/group-devices'), ['items']);
    if (!Array.isArray(response.items) || response.items.length > 50) throw new Error('Invalid group device list.');
    return response.items.map(parseGroupDeviceRecord);
  }

  async state(groupId: string): Promise<GroupKeyState> {
    const response = await this.session.request(`/api/groups/${part(groupId)}/keys`);
    return parseGroupKeyState(response, groupId, this.session.actor.id);
  }

  async publish(groupId: string, body: Omit<GroupKeyEpoch, 'conversationId' | 'creatorUserId'>): Promise<GroupKeyEpoch> {
    const response = exact(await this.session.request(`/api/groups/${part(groupId)}/keys/epochs`, {
      method: 'POST', body: {
        keyId: body.keyId, epoch: body.epoch, previousKeyId: body.previousKeyId, membershipRevision: body.membershipRevision,
        deviceSetDigest: body.deviceSetDigest, creatorGroupDeviceKeyId: body.creatorGroupDeviceKeyId, createdAt: body.createdAt,
        wraps: body.wraps, signature: body.signature,
      }, status: [200, 201],
    }), ['epoch']);
    return parseGroupEpoch(response.epoch, groupId);
  }

  async epoch(groupId: string, keyId: string): Promise<GroupKeyEpoch> {
    const response = exact(await this.session.request(`/api/groups/${part(groupId)}/keys/epochs/${part(keyId)}`), ['epoch']);
    return parseGroupEpoch(response.epoch, groupId);
  }

  stored(input: unknown, conversationId: string): GroupStoredMessage {
    const hasEdit = Object.prototype.hasOwnProperty.call(object(input), 'edit');
    const record = exact(input, ['storageId', 'id', 'conversationId', 'senderId', 'senderName', 'timestamp', 'type', 'encryption',
      'storedAt', 'updatedAt', 'sequence', 'revision', 'state', 'deletedAt', ...(hasEdit ? ['edit'] : [])]);
    if (record.conversationId !== conversationId || !Number.isSafeInteger(record.sequence) || (record.sequence as number) < 1 ||
      ![0, 1].includes(record.revision as number) || !['active', 'deleted'].includes(record.state as string)) throw new Error('Invalid group message.');
    if (record.state === 'deleted') {
      if (record.encryption !== null || record.revision !== 1 || hasEdit) throw new Error('Invalid group message.');
    } else {
      if (record.deletedAt !== null || record.revision !== 0) throw new Error('Invalid group message.');
      parseGroupEnvelope({
        id: record.id, conversationId: record.conversationId, senderId: record.senderId, senderName: record.senderName,
        timestamp: record.timestamp, type: record.type, encryption: record.encryption,
      });
      if (hasEdit) {
        const edit = exact(record.edit, ['proofs', 'envelope']);
        if (!Array.isArray(edit.proofs) || !edit.proofs.length || edit.proofs.length > GROUP_EDIT_LIMIT ||
            edit.proofs.some(proof => !parseGroupEditProof(proof))) throw new Error('Invalid group edits.');
        parseGroupEnvelope(edit.envelope);
      }
    }
    return record as unknown as GroupStoredMessage;
  }

  async edit(message: GroupStoredMessage, request: GroupEditRequest): Promise<void> {
    const result = exact(await this.session.request(`/api/groups/${part(message.conversationId)}/messages/${part(message.storageId)}`,
      { method: 'PATCH', body: request }), ['outcome', 'edit']);
    const ack = exact(result.edit, ['conversationId', 'messageId', 'storageId', ...Object.keys(request.proof)]);
    if (!['updated', 'duplicate'].includes(result.outcome as string) || ack.conversationId !== message.conversationId ||
      ack.messageId !== message.id || ack.storageId !== message.storageId || Object.entries(request.proof).some(([key, value]) => ack[key] !== value)) {
      throw new Error('Invalid group edit confirmation.');
    }
  }

  async submit(envelope: GroupMessageEnvelope): Promise<GroupStoredMessage> {
    const parsed = parseGroupEnvelope(envelope);
    const response = exact(await this.session.request(`/api/groups/${part(parsed.conversationId)}/messages`, {
      method: 'POST', body: parsed, status: [200, 201],
    }), ['outcome', 'message']);
    if (!['created', 'duplicate'].includes(response.outcome as string)) throw new Error('Invalid group send response.');
    const message = this.stored(response.message, parsed.conversationId);
    if (message.id !== parsed.id || message.senderId !== this.session.actor.id) throw new Error('Invalid group message.');
    return message;
  }

  async history(groupId: string, cursor?: string): Promise<{ items: GroupStoredMessage[]; nextCursor: string | null }> {
    const response = exact(await this.session.request(`/api/groups/${part(groupId)}/messages?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`), ['items', 'nextCursor']);
    if (!Array.isArray(response.items) || response.items.length > 50) throw new Error('Invalid group history.');
    const items = response.items.map(item => this.stored(item, groupId));
    if (items.some((item, index) => index > 0 && item.sequence >= items[index - 1]!.sequence)) throw new Error('Invalid group history order.');
    const nextCursor = response.nextCursor === null ? null : typeof response.nextCursor === 'string' ? response.nextCursor : (() => { throw new Error('Invalid cursor.'); })();
    return { items, nextCursor };
  }

  async message(groupId: string, storageId: string): Promise<GroupStoredMessage> {
    const result = exact(await this.session.request(`/api/groups/${part(groupId)}/messages/${part(storageId)}`), ['message']);
    const message = this.stored(result.message, groupId);
    if (message.storageId !== storageId) throw new Error('Invalid group message.');
    return message;
  }

  async remove(groupId: string, messageId: string): Promise<GroupStoredMessage> {
    const response = exact(await this.session.request(`/api/groups/${part(groupId)}/messages/${part(messageId)}`, { method: 'DELETE' }), ['message']);
    return this.stored(response.message, groupId);
  }
}
