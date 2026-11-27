/**
 * Group message envelope version 3: the authenticated group wire format.
 *
 * The AES-GCM key is the group epoch key. The GCM additional data binds the group, epoch,
 * security state, sender device and message identity. The Ed25519 `signature` is a second,
 * independent sender proof: the server and every recipient can verify that the device that
 * claims to have sent the message really signed this exact ciphertext and metadata.
 */
import { canonicalJson, isBase64Url, sha256Hex } from './codec.ts';
import {
  GROUP_BYTE_LENGTHS,
  GROUP_ENVELOPE_VERSION,
  GROUP_LABELS,
  GROUP_LIMITS,
  isGroupDeviceKeyId,
  isGroupDigest,
  isGroupEpochKeyId,
  isGroupSignature,
  isMembershipRevision,
} from './groupProtocol.ts';
import { canonicalBase64Length, hasOnlyKeys, isDisplayName, isIdentifier, isIsoTimestamp, isPlainObject } from '../realtime/validation.ts';

export interface EncryptionV3 {
  readonly version: 3;
  readonly algorithm: 'AES-256-GCM';
  readonly encoding: 'base64';
  readonly keyId: string;
  readonly membershipRevision: number;
  readonly deviceSetDigest: string;
  readonly senderGroupDeviceKeyId: string;
  readonly iv: string;
  readonly ciphertext: string;
  readonly signature: string;
}

export interface GroupMessageEnvelope {
  readonly id: string;
  readonly conversationId: string;
  readonly senderId: string;
  readonly senderName: string;
  readonly timestamp: string;
  readonly type: 'text';
  readonly encryption: EncryptionV3;
}

const ENVELOPE_KEYS = ['id', 'conversationId', 'senderId', 'senderName', 'timestamp', 'type', 'encryption'] as const;
const ENCRYPTION_KEYS = ['version', 'algorithm', 'encoding', 'keyId', 'membershipRevision', 'deviceSetDigest',
  'senderGroupDeviceKeyId', 'iv', 'ciphertext', 'signature'] as const;

/** Strict parser. Unknown fields, plaintext, version mismatch and non-canonical encodings return `null`. */
export function parseGroupMessageEnvelope(input: unknown, limits = { maxCiphertextLength: GROUP_LIMITS.maxCiphertextLength }): GroupMessageEnvelope | null {
  if (!isPlainObject(input) || !hasOnlyKeys(input, ENVELOPE_KEYS) || !isIdentifier(input.id) || !isIdentifier(input.conversationId) ||
    !isIdentifier(input.senderId) || !isDisplayName(input.senderName) || !isIsoTimestamp(input.timestamp) || input.type !== 'text') return null;
  const encryption = input.encryption;
  if (!isPlainObject(encryption) || !hasOnlyKeys(encryption, ENCRYPTION_KEYS) || encryption.version !== GROUP_ENVELOPE_VERSION ||
    encryption.algorithm !== 'AES-256-GCM' || encryption.encoding !== 'base64' || !isGroupEpochKeyId(encryption.keyId) ||
    !isMembershipRevision(encryption.membershipRevision) || !isGroupDigest(encryption.deviceSetDigest) ||
    !isGroupDeviceKeyId(encryption.senderGroupDeviceKeyId) || !isGroupSignature(encryption.signature)) return null;
  if (canonicalBase64Length(encryption.iv, 16) !== 12) return null;
  const ciphertextBytes = canonicalBase64Length(encryption.ciphertext, limits.maxCiphertextLength);
  if (ciphertextBytes === null || ciphertextBytes <= 16) return null;
  return Object.freeze({
    id: input.id,
    conversationId: input.conversationId,
    senderId: input.senderId,
    senderName: input.senderName,
    timestamp: input.timestamp,
    type: 'text' as const,
    encryption: Object.freeze({
      version: 3 as const,
      algorithm: 'AES-256-GCM' as const,
      encoding: 'base64' as const,
      keyId: encryption.keyId,
      membershipRevision: encryption.membershipRevision,
      deviceSetDigest: encryption.deviceSetDigest,
      senderGroupDeviceKeyId: encryption.senderGroupDeviceKeyId,
      iv: encryption.iv as string,
      ciphertext: encryption.ciphertext as string,
      signature: encryption.signature,
    }),
  });
}

/** Lowercase hex SHA-256 over the authenticated group fields in a fixed order. */
export function groupEnvelopeFingerprint(envelope: GroupMessageEnvelope): string {
  const { encryption } = envelope;
  return sha256Hex(canonicalJson([envelope.id, envelope.conversationId, envelope.senderId, envelope.senderName, envelope.timestamp,
    envelope.type, encryption.version, encryption.algorithm, encryption.encoding, encryption.keyId,
    encryption.membershipRevision, encryption.deviceSetDigest, encryption.senderGroupDeviceKeyId,
    encryption.iv, encryption.ciphertext, encryption.signature]));
}

export interface GroupMessageAadFields {
  readonly conversationId: string;
  readonly id: string;
  readonly senderId: string;
  readonly senderName: string;
  readonly timestamp: string;
  readonly keyId: string;
  readonly membershipRevision: number;
  readonly deviceSetDigest: string;
  readonly senderGroupDeviceKeyId: string;
}

/** AES-GCM additional data for a group message (UTF-8 encode before use). */
export function groupMessageAad(fields: GroupMessageAadFields): string {
  return canonicalJson([GROUP_LABELS.messageAad, GROUP_ENVELOPE_VERSION, fields.conversationId, fields.keyId,
    fields.membershipRevision, fields.deviceSetDigest, fields.id, fields.senderId, fields.senderGroupDeviceKeyId,
    fields.senderName, fields.timestamp, 'text']);
}

/** Canonical statement signed by the sender's Ed25519 group device key. */
export function groupMessageStatement(envelope: GroupMessageEnvelope): string {
  const { encryption } = envelope;
  return canonicalJson([GROUP_LABELS.message, GROUP_ENVELOPE_VERSION, envelope.conversationId, encryption.keyId,
    encryption.membershipRevision, encryption.deviceSetDigest, envelope.senderId, encryption.senderGroupDeviceKeyId,
    envelope.id, envelope.senderName, envelope.timestamp, envelope.type, encryption.iv, encryption.ciphertext]);
}

/** Length constants re-exported for the persistence validator. */
export const GROUP_ENVELOPE_BYTE_LENGTHS = GROUP_BYTE_LENGTHS;
export { isGroupSignature as isGroupMessageSignature };
export { isBase64Url as isGroupMessageBase64Url };
