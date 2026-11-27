/**
 * The genuine production `groupRecipientKeyVerifier`.
 *
 * Implements the DB-5D seam:
 *   `verifyEnvelope(actor, envelope, { conversationId, recipientIds, membershipRevision, fingerprint })`
 * injected through `createApp({ messageOptions: { groupRecipientKeyVerifier } })`.
 *
 * Every decision comes from the DATA-owned group key directory. Directory failures throw, which
 * DATA turns into `503 RECIPIENT_KEYS_UNAVAILABLE`. There is no default, no permissive fallback
 * and no environment switch.
 */
import { callAdapter } from '../realtime/adapterCall.ts';
import type { KeyVerification, RealtimeLogger } from '../realtime/contracts.ts';
import { safeLog, silentLogger } from '../realtime/logger.ts';
import { hasOnlyKeys, isIdentifier, isPlainObject } from '../realtime/validation.ts';
import { parseGroupMessageEnvelope } from './groupEnvelope.ts';
import { evaluateGroupMessage, type GroupKeyContext } from './groupEvaluation.ts';
import {
  GROUP_LIMITS,
  parseGroupKeyState,
  isMembershipRevision,
  type GroupKeyState,
} from './groupProtocol.ts';
import { isAccountId } from './registration.ts';
import { RecipientKeyServiceUnavailableError } from './verifier.ts';

export interface GroupKeyDirectory {
  /** Test doubles set this; production refuses them. */
  readonly testOnly?: boolean;
  loadGroupKeyState(request: { readonly conversationId: string; readonly keyId: string }): unknown;
}

export interface GroupKeyVerifierOptions {
  readonly directory: GroupKeyDirectory;
  readonly logger?: RealtimeLogger;
  /** Deadline for one directory read. Default 1,500 ms: below DATA's 2 s deadline. */
  readonly timeoutMs?: number;
  /** Concurrent verifications per instance. Default 64. */
  readonly maxPending?: number;
}

export interface GroupKeyVerifierHandle {
  verifyEnvelope(actor: unknown, envelope: unknown, context?: unknown): Promise<KeyVerification>;
}

const FINGERPRINT = /^[a-f0-9]{64}$/;

function bounded(name: string, value: number, minimum: number, maximum: number): number {
  if (!Number.isInteger(value) || value < minimum || value > maximum) throw new TypeError(`${name} must be an integer from ${minimum} to ${maximum}.`);
  return value;
}

function parseCallerContext(input: unknown, conversationId: string): Pick<GroupKeyContext, 'recipientIds' | 'membershipRevision' | 'fingerprint'> | null | undefined {
  if (input === undefined) return undefined;
  if (!isPlainObject(input) || !hasOnlyKeys(input, ['conversationId', 'recipientIds', 'membershipRevision', 'fingerprint']) ||
    input.conversationId !== conversationId) return null;
  const result: { recipientIds?: readonly string[]; membershipRevision?: number; fingerprint?: string } = {};
  if (input.recipientIds !== undefined) {
    // A one-member group legitimately has no other recipients; the evaluator still checks the
    // supplied set against the authoritative active members.
    if (!Array.isArray(input.recipientIds) || input.recipientIds.length > GROUP_LIMITS.maxMembers ||
      !(input.recipientIds as unknown[]).every(isIdentifier)) return null;
    result.recipientIds = Object.freeze([...(input.recipientIds as string[])]);
  }
  if (input.membershipRevision !== undefined) {
    if (!isMembershipRevision(input.membershipRevision)) return null;
    result.membershipRevision = input.membershipRevision;
  }
  if (input.fingerprint !== undefined) {
    if (typeof input.fingerprint !== 'string' || !FINGERPRINT.test(input.fingerprint)) return null;
    result.fingerprint = input.fingerprint;
  }
  return result;
}

export function createGroupKeyVerifier(options: GroupKeyVerifierOptions): GroupKeyVerifierHandle {
  if (options === null || typeof options !== 'object') throw new TypeError('Group key verifier options are required.');
  const { directory } = options;
  if (directory === null || typeof directory !== 'object' || typeof directory.loadGroupKeyState !== 'function') {
    throw new TypeError('A GroupKeyDirectory with loadGroupKeyState is required; there is no default.');
  }
  if (directory.testOnly === true && process.env.NODE_ENV === 'production') {
    throw new TypeError('A test-only group key directory cannot be used in production.');
  }
  const logger = options.logger ?? silentLogger;
  if (typeof logger.log !== 'function') throw new TypeError('logger.log must be a function.');
  const timeoutMs = bounded('timeoutMs', options.timeoutMs ?? 1_500, 10, 10_000);
  const maxPending = bounded('maxPending', options.maxPending ?? 64, 1, 10_000);
  const load = directory.loadGroupKeyState.bind(directory);
  let pending = 0;

  const deny = (reason: string): KeyVerification => {
    safeLog(logger, 'info', 'e2ee.group_verification.refused', { reason });
    return { verified: false };
  };
  const unavailable = (reason: string): never => {
    safeLog(logger, 'warn', 'e2ee.group_verification.unavailable', { reason });
    throw new RecipientKeyServiceUnavailableError();
  };

  return Object.freeze({
    async verifyEnvelope(actor: unknown, envelope: unknown, context?: unknown): Promise<KeyVerification> {
      if (!isPlainObject(actor) || !isAccountId(actor.userId)) return deny('actor_invalid');
      const parsed = parseGroupMessageEnvelope(envelope);
      if (!parsed) return deny('envelope_unsupported');
      const caller = parseCallerContext(context, parsed.conversationId);
      if (caller === null) return deny('context_invalid');
      if (pending >= maxPending) return unavailable('capacity');
      pending += 1;
      try {
        const request = Object.freeze({ conversationId: parsed.conversationId, keyId: parsed.encryption.keyId });
        const loaded = await callAdapter(() => load(request), timeoutMs);
        if (!loaded.ok) return unavailable(`directory_${loaded.reason}`);
        if (loaded.value === null) return deny('unknown_conversation');
        const state: GroupKeyState | null = parseGroupKeyState(loaded.value, request);
        if (!state) return unavailable('directory_malformed');
        const check = evaluateGroupMessage(parsed, { actorUserId: actor.userId, conversationId: parsed.conversationId, ...caller }, state);
        return check.verified ? { verified: true } : deny(check.reason);
      } finally {
        pending -= 1;
      }
    },
  });
}
