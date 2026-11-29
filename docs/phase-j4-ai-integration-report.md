# Phase J4 — Gemini AI and SecuBot Report

Status: **IMPLEMENTED; VERIFIED LOCALLY WITH MOCKED PROVIDERS; BLOCKED — EXTERNAL SERVICE / OWNER DECISION**

## Implementation

- AI Hub: `client/src/components/ai/AIHub.tsx` with summarize, rewrite, translate, action items,
  explain and @Secu chat; per-request consent for remote mode; copy output and draft review.
- Provider selection: `client/src/ai/demoAIProvider.ts` creates a prepared-example demo provider,
  the same-origin remote provider when all AI readiness flags are set, or a truthful unavailable
  provider.
- Remote client: `remoteAIProvider.ts` posts to `/api/ai/consent` then `/api/ai/requests`; no browser
  key, no Google origin, no demo fallback on remote errors.
- Server: `server/src/ai/*` validates configuration, session/CSRF/Origin, privacy, consent digest,
  quotas, concurrency, breaker, timeout, cancellation and response bounds; Gemini adapter is
  server-side only.
- Durable usage store: `DATA/server/ai/usageStore.js` + migration `0018-ai-usage.sql` (counters,
  leases, consent nonces; no prompts/responses).
- J4 workspace integration: `RealMessengerWorkspace` now mounts the real AI Hub instead of a static
  unavailable-only panel. It uses the configured provider factory; when remote AI is off it shows
  the truthful unavailable state. When `NEXT_PUBLIC_AI_REMOTE_READY=true`, it bootstraps the
  same-origin CSRF meta token needed by the remote provider.
- SecuBot/Afterlife styling is preserved.

## Verification

- AI client tests: `AIHub.test.tsx`, `remoteAIHub.test.tsx`, `useAIWorkspace`, `remoteAIProvider`
  and Messenger AI integration pass in the full client baseline.
- AI server tests: config, request rules, HTTP, Gemini adapter, usage, boundaries and parity pass in
  the server suite (mocked provider only; no network).
- DATA AI usage store tests pass; migration 0018 is applied in v19.
- No billable Google request, external credential, real prompt, decrypted conversation, attachment
  content or private history was sent during Phase J.
- The 37 server TODO cases remain out of scope; no TODO was removed.

## Security/data boundaries

- Explicit consent is required for every remote request and is bound to the exact text/task and
  disclosure version; retries require fresh consent.
- Remote provider rejects Messenger conversation context; AI Hub accepts only user-entered text.
- No conversation-wide summarization, attachment analysis, streaming or automatic context injection.
- Quotas/budget must use real AI Studio project values; no invented limits were applied.
- Model identifier currently configured: `gemini-3.5-flash-lite`; verify it remains available in AI
  Studio before activation. Do not assume historical model names.

## Blockers

- GEMINI_API_KEY, AI_PROJECT_RPM/AI_PROJECT_RPD, AI_CONSENT_SECRET, exact AI_ALLOWED_ORIGINS and
  budget/terms approval are absent.
- Live-provider smoke is not authorized; mocked tests are not live acceptance.
- AI remote remains off in the authoritative runtime.

See `docs/phase-j4-gemini-setup.md`.
