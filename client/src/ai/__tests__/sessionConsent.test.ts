import {
  AI_SESSION_CONSENT_KEY, AI_SESSION_CONSENT_TTL_MS, createMemoryConsentStorage, grantSessionConsent,
  readSessionConsent, readSessionConsentRecord, revokeSessionConsent, consentScopeKey,
  type AISessionConsentScope,
} from '../sessionConsent';

const base = (overrides: Partial<AISessionConsentScope> = {}): AISessionConsentScope => ({
  userId: 'user-a', sessionVersion: 1, provider: 'gemini', purpose: 'assistant',
  policyVersion: 'gemini-free-tier-2026-11-v1', ...overrides,
});

test('a grant applies only to the exact user, session, provider, purpose and policy version', () => {
  const storage = createMemoryConsentStorage();
  expect(grantSessionConsent(base(), storage, 0)).toBe(true);
  expect(readSessionConsent(base(), storage, 0)).toBe(true);
  for (const changed of [base({ userId: 'user-b' }), base({ sessionVersion: 2 }), base({ policyVersion: 'next-version' })]) {
    expect(readSessionConsent(changed, storage, 0)).toBe(false);
  }
  expect(consentScopeKey(base())).not.toBe(consentScopeKey(base({ userId: 'user-b' })));
});

test('no consent exists by default and invalid scopes can never grant', () => {
  const storage = createMemoryConsentStorage();
  expect(readSessionConsent(base(), storage, 0)).toBe(false);
  expect(grantSessionConsent(null, storage, 0)).toBe(false);
  expect(grantSessionConsent(base({ userId: '' }), storage, 0)).toBe(false);
  expect(storage.getItem(AI_SESSION_CONSENT_KEY)).toBeNull();
});

test('revoking clears the grant for every read', () => {
  const storage = createMemoryConsentStorage();
  grantSessionConsent(base(), storage, 0);
  revokeSessionConsent(storage);
  expect(readSessionConsent(base(), storage, 0)).toBe(false);
  expect(readSessionConsentRecord(base(), storage, 0)).toBeNull();
});

test('the grant expires after the bounded TTL and is removed', () => {
  const storage = createMemoryConsentStorage();
  grantSessionConsent(base(), storage, 1_000);
  const record = readSessionConsentRecord(base(), storage, 1_000);
  expect(record).toEqual(expect.objectContaining({ userId: 'user-a', expiresAt: 1_000 + AI_SESSION_CONSENT_TTL_MS }));
  expect(readSessionConsent(base(), storage, 1_000 + AI_SESSION_CONSENT_TTL_MS - 1)).toBe(true);
  expect(readSessionConsent(base(), storage, 1_000 + AI_SESSION_CONSENT_TTL_MS)).toBe(false);
  expect(storage.getItem(AI_SESSION_CONSENT_KEY)).toBeNull();
});

test('malformed or tampered records are rejected and cleared on read', () => {
  for (const raw of ['not json', '{}', JSON.stringify({ v: 99, userId: 'user-a' })]) {
    const storage = createMemoryConsentStorage({ [AI_SESSION_CONSENT_KEY]: raw });
    expect(readSessionConsent(base(), storage, 0)).toBe(false);
  }
});

test('a storage failure never throws', () => {
  const throwing = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('denied'); },
    removeItem() { throw new Error('denied'); },
  };
  expect(() => grantSessionConsent(base(), throwing, 0)).not.toThrow();
  expect(readSessionConsent(base(), throwing, 0)).toBe(false);
  expect(() => revokeSessionConsent(throwing)).not.toThrow();
});
