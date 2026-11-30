/** @jest-environment node */
import { generateDevice } from '@/security/e2ee/devices';
import type { DeviceIdentity } from '@/security/e2ee/model';
import {
  createGroupEpoch, decryptGroupMessage, encryptGroupMessage, generateGroupDevice, openGroupEpoch,
  parseGroupEnvelope, registrationOf, validateGroupDevice,
  type GroupDeviceIdentity, type GroupDeviceRecord, type GroupKeyState,
} from '@/groups/groupCrypto';

function record(userId: string, direct: DeviceIdentity, group: GroupDeviceIdentity): GroupDeviceRecord {
  return {
    groupDeviceKeyId: group.groupDeviceKeyId, userId, directDeviceKeyId: direct.deviceKeyId, deviceId: direct.deviceId,
    keyVersion: group.keyVersion, createdAt: group.createdAt, agreementPublicKey: group.agreementPublicKey,
    signingPublicKey: group.signingPublicKey, certification: group.certification, status: 'active',
    registeredAt: group.createdAt, directSigningPublicKey: direct.signingPublicKey,
  };
}

async function pair(): Promise<{ directA: DeviceIdentity; directB: DeviceIdentity; groupA: GroupDeviceIdentity;
  groupB: GroupDeviceIdentity; devices: GroupDeviceRecord[] }> {
  const directA = await generateDevice('alice');
  const directB = await generateDevice('bob');
  const groupA = await generateGroupDevice('alice', directA);
  const groupB = await generateGroupDevice('bob', directB);
  await validateGroupDevice(groupA, 'alice', directA);
  await validateGroupDevice(groupB, 'bob', directB);
  return { directA, directB, groupA, groupB, devices: [record('alice', directA, groupA), record('bob', directB, groupB)] };
}

describe('OD-19 group crypto', () => {
  jest.setTimeout(60_000);

  it('wraps a group key to every device and authenticates sender proofs', async () => {
    const { directA, groupA, groupB, devices } = await pair();
    expect(registrationOf(groupA).directDeviceKeyId).toBe(directA.deviceKeyId);
    const state: GroupKeyState = { conversationId: 'group-1', membershipRevision: 1, participantIds: ['alice', 'bob'],
      devices, currentEpoch: null, epoch: null };
    const created = await createGroupEpoch(state, groupA);
    expect(created.body.wraps).toHaveLength(2);
    const published = { conversationId: 'group-1', creatorUserId: 'alice', ...created.body };
    const aliceMaterial = await openGroupEpoch(published, groupA, devices, state.participantIds);
    const bobMaterial = await openGroupEpoch(published, groupB, devices, state.participantIds);

    const envelope = await encryptGroupMessage(aliceMaterial, groupA, 'group-1', 'Alice', 'hello group');
    expect(envelope.encryption.version).toBe(3);
    expect(await decryptGroupMessage(bobMaterial, envelope, devices[0]!, state.participantIds)).toBe('hello group');
    await expect(decryptGroupMessage(bobMaterial, envelope, devices[1]!, state.participantIds)).rejects.toThrow();
    const tampered = { ...envelope, encryption: { ...envelope.encryption, ciphertext: 'AAAA' } };
    expect(() => parseGroupEnvelope(tampered)).toThrow();
  });

  it('rejects a substituted recipient set and a stale security state', async () => {
    const { groupA, devices } = await pair();
    const state: GroupKeyState = { conversationId: 'group-1', membershipRevision: 2, participantIds: ['alice', 'bob'],
      devices, currentEpoch: null, epoch: null };
    const created = await createGroupEpoch(state, groupA);
    const published = { conversationId: 'group-1', creatorUserId: 'alice', ...created.body };
    await expect(openGroupEpoch({ ...published, wraps: published.wraps.slice(0, 1) }, groupA, state.devices, state.participantIds)).rejects.toThrow();
    const material = await openGroupEpoch(published, groupA, state.devices, state.participantIds);
    const envelope = await encryptGroupMessage(material, groupA, 'group-1', 'Alice', 'hello');
    const moved = { ...envelope, encryption: { ...envelope.encryption, membershipRevision: 3 } };
    await expect(decryptGroupMessage(material, moved, devices[0]!, state.participantIds)).rejects.toThrow();
  });

  it('derives a deterministic nonce and does not reuse it across message IDs', async () => {
    const { groupA, devices } = await pair();
    const state: GroupKeyState = { conversationId: 'group-1', membershipRevision: 1, participantIds: ['alice', 'bob'],
      devices, currentEpoch: null, epoch: null };
    const created = await createGroupEpoch(state, groupA);
    const material = await openGroupEpoch({ conversationId: 'group-1', creatorUserId: 'alice', ...created.body }, groupA, devices, state.participantIds);
    const one = await encryptGroupMessage(material, groupA, 'group-1', 'Alice', 'one', '11111111-1111-4111-8111-111111111111');
    const two = await encryptGroupMessage(material, groupA, 'group-1', 'Alice', 'two', '22222222-2222-4222-8222-222222222222');
    const retry = await encryptGroupMessage(material, groupA, 'group-1', 'Alice', 'one', '11111111-1111-4111-8111-111111111111');
    expect(one.encryption.iv).not.toBe(two.encryption.iv);
    // A persisted retry re-submits the same envelope; a re-encryption of the same id must still
    // derive the same nonce, never a different one.
    expect(retry.encryption.iv).toBe(one.encryption.iv);
  });

  it('binds the nonce to the physical group device for the same account and message id', async () => {
    const direct1 = await generateDevice('alice');
    const direct2 = await generateDevice('alice');
    const alice1 = await generateGroupDevice('alice', direct1);
    const alice2 = await generateGroupDevice('alice', direct2);
    const devices = [record('alice', direct1, alice1), record('alice', direct2, alice2)];
    const state: GroupKeyState = { conversationId: 'group-1', membershipRevision: 1, participantIds: ['alice'],
      devices, currentEpoch: null, epoch: null };
    const created = await createGroupEpoch(state, alice1);
    const epoch = { conversationId: 'group-1', creatorUserId: 'alice', ...created.body };
    const material1 = await openGroupEpoch(epoch, alice1, devices, state.participantIds);
    const material2 = await openGroupEpoch(epoch, alice2, devices, state.participantIds);
    const id = '11111111-1111-4111-8111-111111111111';
    const one = await encryptGroupMessage(material1, alice1, 'group-1', 'Alice', 'same id one', id);
    const two = await encryptGroupMessage(material2, alice2, 'group-1', 'Alice', 'same id two', id);
    expect(one.encryption.iv).not.toBe(two.encryption.iv);
  });

  it('refuses to encrypt when the durable nonce reservation is already held', async () => {
    const { groupA, devices } = await pair();
    const state: GroupKeyState = { conversationId: 'group-1', membershipRevision: 1, participantIds: ['alice', 'bob'],
      devices, currentEpoch: null, epoch: null };
    const created = await createGroupEpoch(state, groupA);
    const material = await openGroupEpoch({ conversationId: 'group-1', creatorUserId: 'alice', ...created.body }, groupA, devices, state.participantIds);
    await expect(encryptGroupMessage(material, groupA, 'group-1', 'Alice', 'one', '11111111-1111-4111-8111-111111111111',
      async () => false)).rejects.toThrow();
  });
});
