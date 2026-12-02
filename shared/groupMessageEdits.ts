export const GROUP_EDIT_LIMIT = 20;
export interface GroupEditProof {
  operationId: string;
  revision: number;
  previousHash: string;
  envelopeHash: string;
  signerId: string;
  signature: string;
}

/** Signed by the same group device that authenticated the replacement envelope. */
export function groupEditStatement(conversationId: string, messageId: string, storageId: string, senderId: string,
  proof: Omit<GroupEditProof, 'signature'>): string {
  return JSON.stringify(['secubuzz-group-message-edit', 1, conversationId, messageId, storageId, senderId,
    proof.operationId, proof.revision, proof.previousHash, proof.envelopeHash, proof.signerId]);
}

export function parseGroupEditProof(input: unknown): GroupEditProof | null {
  if (!input || typeof input !== 'object' || Object.getPrototypeOf(input) !== Object.prototype) return null;
  const value = input as GroupEditProof;
  if (Object.keys(value).sort().join(',') !== 'envelopeHash,operationId,previousHash,revision,signature,signerId'
    || typeof value.operationId !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value.operationId)
    || !Number.isSafeInteger(value.revision) || value.revision < 1 || value.revision > GROUP_EDIT_LIMIT
    || typeof value.previousHash !== 'string' || !/^[a-f0-9]{64}$/.test(value.previousHash)
    || typeof value.envelopeHash !== 'string' || !/^[a-f0-9]{64}$/.test(value.envelopeHash)
    || typeof value.signerId !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value.signerId)
    || typeof value.signature !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(value.signature)) return null;
  return value;
}
