import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const serverRoot = fileURLToPath(new URL('../../', import.meta.url));
const e2eeRoot = join(serverRoot, 'src', 'e2ee');
const sources = readdirSync(e2eeRoot).filter((name) => name.endsWith('.ts'));

test('the e2ee entry point exports the protocol API and no test doubles', async () => {
  const exported = Object.keys(await import('../../src/e2ee/index.ts')).sort();
  const direct = [
    'ALGORITHMS', 'BYTE_LENGTHS', 'E2EE_LIMITS', 'E2EE_PROTOCOL', 'ENVELOPE_VERSION_2', 'HPKE_SUITE', 'LABELS', 'RecipientKeyServiceUnavailableError',
    'canonicalJson', 'createRecipientKeyVerifier', 'decodeBase64Url', 'deviceKeyIdFor', 'envelopeV2Fingerprint', 'epochStatement', 'evaluateRecipientKeys',
    'isCanonicalTimestamp', 'isP256PublicKey', 'messageAadV2', 'parseConversationKeyState', 'parseMessageEnvelopeV2', 'parseStoredDeviceKey', 'parseStoredEpoch',
    'planDeviceRegistration', 'planDeviceRevocation', 'planEpochPublication', 'recipientSetDigest', 'registrationStatement', 'validateDeviceRegistration',
    'verifyRecipientKeysSync', 'wrapInfo','validateMessageEdit','editProofHash','parseMessageEditProof',
  ];
  const group = [
    'GROUP_ALGORITHMS', 'GROUP_BYTE_LENGTHS', 'GROUP_ENVELOPE_VERSION', 'GROUP_HPKE_SUITE', 'GROUP_LABELS', 'GROUP_LIMITS', 'GROUP_PROTOCOL',
    'GROUP_REALTIME_PROOF_LABEL', 'groupRealtimeProofStatement',
    'compareGroupRecipients', 'createGroupKeyVerifier', 'evaluateGroupMessage', 'groupDeviceKeyIdFor', 'groupDeviceSetDigest', 'groupDeviceStatement',
    'groupEnvelopeFingerprint', 'groupEpochStatement', 'groupMessageAad', 'groupMessageStatement', 'groupStateDigest', 'groupWrapInfo',
    'importEd25519PublicKey', 'importX25519PublicKey', 'isEd25519PublicKey', 'isGroupDeviceKeyId', 'isGroupDigest', 'isGroupEpochKeyId',
    'isGroupSignature', 'isMembershipRevision', 'isX25519PublicKey', 'parseGroupEpoch', 'parseGroupKeyState', 'parseGroupMessageEnvelope',
    'parseGroupWrappedKey', 'parseStoredGroupDevice', 'planGroupDeviceRegistration', 'planGroupEpochPublication', 'validateGroupDeviceRegistration',
    'verifyGroupDeviceCertification', 'verifyGroupMessageSync', 'verifyGroupSignature',
  ];
  assert.deepEqual(exported, [...direct, ...group].sort());
  const manifest = JSON.parse(readFileSync(join(serverRoot, 'package.json'), 'utf8'));
  assert.equal(manifest.exports['./e2ee'], './src/e2ee/index.ts');
});

test('e2ee sources import only node:crypto, small realtime helpers and the pure shared revision contract, never sockets, AI or tests', () => {
  const allowed = new Set(['node:crypto', '../realtime/validation.ts', '../realtime/adapterCall.ts', '../realtime/logger.ts', '../realtime/contracts.ts','./messageEdits.ts','../../../shared/messageRevisions.ts','../../../shared/groupRealtimeProof.ts']);
  for (const name of sources) {
    const source = readFileSync(join(e2eeRoot, name), 'utf8');
    for (const [, specifier] of source.matchAll(/from\s+'([^']+)'/g)) {
      assert.ok(allowed.has(specifier as string) || /^\.\/[A-Za-z]+\.ts$/.test(specifier as string), `${name} imports ${specifier}`);
    }
  }
  const shared=readFileSync(join(serverRoot,'..','shared','messageRevisions.ts'),'utf8');
  assert.doesNotMatch(shared,/\bimport\b|\brequire\s*\(|process\.env/);
  const proof=readFileSync(join(serverRoot,'..','shared','groupRealtimeProof.ts'),'utf8');
  assert.doesNotMatch(proof,/\bimport\b|\brequire\s*\(|process\.env/);
});

test('no environment variable can enable verification: the only check refuses test-only directories in production', () => {
  for (const name of sources) {
    const uses = [...readFileSync(join(e2eeRoot, name), 'utf8').matchAll(/process\.env\.[A-Z_]+/g)].map((match) => match[0]);
    assert.deepEqual(uses, ['verifier.ts', 'groupVerifier.ts'].includes(name) ? ['process.env.NODE_ENV'] : [], name);
  }
});

test('DATA can require the library from CommonJS in production, and production refuses a test-only directory', () => {
  const script = [
    "const e2ee = require('./src/e2ee/index.ts');",
    "try { e2ee.createRecipientKeyVerifier({ directory: { testOnly: true, loadConversationKeyState() { return null; } } }); console.log('accepted'); }",
    "catch (error) { console.log('refused:' + error.message); }",
    "console.log(typeof e2ee.createRecipientKeyVerifier({ directory: { loadConversationKeyState() { return null; } } }).verifyEnvelope);",
  ].join('\n');
  const result = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '-e', script], {
    cwd: serverRoot, env: { ...process.env, NODE_ENV: 'production' }, encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /refused:A test-only key directory cannot be used in production\./);
  assert.match(result.stdout, /function/);
});
