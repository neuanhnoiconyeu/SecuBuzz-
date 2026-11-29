/**
 * OD-19 group key protocol `secubuzz-group-keys` version 1.
 *
 * Separate from the direct-message suite on purpose: the approved group direction selects
 * X25519 for agreement, Ed25519 for signatures, RFC 9180 DHKEM(X25519, HKDF-SHA256) for the
 * per-device key wrap and AES-256-GCM for message content. The existing P-256 direct suite is
 * untouched. Group device keys are certified by an enrolled direct P-256 signing device, so a
 * group key can never be introduced without an authenticated account device.
 *
 * The server verifies public data only. It never sees an X25519 private key, an unwrapped group
 * key or message plaintext.
 */
import { createHash, createPublicKey, verify as verifyEd25519, type KeyObject } from 'node:crypto';
import { canonicalJson, decodeBase64Url, isBase64Url, isCanonicalTimestamp, sha256Base64Url } from './codec.ts';
import { verifyStatementSignature } from './signatures.ts';
import { hasOnlyKeys, isIdentifier, isPlainObject } from '../realtime/validation.ts';

export const GROUP_PROTOCOL = Object.freeze({ name: 'secubuzz-group-keys', version: 1 } as const);

export const GROUP_LABELS = Object.freeze({
  deviceKey: 'secubuzz-group-device-key',
  deviceKeyId: 'secubuzz-group-device-key-id',
  epoch: 'secubuzz-group-key',
  epochWrap: 'secubuzz-group-key-wrap',
  recipientSet: 'secubuzz-group-recipient-set',
  message: 'secubuzz-group-message',
  messageAad: 'secubuzz-group-message-aad',
} as const);

/** RFC 9180: mode_base, DHKEM(X25519, HKDF-SHA256), HKDF-SHA256, AES-256-GCM. */
export const GROUP_HPKE_SUITE = Object.freeze({ mode: 0x00, kemId: 0x0020, kdfId: 0x0001, aeadId: 0x0002 } as const);

export const GROUP_ALGORITHMS = Object.freeze({
  signature: 'Ed25519',
  agreement: 'X25519',
  wrap: 'HPKE base DHKEM(X25519, HKDF-SHA256) HKDF-SHA256 AES-256-GCM',
  message: 'AES-256-GCM',
} as const);

export const GROUP_ENVELOPE_VERSION = 3;

export const GROUP_BYTE_LENGTHS = Object.freeze({
  deviceId: 16,
  keyId: 16,
  groupDeviceKeyId: 32,
  x25519PublicKey: 32,
  ed25519PublicKey: 32,
  ed25519Signature: 64,
  directSignature: 64,
  hpkeEnc: 32,
  wrappedKey: 48,
  digest: 32,
} as const);

export const GROUP_LIMITS = Object.freeze({
  maxMembers: 50,
  maxDevicesPerMember: 10,
  /** Bounded verification work: 50 members x 10 devices. */
  maxWraps: 512,
  maxParticipantRead: 64,
  maxDevicesRead: 640,
  maxKeyVersion: 1_000_000,
  maxEpoch: 1_000_000_000,
  maxMembershipRevision: 1_000_000_000,
  maxClockSkewMs: 300_000,
  maxCiphertextLength: 65_536,
  maxHistoryPage: 50,
} as const);

export type GroupRegistrationRefusal =
  | 'invalid_registration'
  | 'stale_registration'
  | 'certification_invalid'
  | 'device_unknown'
  | 'device_revoked'
  | 'device_owned_by_another_user'
  | 'stale_key_version'
  | 'device_limit'
  | 'key_revoked'
  | 'key_in_use';

export type GroupPublicationRefusal =
  | 'invalid_publication'
  | 'stale_publication'
  | 'signature_invalid'
  | 'not_member'
  | 'stale_state'
  | 'creator_device_unknown'
  | 'epoch_out_of_order'
  | 'recipient_without_devices'
  | 'recipient_set_mismatch'
  | 'device_set_digest_mismatch'
  | 'key_id_conflict';

export type GroupVerificationRefusal =
  | 'actor_invalid'
  | 'context_invalid'
  | 'envelope_unsupported'
  | 'conversation_mismatch'
  | 'actor_mismatch'
  | 'not_member'
  | 'recipient_mismatch'
  | 'unknown_key'
  | 'stale_key'
  | 'stale_state'
  | 'device_set_changed'
  | 'recipient_without_devices'
  | 'device_record_invalid'
  | 'recipient_keys_changed'
  | 'epoch_signature_invalid'
  | 'sender_device_unknown'
  | 'sender_signature_invalid'
  | 'fingerprint_mismatch';

export type GroupDeviceStatus = 'active' | 'superseded' | 'revoked';

const STATUSES: ReadonlySet<string> = new Set(['active', 'superseded', 'revoked']);
const MAX_CACHED_SIGNERS = 4_096;
const signerCache = new Map<string, KeyObject | null>();
const x25519Cache = new Map<string, KeyObject | null>();

function cacheSet(cache: Map<string, KeyObject | null>, key: string, value: KeyObject | null): void {
  if (cache.size >= MAX_CACHED_SIGNERS) cache.delete(cache.keys().next().value as string);
  cache.set(key, value);
}

/** Validates a raw 32-byte X25519 public key (canonical base64url). */
export function importX25519PublicKey(encoded: unknown): KeyObject | null {
  if (typeof encoded !== 'string' || !isBase64Url(encoded, GROUP_BYTE_LENGTHS.x25519PublicKey)) return null;
  const cached = x25519Cache.get(encoded);
  if (cached !== undefined) return cached;
  let key: KeyObject | null = null;
  try {
    key = createPublicKey({ key: { kty: 'OKP', crv: 'X25519', x: encoded }, format: 'jwk' });
    if (key.type !== 'public' || key.asymmetricKeyType !== 'x25519') key = null;
  } catch { key = null; }
  cacheSet(x25519Cache, encoded, key);
  return key;
}

export const isX25519PublicKey = (value: unknown): value is string => importX25519PublicKey(value) !== null;

/** Validates a raw 32-byte Ed25519 public key (canonical base64url). */
export function importEd25519PublicKey(encoded: unknown): KeyObject | null {
  if (typeof encoded !== 'string' || !isBase64Url(encoded, GROUP_BYTE_LENGTHS.ed25519PublicKey)) return null;
  const cached = signerCache.get(encoded);
  if (cached !== undefined) return cached;
  let key: KeyObject | null = null;
  try {
    key = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: encoded }, format: 'jwk' });
    if (key.type !== 'public' || key.asymmetricKeyType !== 'ed25519') key = null;
  } catch { key = null; }
  cacheSet(signerCache, encoded, key);
  return key;
}

export const isEd25519PublicKey = (value: unknown): value is string => importEd25519PublicKey(value) !== null;

/** Ed25519 verification over the UTF-8 statement. No pre-hash: Ed25519 hashes internally. */
export function verifyGroupSignature(publicKey: string, statement: string, signature: unknown): boolean {
  if (typeof signature !== 'string') return false;
  const bytes = decodeBase64Url(signature, GROUP_BYTE_LENGTHS.ed25519Signature);
  const key = importEd25519PublicKey(publicKey);
  if (!bytes || !key) return false;
  try { return verifyEd25519(null, Buffer.from(statement, 'utf8'), key, bytes); } catch { return false; }
}

export const isGroupDeviceKeyId = (value: unknown): value is string => isBase64Url(value, GROUP_BYTE_LENGTHS.groupDeviceKeyId);
export const isGroupEpochKeyId = (value: unknown): value is string => isBase64Url(value, GROUP_BYTE_LENGTHS.keyId);
export const isGroupSignature = (value: unknown): value is string => isBase64Url(value, GROUP_BYTE_LENGTHS.ed25519Signature);
export const isGroupDigest = (value: unknown): value is string => isBase64Url(value, GROUP_BYTE_LENGTHS.digest);
export const isGroupEnc = (value: unknown): value is string => isBase64Url(value, GROUP_BYTE_LENGTHS.hpkeEnc);
export const isGroupWrappedKey = (value: unknown): value is string => isBase64Url(value, GROUP_BYTE_LENGTHS.wrappedKey);
export const isGroupDeviceId = (value: unknown): value is string => isBase64Url(value, GROUP_BYTE_LENGTHS.deviceId);

export function isGroupKeyVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= GROUP_LIMITS.maxKeyVersion;
}

export function isGroupEpochNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= GROUP_LIMITS.maxEpoch;
}

export function isMembershipRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= GROUP_LIMITS.maxMembershipRevision;
}

export interface GroupDeviceKeyFields {
  readonly userId: string;
  readonly directDeviceKeyId: string;
  readonly deviceId: string;
  readonly keyVersion: number;
  readonly createdAt: string;
  readonly agreementPublicKey: string;
  readonly signingPublicKey: string;
}

/** The statement the enrolled direct P-256 signing key certifies. */
export function groupDeviceStatement(fields: GroupDeviceKeyFields): string {
  return canonicalJson([GROUP_LABELS.deviceKey, 1, fields.userId, fields.directDeviceKeyId, fields.deviceId,
    fields.keyVersion, fields.createdAt, fields.agreementPublicKey, fields.signingPublicKey]);
}

export function groupDeviceKeyIdFor(fields: GroupDeviceKeyFields): string {
  return sha256Base64Url(canonicalJson([GROUP_LABELS.deviceKeyId, 1, fields.userId, fields.directDeviceKeyId,
    fields.deviceId, fields.keyVersion, fields.agreementPublicKey, fields.signingPublicKey]));
}

/** Registration body of `POST /api/keys/group-devices`. The actor is never named by the body. */
export interface GroupDeviceRegistration {
  readonly directDeviceKeyId: string;
  readonly deviceId: string;
  readonly keyVersion: number;
  readonly createdAt: string;
  readonly agreementPublicKey: string;
  readonly signingPublicKey: string;
  readonly certification: string;
}

export interface StoredGroupDevice extends GroupDeviceKeyFields {
  readonly groupDeviceKeyId: string;
  readonly certification: string;
  readonly status: GroupDeviceStatus;
  readonly registeredAt: string;
  /** The direct device's P-256 signing key, joined by DATA so certification can be checked. */
  readonly directSigningPublicKey: string;
}

export interface GroupWrappedKey {
  readonly recipientUserId: string;
  readonly recipientGroupDeviceKeyId: string;
  /** HPKE encapsulated X25519 public key, base64url (32 bytes). */
  readonly enc: string;
  /** HPKE ciphertext of the 32-byte group key, base64url (48 bytes). */
  readonly ciphertext: string;
}

export interface GroupKeyEpoch {
  readonly conversationId: string;
  readonly keyId: string;
  readonly epoch: number;
  readonly previousKeyId: string | null;
  readonly membershipRevision: number;
  readonly deviceSetDigest: string;
  readonly creatorUserId: string;
  readonly creatorGroupDeviceKeyId: string;
  readonly createdAt: string;
  readonly wraps: readonly GroupWrappedKey[];
  readonly signature: string;
}

export interface GroupEpochSummary {
  readonly keyId: string;
  readonly epoch: number;
  readonly membershipRevision: number;
  readonly deviceSetDigest: string;
}

/** One consistent snapshot of a group's security state, read in a single transaction. */
export interface GroupKeyState {
  readonly conversationId: string;
  readonly membershipRevision: number;
  readonly participantIds: readonly string[];
  readonly activeDevices: readonly StoredGroupDevice[];
  readonly currentEpoch: GroupEpochSummary | null;
  readonly epoch: GroupKeyEpoch | null;
}

const DEVICE_KEYS = ['groupDeviceKeyId', 'userId', 'directDeviceKeyId', 'deviceId', 'keyVersion', 'createdAt',
  'agreementPublicKey', 'signingPublicKey', 'certification', 'status', 'registeredAt', 'directSigningPublicKey'] as const;
const WRAP_KEYS = ['recipientUserId', 'recipientGroupDeviceKeyId', 'enc', 'ciphertext'] as const;

export function parseStoredGroupDevice(input: unknown): StoredGroupDevice | null {
  if (!isPlainObject(input) || !hasOnlyKeys(input, DEVICE_KEYS) || !isGroupDeviceKeyId(input.groupDeviceKeyId) ||
    !isIdentifier(input.userId) || !isGroupDeviceKeyId(input.directDeviceKeyId) || !isGroupDeviceId(input.deviceId) ||
    !isGroupKeyVersion(input.keyVersion) || !isCanonicalTimestamp(input.createdAt) || !isX25519PublicKey(input.agreementPublicKey) ||
    !isEd25519PublicKey(input.signingPublicKey) || !isBase64Url(input.certification, GROUP_BYTE_LENGTHS.directSignature) ||
    typeof input.status !== 'string' || !STATUSES.has(input.status) || !isCanonicalTimestamp(input.registeredAt) ||
    typeof input.directSigningPublicKey !== 'string') return null;
  const fields: GroupDeviceKeyFields = {
    userId: input.userId,
    directDeviceKeyId: input.directDeviceKeyId,
    deviceId: input.deviceId,
    keyVersion: input.keyVersion,
    createdAt: input.createdAt,
    agreementPublicKey: input.agreementPublicKey,
    signingPublicKey: input.signingPublicKey,
  };
  if (input.agreementPublicKey === input.signingPublicKey || groupDeviceKeyIdFor(fields) !== input.groupDeviceKeyId) return null;
  return Object.freeze({
    ...fields,
    groupDeviceKeyId: input.groupDeviceKeyId,
    certification: input.certification as string,
    status: input.status as GroupDeviceStatus,
    registeredAt: input.registeredAt,
    directSigningPublicKey: input.directSigningPublicKey,
  });
}

export function parseGroupWrappedKey(input: unknown): GroupWrappedKey | null {
  if (!isPlainObject(input) || !hasOnlyKeys(input, WRAP_KEYS) || !isIdentifier(input.recipientUserId) ||
    !isGroupDeviceKeyId(input.recipientGroupDeviceKeyId) || !isGroupEnc(input.enc) || !isGroupWrappedKey(input.ciphertext)) return null;
  return Object.freeze({
    recipientUserId: input.recipientUserId,
    recipientGroupDeviceKeyId: input.recipientGroupDeviceKeyId,
    enc: input.enc,
    ciphertext: input.ciphertext,
  });
}

export function parseGroupEpoch(input: unknown): GroupKeyEpoch | null {
  // Storage projections may carry `publishedAt`; only the authenticated fields are projected.
  if (!isPlainObject(input) || !isIdentifier(input.conversationId) ||
    !isGroupEpochKeyId(input.keyId) || !isGroupEpochNumber(input.epoch) ||
    !(input.previousKeyId === null || isGroupEpochKeyId(input.previousKeyId)) || !isMembershipRevision(input.membershipRevision) ||
    !isGroupDigest(input.deviceSetDigest) || !isIdentifier(input.creatorUserId) || !isGroupDeviceKeyId(input.creatorGroupDeviceKeyId) ||
    !isCanonicalTimestamp(input.createdAt) || !isGroupSignature(input.signature) || !Array.isArray(input.wraps) ||
    input.wraps.length === 0 || input.wraps.length > GROUP_LIMITS.maxWraps) return null;
  if ((input.epoch === 1) !== (input.previousKeyId === null)) return null;
  const wraps: GroupWrappedKey[] = [];
  for (const entry of input.wraps as unknown[]) {
    const wrap = parseGroupWrappedKey(entry);
    if (!wrap) return null;
    wraps.push(wrap);
  }
  return Object.freeze({
    conversationId: input.conversationId,
    keyId: input.keyId,
    epoch: input.epoch,
    previousKeyId: input.previousKeyId as string | null,
    membershipRevision: input.membershipRevision,
    deviceSetDigest: input.deviceSetDigest,
    creatorUserId: input.creatorUserId,
    creatorGroupDeviceKeyId: input.creatorGroupDeviceKeyId,
    createdAt: input.createdAt,
    wraps: Object.freeze(wraps),
    signature: input.signature,
  });
}

export interface GroupRecipientDevice {
  readonly userId: string;
  readonly groupDeviceKeyId: string;
}

/** Code-unit order by user, then group device key: the required order of wraps. */
export function compareGroupRecipients(left: GroupRecipientDevice, right: GroupRecipientDevice): number {
  if (left.userId !== right.userId) return left.userId < right.userId ? -1 : 1;
  if (left.groupDeviceKeyId !== right.groupDeviceKeyId) return left.groupDeviceKeyId < right.groupDeviceKeyId ? -1 : 1;
  return 0;
}

/**
 * Commit to the exact active recipient set AND the membership revision it belongs to. A device
 * change (enrolment, supersession, revocation) or a membership change alters this digest, so an
 * epoch and a message can never silently commit under an obsolete security state.
 */
export function groupDeviceSetDigest(conversationId: string, membershipRevision: number, devices: readonly GroupRecipientDevice[]): string {
  const sorted = [...devices].sort(compareGroupRecipients);
  return sha256Base64Url(canonicalJson([GROUP_LABELS.recipientSet, 1, conversationId, membershipRevision,
    sorted.map((device) => [device.userId, device.groupDeviceKeyId])]));
}

export interface GroupEpochFields {
  readonly conversationId: string;
  readonly keyId: string;
  readonly epoch: number;
  readonly previousKeyId: string | null;
  readonly membershipRevision: number;
  readonly deviceSetDigest: string;
  readonly creatorUserId: string;
  readonly creatorGroupDeviceKeyId: string;
  readonly createdAt: string;
  readonly wraps: readonly GroupWrappedKey[];
}

export function groupEpochStatement(fields: GroupEpochFields): string {
  return canonicalJson([GROUP_LABELS.epoch, 1, fields.conversationId, fields.keyId, fields.epoch, fields.previousKeyId,
    fields.membershipRevision, fields.deviceSetDigest, fields.creatorUserId, fields.creatorGroupDeviceKeyId, fields.createdAt,
    fields.wraps.map((wrap) => [wrap.recipientUserId, wrap.recipientGroupDeviceKeyId, wrap.enc, wrap.ciphertext])]);
}

export interface GroupWrapInfoFields {
  readonly conversationId: string;
  readonly keyId: string;
  readonly epoch: number;
  readonly membershipRevision: number;
  readonly deviceSetDigest: string;
  readonly creatorUserId: string;
  readonly creatorGroupDeviceKeyId: string;
}

/** HPKE `info` for one group-key wrap. The HPKE `aad` is empty. */
export function groupWrapInfo(fields: GroupWrapInfoFields, recipient: GroupRecipientDevice): string {
  return canonicalJson([GROUP_LABELS.epochWrap, 1, fields.conversationId, fields.keyId, fields.epoch,
    fields.membershipRevision, fields.deviceSetDigest, fields.creatorUserId, fields.creatorGroupDeviceKeyId,
    recipient.userId, recipient.groupDeviceKeyId]);
}

export function certificationStatement(fields: GroupDeviceKeyFields): string {
  return groupDeviceStatement(fields);
}

/** Verifies the direct P-256 device's certification of a group device key. */
export function verifyGroupDeviceCertification(device: StoredGroupDevice): boolean {
  if (device.status !== 'active' || !isDeviceCertificationBound(device)) return false;
  return verifyStatementSignature(device.directSigningPublicKey, groupDeviceStatement(device), device.certification);
}

function isDeviceCertificationBound(device: StoredGroupDevice): boolean {
  return device.groupDeviceKeyId === groupDeviceKeyIdFor(device) && device.agreementPublicKey !== device.signingPublicKey;
}

export function groupStateDigest(conversationId: string, membershipRevision: number, devices: readonly StoredGroupDevice[]): string {
  return groupDeviceSetDigest(conversationId, membershipRevision,
    devices.map((device) => ({ userId: device.userId, groupDeviceKeyId: device.groupDeviceKeyId })));
}

const SUMMARY_KEYS = ['keyId', 'epoch', 'membershipRevision', 'deviceSetDigest'] as const;
const STATE_KEYS = ['conversationId', 'membershipRevision', 'participantIds', 'activeDevices', 'currentEpoch', 'epoch'] as const;

function parseGroupEpochSummary(input: unknown): GroupEpochSummary | null {
  if (!isPlainObject(input) || !hasOnlyKeys(input, SUMMARY_KEYS) || !isGroupEpochKeyId(input.keyId) ||
    !isGroupEpochNumber(input.epoch) || !isMembershipRevision(input.membershipRevision) || !isGroupDigest(input.deviceSetDigest)) return null;
  return Object.freeze({
    keyId: input.keyId,
    epoch: input.epoch,
    membershipRevision: input.membershipRevision,
    deviceSetDigest: input.deviceSetDigest,
  });
}

/** Validates a directory snapshot for the requested conversation and `keyId`. */
export function parseGroupKeyState(input: unknown, expected: { readonly conversationId: string; readonly keyId: string }): GroupKeyState | null {
  if (!isPlainObject(input) || !hasOnlyKeys(input, STATE_KEYS) || input.conversationId !== expected.conversationId ||
    !isMembershipRevision(input.membershipRevision) || !Array.isArray(input.participantIds) ||
    input.participantIds.length > GROUP_LIMITS.maxParticipantRead || !Array.isArray(input.activeDevices) ||
    input.activeDevices.length > GROUP_LIMITS.maxDevicesRead) return null;
  const participants = new Set<string>();
  for (const id of input.participantIds as unknown[]) {
    if (!isIdentifier(id) || participants.has(id)) return null;
    participants.add(id);
  }
  const devices: StoredGroupDevice[] = [];
  const seen = new Set<string>();
  for (const entry of input.activeDevices as unknown[]) {
    const device = parseStoredGroupDevice(entry);
    if (!device || device.status !== 'active' || !participants.has(device.userId) || seen.has(device.groupDeviceKeyId)) return null;
    seen.add(device.groupDeviceKeyId);
    devices.push(device);
  }
  let currentEpoch: GroupEpochSummary | null = null;
  if (input.currentEpoch !== null) {
    currentEpoch = parseGroupEpochSummary(input.currentEpoch);
    if (!currentEpoch) return null;
  }
  let epoch: GroupKeyEpoch | null = null;
  if (input.epoch !== null) {
    epoch = parseGroupEpoch(input.epoch);
    if (!epoch || epoch.conversationId !== expected.conversationId || epoch.keyId !== expected.keyId || !currentEpoch ||
      currentEpoch.epoch < epoch.epoch || ((currentEpoch.keyId === epoch.keyId) !== (currentEpoch.epoch === epoch.epoch))) return null;
  }
  return Object.freeze({
    conversationId: expected.conversationId,
    membershipRevision: input.membershipRevision,
    participantIds: Object.freeze([...participants]),
    activeDevices: Object.freeze(devices),
    currentEpoch,
    epoch,
  });
}

export function sha256HexGroup(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}
