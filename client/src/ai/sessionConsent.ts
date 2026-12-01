/**
 * Session-scoped consent for the remote (@Secu + Google Gemini) assistant.
 *
 * This is a client UX grant only: every AI request still obtains a fresh, server-issued,
 * request-bound consent token through `RemoteAIProvider` → `/api/ai/consent`. The grant is
 * scoped to the authenticated user, auth session version, provider, assistant purpose and the
 * disclosure/policy version, and is stored in tab-scoped `sessionStorage` with a bounded TTL —
 * never indefinite `localStorage`. Any scope change (account switch, sign-out, session rotation,
 * policy/provider change) or expiry invalidates it.
 */

export const AI_SESSION_CONSENT_VERSION = 1;
export const AI_SESSION_CONSENT_KEY = 'secubuzz.ai.session-consent.v1';
/** Bounded to the auth session length (AUTH_SESSION_TTL_SECONDS = 8h); never indefinite. */
export const AI_SESSION_CONSENT_TTL_MS = 8 * 60 * 60 * 1000;

export type AIConsentProvider = 'gemini';
export type AIConsentPurpose = 'assistant';

export interface AISessionConsentScope {
  readonly userId: string;
  readonly sessionVersion: number;
  readonly provider: AIConsentProvider;
  readonly purpose: AIConsentPurpose;
  readonly policyVersion: string;
}

export interface AISessionConsentRecord extends AISessionConsentScope {
  readonly v: number;
  readonly grantedAt: number;
  readonly expiresAt: number;
}

export interface ConsentStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const fallback = new Map<string, string>();
const memoryStorage: ConsentStorage = {
  getItem: key => (fallback.has(key) ? fallback.get(key)! : null),
  setItem: (key, value) => { fallback.set(key, value); },
  removeItem: key => { fallback.delete(key); },
};

/** Test seam: an isolated storage that never touches a real browser. */
export function createMemoryConsentStorage(seed: Record<string, string> = {}): ConsentStorage {
  const map = new Map(Object.entries(seed));
  return {
    getItem: key => (map.has(key) ? map.get(key)! : null),
    setItem: (key, value) => { map.set(key, value); },
    removeItem: key => { map.delete(key); },
  };
}

function defaultStorage(): ConsentStorage {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const probe = '__secubuzz_consent_probe__';
      window.sessionStorage.setItem(probe, '1');
      window.sessionStorage.removeItem(probe);
      return window.sessionStorage;
    }
  } catch {
    // Private mode / disabled storage: fall back to in-memory (still bounded to this process).
  }
  return memoryStorage;
}

export function isValidConsentScope(scope: AISessionConsentScope | null | undefined): scope is AISessionConsentScope {
  return Boolean(scope) && typeof scope!.userId === 'string' && scope!.userId.length > 0 &&
    Number.isInteger(scope!.sessionVersion) && scope!.sessionVersion >= 0 &&
    scope!.provider === 'gemini' && scope!.purpose === 'assistant' &&
    typeof scope!.policyVersion === 'string' && scope!.policyVersion.length > 0;
}

/** Stable identity for the scope; any field change produces a different key. */
export function consentScopeKey(scope: AISessionConsentScope): string {
  return [AI_SESSION_CONSENT_VERSION, scope.userId, scope.sessionVersion, scope.provider, scope.purpose, scope.policyVersion].join('|');
}

function matches(record: AISessionConsentRecord, scope: AISessionConsentScope): boolean {
  return record.v === AI_SESSION_CONSENT_VERSION && record.userId === scope.userId &&
    record.sessionVersion === scope.sessionVersion && record.provider === scope.provider &&
    record.purpose === scope.purpose && record.policyVersion === scope.policyVersion;
}

function parseRecord(raw: string | null): AISessionConsentRecord | null {
  if (!raw) return null;
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return null; }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.v !== AI_SESSION_CONSENT_VERSION || typeof record.userId !== 'string' ||
    !Number.isInteger(record.sessionVersion) || (record.provider !== 'gemini') || (record.purpose !== 'assistant') ||
    typeof record.policyVersion !== 'string' || typeof record.grantedAt !== 'number' || typeof record.expiresAt !== 'number') return null;
  return record as unknown as AISessionConsentRecord;
}

/** The live record for exactly this scope, or `null` when absent, mismatched, or expired. */
export function readSessionConsentRecord(scope: AISessionConsentScope | null | undefined,
  storage: ConsentStorage = defaultStorage(), now: number = Date.now()): AISessionConsentRecord | null {
  if (!isValidConsentScope(scope)) return null;
  let raw: string | null;
  try { raw = storage.getItem(AI_SESSION_CONSENT_KEY); } catch { return null; }
  const record = parseRecord(raw);
  if (!record || !matches(record, scope)) return null;
  if (record.expiresAt <= now) {
    try { storage.removeItem(AI_SESSION_CONSENT_KEY); } catch { /* ignore */ }
    return null;
  }
  return record;
}

export function readSessionConsent(scope: AISessionConsentScope | null | undefined,
  storage: ConsentStorage = defaultStorage(), now: number = Date.now()): boolean {
  return readSessionConsentRecord(scope, storage, now) !== null;
}

/** Records an explicit grant for this scope. Returns `false` for an invalid scope. */
export function grantSessionConsent(scope: AISessionConsentScope | null | undefined,
  storage: ConsentStorage = defaultStorage(), now: number = Date.now()): boolean {
  if (!isValidConsentScope(scope)) return false;
  const record: AISessionConsentRecord = {
    v: AI_SESSION_CONSENT_VERSION,
    userId: scope.userId,
    sessionVersion: scope.sessionVersion,
    provider: scope.provider,
    purpose: scope.purpose,
    policyVersion: scope.policyVersion,
    grantedAt: now,
    expiresAt: now + AI_SESSION_CONSENT_TTL_MS,
  };
  try { storage.setItem(AI_SESSION_CONSENT_KEY, JSON.stringify(record)); return true; }
  catch { return false; }
}

/** Explicit revocation; safe to call when nothing is stored. */
export function revokeSessionConsent(storage: ConsentStorage = defaultStorage()): void {
  try { storage.removeItem(AI_SESSION_CONSENT_KEY); } catch { /* ignore */ }
}
