# Phase K4 - Gemini AI Activation Readiness

Status: **IMPLEMENTED AND VERIFIED LOCALLY WITH MOCKED PROVIDERS; REMOTE AI DISABLED / BLOCKED ON OWNER CREDENTIALS AND TERMS**

No billable Google request was made in Batch 3. No API key was requested in chat or written to the
repository.

## 1. Actual implementation audit

- Client AI Hub: `client/src/components/ai/AIHub.tsx`, `client/src/ai/*`.
- Provider factory: `createAIProvider` selects demo, remote, or truthful unavailable mode from
  build/runtime flags; the real authenticated workspace now mounts the AI Hub.
- Remote client: `client/src/ai/remoteAIProvider.ts` calls only same-origin
  `/api/ai/consent` and `/api/ai/requests`; it never contacts Google.
- Server: `server/src/ai/{config,gemini,http,service,consent,privacy,prompts,usage}.ts`.
- Durable store: `DATA/server/ai/usageStore.js` over SQLite migration `0018-ai-usage.sql`.
- DATA mounts `/api/ai` before body parsing and supplies its session resolver, CSRF verifier and
  durable usage store (`DATA/server/app.js:42-84`).

Supported actions: `chat`, `summarize`, `rewrite`, `translate`, `action_items`, `explain`.
`AI_TONES` are Friendly/Professional/Concise; translation targets are Spanish/French/Vietnamese.

## 2. Verified controls

| Control | Actual result |
| --- | --- |
| Provider adapter | One `generateContent` call per request, fixed Google endpoint, no retry/fallback/model switch |
| Consent | Server-issued token bound to session, exact payload digest and disclosure version; 60 s expiry; one-time nonce |
| E2EE extraction | Messenger-context requests refused client/server-side; no automatic conversation/file content |
| Session/CSRF/Origin | Server session resolver, CSRF verifier and exact Origin allowlist; fail closed |
| Quota | Durable SQLite reservations/leases, user/project per-minute/day, one active request per user and project concurrency bound |
| Timeout/cancel | Server 12 s default below client 15 s deadline; abort propagates; failures counted |
| Errors | Fixed client/server error codes; no provider text, prompts, outputs, keys or tokens logged |
| Secret handling | Key/consent secret private fields, excluded from JSON/inspection; `NEXT_PUBLIC_*` Gemini key rejected |
| Availability UI | Truthful unavailable state when flags/credentials absent; no demo fallback on remote error |

Targeted tests: client AI **84/84 PASS**, server AI **137/137 PASS**; full client/server baselines
remain 1,610 tests and 625 pass/37 TODO/0 fail respectively. Tests use mocked providers and make no
network call.

## 3. Provider/model verification

Official Google AI documentation was checked on 2026-11-27:

- `https://ai.google.dev/gemini-api/docs/models`
- The configured `gemini-3.5-flash-lite` is listed as a stable Gemini 3.5 Flash-Lite model code.

This confirms the model name is documented, not that the owner's AI Studio project has access, quota,
billing or regional availability. Verify project access in AI Studio. Prices and actual RPM/RPD are
not inferred here; use the project's AI Studio rate-limit page and billing console.

## 4. Exact required environment variables

Server-only:

```text
AI_REMOTE_ENABLED=true
AI_PROVIDER=gemini
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_API_KEY=<secret, 20-512 printable chars, no whitespace>
AI_PROJECT_RPM=<real AI Studio project RPM>
AI_PROJECT_RPD=<real AI Studio project RPD>
AI_CONSENT_SECRET=<32-512 chars, shared across API processes>
AI_ALLOWED_ORIGINS=<exact HTTPS origin(s), comma-separated>
AI_QUOTA_SCOPE=<1-64 letters/digits/dot/underscore/hyphen>
```

Optional bounded policy:

```text
AI_USER_RPM=3
AI_USER_RPD=25
AI_MAX_CONCURRENT=2
AI_MAX_INPUT_CHARS=8000
AI_MAX_OUTPUT_TOKENS=2048
AI_TIMEOUT_MS=12000
AI_SESSION_COOKIE=<APPLICATION_VOLUME>
```

Client build flag: `NEXT_PUBLIC_AI_REMOTE_READY=true` only after server configuration. Never place
Gemini or consent secrets in `NEXT_PUBLIC_*`.

## 5. Provider setup and bounded policy

1. Create/confirm a Google AI Studio project and Gemini API key.
2. Confirm access to `gemini-3.5-flash-lite`; record the actual project RPM/RPD and a budget/alerts
   policy. Do not copy guessed values.
3. Generate a random consent secret (32+ characters) and store all secrets in the server/platform
   secret store.
4. Set exact origins (for local development only, the exact `http://localhost:3001` origin; production
   must be HTTPS).
5. Run `npm run ai:check-config` in `server/`; it is sanitized, network-free and does not print secret
   values.
6. Recommended first policy: user 3 RPM / 25 RPD, concurrency 2, input 8,000 chars, output 2,048
   tokens, timeout 12,000 ms. These are SecuBuzz policy defaults, not Google quotas.
7. Only after owner terms/budget approval, enable in a restricted instance and run a minimal live
   smoke.

## 6. Minimal synthetic live-smoke plan (not executed)

- Use a disposable/synthetic instance and a non-sensitive phrase such as `Summarize: The meeting is
  Tuesday at 10.`
- Confirm consent disclosure is displayed; issue consent; one `summarize` request; verify response,
  no plaintext in logs, one usage reservation and no automatic retry.
- Exercise cancel, timeout, provider failure, quota refusal and a Messenger-context rejection.
- Do not use owner messages, attachment contents or real secrets.
- Record provider project/model, status counts and cost/budget evidence without prompts/outputs.
- Keep the authoritative runtime off until this and owner approval are complete.

## 7. Activation and rollback

Activation:

1. Owner approves credentials, provider terms/data disclosure, budget, project RPM/RPD and a live
   smoke.
2. Configure server secrets and exact origins; run config check.
3. Recreate the intended application environment with `AI_REMOTE_ENABLED=true` and
   `NEXT_PUBLIC_AI_REMOTE_READY=true`.
4. Verify feature status/provider UI, consent, one bounded request, refusal paths and logs.
5. Monitor quota, breaker, latency and error counts.

Rollback:

1. Set `AI_REMOTE_ENABLED=false` and `NEXT_PUBLIC_AI_REMOTE_READY=false`; recreate.
2. Revoke/rotate the Gemini key if exposure is suspected.
3. Preserve usage store counters (do not refund historical reservations) and logs without secrets.
4. Verify AI Hub shows unavailable and no request can reach Google.

## 8. Remaining blockers

- Owner-provided key, project model access, real RPM/RPD, budget/terms and live-smoke authorization.
- Exact production origins and secret storage.
- No independent provider-terms review is claimed.

## 9. Production token-counter integration (2026-11-28)

- Implemented `GeminiInputTokenCounter` in `server/src/ai/tokens.ts` through the existing
  `AiInputTokenCounter` seam.
- Uses the fixed model `:countTokens` endpoint, server-only API key, exact system instruction/user
  contents, no retries, bounded response and a conservative 5% + 16 token reservation margin.
- Wired as the default counter in `DATA/server/app.js` when AI is enabled and a server key is
  configured; injected mock counters still override it.
- Mock-fetch tests cover request shape, fixed endpoint, key header, 200 parsing, non-200, malformed,
  oversized and aborted signals. No real provider request or credential was used.
- Server AI: **144/144 PASS**; client AI: **102/102 PASS**; DATA AI: **17/17 PASS**.
- Live AI remains **NO-GO** pending owner credentials, provider terms/billing, model/quota access,
  exact HTTPS origin, authorized live smoke and separate activation.
