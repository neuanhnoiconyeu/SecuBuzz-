/**
 * Group-key epoch publication. DATA reads the authoritative group security state inside one
 * `BEGIN IMMEDIATE` transaction and calls `planGroupEpochPublication`; only `create` may be
 * written. The unique group state index in the schema makes the decision effective under
 * concurrency, and a retry recovers the single authoritative epoch.
 */
import { isCanonicalTimestamp, isFresh } from './codec.ts';
import {
  GROUP_LIMITS,
  type GroupKeyEpoch,
  type GroupPublicationRefusal,
  type GroupWrappedKey,
  type StoredGroupDevice,
  compareGroupRecipients,
  groupDeviceSetDigest,
  groupEpochStatement,
  isGroupDeviceKeyId,
  isGroupDigest,
  isGroupEpochKeyId,
  isGroupEpochNumber,
  isGroupSignature,
  isMembershipRevision,
  parseGroupWrappedKey,
  verifyGroupDeviceCertification,
  verifyGroupSignature,
} from './groupProtocol.ts';
import type { GroupEpochSummary } from './groupProtocol.ts';
import { isAccountId } from './registration.ts';
import { hasOnlyKeys, isIdentifier, isPlainObject } from '../realtime/validation.ts';

const PUBLICATION_KEYS = ['keyId', 'epoch', 'previousKeyId', 'membershipRevision', 'deviceSetDigest',
  'creatorGroupDeviceKeyId', 'createdAt', 'wraps', 'signature'] as const;

export interface GroupPublicationContext {
  readonly actorUserId: string;
  readonly conversationId: string;
  /** Active members read in the same transaction. */
  readonly participantIds: readonly string[];
  /** The authoritative membership revision read in the same transaction. */
  readonly membershipRevision: number;
  /** Active, certified group devices of the participants only. */
  readonly activeDevices: readonly StoredGroupDevice[];
  readonly currentEpoch: GroupEpochSummary | null;
  readonly existingEpoch: GroupKeyEpoch | null;
  readonly nowMs: number;
  readonly maxClockSkewMs?: number;
}

export type GroupPublicationPlan =
  | { readonly action: 'create'; readonly epoch: GroupKeyEpoch }
  | { readonly action: 'duplicate'; readonly epoch: GroupKeyEpoch }
  | { readonly action: 'refuse'; readonly reason: GroupPublicationRefusal };

function refuse(reason: GroupPublicationRefusal): GroupPublicationPlan {
  return { action: 'refuse', reason };
}

function sameEpoch(left: GroupKeyEpoch, right: GroupKeyEpoch): boolean {
  return groupEpochStatement(left) === groupEpochStatement(right) && left.signature === right.signature;
}

function parsePublication(input: unknown, actorUserId: string, conversationId: string): GroupKeyEpoch | null {
  if (!isPlainObject(input) || !hasOnlyKeys(input, PUBLICATION_KEYS) || !isGroupEpochKeyId(input.keyId) ||
    !isGroupEpochNumber(input.epoch) || !(input.previousKeyId === null || isGroupEpochKeyId(input.previousKeyId)) ||
    !isMembershipRevision(input.membershipRevision) || !isGroupDigest(input.deviceSetDigest) ||
    !isGroupDeviceKeyId(input.creatorGroupDeviceKeyId) || !isCanonicalTimestamp(input.createdAt) ||
    !isGroupSignature(input.signature) || !Array.isArray(input.wraps) || input.wraps.length === 0 ||
    input.wraps.length > GROUP_LIMITS.maxWraps) return null;
  const wraps: GroupWrappedKey[] = [];
  for (const entry of input.wraps as unknown[]) {
    const wrap = parseGroupWrappedKey(entry);
    if (!wrap) return null;
    const previous = wraps.at(-1);
    if (previous && compareGroupRecipients(
      { userId: previous.recipientUserId, groupDeviceKeyId: previous.recipientGroupDeviceKeyId },
      { userId: wrap.recipientUserId, groupDeviceKeyId: wrap.recipientGroupDeviceKeyId }) >= 0) return null;
    wraps.push(wrap);
  }
  return Object.freeze({
    conversationId,
    keyId: input.keyId,
    epoch: input.epoch,
    previousKeyId: input.previousKeyId as string | null,
    membershipRevision: input.membershipRevision,
    deviceSetDigest: input.deviceSetDigest,
    creatorUserId: actorUserId,
    creatorGroupDeviceKeyId: input.creatorGroupDeviceKeyId,
    createdAt: input.createdAt,
    wraps: Object.freeze(wraps),
    signature: input.signature,
  });
}

/**
 * Decides `POST /api/groups/:id/keys/epochs`. A new epoch must follow the current one, belong to
 * the current membership revision and exact device set, come from an active certified device of
 * the actor and carry a valid Ed25519 signature.
 */
export function planGroupEpochPublication(input: unknown, context: GroupPublicationContext): GroupPublicationPlan {
  const { actorUserId, conversationId, participantIds, membershipRevision, activeDevices, currentEpoch, existingEpoch } = context;
  if (!isAccountId(actorUserId) || !isIdentifier(conversationId)) return refuse('invalid_publication');
  const epoch = parsePublication(input, actorUserId, conversationId);
  if (!epoch) return refuse('invalid_publication');
  if (existingEpoch) {
    if (existingEpoch.keyId !== epoch.keyId || existingEpoch.conversationId !== conversationId) {
      throw new TypeError('existingEpoch must have the same conversation and keyId.');
    }
    return sameEpoch(existingEpoch, epoch) ? { action: 'duplicate', epoch: existingEpoch } : refuse('key_id_conflict');
  }
  const participants = new Set(participantIds);
  if (participants.size !== participantIds.length || participants.size === 0 || participants.size > GROUP_LIMITS.maxMembers) {
    return refuse('invalid_publication');
  }
  if (!participants.has(actorUserId)) return refuse('not_member');
  if (epoch.membershipRevision !== membershipRevision) return refuse('stale_state');
  if (!isFresh(epoch.createdAt, context.nowMs, context.maxClockSkewMs ?? GROUP_LIMITS.maxClockSkewMs)) return refuse('stale_publication');
  if (currentEpoch === null ? epoch.epoch !== 1 || epoch.previousKeyId !== null
    : epoch.epoch !== currentEpoch.epoch + 1 || epoch.previousKeyId !== currentEpoch.keyId) return refuse('epoch_out_of_order');
  for (const device of activeDevices) {
    if (device.status !== 'active' || !participants.has(device.userId) || !verifyGroupDeviceCertification(device)) {
      return refuse('device_set_digest_mismatch');
    }
  }
  const creator = activeDevices.find((device) => device.groupDeviceKeyId === epoch.creatorGroupDeviceKeyId);
  if (!creator || creator.userId !== actorUserId) return refuse('creator_device_unknown');
  for (const participant of participants) {
    if (!activeDevices.some((device) => device.userId === participant)) return refuse('recipient_without_devices');
  }
  const expected = activeDevices
    .map((device) => ({ userId: device.userId, groupDeviceKeyId: device.groupDeviceKeyId }))
    .sort(compareGroupRecipients);
  const digest = groupDeviceSetDigest(conversationId, membershipRevision, expected);
  if (digest !== epoch.deviceSetDigest) return refuse('device_set_digest_mismatch');
  if (expected.length !== epoch.wraps.length || expected.some((device, index) => {
    const wrap = epoch.wraps[index];
    return !wrap || wrap.recipientUserId !== device.userId || wrap.recipientGroupDeviceKeyId !== device.groupDeviceKeyId;
  })) return refuse('recipient_set_mismatch');
  if (!verifyGroupSignature(creator.signingPublicKey, groupEpochStatement(epoch), epoch.signature)) return refuse('signature_invalid');
  return { action: 'create', epoch: Object.freeze({ ...epoch, deviceSetDigest: digest }) };
}
