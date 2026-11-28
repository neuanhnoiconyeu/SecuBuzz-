# Phase K4 - TPM Implementation Report

Status: **DURABLE TPM/RPM/RPD/CONCURRENCY IMPLEMENTED AND MOCK-VERIFIED; LIVE AI DISABLED**

## 1. Components

- `DATA/server/database/migrations/0020-ai-input-tpm.sql` — additive schema and guards.
- `DATA/server/ai/usageStore.js` — durable SQLite reservations, reconciliation, clock, invariants and
  preflight attempts.
- `server/src/ai/usage.ts` — shared store contract, MemoryAiUsageStore and breaker.
- `server/src/ai/tokens.ts` — `AiInputTokenCounter`/`AiTokenPreflight` abstraction and strict parser.
- `server/src/ai/service.ts` — preflight -> token count -> atomic reserve -> provider -> reconcile.
- `server/src/ai/http.ts` — refuses to construct a service without resolver, CSRF, durable store and
  token counter.
- `DATA/server/app.js` — accepts an injected `aiTokenCounter` with the authoritative session/CSRF
  adapters and SQLite usage store.

## 2. Request lifecycle

1. Parse request, enforce privacy and explicit consent.
2. Consume the one-time consent nonce.
3. Admit a durable count-only preflight attempt (bounded at 4x user/scope RPM/RPD) before token work.
4. Count the exact generated prompt through the `AiInputTokenCounter` abstraction; failure/abort
   fails closed.
5. Strictly validate estimated/counted/reserved token values against project TPM; reservation must
   cover the counted input.
6. In one `BEGIN IMMEDIATE` transaction check clock, prune, RPM/RPD, concurrency and TPM, then insert
   the event/lease/token reservation.
7. Call the provider once with cancellation and the configured timeout.
8. Reconcile reported `promptTokenCount`, or record unknown on failure/cancel/timeout; retain the
   reservation, release only the lease.
9. Return a bounded response or a fixed safe error.

## 3. Conservative behavior

- Cancellation, timeout, disconnect, malformed provider response and provider error record
  `token_state=unknown` and retain the full reserved input debit.
- A crash after reservation leaves the durable token debit; an expired lease no longer blocks
  concurrency, but the event remains for its minute.
- Reported usage smaller than the reservation is never refunded.
- Reported usage above the reservation marks the scope invariant and fails new admissions until
  review.
- Missing event, conflicting reconciliation, invalid quota state and backward clock movement mark a
  durable invariant failure.
- Historical events without token fields are conservatively debited in any remaining minute window.
- Preflight attempts are durable and no prompt/response/credential content is stored.

## 4. Configuration and provider seam

Confirmed policy is staged in `compose.yaml` with `AI_REMOTE_ENABLED=false` and
`NEXT_PUBLIC_AI_REMOTE_READY=false`:

```text
AI_PROJECT_RPM=15
AI_PROJECT_TPM=250000
AI_PROJECT_RPD=500
AI_USER_RPM=3
AI_USER_RPD=25
AI_MAX_CONCURRENT=2
AI_MAX_INPUT_CHARS=8000
AI_MAX_OUTPUT_TOKENS=2048
AI_TIMEOUT_MS=12000
```

The token counter is an explicit abstraction. Tests use deterministic mock counters only. No real
Gemini credential, request or provider `countTokens` call was used. A production/eligible integration
must inject a validated model-specific counter through the existing `aiTokenCounter` dependency seam
before live activation; the handler fails closed with `AI_NOT_CONFIGURED` if it is absent.

## 5. Actual tests

- Server AI: **141/141 PASS**, including token parser boundary tests, config, consent, privacy,
  quota/breaker, timeout/cancel, malformed provider responses and log redaction.
- DATA AI: **17/17 PASS** — 249999/250000/250001 TPM, 15 RPM/500 RPD, 3/25 user policy,
  concurrent workers, restart, reconciliation, unknown/over/missing/clock and preflight abuse.
- Migration subset: **75/75 PASS**.
- Full server: **666 tests, 629 pass, 37 TODO, 0 fail**.
- Client AI tests: **84/84 PASS**; full client remains 1,612 tests.
- Isolated v20 Docker: migration count 20, integrity `ok`, FK `[]`, restart idempotent.

## 6. Security boundaries and blockers

- Remote AI remains **NO-GO** until live credentials, provider terms, project/model access, exact
  HTTPS origin, a validated production token counter and an authorized synthetic live smoke.
- No provider fallback/retry/model switch/key exposure or prompt/response persistence was added.
- SQLite `AI_QUOTA_SCOPE` must represent one Google project across all workers/keys.
- The fixed migration policy upper bound is 250000 TPM; changing it needs a reviewed forward
  migration.
- The authoritative v19 database was not migrated.

## 7. Production counter follow-up (2026-11-28)

The previously missing production counter is now implemented as `GeminiInputTokenCounter` and
wired through DATA's existing `aiTokenCounter` seam when remote AI is enabled. It is mock-verified
with no live Google request. Live activation remains blocked on credentials/terms/model access,
project RPM/RPD/TPM confirmation, exact HTTPS origin and an authorized synthetic live smoke.
