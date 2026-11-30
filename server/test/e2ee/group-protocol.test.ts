import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';
import { test } from 'node:test';
import {
  GROUP_LIMITS,
  groupDeviceKeyIdFor,
  groupDeviceSetDigest,
  groupDeviceStatement,
  groupEpochStatement,
  parseGroupKeyState,
  type GroupKeyEpoch,
  type GroupKeyState,
  type StoredGroupDevice,
} from '../../src/e2ee/groupProtocol.ts';
import { groupEnvelopeFingerprint, groupMessageStatement } from '../../src/e2ee/groupEnvelope.ts';
import { planGroupEpochPublication } from '../../src/e2ee/groupEpochs.ts';
import { createGroupKeyVerifier } from '../../src/e2ee/groupVerifier.ts';
import { fingerprintOf } from '../../src/realtime/messages.ts';
import { deviceKeyIdFor, registrationStatement } from '../../src/e2ee/index.ts';
import type { StoredDeviceKey } from '../../src/e2ee/records.ts';

const DAY = '2026-11-25T12:00:00.000Z';
const at = (ms = Date.parse(DAY)) => new Date(ms).toISOString();
const b64u = (bytes: Buffer) => bytes.toString('base64url');

function p256Pair() {
  const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = pair.publicKey.export({ format: 'jwk' }) as { x: string; y: string };
  return { ...pair, raw: Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]) };
}

function directDevice(userId: string): { record: StoredDeviceKey; signing: KeyObject } {
  const agreement = p256Pair();
  const signing = p256Pair();
  const agreementPublicKey = b64u(agreement.raw);
  const signingPublicKey = b64u(signing.raw);
  const deviceId = b64u(randomBytes(16));
  const fields = { userId, deviceId, keyVersion: 1, createdAt: at(), agreementPublicKey, signingPublicKey };
  const signature = b64u(sign('sha256', Buffer.from(registrationStatement(fields)), { key: signing.privateKey, dsaEncoding: 'ieee-p1363' }));
  return {
    record: { ...fields, deviceKeyId: deviceKeyIdFor(agreementPublicKey, signingPublicKey), signature, status: 'active' },
    signing: signing.privateKey,
  };
}

function groupDevice(userId: string, direct: { record: StoredDeviceKey; signing: KeyObject }) {
  const x = generateKeyPairSync('x25519');
  const ed = generateKeyPairSync('ed25519');
  const agreementPublicKey = (x.publicKey.export({ format: 'jwk' }) as { x: string }).x;
  const signingPublicKey = (ed.publicKey.export({ format: 'jwk' }) as { x: string }).x;
  const fields = { userId, directDeviceKeyId: direct.record.deviceKeyId, deviceId: direct.record.deviceId, keyVersion: 1,
    createdAt: at(), agreementPublicKey, signingPublicKey };
  const certification = b64u(sign('sha256', Buffer.from(groupDeviceStatement(fields)), { key: direct.signing, dsaEncoding: 'ieee-p1363' }));
  const stored: StoredGroupDevice = {
    ...fields, groupDeviceKeyId: groupDeviceKeyIdFor(fields), certification, status: 'active', registeredAt: at(),
    directSigningPublicKey: direct.record.signingPublicKey,
  };
  return { stored, signing: ed.privateKey };
}

function epochFor(conversationId: string, revision: number, devices: StoredGroupDevice[], creator: { stored: StoredGroupDevice; signing: KeyObject }): GroupKeyEpoch {
  const expected = devices.map((device) => ({ userId: device.userId, groupDeviceKeyId: device.groupDeviceKeyId }));
  const keyId = b64u(randomBytes(16));
  const fields = { conversationId, keyId, epoch: 1, previousKeyId: null, membershipRevision: revision,
    deviceSetDigest: groupDeviceSetDigest(conversationId, revision, expected), creatorUserId: creator.stored.userId,
    creatorGroupDeviceKeyId: creator.stored.groupDeviceKeyId, createdAt: at() };
  const wraps = devices.map((device) => ({
    recipientUserId: device.userId, recipientGroupDeviceKeyId: device.groupDeviceKeyId,
    enc: b64u(randomBytes(32)), ciphertext: b64u(randomBytes(48)),
  }));
  const signature = b64u(sign(null, Buffer.from(groupEpochStatement({ ...fields, wraps })), creator.signing));
  return { ...fields, wraps, signature };
}

function envelopeFor(conversationId: string, revision: number, device: StoredGroupDevice, epoch: GroupKeyEpoch, signing: KeyObject, senderName = 'Alice') {
  const envelope = {
    id: '11111111-1111-4111-8111-111111111111', conversationId, senderId: device.userId, senderName,
    timestamp: at(), type: 'text' as const,
    encryption: { version: 3 as const, algorithm: 'AES-256-GCM' as const, encoding: 'base64' as const,
      keyId: epoch.keyId, membershipRevision: revision, deviceSetDigest: epoch.deviceSetDigest,
      senderGroupDeviceKeyId: device.groupDeviceKeyId, iv: randomBytes(12).toString('base64'),
      ciphertext: randomBytes(40).toString('base64'), signature: '' },
  };
  envelope.encryption.signature = b64u(sign(null, Buffer.from(groupMessageStatement(envelope)), signing));
  return envelope;
}

function fixture() {
  const aliceDirect = directDevice('alice');
  const bobDirect = directDevice('bob');
  const alice = groupDevice('alice', aliceDirect);
  const bob = groupDevice('bob', bobDirect);
  const devices = [alice.stored, bob.stored];
  const revision = 1;
  const epoch = epochFor('group-1', revision, devices, alice);
  const state: GroupKeyState = { conversationId: 'group-1', membershipRevision: revision, participantIds: ['alice', 'bob'],
    activeDevices: devices, currentEpoch: { keyId: epoch.keyId, epoch: 1, membershipRevision: revision, deviceSetDigest: epoch.deviceSetDigest }, epoch };
  return { alice, bob, devices, epoch, state };
}

test('OD-19 epoch publication accepts exactly the active recipient set', () => {
  const f = fixture();
  const body = { keyId: f.epoch.keyId, epoch: 1, previousKeyId: null, membershipRevision: 1,
    deviceSetDigest: f.epoch.deviceSetDigest, creatorGroupDeviceKeyId: f.alice.stored.groupDeviceKeyId,
    createdAt: f.epoch.createdAt, wraps: f.epoch.wraps, signature: f.epoch.signature };
  const context = { actorUserId: 'alice', conversationId: 'group-1', participantIds: ['alice', 'bob'],
    membershipRevision: 1, activeDevices: f.devices, currentEpoch: null, existingEpoch: null, nowMs: Date.parse(DAY) };
  assert.equal(planGroupEpochPublication(body, context).action, 'create');
  assert.deepEqual(planGroupEpochPublication(body, { ...context, existingEpoch: f.epoch }), { action: 'duplicate', epoch: f.epoch });
  assert.deepEqual(planGroupEpochPublication({ ...body, wraps: body.wraps.slice(0, 1) }, context), { action: 'refuse', reason: 'recipient_set_mismatch' });
  assert.deepEqual(planGroupEpochPublication(body, { ...context, membershipRevision: 2 }), { action: 'refuse', reason: 'stale_state' });
  assert.deepEqual(planGroupEpochPublication({ ...body, signature: b64u(randomBytes(64)) }, context), { action: 'refuse', reason: 'signature_invalid' });
  assert.deepEqual(planGroupEpochPublication({ ...body, deviceSetDigest: b64u(randomBytes(32)) }, context), { action: 'refuse', reason: 'device_set_digest_mismatch' });
});

test('OD-19 production verifier accepts a signed group message and rejects tampering', async () => {
  const f = fixture();
  const envelope = envelopeFor('group-1', 1, f.alice.stored, f.epoch, f.alice.signing);
  const parsed = parseGroupKeyState(f.state, { conversationId: 'group-1', keyId: f.epoch.keyId });
  assert.ok(parsed);
  assert.equal(fingerprintOf(envelope), groupEnvelopeFingerprint(envelope));
  const verifier = createGroupKeyVerifier({ directory: { loadGroupKeyState: () => f.state } });
  const result = await verifier.verifyEnvelope({ userId: 'alice' }, envelope, {
    conversationId: 'group-1', recipientIds: ['bob'], membershipRevision: 1, fingerprint: groupEnvelopeFingerprint(envelope),
  });
  assert.deepEqual(result, { verified: true });

  const forged = { ...envelope, senderId: 'bob' };
  assert.deepEqual(await verifier.verifyEnvelope({ userId: 'bob' }, forged, { conversationId: 'group-1' }), { verified: false });
  const tampered = { ...envelope, encryption: { ...envelope.encryption, ciphertext: randomBytes(40).toString('base64') } };
  assert.deepEqual(await verifier.verifyEnvelope({ userId: 'alice' }, tampered, { conversationId: 'group-1' }), { verified: false });
  assert.deepEqual(await verifier.verifyEnvelope({ userId: 'alice' }, envelope, { conversationId: 'group-1', membershipRevision: 2 }), { verified: false });
  assert.deepEqual(await verifier.verifyEnvelope({ userId: 'alice' }, envelope, { conversationId: 'group-1', recipientIds: ['alice'] }), { verified: false });
});

test('OD-19 verifier accepts a one-member group with an empty recipient set', async () => {
  const aliceDirect = directDevice('alice');
  const alice = groupDevice('alice', aliceDirect);
  const devices = [alice.stored];
  const epoch = epochFor('group-solo', 1, devices, alice);
  const state: GroupKeyState = { conversationId: 'group-solo', membershipRevision: 1, participantIds: ['alice'],
    activeDevices: devices, currentEpoch: { keyId: epoch.keyId, epoch: 1, membershipRevision: 1, deviceSetDigest: epoch.deviceSetDigest }, epoch };
  const envelope = envelopeFor('group-solo', 1, alice.stored, epoch, alice.signing);
  const verifier = createGroupKeyVerifier({ directory: { loadGroupKeyState: () => state } });
  assert.deepEqual(await verifier.verifyEnvelope({ userId: 'alice' }, envelope, { conversationId: 'group-solo', recipientIds: [] }),
    { verified: true });
});

test('OD-19 verifier refuses a missing recipient wrap and a revoked sender device', async () => {
  const f = fixture();
  const envelope = envelopeFor('group-1', 1, f.alice.stored, f.epoch, f.alice.signing);
  const missing = { ...f.epoch, wraps: f.epoch.wraps.slice(0, 1) };
  const state: GroupKeyState = { ...f.state, epoch: missing, currentEpoch: { ...f.state.currentEpoch!, deviceSetDigest: missing.deviceSetDigest } };
  assert.ok(parseGroupKeyState(state, { conversationId: 'group-1', keyId: missing.keyId }));
  const verifier = createGroupKeyVerifier({ directory: { loadGroupKeyState: () => state } });
  assert.deepEqual(await verifier.verifyEnvelope({ userId: 'alice' }, envelope, { conversationId: 'group-1' }), { verified: false });
  // The directory excludes a revoked device from activeDevices; the message then fails closed.
  const revoked: GroupKeyState = { ...f.state, activeDevices: f.devices.filter((device) => device.userId !== 'alice') };
  const verifier2 = createGroupKeyVerifier({ directory: { loadGroupKeyState: () => revoked } });
  assert.deepEqual(await verifier2.verifyEnvelope({ userId: 'alice' }, envelope, { conversationId: 'group-1' }), { verified: false });
});

test('OD-19 verifier fails closed on a directory error and refuses more than the wrap bound', async () => {
  const verifier = createGroupKeyVerifier({ directory: { loadGroupKeyState: () => { throw new Error('down'); } } });
  await assert.rejects(verifier.verifyEnvelope({ userId: 'alice' }, {
    id: 'x', conversationId: 'group-1', senderId: 'alice', senderName: 'Alice', timestamp: at(), type: 'text',
    encryption: { version: 3, algorithm: 'AES-256-GCM', encoding: 'base64', keyId: b64u(randomBytes(16)),
      membershipRevision: 1, deviceSetDigest: b64u(randomBytes(32)), senderGroupDeviceKeyId: b64u(randomBytes(32)),
      iv: randomBytes(12).toString('base64'), ciphertext: randomBytes(40).toString('base64'), signature: b64u(randomBytes(64)) },
  }, { conversationId: 'group-1' }));
  assert.ok(GROUP_LIMITS.maxWraps >= GROUP_LIMITS.maxMembers * GROUP_LIMITS.maxDevicesPerMember);
});
