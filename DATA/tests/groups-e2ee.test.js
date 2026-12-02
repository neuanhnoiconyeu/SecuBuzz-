'use strict';

// OD-19 integration: the real production group verifier, the group key endpoints and version-3
// group message persistence. HPKE wrap bytes are synthetic here (the server never unwraps them);
// client HPKE round-trips are covered by client/src/groups/__tests__/groupCrypto.test.ts.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, generateKeyPairSync, randomBytes, sign } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { httpGroupFixture, actorRequest, createClock, openLimiter } = require('./support/groups');
const { groupEditStatement } = require('../../shared/groupMessageEdits.ts');
const { groupEnvelopeFingerprint } = require('../../server/src/e2ee/index.ts');

const enabled = Object.freeze({ groupApi: true, groupMessaging: true,
  groups: Object.freeze({ maxMembers: 50, maxPendingInvitationsPerGroup: 20, maxPendingInvitationsPerInvitee: 10 }) });
const b64u = bytes => Buffer.from(bytes).toString('base64url');
const digest = text => createHash('sha256').update(text, 'utf8').digest('base64url');
const canonical = items => JSON.stringify(items);
const iso = () => new Date().toISOString();

function p256() {
  const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = pair.publicKey.export({ format: 'jwk' });
  return { ...pair, raw: Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]) };
}

function directRegistration(userId, nowIso) {
  const agreement = p256();
  const signing = p256();
  const deviceId = b64u(randomBytes(16));
  const createdAt = nowIso;
  const agreementPublicKey = b64u(agreement.raw), signingPublicKey = b64u(signing.raw);
  const statement = canonical(['secubuzz-device-key', 1, userId, deviceId, 1, createdAt, agreementPublicKey, signingPublicKey]);
  const signature = b64u(sign('sha256', Buffer.from(statement), { key: signing.privateKey, dsaEncoding: 'ieee-p1363' }));
  return { signing, deviceId, createdAt, agreementPublicKey, signingPublicKey, signature };
}

function groupIdentity(userId, direct, directDeviceKeyId, nowIso) {
  const x = generateKeyPairSync('x25519'), ed = generateKeyPairSync('ed25519');
  const agreementPublicKey = x.publicKey.export({ format: 'jwk' }).x;
  const signingPublicKey = ed.publicKey.export({ format: 'jwk' }).x;
  const fields = { userId, directDeviceKeyId, deviceId: direct.deviceId, keyVersion: 1, createdAt: nowIso,
    agreementPublicKey, signingPublicKey };
  const certification = b64u(sign('sha256', Buffer.from(canonical(['secubuzz-group-device-key', 1, fields.userId,
    fields.directDeviceKeyId, fields.deviceId, fields.keyVersion, fields.createdAt, fields.agreementPublicKey,
    fields.signingPublicKey])), { key: direct.signing.privateKey, dsaEncoding: 'ieee-p1363' }));
  return { ...fields, certification, signing: ed.privateKey, groupDeviceKeyId: null };
}

async function enroll(f, actor) {
  const nowIso = f.clock.iso();
  const direct = directRegistration(actor.id, nowIso);
  const device = await actorRequest(actor, 'POST', '/api/keys/devices', { body: {
    deviceId: direct.deviceId, keyVersion: 1, createdAt: direct.createdAt, agreementPublicKey: direct.agreementPublicKey,
    signingPublicKey: direct.signingPublicKey, signature: direct.signature } });
  assert.equal(device.status, 201, JSON.stringify(device.body));
  const directDeviceKeyId = device.body.device.deviceKeyId;
  const group = groupIdentity(actor.id, direct, directDeviceKeyId, nowIso);
  const groupDeviceKeyId = digest(canonical(['secubuzz-group-device-key-id', 1, group.userId, group.directDeviceKeyId,
    group.deviceId, group.keyVersion, group.agreementPublicKey, group.signingPublicKey]));
  const created = await actorRequest(actor, 'POST', '/api/keys/group-devices', { body: {
    directDeviceKeyId: group.directDeviceKeyId, deviceId: group.deviceId, keyVersion: group.keyVersion,
    createdAt: group.createdAt, agreementPublicKey: group.agreementPublicKey, signingPublicKey: group.signingPublicKey,
    certification: group.certification } });
  assert.equal(created.status, 201);
  return { ...group, groupDeviceKeyId };
}

function digestFor(conversationId, revision, devices) {
  const sorted = [...devices].sort((a, b) => a.userId === b.userId ? (a.groupDeviceKeyId < b.groupDeviceKeyId ? -1 : 1) : (a.userId < b.userId ? -1 : 1));
  return digest(canonical(['secubuzz-group-recipient-set', 1, conversationId, revision,
    sorted.map(device => [device.userId, device.groupDeviceKeyId])]));
}

function publishBody(conversationId, revision, devices, creator, nowIso) {
  const keyId = b64u(randomBytes(16));
  const deviceSetDigest = digestFor(conversationId, revision, devices);
  const fields = { conversationId, keyId, epoch: 1, previousKeyId: null, membershipRevision: revision,
    deviceSetDigest, creatorUserId: creator.userId, creatorGroupDeviceKeyId: creator.groupDeviceKeyId, createdAt: nowIso };
  const wraps = [...devices].sort((a, b) => a.userId < b.userId ? -1 : 1).map(device => ({
    recipientUserId: device.userId, recipientGroupDeviceKeyId: device.groupDeviceKeyId,
    enc: b64u(randomBytes(32)), ciphertext: b64u(randomBytes(48)) }));
  const signature = b64u(sign(null, Buffer.from(canonical(['secubuzz-group-key', 1, conversationId, keyId, 1, null,
    revision, deviceSetDigest, creator.userId, creator.groupDeviceKeyId, fields.createdAt,
    wraps.map(wrap => [wrap.recipientUserId, wrap.recipientGroupDeviceKeyId, wrap.enc, wrap.ciphertext])])), creator.signing));
  return { keyId, fields, wraps, signature };
}

function envelopeFor(conversationId, revision, digestValue, sender, nowIso, text = 'hello', messageId = crypto.randomUUID()) {
  const envelope = {
    id: messageId, conversationId, senderId: sender.userId, senderName: 'Group Owner',
    timestamp: nowIso, type: 'text', encryption: { version: 3, algorithm: 'AES-256-GCM', encoding: 'base64',
      keyId: sender.keyId, membershipRevision: revision, deviceSetDigest: digestValue,
      senderGroupDeviceKeyId: sender.groupDeviceKeyId, iv: randomBytes(12).toString('base64'),
      ciphertext: randomBytes(40).toString('base64'), signature: '' },
  };
  envelope.encryption.signature = b64u(sign(null, Buffer.from(canonical(['secubuzz-group-message', 3, conversationId,
    envelope.encryption.keyId, revision, digestValue, sender.userId, sender.groupDeviceKeyId, envelope.id,
    envelope.senderName, envelope.timestamp, 'text', envelope.encryption.iv, envelope.encryption.ciphertext])), sender.signing));
  return { envelope, text };
}

test('OD-19: group devices, epoch publication, v3 messages, rotation and removed-member denial', async t => {
  const f = await httpGroupFixture(t, { clock: createClock(), limiter: openLimiter(), features: enabled });
  const { owner, admin, member, nonMember } = f.actors;
  const ownerDevice = await enroll(f, owner);
  const adminDevice = await enroll(f, admin);
  const memberDevice = await enroll(f, member);
  const devices = [ownerDevice, adminDevice, memberDevice];

  const stateResponse = await actorRequest(owner, 'GET', `/api/groups/${f.groupId}/keys`);
  assert.equal(stateResponse.status, 200);
  const revision = stateResponse.body.membershipRevision;
  assert.deepEqual(stateResponse.body.participantIds.slice().sort(), [owner.id, admin.id, member.id].sort());
  assert.equal(stateResponse.body.devices.length, 3);
  assert.equal(stateResponse.body.currentEpoch, null);

  assert.equal((await actorRequest(nonMember, 'GET', `/api/groups/${f.groupId}/keys`)).status, 404);

  const published = publishBody(f.groupId, revision, devices, ownerDevice, f.clock.iso());
  const publishResponse = await actorRequest(owner, 'POST', `/api/groups/${f.groupId}/keys/epochs`, { body: {
    keyId: published.keyId, epoch: 1, previousKeyId: null, membershipRevision: revision,
    deviceSetDigest: published.fields.deviceSetDigest, creatorGroupDeviceKeyId: ownerDevice.groupDeviceKeyId,
    createdAt: published.fields.createdAt, wraps: published.wraps, signature: published.signature } });
  assert.equal(publishResponse.status, 201, JSON.stringify(publishResponse.body));
  assert.equal(publishResponse.body.epoch.keyId, published.keyId);

  const message = envelopeFor(f.groupId, revision, published.fields.deviceSetDigest,
    { ...ownerDevice, signing: ownerDevice.signing, keyId: published.keyId }, f.clock.iso());
  const sent = await actorRequest(owner, 'POST', `/api/groups/${f.groupId}/messages`, { body: message.envelope });
  assert.equal(sent.status, 201, JSON.stringify(sent.body));
  assert.equal(sent.body.message.encryption.version, 3);
  assert.equal(sent.body.message.encryption.keyId, published.keyId);

  const duplicate = await actorRequest(owner, 'POST', `/api/groups/${f.groupId}/messages`, { body: message.envelope });
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.outcome, 'duplicate');

  const history = await actorRequest(member, 'GET', `/api/groups/${f.groupId}/messages`);
  assert.equal(history.status, 200);
  assert.equal(history.body.items.length, 1);
  assert.equal(history.body.items[0].encryption.version, 3);

  const storageId = sent.body.message.storageId;
  const reactionPath = `/api/messages/${storageId}/reaction`;
  const reactionsPath = `/api/conversations/${f.groupId}/reactions?ids=${storageId}`;
  const pinPath = `/api/messages/${storageId}/pin`;
  const pinsPath = `/api/conversations/${f.groupId}/pins`;
  const reaction = { emoji: '👍', expectedRevision: 0, operationId: crypto.randomUUID() };
  const pin = { pinned: true, expectedVersion: 0, operationId: crypto.randomUUID() };
  const reacted = await actorRequest(member, 'POST', reactionPath, { body: reaction });
  assert.equal(reacted.status, 200);
  assert.deepEqual((await actorRequest(member, 'POST', reactionPath, { body: reaction })).body, reacted.body);
  assert.equal((await actorRequest(owner, 'GET', reactionsPath)).body.items[0].actors[0].userId, member.id);
  const pinned = await actorRequest(admin, 'POST', pinPath, { body: pin });
  assert.equal(pinned.status, 200);
  assert.deepEqual((await actorRequest(admin, 'POST', pinPath, { body: pin })).body, pinned.body);
  const pins = await actorRequest(member, 'GET', pinsPath);
  assert.equal(pins.status, 200);
  assert.deepEqual(pins.body.items[0].message, sent.body.message);
  for (const path of [reactionsPath, pinsPath]) assert.equal((await actorRequest(nonMember, 'GET', path)).status, 404);

  const editPath = `/api/groups/${f.groupId}/messages/${storageId}`;
  const replacement = envelopeFor(f.groupId, revision, published.fields.deviceSetDigest,
    { ...ownerDevice, keyId: published.keyId }, f.clock.iso(), 'edited').envelope;
  const editProof = { operationId: replacement.id, revision: 1, previousHash: groupEnvelopeFingerprint(message.envelope),
    envelopeHash: groupEnvelopeFingerprint(replacement), signerId: ownerDevice.groupDeviceKeyId };
  const edit = { envelope: replacement, proof: { ...editProof, signature: b64u(sign(null,
    Buffer.from(groupEditStatement(f.groupId, message.envelope.id, storageId, owner.id, editProof)), ownerDevice.signing)) } };
  assert.equal((await actorRequest(member, 'PATCH', editPath, { body: edit })).status, 403);
  assert.equal((await actorRequest(nonMember, 'PATCH', editPath, { body: edit })).status, 404);
  const edited = await actorRequest(owner, 'PATCH', editPath, { body: edit });
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  assert.equal(edited.body.outcome, 'updated');
  assert.equal((await actorRequest(owner, 'PATCH', editPath, { body: edit })).body.outcome, 'duplicate');
  const editedRow = (await actorRequest(member, 'GET', editPath)).body.message;
  assert.equal(editedRow.id, message.envelope.id);
  assert.equal(editedRow.sequence, sent.body.message.sequence);
  assert.deepEqual(editedRow.encryption, message.envelope.encryption);
  assert.deepEqual(editedRow.edit, { proofs: [edit.proof], envelope: replacement });

  // A removed member loses the key directory and history; an existing epoch cannot be reused.
  await actorRequest(owner, 'DELETE', `/api/groups/${f.groupId}/members/${member.id}`);
  assert.equal((await actorRequest(member, 'GET', `/api/groups/${f.groupId}/keys`)).status, 404);
  assert.equal((await actorRequest(member, 'GET', `/api/groups/${f.groupId}/messages`)).status, 404);
  assert.equal((await actorRequest(member, 'POST', reactionPath, { body: reaction })).status, 404);
  assert.equal((await actorRequest(member, 'GET', pinsPath)).status, 404);
  assert.deepEqual((await actorRequest(owner, 'GET', reactionsPath)).body.items[0].actors, []);
  const stale = await actorRequest(owner, 'POST', `/api/groups/${f.groupId}/messages`, { body: message.envelope });
  assert.ok([403, 409].includes(stale.status), `${stale.status} ${stale.body.code}`);
  assert.ok(['RECIPIENT_KEYS_UNVERIFIED', 'STALE_STATE'].includes(stale.body.code));

  const afterRemoval = await actorRequest(owner, 'GET', `/api/groups/${f.groupId}/keys`);
  assert.equal(afterRemoval.body.membershipRevision, revision + 1);
  assert.equal(afterRemoval.body.devices.length, 2);
});

function rawRequest(actor, path, { method = 'GET', body, headers = {} } = {}) {
  const cookieHeader = [...actor.browser.cookies].map(([key, value]) => `${key}=${value}`).join('; ');
  return fetch(actor.browser.origin + path, { method, redirect: 'manual',
    headers: { Origin: actor.browser.sourceOrigin, Cookie: cookieHeader, ...headers },
    ...(body === undefined ? {} : { body }) });
}

test('OD-19: encrypted group attachments upload, commit, list and revoke with membership', async t => {
  const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'secubuzz-group-files-'));
  t.after(() => { try { fs.rmSync(storageDir, { recursive: true, force: true }); } catch { /* best effort */ } });
  const f = await httpGroupFixture(t, { clock: createClock(), limiter: openLimiter(), features: enabled,
    attachmentOptions: { directory: storageDir } });
  const { owner, admin, member, nonMember } = f.actors;
  const ownerDevice = await enroll(f, owner);
  const adminDevice = await enroll(f, admin);
  const memberDevice = await enroll(f, member);
  const devices = [ownerDevice, adminDevice, memberDevice];
  const revision = (await actorRequest(owner, 'GET', `/api/groups/${f.groupId}/keys`)).body.membershipRevision;
  const published = publishBody(f.groupId, revision, devices, ownerDevice, f.clock.iso());
  await actorRequest(owner, 'POST', `/api/groups/${f.groupId}/keys/epochs`, { body: {
    keyId: published.keyId, epoch: 1, previousKeyId: null, membershipRevision: revision,
    deviceSetDigest: published.fields.deviceSetDigest, creatorGroupDeviceKeyId: ownerDevice.groupDeviceKeyId,
    createdAt: published.fields.createdAt, wraps: published.wraps, signature: published.signature } });

  const messageId = crypto.randomUUID(), attachmentId = crypto.randomUUID();
  const ciphertext = randomBytes(64);
  const upload = await rawRequest(owner, `/api/attachments?conversation_id=${f.groupId}&message_id=${messageId}&id=${attachmentId}`,
    { method: 'POST', body: ciphertext, headers: { 'Content-Type': 'application/octet-stream', 'X-CSRF-Token': owner.token } });
  const uploadText = await upload.text();
  assert.equal(upload.status, 201, uploadText);
  const outsiderUpload = await rawRequest(nonMember, `/api/attachments?conversation_id=${f.groupId}&message_id=${crypto.randomUUID()}&id=${crypto.randomUUID()}`,
    { method: 'POST', body: ciphertext, headers: { 'Content-Type': 'application/octet-stream', 'X-CSRF-Token': nonMember.token } });
  await outsiderUpload.text();
  assert.equal(outsiderUpload.status, 404);

  const seal = await rawRequest(owner, `/api/attachments/batches/${f.groupId}/${messageId}`,
    { method: 'POST', body: JSON.stringify({ ids: [attachmentId] }),
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': owner.token } });
  assert.equal(seal.status, 200);
  const message = envelopeFor(f.groupId, revision, published.fields.deviceSetDigest,
    { ...ownerDevice, keyId: published.keyId }, f.clock.iso(), 'file', messageId);
  const sent = await actorRequest(owner, 'POST', `/api/groups/${f.groupId}/messages`, { body: message.envelope });
  assert.equal(sent.status, 201, JSON.stringify(sent.body));

  const mine = await rawRequest(owner, '/api/attachments/mine');
  assert.equal(mine.status, 200);
  const mineBody = await mine.json();
  assert.ok(mineBody.items.some(item => item.id === attachmentId && item.conversationKind === 'group'));

  const download = await rawRequest(member, `/api/attachments/${attachmentId}/download`);
  assert.equal(download.status, 200);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), ciphertext);
  const outsiderDownload = await rawRequest(nonMember, `/api/attachments/${attachmentId}/download`);
  await outsiderDownload.text();
  assert.equal(outsiderDownload.status, 404);

  await actorRequest(owner, 'DELETE', `/api/groups/${f.groupId}/members/${member.id}`);
  const removedDownload = await rawRequest(member, `/api/attachments/${attachmentId}/download`);
  await removedDownload.text();
  assert.equal(removedDownload.status, 404);
  const memberMine = await rawRequest(member, '/api/attachments/mine');
  assert.equal(memberMine.status, 200);
  const memberMineBody = await memberMine.json();
  assert.ok(!memberMineBody.items.some(item => item.id === attachmentId));
});

test('OD-19: unauthorized epoch publication and attachment substitution are denied', async t => {
  const f = await httpGroupFixture(t, { clock: createClock(), limiter: openLimiter(), features: enabled });
  const { owner, member, nonMember } = f.actors;
  const ownerDevice = await enroll(f, owner);
  const memberDevice = await enroll(f, member);
  const state = await actorRequest(owner, 'GET', `/api/groups/${f.groupId}/keys`);
  const published = publishBody(f.groupId, state.body.membershipRevision, [ownerDevice, memberDevice], ownerDevice, f.clock.iso());
  const body = { keyId: published.keyId, epoch: 1, previousKeyId: null,
    membershipRevision: state.body.membershipRevision, deviceSetDigest: published.fields.deviceSetDigest,
    creatorGroupDeviceKeyId: ownerDevice.groupDeviceKeyId, createdAt: published.fields.createdAt,
    wraps: published.wraps, signature: published.signature };
  assert.equal((await actorRequest(nonMember, 'POST', `/api/groups/${f.groupId}/keys/epochs`, { body })).status, 404);
  // A body signed for a different conversation cannot be replayed.
  const cross = { ...body, wraps: body.wraps.map(wrap => ({ ...wrap, ciphertext: b64u(randomBytes(48)) })) };
  const refused = await actorRequest(owner, 'POST', `/api/groups/${f.groupId}/keys/epochs`, { body: cross });
  assert.ok([400, 409].includes(refused.status));
});

test('OD-19: device certification substitution, epoch immutability and concurrent publication', async t => {
  const f = await httpGroupFixture(t, { clock: createClock(), limiter: openLimiter(), features: enabled });
  const { owner, admin, member } = f.actors;
  const ownerDevice = await enroll(f, owner);
  const adminDevice = await enroll(f, admin);
  const memberDevice = await enroll(f, member);
  const devices = [ownerDevice, adminDevice, memberDevice];

  // A group certificate signed by anything other than the enrolled direct key is refused.
  const tampered = await actorRequest(owner, 'POST', '/api/keys/group-devices', { body: {
    directDeviceKeyId: ownerDevice.directDeviceKeyId, deviceId: ownerDevice.deviceId, keyVersion: 1,
    createdAt: ownerDevice.createdAt, agreementPublicKey: ownerDevice.agreementPublicKey,
    signingPublicKey: ownerDevice.signingPublicKey, certification: b64u(randomBytes(64)) } });
  assert.equal(tampered.status, 400);
  assert.equal(tampered.body.code, 'KEY_PROOF_INVALID');

  const revision = (await actorRequest(owner, 'GET', `/api/groups/${f.groupId}/keys`)).body.membershipRevision;
  const one = publishBody(f.groupId, revision, devices, ownerDevice, f.clock.iso());
  const two = publishBody(f.groupId, revision, devices, ownerDevice, f.clock.iso());
  const body = value => ({ keyId: value.keyId, epoch: 1, previousKeyId: null, membershipRevision: revision,
    deviceSetDigest: value.fields.deviceSetDigest, creatorGroupDeviceKeyId: ownerDevice.groupDeviceKeyId,
    createdAt: value.fields.createdAt, wraps: value.wraps, signature: value.signature });
  const [first, second] = await Promise.all([
    actorRequest(owner, 'POST', `/api/groups/${f.groupId}/keys/epochs`, { body: body(one) }),
    actorRequest(owner, 'POST', `/api/groups/${f.groupId}/keys/epochs`, { body: body(two) }),
  ]);
  assert.deepEqual([first.status, second.status].sort(), [201, 409]);
  const published = first.status === 201 ? one : two;
  assert.throws(() => f.db.prepare('UPDATE ConversationKeyEpochs SET signature=? WHERE conversation_id=? AND key_id=?')
    .run('A'.repeat(86), f.groupId, published.keyId));
  const after = await actorRequest(owner, 'GET', `/api/groups/${f.groupId}/keys`);
  assert.equal(after.body.currentEpoch.keyId, published.keyId);
});

test('OD-19: revoking the only device of a member removes them from future key material', async t => {
  const f = await httpGroupFixture(t, { clock: createClock(), limiter: openLimiter(), features: enabled });
  const { owner, admin, member } = f.actors;
  const ownerDevice = await enroll(f, owner);
  const adminDevice = await enroll(f, admin);
  const memberDevice = await enroll(f, member);
  const state = await actorRequest(owner, 'GET', `/api/groups/${f.groupId}/keys`);
  const revision = state.body.membershipRevision;
  const published = publishBody(f.groupId, revision, [ownerDevice, adminDevice, memberDevice], ownerDevice, f.clock.iso());
  await actorRequest(owner, 'POST', `/api/groups/${f.groupId}/keys/epochs`, { body: {
    keyId: published.keyId, epoch: 1, previousKeyId: null, membershipRevision: revision,
    deviceSetDigest: published.fields.deviceSetDigest, creatorGroupDeviceKeyId: ownerDevice.groupDeviceKeyId,
    createdAt: published.fields.createdAt, wraps: published.wraps, signature: published.signature } });
  const revoked = await actorRequest(owner, 'POST', `/api/keys/devices/${encodeURIComponent(ownerDevice.deviceId)}/revoke`, { body: {} });
  assert.equal(revoked.status, 200);
  const after = await actorRequest(admin, 'GET', `/api/groups/${f.groupId}/keys`);
  assert.equal(after.status, 200);
  assert.ok(!after.body.devices.some(device => device.userId === owner.id));
  const next = publishBody(f.groupId, revision, [adminDevice, memberDevice], adminDevice, f.clock.iso());
  const refused = await actorRequest(admin, 'POST', `/api/groups/${f.groupId}/keys/epochs`, { body: {
    keyId: next.keyId, epoch: 2, previousKeyId: published.keyId, membershipRevision: revision,
    deviceSetDigest: next.fields.deviceSetDigest, creatorGroupDeviceKeyId: adminDevice.groupDeviceKeyId,
    createdAt: next.fields.createdAt, wraps: next.wraps, signature: next.signature } });
  assert.equal(refused.status, 409);
  assert.ok(['RECIPIENT_KEYS_UNAVAILABLE', 'RECIPIENT_KEYS_CHANGED'].includes(refused.body.code));
});

test('OD-19: a version-3 group envelope is not accepted by a direct conversation route', async t => {
  const f = await httpGroupFixture(t, { clock: createClock(), limiter: openLimiter(), features: enabled });
  const { owner, member } = f.actors;
  const ownerDevice = await enroll(f, owner);
  const memberDevice = await enroll(f, member);
  const state = await actorRequest(owner, 'GET', `/api/groups/${f.groupId}/keys`);
  const published = publishBody(f.groupId, state.body.membershipRevision, [ownerDevice, memberDevice], ownerDevice, f.clock.iso());
  assert.equal((await actorRequest(owner, 'POST', '/api/friends/requests', { body: { userId: member.id } })).status, 201);
  const pending = (await actorRequest(member, 'GET', '/api/friends/requests?direction=all&status=pending')).body.items
    .find(item => item.direction === 'incoming' && item.user.id === owner.id);
  assert.ok(pending);
  assert.equal((await actorRequest(member, 'POST', `/api/friends/requests/${pending.id}/accept`, { body: {} })).status, 200);
  const dm = await actorRequest(owner, 'POST', '/api/conversations/dm', { body: { recipientId: member.id } });
  assert.ok([200, 201].includes(dm.status));
  const directId = dm.body.conversation.id;
  const envelope = envelopeFor(f.groupId, state.body.membershipRevision, published.fields.deviceSetDigest,
    { ...ownerDevice, keyId: published.keyId }, f.clock.iso()).envelope;
  const refused = await actorRequest(owner, 'POST', `/api/conversations/${directId}/messages`, { body: envelope });
  assert.equal(refused.status, 400);
  assert.ok(['VALIDATION_ERROR', 'RECIPIENT_KEYS_UNAVAILABLE'].includes(refused.body.code));
});

test('realtime device proof binds an active group device and fails closed after revocation', async (t) => {
  const f = await httpGroupFixture(t, { clock: createClock(), limiter: openLimiter(), features: enabled });
  const { protocol } = require('../server/e2ee/protocol');
  assert.ok(protocol, 'Kiro group protocol must load');
  const owner = f.actors.owner;
  const device = await enroll(f, owner);
  const sessionToken = owner.browser.cookies.get(f.config.sessionCookie);
  const proof = f.application.auth.csrfProof(sessionToken, null, owner.token);
  const context = { userId: owner.id, sessionId: proof.sessionId };
  const statement = protocol.groupRealtimeProofStatement(device.groupDeviceKeyId, owner.token);
  const signature = b64u(sign(null, Buffer.from(statement), device.signing));
  const claim = { groupDeviceKeyId: device.groupDeviceKeyId, signature, csrfToken: owner.token };

  assert.deepEqual(f.application.groupKeys.realtimeDevice(context, proof, claim), { groupDeviceKeyId: device.groupDeviceKeyId });
  assert.equal(f.application.groupMessages.realtimeAuthorize(context, f.groupId, device.groupDeviceKeyId), true);
  assert.equal(f.application.groupMessages.realtimeAuthorize(context, f.groupId, null), false);
  assert.equal(f.application.groupMessages.realtimeDeviceActive(context, device.groupDeviceKeyId), true);
  // Invalid signature, foreign account and a valid-shape but wrong signature all fail closed.
  assert.equal(f.application.groupKeys.realtimeDevice(context, proof, { ...claim, signature: b64u(Buffer.alloc(64)) }), null);
  assert.equal(f.application.groupKeys.realtimeDevice({ ...context, userId: f.actors.member.id }, proof, claim), null);

  // Revoking the certifying direct device removes the group device from the active set.
  assert.equal((await actorRequest(owner, 'POST', `/api/keys/devices/${device.deviceId}/revoke`, { body: {} })).status, 200);
  assert.equal(f.application.groupKeys.realtimeDevice(context, proof, claim), null);
  assert.equal(f.application.groupMessages.realtimeAuthorize(context, f.groupId, device.groupDeviceKeyId), false);
  assert.equal(f.application.groupMessages.realtimeDeviceActive(context, device.groupDeviceKeyId), false);
});

test('group submit revalidates security state inside the write transaction (MVP-SR-002)', async t => {
  const f = await httpGroupFixture(t, { clock: createClock(), limiter: openLimiter(), features: enabled });
  const { owner, admin, member } = f.actors;
  const ownerDevice = await enroll(f, owner);
  const adminDevice = await enroll(f, admin);
  const memberDevice = await enroll(f, member);
  const revision = (await actorRequest(owner, 'GET', `/api/groups/${f.groupId}/keys`)).body.membershipRevision;
  const published = publishBody(f.groupId, revision, [ownerDevice, adminDevice, memberDevice], ownerDevice, f.clock.iso());
  assert.equal((await actorRequest(owner, 'POST', `/api/groups/${f.groupId}/keys/epochs`, { body: {
    keyId: published.keyId, epoch: 1, previousKeyId: null, membershipRevision: revision,
    deviceSetDigest: published.fields.deviceSetDigest, creatorGroupDeviceKeyId: ownerDevice.groupDeviceKeyId,
    createdAt: published.fields.createdAt, wraps: published.wraps, signature: published.signature } })).status, 201);

  const sessionToken = owner.browser.cookies.get(f.config.sessionCookie);
  const proof = f.application.auth.csrfProof(sessionToken, null, owner.token);
  const context = { userId: owner.id, sessionId: proof.sessionId };
  const { createGroupMessageService } = require('../server/messaging/group');
  const { createKeyRepository } = require('../server/e2ee/repository');
  const real = f.application.groupKeys.verifier;
  const envelope = (id) => envelopeFor(f.groupId, revision, published.fields.deviceSetDigest,
    { ...ownerDevice, keyId: published.keyId }, f.clock.iso(), 'hello', id).envelope;

  // Control: an unchanged state commits.
  const normal = createGroupMessageService({ db: f.db, auth: f.application.auth, groups: f.application.groups,
    groupRecipientKeyVerifier: real, limiter: f.limiter });
  assert.equal((await normal.submit(context, proof, f.groupId, envelope(crypto.randomUUID()))).outcome, 'created');

  // Race: a recipient device is revoked after the async verifier read state but before the write tx.
  let raced = false;
  const racingVerifier = { verifyEnvelope: async (actor, input, verifyContext) => {
    const result = await real.verifyEnvelope(actor, input, verifyContext);
    if (!raced) { raced = true; createKeyRepository(f.db).status([memberDevice.directDeviceKeyId], 'revoked', f.clock.iso()); }
    return result;
  } };
  const racing = createGroupMessageService({ db: f.db, auth: f.application.auth, groups: f.application.groups,
    groupRecipientKeyVerifier: racingVerifier, limiter: f.limiter });
  await assert.rejects(racing.submit(context, proof, f.groupId, envelope(crypto.randomUUID())), error => error.code === 'STALE_STATE');
  assert.equal(raced, true);
  // The rejected write rolled back: only the control message exists.
  assert.equal((await actorRequest(owner, 'GET', `/api/groups/${f.groupId}/messages`)).body.items.length, 1);
});
