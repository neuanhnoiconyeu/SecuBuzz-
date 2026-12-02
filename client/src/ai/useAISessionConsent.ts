import { useCallback, useEffect, useRef, useState } from 'react';
import {
  consentScopeKey, grantSessionConsent, readSessionConsent, readSessionConsentRecord, revokeSessionConsent,
  type AISessionConsentScope,
} from './sessionConsent';

export interface AISessionConsentState {
  /** Explicitly granted for exactly this scope and still within its TTL. */
  readonly granted: boolean;
  /** The user dismissed the consent dialog for this scope without granting. */
  readonly declined: boolean;
  grant(): void;
  revoke(): void;
  decline(): void;
}

/**
 * React binding for the session consent store. `scope` must change identity (new user,
 * session version, provider or policy version) to invalidate; `null` means no authenticated
 * assistant scope, so remote consent can never be granted.
 */
export function useAISessionConsent(scope: AISessionConsentScope | null): AISessionConsentState {
  const key = scope ? consentScopeKey(scope) : '';
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const [granted, setGranted] = useState<boolean>(() => (scope ? readSessionConsent(scope) : false));
  const [declined, setDeclined] = useState(false);

  useEffect(() => {
    const current = scopeRef.current;
    setGranted(current ? readSessionConsent(current) : false);
    setDeclined(false);
  }, [key]);

  useEffect(() => {
    if (!granted) return;
    const current = scopeRef.current;
    const record = current ? readSessionConsentRecord(current) : null;
    if (!record) { setGranted(false); return; }
    const remaining = record.expiresAt - Date.now();
    if (remaining <= 0) { setGranted(false); return; }
    const timer = setTimeout(() => setGranted(false), remaining);
    return () => clearTimeout(timer);
  }, [granted, key]);

  const grant = useCallback(() => {
    const current = scopeRef.current;
    if (!current) return;
    grantSessionConsent(current);
    setGranted(true);
    setDeclined(false);
  }, []);
  const revoke = useCallback(() => {
    revokeSessionConsent();
    setGranted(false);
    setDeclined(false);
  }, []);
  const decline = useCallback(() => setDeclined(true), []);

  return { granted, declined, grant, revoke, decline };
}
