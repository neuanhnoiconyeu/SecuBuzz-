/**
 * Public entry point of the SecuBuzz recipient-key protocol (`secubuzz-realtime-server/e2ee`).
 *
 * DATA hosts the verifier in its own process:
 *
 *   const { createRecipientKeyVerifier } = require('../server/src/e2ee/index.ts');
 *   createApp({ db, messageOptions: { recipientKeyVerifier: createRecipientKeyVerifier({ directory }) } });
 *
 * and calls the synchronous planners inside its write transactions. Test doubles (in-memory
 * directory, HPKE reference, simulated devices) live in `server/test/e2ee/` and are not exported.
 * Specification: docs/e2ee-recipient-key-integration.md.
 */
export { ALGORITHMS, BYTE_LENGTHS, E2EE_LIMITS, E2EE_PROTOCOL, ENVELOPE_VERSION_2, HPKE_SUITE, LABELS } from './protocol.ts';
export type { PublicationRefusal, RegistrationRefusal, RevocationRefusal, VerificationRefusal } from './protocol.ts';
export { canonicalJson, decodeBase64Url, isCanonicalTimestamp } from './codec.ts';
export { deviceKeyIdFor, isP256PublicKey } from './keys.ts';
export { epochStatement, recipientSetDigest, registrationStatement, wrapInfo } from './statements.ts';
export type { WrappedKey } from './statements.ts';
export { envelopeV2Fingerprint, messageAadV2, parseMessageEnvelopeV2 } from './envelope.ts';
export type { EncryptionV2, MessageEnvelopeV2 } from './envelope.ts';
export { parseConversationKeyState, parseStoredDeviceKey, parseStoredEpoch } from './records.ts';
export type { ConversationKeyEpoch, ConversationKeyState, DeviceKeyRecord, DeviceKeyStatus, EpochSummary, StoredDeviceKey } from './records.ts';
export { planDeviceRegistration, planDeviceRevocation, validateDeviceRegistration } from './registration.ts';
export type { RegistrationLookup, RegistrationPlan, RegistrationPolicy, RevocationPlan } from './registration.ts';
export { planEpochPublication } from './epochs.ts';
export type { PublicationContext, PublicationPlan, PublishedEpoch } from './epochs.ts';
export { evaluateRecipientKeys, verifyRecipientKeysSync } from './evaluation.ts';
export type { RecipientKeyCheck, RecipientKeyContext } from './evaluation.ts';
export { createRecipientKeyVerifier, RecipientKeyServiceUnavailableError } from './verifier.ts';
export {validateMessageEdit,editProofHash} from './messageEdits.ts';
export {parseEditProof as parseMessageEditProof} from '../../../shared/messageRevisions.ts';
export type { RecipientKeyDirectory, RecipientKeyVerifierHandle, RecipientKeyVerifierOptions } from './verifier.ts';

// OD-19 group suite (X25519 / Ed25519 / HPKE / AES-256-GCM). Separate from the direct suite.
export {
  GROUP_ALGORITHMS, GROUP_BYTE_LENGTHS, GROUP_ENVELOPE_VERSION, GROUP_HPKE_SUITE, GROUP_LABELS, GROUP_LIMITS, GROUP_PROTOCOL,
  compareGroupRecipients, groupDeviceKeyIdFor, groupDeviceSetDigest, groupDeviceStatement, groupEpochStatement,
  groupStateDigest, groupWrapInfo, importEd25519PublicKey, importX25519PublicKey, isEd25519PublicKey, isGroupDeviceKeyId,
  isGroupDigest, isGroupEpochKeyId, isGroupSignature, isMembershipRevision, isX25519PublicKey, parseGroupEpoch,
  parseGroupKeyState, parseGroupWrappedKey, parseStoredGroupDevice, verifyGroupDeviceCertification, verifyGroupSignature,
} from './groupProtocol.ts';
export type {
  GroupDeviceKeyFields, GroupDeviceRegistration, GroupDeviceStatus, GroupEpochSummary, GroupKeyEpoch, GroupKeyState,
  GroupPublicationRefusal, GroupRecipientDevice, GroupRegistrationRefusal, GroupVerificationRefusal, GroupWrappedKey,
  StoredGroupDevice,
} from './groupProtocol.ts';
export { validateGroupDeviceRegistration, planGroupDeviceRegistration } from './groupRegistration.ts';
export type {
  GroupDecision, GroupRegistrationContext, GroupRegistrationLookup, GroupRegistrationPlan, GroupRegistrationPolicy,
  ValidatedGroupDeviceRegistration,
} from './groupRegistration.ts';
export { planGroupEpochPublication } from './groupEpochs.ts';
export type { GroupPublicationContext, GroupPublicationPlan } from './groupEpochs.ts';
export {
  groupEnvelopeFingerprint, groupMessageAad, groupMessageStatement, parseGroupMessageEnvelope,
} from './groupEnvelope.ts';
export type { EncryptionV3, GroupMessageAadFields, GroupMessageEnvelope } from './groupEnvelope.ts';
export { evaluateGroupMessage, verifyGroupMessageSync } from './groupEvaluation.ts';
export type { GroupKeyCheck, GroupKeyContext } from './groupEvaluation.ts';
export { createGroupKeyVerifier } from './groupVerifier.ts';
export type { GroupKeyDirectory, GroupKeyVerifierHandle, GroupKeyVerifierOptions } from './groupVerifier.ts';
export { GROUP_REALTIME_PROOF_LABEL, groupRealtimeProofStatement } from '../../../shared/groupRealtimeProof.ts';
