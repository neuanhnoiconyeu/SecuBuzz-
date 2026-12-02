import { Aes256Gcm, CipherSuite, DhkemX25519HkdfSha256, HkdfSha256 } from '@hpke/core';
import { E2eeError, type DeviceIdentity } from '@/security/e2ee/model';
import { base64, base64url, decode, digest, encode, sign, verifySignature } from '@/security/e2ee/protocol';
import { groupRealtimeProofStatement } from '../../../shared/groupRealtimeProof';
import { groupEditStatement, type GroupEditProof } from '../../../shared/groupMessageEdits';
import { editDigest } from '@/security/e2ee/edits';

// OD-19 group suite: X25519 agreement, Ed25519 signatures, RFC 9180 mode_base
// DHKEM(X25519, HKDF-SHA256) / HKDF-SHA256 / AES-256-GCM.
const suite = new CipherSuite({ kem: new DhkemX25519HkdfSha256(), kdf: new HkdfSha256(), aead: new Aes256Gcm() });

export interface GroupWrappedKey {
  recipientUserId: string;
  recipientGroupDeviceKeyId: string;
  enc: string;
  ciphertext: string;
}

export interface GroupKeyEpoch {
  conversationId: string;
  keyId: string;
  epoch: number;
  previousKeyId: string | null;
  membershipRevision: number;
  deviceSetDigest: string;
  creatorUserId: string;
  creatorGroupDeviceKeyId: string;
  createdAt: string;
  wraps: GroupWrappedKey[];
  signature: string;
}

export interface GroupEpochSummary { keyId: string; epoch: number; membershipRevision: number; deviceSetDigest: string }

export interface GroupDeviceRecord {
  groupDeviceKeyId: string; userId: string; directDeviceKeyId: string; deviceId: string; keyVersion: number;
  createdAt: string; agreementPublicKey: string; signingPublicKey: string; certification: string;
  status: 'active' | 'superseded' | 'revoked'; registeredAt: string; directSigningPublicKey: string;
}

export interface GroupKeyState {
  conversationId: string; membershipRevision: number; participantIds: string[]; devices: GroupDeviceRecord[];
  currentEpoch: GroupEpochSummary | null; epoch: GroupKeyEpoch | null;
}

export interface GroupDeviceIdentity {
  schema: 1; userId: string; directDeviceKeyId: string; deviceId: string; keyVersion: number; createdAt: string;
  groupDeviceKeyId: string;
  x25519: CryptoKeyPair; ed25519: CryptoKeyPair; agreementPublicKey: string; signingPublicKey: string; certification: string;
}

export interface GroupRegistration {
  directDeviceKeyId: string; deviceId: string; keyVersion: number; createdAt: string;
  agreementPublicKey: string; signingPublicKey: string; certification: string;
}

export interface GroupEncryptionV3 {
  version: 3; algorithm: 'AES-256-GCM'; encoding: 'base64'; keyId: string; membershipRevision: number;
  deviceSetDigest: string; senderGroupDeviceKeyId: string; iv: string; ciphertext: string; signature: string;
}
export interface GroupMessageEnvelope {
  id: string; conversationId: string; senderId: string; senderName: string; timestamp: string; type: 'text'; encryption: GroupEncryptionV3;
}
export interface GroupKeyMaterial { key: CryptoKey; nonceKey: CryptoKey; epoch: GroupKeyEpoch }

const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new E2eeError('invalid_proof');
  return value as Record<string, unknown>;
};
const exact = (value: unknown, keys: string[]): Record<string, unknown> => {
  const record = object(value);
  if (Reflect.ownKeys(record).length !== keys.length || keys.some(key => !Object.prototype.hasOwnProperty.call(record, key))) throw new E2eeError('invalid_proof');
  return record;
};
const identifier = (value: unknown): string => {
  if (typeof value !== 'string' || !value.length || value.length > 256 || /[\s\u0000-\u001f\u007f-\u009f\p{Cs}]/u.test(value)) throw new E2eeError('invalid_proof');
  return value;
};
const timestamp = (value: unknown): string => {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) throw new E2eeError('invalid_proof');
  return value;
};
const positive = (value: unknown, max = 1_000_000_000): number => {
  if (!Number.isSafeInteger(value) || (value as number) < 1 || (value as number) > max) throw new E2eeError('invalid_proof');
  return value as number;
};
const b64 = (value: unknown, bytes: number): string => { decode(value, bytes); return value as string; };
const b64Std = (value: unknown, minimum: number): string => {
  if (typeof value !== 'string' || !value.length || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new E2eeError('invalid_proof');
  const raw = decode(value, undefined, false); if (raw.length < minimum) throw new E2eeError('invalid_proof'); return value;
};

const canonical = (items: unknown[]): string => JSON.stringify(items);
export const recipientOrder = (a: { userId: string; groupDeviceKeyId: string }, b: { userId: string; groupDeviceKeyId: string }): number =>
  a.userId !== b.userId ? (a.userId < b.userId ? -1 : 1) : a.groupDeviceKeyId < b.groupDeviceKeyId ? -1 : a.groupDeviceKeyId > b.groupDeviceKeyId ? 1 : 0;

export const groupDeviceStatement = (device: Pick<GroupDeviceIdentity, 'userId' | 'directDeviceKeyId' | 'deviceId' | 'keyVersion' | 'createdAt' | 'agreementPublicKey' | 'signingPublicKey'>): string =>
  canonical(['secubuzz-group-device-key', 1, device.userId, device.directDeviceKeyId, device.deviceId, device.keyVersion,
    device.createdAt, device.agreementPublicKey, device.signingPublicKey]);
export const groupDeviceKeyIdFor = async (device: Pick<GroupDeviceIdentity, 'userId' | 'directDeviceKeyId' | 'deviceId' | 'keyVersion' | 'agreementPublicKey' | 'signingPublicKey'>): Promise<string> =>
  digest(canonical(['secubuzz-group-device-key-id', 1, device.userId, device.directDeviceKeyId, device.deviceId,
    device.keyVersion, device.agreementPublicKey, device.signingPublicKey]));
export const groupDeviceSetDigest = async (conversationId: string, membershipRevision: number, devices: { userId: string; groupDeviceKeyId: string }[]): Promise<string> =>
  digest(canonical(['secubuzz-group-recipient-set', 1, conversationId, membershipRevision,
    [...devices].sort(recipientOrder).map(device => [device.userId, device.groupDeviceKeyId])]));
type GroupEpochCore = Omit<GroupKeyEpoch, 'signature' | 'wraps'>;
export const groupEpochStatement = (epoch: GroupEpochCore & { wraps: GroupWrappedKey[] }): string =>
  canonical(['secubuzz-group-key', 1, epoch.conversationId, epoch.keyId, epoch.epoch, epoch.previousKeyId, epoch.membershipRevision,
    epoch.deviceSetDigest, epoch.creatorUserId, epoch.creatorGroupDeviceKeyId, epoch.createdAt,
    epoch.wraps.map(wrap => [wrap.recipientUserId, wrap.recipientGroupDeviceKeyId, wrap.enc, wrap.ciphertext])]);
export const groupWrapInfo = (epoch: GroupEpochCore, recipient: { userId: string; groupDeviceKeyId: string }): Uint8Array<ArrayBuffer> =>
  encode(canonical(['secubuzz-group-key-wrap', 1, epoch.conversationId, epoch.keyId, epoch.epoch, epoch.membershipRevision,
    epoch.deviceSetDigest, epoch.creatorUserId, epoch.creatorGroupDeviceKeyId, recipient.userId, recipient.groupDeviceKeyId]));
export const groupMessageAad = (envelope: GroupMessageEnvelope): Uint8Array<ArrayBuffer> =>
  encode(canonical(['secubuzz-group-message-aad', 3, envelope.conversationId, envelope.encryption.keyId,
    envelope.encryption.membershipRevision, envelope.encryption.deviceSetDigest, envelope.id, envelope.senderId,
    envelope.encryption.senderGroupDeviceKeyId, envelope.senderName, envelope.timestamp, 'text']));
export const groupMessageStatement = (envelope: GroupMessageEnvelope): string =>
  canonical(['secubuzz-group-message', 3, envelope.conversationId, envelope.encryption.keyId,
    envelope.encryption.membershipRevision, envelope.encryption.deviceSetDigest, envelope.senderId,
    envelope.encryption.senderGroupDeviceKeyId, envelope.id, envelope.senderName, envelope.timestamp, envelope.type,
    envelope.encryption.iv, envelope.encryption.ciphertext]);

async function importX25519PublicKey(value: unknown): Promise<CryptoKey> {
  const raw = decode(value, 32);
  try { return await crypto.subtle.importKey('raw', raw, { name: 'X25519' }, true, []); }
  catch { throw new E2eeError('invalid_proof'); }
}
async function edSign(key: CryptoKey, statement: string): Promise<string> {
  try { return base64url(new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, key, encode(statement)))); }
  catch { throw new E2eeError('invalid_proof'); }
}
/** Device-possession proof for the authenticated group realtime handshake (see shared/groupRealtimeProof). */
export async function signGroupRealtimeProof(
  identity: Pick<GroupDeviceIdentity, 'groupDeviceKeyId' | 'ed25519'>,
  csrfToken: string,
): Promise<{ groupDeviceKeyId: string; signature: string }> {
  return {
    groupDeviceKeyId: identity.groupDeviceKeyId,
    signature: await edSign(identity.ed25519.privateKey, groupRealtimeProofStatement(identity.groupDeviceKeyId, csrfToken)),
  };
}
async function edVerify(publicKey: string, statement: string, signature: string): Promise<void> {
  decode(signature, 64);
  try {
    const key = await crypto.subtle.importKey('raw', decode(publicKey, 32), { name: 'Ed25519' }, true, ['verify']);
    if (!await crypto.subtle.verify({ name: 'Ed25519' }, key, decode(signature, 64), encode(statement))) throw new Error();
  } catch { throw new E2eeError('invalid_proof'); }
}

export async function generateGroupDevice(userId: string, direct: DeviceIdentity): Promise<GroupDeviceIdentity> {
  const x25519 = await crypto.subtle.generateKey({ name: 'X25519' }, false, ['deriveBits']) as CryptoKeyPair;
  const ed25519 = await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']) as CryptoKeyPair;
  const agreementPublicKey = base64url(new Uint8Array(await crypto.subtle.exportKey('raw', x25519.publicKey)));
  const signingPublicKey = base64url(new Uint8Array(await crypto.subtle.exportKey('raw', ed25519.publicKey)));
  const fields = { userId, directDeviceKeyId: direct.deviceKeyId, deviceId: direct.deviceId, keyVersion: 1,
    createdAt: new Date().toISOString(), agreementPublicKey, signingPublicKey };
  const certification = await sign(direct.signing.privateKey, groupDeviceStatement(fields));
  return { schema: 1, ...fields, groupDeviceKeyId: await groupDeviceKeyIdFor(fields), x25519, ed25519, certification };
}

export async function validateGroupDevice(device: GroupDeviceIdentity, userId: string, direct: DeviceIdentity): Promise<void> {
  try {
    if (!device || device.schema !== 1 || device.userId !== userId || device.directDeviceKeyId !== direct.deviceKeyId ||
      device.deviceId !== direct.deviceId || device.keyVersion !== 1) throw new Error();
    b64(device.agreementPublicKey, 32); b64(device.signingPublicKey, 32);
    if (device.x25519.privateKey.extractable || device.ed25519.privateKey.extractable) throw new Error();
    if (device.x25519.privateKey.algorithm.name !== 'X25519' || device.ed25519.privateKey.algorithm.name !== 'Ed25519') throw new Error();
    if (base64url(new Uint8Array(await crypto.subtle.exportKey('raw', device.x25519.publicKey))) !== device.agreementPublicKey ||
      base64url(new Uint8Array(await crypto.subtle.exportKey('raw', device.ed25519.publicKey))) !== device.signingPublicKey) throw new Error();
    if (await groupDeviceKeyIdFor(device) !== device.groupDeviceKeyId) throw new Error();
    await verifySignature(direct.signingPublicKey, groupDeviceStatement(device), device.certification);
  } catch { throw new E2eeError('storage_corrupt'); }
}

export function registrationOf(device: GroupDeviceIdentity): GroupRegistration {
  return { directDeviceKeyId: device.directDeviceKeyId, deviceId: device.deviceId, keyVersion: device.keyVersion,
    createdAt: device.createdAt, agreementPublicKey: device.agreementPublicKey, signingPublicKey: device.signingPublicKey,
    certification: device.certification };
}

export function parseGroupDeviceRecord(input: unknown): GroupDeviceRecord {
  const d = exact(input, ['groupDeviceKeyId', 'userId', 'directDeviceKeyId', 'deviceId', 'keyVersion', 'createdAt',
    'agreementPublicKey', 'signingPublicKey', 'certification', 'status', 'registeredAt', 'directSigningPublicKey']);
  identifier(d.userId); b64(d.groupDeviceKeyId, 32); b64(d.directDeviceKeyId, 32); b64(d.deviceId, 16);
  b64(d.agreementPublicKey, 32); b64(d.signingPublicKey, 32); b64(d.certification, 64); b64(d.directSigningPublicKey, 65);
  timestamp(d.createdAt); timestamp(d.registeredAt); positive(d.keyVersion, 1_000_000);
  if (!['active', 'superseded', 'revoked'].includes(d.status as string)) throw new E2eeError('invalid_proof');
  return d as unknown as GroupDeviceRecord;
}

export function parseGroupEpoch(input: unknown, conversationId: string): GroupKeyEpoch {
  const e = exact(input, ['conversationId', 'keyId', 'epoch', 'previousKeyId', 'membershipRevision', 'deviceSetDigest',
    'creatorUserId', 'creatorGroupDeviceKeyId', 'createdAt', 'wraps', 'signature']);
  if (e.conversationId !== conversationId) throw new E2eeError('invalid_proof');
  identifier(e.creatorUserId); b64(e.keyId, 16); b64(e.creatorGroupDeviceKeyId, 32); b64(e.deviceSetDigest, 32);
  b64(e.signature, 64); timestamp(e.createdAt); positive(e.epoch); positive(e.membershipRevision);
  if ((e.epoch === 1) !== (e.previousKeyId === null)) throw new E2eeError('invalid_proof');
  if (e.previousKeyId !== null) b64(e.previousKeyId, 16);
  if (!Array.isArray(e.wraps) || !e.wraps.length || e.wraps.length > 512) throw new E2eeError('invalid_proof');
  const wraps = e.wraps.map(wrap => {
    const w = exact(wrap, ['recipientUserId', 'recipientGroupDeviceKeyId', 'enc', 'ciphertext']);
    identifier(w.recipientUserId); b64(w.recipientGroupDeviceKeyId, 32); b64(w.enc, 32); b64(w.ciphertext, 48);
    return w as unknown as GroupWrappedKey;
  });
  for (let i = 1; i < wraps.length; i += 1) {
    if (recipientOrder({ userId: wraps[i - 1]!.recipientUserId, groupDeviceKeyId: wraps[i - 1]!.recipientGroupDeviceKeyId },
      { userId: wraps[i]!.recipientUserId, groupDeviceKeyId: wraps[i]!.recipientGroupDeviceKeyId }) >= 0) throw new E2eeError('invalid_proof');
  }
  return { ...e, wraps } as unknown as GroupKeyEpoch;
}

export function parseGroupEnvelope(input: unknown): GroupMessageEnvelope {
  const e = exact(input, ['id', 'conversationId', 'senderId', 'senderName', 'timestamp', 'type', 'encryption']);
  identifier(e.id); identifier(e.conversationId); identifier(e.senderId); timestamp(e.timestamp);
  if (typeof e.senderName !== 'string' || !e.senderName.trim() || e.senderName.length > 160 || /[\u0000-\u001f\u007f-\u009f\p{Cs}]/u.test(e.senderName) || e.type !== 'text') throw new E2eeError('invalid_message');
  const x = exact(e.encryption, ['version', 'algorithm', 'encoding', 'keyId', 'membershipRevision', 'deviceSetDigest', 'senderGroupDeviceKeyId', 'iv', 'ciphertext', 'signature']);
  if (x.version !== 3 || x.algorithm !== 'AES-256-GCM' || x.encoding !== 'base64') throw new E2eeError('invalid_message');
  b64(x.keyId, 16); positive(x.membershipRevision); b64(x.deviceSetDigest, 32); b64(x.senderGroupDeviceKeyId, 32); b64(x.signature, 64);
  b64Std(x.iv, 12); if (decode(x.iv, 12, false).length !== 12) throw new E2eeError('invalid_message');
  b64Std(x.ciphertext, 17);
  return { ...e, encryption: { ...x } } as unknown as GroupMessageEnvelope;
}

async function verifyDevice(device: GroupDeviceRecord): Promise<void> {
  if (await groupDeviceKeyIdFor(device) !== device.groupDeviceKeyId) throw new E2eeError('invalid_proof');
  await verifySignature(device.directSigningPublicKey, groupDeviceStatement(device), device.certification);
}

export async function parseGroupKeyState(input: unknown, conversationId: string, actorId: string): Promise<GroupKeyState> {
  const state = exact(input, ['conversationId', 'membershipRevision', 'participantIds', 'devices', 'currentEpoch', 'epoch']);
  if (state.conversationId !== conversationId) throw new E2eeError('invalid_proof');
  if (!Array.isArray(state.participantIds) || state.participantIds.length === 0 || state.participantIds.length > 64 ||
    !(state.participantIds as unknown[]).every(value => typeof value === 'string') || !(state.participantIds as string[]).includes(actorId)) throw new E2eeError('invalid_proof');
  const participantIds = [...(state.participantIds as string[])];
  positive(state.membershipRevision);
  if (!Array.isArray(state.devices) || state.devices.length > 640) throw new E2eeError('invalid_proof');
  const devices = state.devices.map(parseGroupDeviceRecord);
  if (devices.some(device => device.status !== 'active' || !participantIds.includes(device.userId))) throw new E2eeError('invalid_proof');
  if (new Set(devices.map(device => device.groupDeviceKeyId)).size !== devices.length) throw new E2eeError('invalid_proof');
  await Promise.all(devices.map(verifyDevice));
  let currentEpoch: GroupEpochSummary | null = null;
  if (state.currentEpoch !== null) {
    const summary = exact(state.currentEpoch, ['keyId', 'epoch', 'membershipRevision', 'deviceSetDigest']);
    b64(summary.keyId, 16); positive(summary.epoch); positive(summary.membershipRevision); b64(summary.deviceSetDigest, 32);
    currentEpoch = summary as unknown as GroupEpochSummary;
  }
  let epoch: GroupKeyEpoch | null = null;
  if (state.epoch !== null) {
    epoch = parseGroupEpoch(state.epoch, conversationId);
    if (!currentEpoch || epoch.keyId !== currentEpoch.keyId || epoch.epoch !== currentEpoch.epoch ||
      epoch.membershipRevision !== currentEpoch.membershipRevision || epoch.deviceSetDigest !== currentEpoch.deviceSetDigest) throw new E2eeError('invalid_proof');
  }
  return { conversationId, membershipRevision: state.membershipRevision as number, participantIds,
    devices, currentEpoch, epoch };
}

export async function verifyEpoch(epoch: GroupKeyEpoch, devices: GroupDeviceRecord[], participantIds: string[]): Promise<GroupDeviceRecord> {
  const creator = devices.find(device => device.groupDeviceKeyId === epoch.creatorGroupDeviceKeyId);
  if (!creator || creator.userId !== epoch.creatorUserId || !participantIds.includes(creator.userId)) throw new E2eeError('invalid_proof');
  await verifyDevice(creator);
  await edVerify(creator.signingPublicKey, groupEpochStatement(epoch), epoch.signature);
  const expected = devices.filter(device => device.status === 'active')
    .map(device => ({ userId: device.userId, groupDeviceKeyId: device.groupDeviceKeyId })).sort(recipientOrder);
  if (expected.length !== epoch.wraps.length || expected.some((device, index) => epoch.wraps[index]!.recipientUserId !== device.userId ||
    epoch.wraps[index]!.recipientGroupDeviceKeyId !== device.groupDeviceKeyId)) throw new E2eeError('invalid_proof');
  if (await groupDeviceSetDigest(epoch.conversationId, epoch.membershipRevision, expected) !== epoch.deviceSetDigest) throw new E2eeError('invalid_proof');
  return creator;
}

async function material(raw: Uint8Array<ArrayBuffer>): Promise<GroupKeyMaterial['key']> {
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function nonceKey(raw: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

export async function createGroupEpoch(state: GroupKeyState, identity: GroupDeviceIdentity): Promise<{ body: Omit<GroupKeyEpoch, 'conversationId' | 'creatorUserId'>; material: GroupKeyMaterial }> {
  if (state.participantIds.some(userId => !state.devices.some(device => device.userId === userId))) throw new E2eeError('recipient_missing');
  const raw = crypto.getRandomValues(new Uint8Array(32));
  try {
    const keyId = base64url(crypto.getRandomValues(new Uint8Array(16)));
    const epoch = (state.currentEpoch?.epoch ?? 0) + 1;
    const previousKeyId = state.currentEpoch?.keyId ?? null;
    const createdAt = new Date().toISOString();
    const devices = [...state.devices].filter(device => device.status === 'active').sort(recipientOrder);
    const deviceSetDigest = await groupDeviceSetDigest(state.conversationId, state.membershipRevision, devices);
    if (!devices.some(device => device.groupDeviceKeyId === identity.groupDeviceKeyId)) throw new E2eeError('device_revoked');
    const fields = { conversationId: state.conversationId, keyId, epoch, previousKeyId, membershipRevision: state.membershipRevision,
      deviceSetDigest, creatorUserId: identity.userId, creatorGroupDeviceKeyId: identity.groupDeviceKeyId, createdAt };
    const wraps: GroupWrappedKey[] = [];
    for (const device of devices) {
      const target = { userId: device.userId, groupDeviceKeyId: device.groupDeviceKeyId };
      const sealed = await suite.seal({ recipientPublicKey: await importX25519PublicKey(device.agreementPublicKey), info: groupWrapInfo(fields, target) }, raw);
      wraps.push({ recipientUserId: target.userId, recipientGroupDeviceKeyId: target.groupDeviceKeyId,
        enc: base64url(new Uint8Array(sealed.enc)), ciphertext: base64url(new Uint8Array(sealed.ct)) });
    }
    const signature = await edSign(identity.ed25519.privateKey, groupEpochStatement({ ...fields, wraps }));
    return {
      body: { keyId, epoch, previousKeyId, membershipRevision: state.membershipRevision, deviceSetDigest,
        creatorGroupDeviceKeyId: identity.groupDeviceKeyId, createdAt, wraps, signature },
      material: { key: await material(raw), nonceKey: await nonceKey(raw), epoch: { ...fields, wraps, signature } }
    };
  } finally { raw.fill(0); }
}

export async function openGroupEpoch(epoch: GroupKeyEpoch, identity: GroupDeviceIdentity, devices: GroupDeviceRecord[], participantIds: string[]): Promise<GroupKeyMaterial> {
  await verifyEpoch(epoch, devices, participantIds);
  const own = epoch.wraps.find(wrap => wrap.recipientUserId === identity.userId && wrap.recipientGroupDeviceKeyId === identity.groupDeviceKeyId);
  if (!own) throw new E2eeError('missing_key');
  let raw: Uint8Array<ArrayBuffer> | undefined;
  try {
    raw = new Uint8Array(await suite.open({ recipientKey: identity.x25519, enc: decode(own.enc, 32), info: groupWrapInfo(epoch, { userId: identity.userId, groupDeviceKeyId: identity.groupDeviceKeyId }) }, decode(own.ciphertext, 48)));
    if (raw.length !== 32) throw new Error();
    return { key: await material(raw), nonceKey: await nonceKey(raw), epoch };
  } catch (error) {
    if (error instanceof E2eeError) throw error;
    throw new E2eeError('invalid_proof');
  } finally { raw?.fill(0); }
}

async function messageNonce(materialKey: CryptoKey, conversationId: string, keyId: string, senderId: string,
  senderGroupDeviceKeyId: string, messageId: string): Promise<Uint8Array<ArrayBuffer>> {
  // Binding the epoch, account and physical group device means two devices of the same account
  // that choose the same message id still derive different nonces. The durable reservation below
  // then stops the same device/tab combination from encrypting different plaintext twice.
  const tag = new Uint8Array(await crypto.subtle.sign('HMAC', materialKey,
    encode(canonical(['secubuzz-group-nonce', 1, conversationId, keyId, senderId, senderGroupDeviceKeyId, messageId]))));
  return tag.slice(0, 12);
}

/** Historical epoch: verify the creator's signature and open our own wrap without requiring the
 *  current device set (removed members and revoked devices are intentionally not re-added). */
export async function openGroupEpochForRecipient(epoch: GroupKeyEpoch, identity: GroupDeviceIdentity, creator: GroupDeviceRecord): Promise<GroupKeyMaterial> {
  if (creator.groupDeviceKeyId !== epoch.creatorGroupDeviceKeyId || creator.userId !== epoch.creatorUserId) throw new E2eeError('invalid_proof');
  await verifyDevice(creator);
  await edVerify(creator.signingPublicKey, groupEpochStatement(epoch), epoch.signature);
  const own = epoch.wraps.find(wrap => wrap.recipientUserId === identity.userId && wrap.recipientGroupDeviceKeyId === identity.groupDeviceKeyId);
  if (!own) throw new E2eeError('missing_key');
  let raw: Uint8Array<ArrayBuffer> | undefined;
  try {
    raw = new Uint8Array(await suite.open({ recipientKey: identity.x25519, enc: decode(own.enc, 32),
      info: groupWrapInfo(epoch, { userId: identity.userId, groupDeviceKeyId: identity.groupDeviceKeyId }) }, decode(own.ciphertext, 48)));
    if (raw.length !== 32) throw new Error();
    return { key: await material(raw), nonceKey: await nonceKey(raw), epoch };
  } catch (error) {
    if (error instanceof E2eeError) throw error;
    throw new E2eeError('invalid_proof');
  } finally { raw?.fill(0); }
}

export async function encryptGroupMessage(material: GroupKeyMaterial, identity: GroupDeviceIdentity, conversationId: string,
  senderName: string, text: string, messageId = crypto.randomUUID(),
  reserve?: (iv: string) => Promise<boolean>): Promise<GroupMessageEnvelope> {
  if (!text.length || encode(text).length > 49_136) throw new E2eeError('invalid_message');
  const { epoch } = material;
  if (epoch.membershipRevision < 1 || !epoch.deviceSetDigest) throw new E2eeError('stale_epoch');
  const iv = await messageNonce(material.nonceKey, conversationId, epoch.keyId, identity.userId, identity.groupDeviceKeyId, messageId);
  if (reserve && !await reserve(base64(iv))) throw new E2eeError('nonce_failed');
  const envelope: GroupMessageEnvelope = {
    id: messageId, conversationId, senderId: identity.userId, senderName, timestamp: new Date().toISOString(), type: 'text',
    encryption: { version: 3, algorithm: 'AES-256-GCM', encoding: 'base64', keyId: epoch.keyId,
      membershipRevision: epoch.membershipRevision, deviceSetDigest: epoch.deviceSetDigest,
      senderGroupDeviceKeyId: identity.groupDeviceKeyId, iv: base64(iv), ciphertext: '', signature: '' }
  };
  envelope.encryption.ciphertext = base64(new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: groupMessageAad(envelope), tagLength: 128 }, material.key, encode(text))));
  envelope.encryption.signature = await edSign(identity.ed25519.privateKey, groupMessageStatement(envelope));
  return parseGroupEnvelope(envelope);
}

export async function decryptGroupMessage(material: GroupKeyMaterial, input: unknown, senderDevice: GroupDeviceRecord, participantIds: string[]): Promise<string> {
  const envelope = parseGroupEnvelope(input);
  const { epoch } = material;
  if (envelope.conversationId !== epoch.conversationId || envelope.encryption.keyId !== epoch.keyId ||
    envelope.encryption.membershipRevision !== epoch.membershipRevision || envelope.encryption.deviceSetDigest !== epoch.deviceSetDigest) {
    throw new E2eeError('invalid_proof');
  }
  if (!participantIds.includes(envelope.senderId) || senderDevice.userId !== envelope.senderId ||
    senderDevice.groupDeviceKeyId !== envelope.encryption.senderGroupDeviceKeyId) throw new E2eeError('invalid_proof');
  await verifyDevice(senderDevice);
  await edVerify(senderDevice.signingPublicKey, groupMessageStatement(envelope), envelope.encryption.signature);
  try {
    const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(envelope.encryption.iv, 12, false),
      additionalData: groupMessageAad(envelope), tagLength: 128 }, material.key, decode(envelope.encryption.ciphertext, undefined, false));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch { throw new E2eeError('decryption_failed'); }
}

export function groupEnvelopeFingerprintSafe(envelope: GroupMessageEnvelope): string {
  return groupMessageStatement(envelope);
}

export function groupEnvelopeHash(envelope: GroupMessageEnvelope): Promise<string> {
  const e = envelope.encryption;
  return editDigest(canonical([envelope.id, envelope.conversationId, envelope.senderId, envelope.senderName,
    envelope.timestamp, envelope.type, e.version, e.algorithm, e.encoding, e.keyId, e.membershipRevision,
    e.deviceSetDigest, e.senderGroupDeviceKeyId, e.iv, e.ciphertext, e.signature]));
}

type EditTarget = { conversationId: string; id: string; storageId: string; senderId: string };
const editStatement = (target: EditTarget, proof: Omit<GroupEditProof, 'signature'>) =>
  groupEditStatement(target.conversationId, target.id, target.storageId, target.senderId, proof);

export async function signGroupEditProof(identity: GroupDeviceIdentity, target: EditTarget, proof: Omit<GroupEditProof, 'signature'>) {
  return { ...proof, signature: await edSign(identity.ed25519.privateKey, editStatement(target, proof)) };
}

export async function verifyGroupEditProof(device: GroupDeviceRecord, target: EditTarget, proof: GroupEditProof) {
  if (device.groupDeviceKeyId !== proof.signerId || device.userId !== target.senderId) throw new E2eeError('invalid_proof');
  await verifyDevice(device);
  await edVerify(device.signingPublicKey, editStatement(target, proof), proof.signature);
}
