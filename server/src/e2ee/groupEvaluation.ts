/**
 * The group-message decision. Pure and synchronous, so DATA runs it once in the async verifier
 * and again inside its `BEGIN IMMEDIATE` write transaction.
 *
 * What it proves: the message names the current group epoch; that epoch was published for the
 * current membership revision and the exact active certified device set, wrapped to exactly that
 * set and signed by an active device of the sender; and the sender device signed this exact
 * ciphertext and metadata. What it cannot prove: that the AES-GCM key was actually used (only
 * key holders can check the tag), or that a malicious member wrapped the same secret to all.
 */
import { groupEnvelopeFingerprint, groupMessageStatement, parseGroupMessageEnvelope, type GroupMessageEnvelope } from './groupEnvelope.ts';
import {
  GROUP_LIMITS,
  type GroupKeyState,
  type GroupVerificationRefusal,
  compareGroupRecipients,
  groupDeviceSetDigest,
  groupEpochStatement,
  parseGroupKeyState,
  verifyGroupDeviceCertification,
  verifyGroupSignature,
} from './groupProtocol.ts';
import { isAccountId } from './registration.ts';
import { isIdentifier } from '../realtime/validation.ts';

export interface GroupKeyContext {
  readonly actorUserId: string;
  readonly conversationId: string;
  readonly recipientIds?: readonly string[];
  readonly membershipRevision?: number;
  /** Lowercase hex SHA-256 computed by the caller's own canonicalization. */
  readonly fingerprint?: string;
}

export type GroupKeyCheck =
  | { readonly verified: true }
  | { readonly verified: false; readonly reason: GroupVerificationRefusal };

const FINGERPRINT = /^[a-f0-9]{64}$/;

function refused(reason: GroupVerificationRefusal): GroupKeyCheck {
  return { verified: false, reason };
}

export function evaluateGroupMessage(envelope: GroupMessageEnvelope, context: GroupKeyContext, state: GroupKeyState): GroupKeyCheck {
  if (!isAccountId(context.actorUserId) || !isIdentifier(context.conversationId)) return refused('context_invalid');
  if (envelope.conversationId !== context.conversationId || state.conversationId !== context.conversationId) return refused('conversation_mismatch');
  if (envelope.senderId !== context.actorUserId) return refused('actor_mismatch');
  if (state.participantIds.length === 0 || state.participantIds.length > GROUP_LIMITS.maxMembers) return refused('device_record_invalid');
  if (!state.participantIds.includes(context.actorUserId)) return refused('not_member');
  if (context.membershipRevision !== undefined && context.membershipRevision !== state.membershipRevision) return refused('stale_state');
  const others = state.participantIds.filter((id) => id !== context.actorUserId);
  if (context.recipientIds !== undefined) {
    const supplied = new Set(context.recipientIds);
    if (supplied.size !== context.recipientIds.length || supplied.size !== others.length || others.some((id) => !supplied.has(id))) {
      return refused('recipient_mismatch');
    }
  }
  if (context.fingerprint !== undefined) {
    if (!FINGERPRINT.test(context.fingerprint) || context.fingerprint !== groupEnvelopeFingerprint(envelope)) return refused('fingerprint_mismatch');
  }

  const epoch = state.epoch;
  const encryption = envelope.encryption;
  if (!epoch || epoch.keyId !== encryption.keyId || epoch.conversationId !== context.conversationId) return refused('unknown_key');
  if (!state.currentEpoch || state.currentEpoch.keyId !== epoch.keyId || state.currentEpoch.epoch !== epoch.epoch) return refused('stale_key');
  if (epoch.membershipRevision !== state.membershipRevision || encryption.membershipRevision !== state.membershipRevision) return refused('stale_state');

  for (const device of state.activeDevices) {
    if (!verifyGroupDeviceCertification(device)) return refused('device_record_invalid');
  }
  for (const participant of state.participantIds) {
    if (!state.activeDevices.some((device) => device.userId === participant)) return refused('recipient_without_devices');
  }
  const expected = state.activeDevices
    .map((device) => ({ userId: device.userId, groupDeviceKeyId: device.groupDeviceKeyId }))
    .sort(compareGroupRecipients);
  const digest = groupDeviceSetDigest(context.conversationId, state.membershipRevision, expected);
  if (digest !== encryption.deviceSetDigest || digest !== epoch.deviceSetDigest || digest !== state.currentEpoch.deviceSetDigest) {
    return refused('device_set_changed');
  }
  if (expected.length !== epoch.wraps.length || expected.some((device, index) => {
    const wrap = epoch.wraps[index];
    return !wrap || wrap.recipientUserId !== device.userId || wrap.recipientGroupDeviceKeyId !== device.groupDeviceKeyId;
  })) return refused('recipient_keys_changed');

  const creator = state.activeDevices.find((device) => device.groupDeviceKeyId === epoch.creatorGroupDeviceKeyId);
  if (!creator || creator.userId !== epoch.creatorUserId || !state.participantIds.includes(creator.userId)) return refused('recipient_keys_changed');
  if (!verifyGroupSignature(creator.signingPublicKey, groupEpochStatement(epoch), epoch.signature)) return refused('epoch_signature_invalid');

  const sender = state.activeDevices.find((device) => device.groupDeviceKeyId === encryption.senderGroupDeviceKeyId);
  if (!sender || sender.userId !== context.actorUserId) return refused('sender_device_unknown');
  if (!verifyGroupSignature(sender.signingPublicKey, groupMessageStatement(envelope), encryption.signature)) return refused('sender_signature_invalid');
  return { verified: true };
}

/** Boolean form for DATA's in-transaction recheck. Anything malformed is `false`. */
export function verifyGroupMessageSync(envelope: unknown, context: GroupKeyContext, state: unknown): boolean {
  const parsed = parseGroupMessageEnvelope(envelope);
  if (!parsed) return false;
  if (context.fingerprint !== undefined && !FINGERPRINT.test(context.fingerprint)) return false;
  const snapshot = parseGroupKeyState(state, { conversationId: parsed.conversationId, keyId: parsed.encryption.keyId });
  return snapshot !== null && evaluateGroupMessage(parsed, context, snapshot).verified;
}
