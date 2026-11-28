# Phase K4 Gemini finalization report

Updated: 2026-11-28
Status: **mock-provider acceptance complete; live-provider acceptance pending; remote AI off**

K4 technical follow-up (2026-11-28): the deployment client artifact has now been built and scanned
with synthetic canaries; see `docs/phase-k4-deployment-bundle-security-report.md`. TPM is confirmed
by current provider documentation to mean **input tokens per minute**. The existing schema cannot
persist token reservations, so `docs/phase-k4-tpm-accounting-report.md` proposes migration 0020 for
owner approval. No TPM implementation or live-provider acceptance has occurred. The original
verification counts below are the prior finalization run; the follow-up regression is recorded in
`docs/phase-k4-technical-closure-report.md`.

## Confirmed configuration and actual wiring

The owner supplied the project-specific Free Tier limits for `gemini-3.5-flash-lite`: 15 project RPM, 250,000 project TPM and 500 project RPD. SecuBuzz policy is 3 user RPM, 25 user RPD, two concurrent requests, 8,000 input characters, 2,048 output tokens and a 12,000 ms provider timeout. The model and all request limits except TPM are now staged as non-secret backend values in `compose.yaml`. `AI_REMOTE_ENABLED=false` is explicit there; `NEXT_PUBLIC_AI_REMOTE_READY=false` remains explicit in the frontend. No key or consent secret was added. The backend uses `DATA/server/app.js` to load `loadAiConfig(process.env)` and mounts the AI handler at `/api/ai` before body parsing. The durable store uses the existing SQLite database and migration 0018. Compose validated with `docker compose config --quiet`; no container or volume operation was performed.

The server's `npm run ai:check-config` runs `server/src/ai/checkConfig.ts`, loads an optional `server/.env`, prints a sanitized network-free report and exits nonzero for invalid values. Its tests cover the script, key hiding, exact model allowlist, missing project RPM/RPD, invalid numeric ranges, client-public variable leakage, production consent secret and TLS refusal. An exact K4 configuration test confirms the staged values and `http://localhost:3001` are accepted while the feature stays disabled. The validator does not have an `AI_PROJECT_TPM` setting.

The browser provider posts only to same-origin `/api/ai/consent` and `/api/ai/requests`. Those exact paths were missing from Next's backend rewrite table; both are now routed through the existing validated `AUTH_BACKEND_URL`. No wildcard or CORS route was added. Development uses the explicit loopback origin `http://localhost:3001` with `AUTH_ALLOW_HTTP_LOCAL=true`. Production auth config refuses that override and requires canonical HTTPS origins; the proxy refuses an HTTP backend target in production. Production origin and secure-cookie regression tests passed. Production still needs an exact HTTPS application origin and trusted deployment transport verified by the integration owner.

## Mock-provider acceptance

- **Quota and persistence:** SQLite reserves atomically before provider calls, with one active lease per user and two per project scope; it keeps minute and Pacific-day event counts after release. A new test reached 15 project requests in one sliding minute and 500 in one Pacific day, rejected the next request, verified 25 per user, checked refusals did not increment counts, and recreated the store over the same database. Existing tests cover concurrent workers, failed/timed-out calls counting, nonce replay, breaker behavior and fail-closed store errors. No authoritative database was opened.
- **AI Hub actions:** Chat, summarize, rewrite, translate, action items and explain are exercised by the client and server suites. The UI requires a separate checkbox for each remote request; the server binds a short-lived consent token to session, disclosure and exact request digest, consumes the nonce once, and rejects missing, altered or replayed consent.
- **Failure handling:** Client cancellation, server disconnect, 12-second provider timeout behavior, invalid or oversized input, per-user and project quota exhaustion, provider 429/4xx/5xx, malformed provider responses, unavailable configuration and disabled mode are covered with mock fetches. The provider makes one call and never retries automatically.
- **E2EE boundary:** Remote Messenger handoffs are hidden or refused, and any `conversationId` request is rejected in the client and server. The AI path has no conversation store, attachment upload or decrypt operation. Only text explicitly entered into AI Hub after consent can reach the mock provider. Attachments and conversation contents are never automatically sent.
- **Secrets and logs:** The Gemini key is server-only, held in private configuration fields and sent only in the provider request header. The client uses same-origin routes, never a Google URL or key header. AI logs use event names, codes, duration and token counts; tests inject secret-looking provider errors and assert that keys, prompts, responses, cookies, CSRF values and identities are absent from logs and API errors. The request/response bodies are not stored in the AI quota tables. Static client boundary tests find no Gemini endpoint, key variable or key header in browser code. No credential-bearing production bundle was built or inspected in this run; a deployment artifact review remains part of live acceptance.

## Verification run

| Check | Result |
| --- | --- |
| Server `node --test test/ai/*.test.ts` | 138/138 pass |
| DATA `node --test tests/ai-usage-store.test.js tests/ai-http.test.js` | 7/7 pass |
| Client targeted AI and proxy Jest suites | 120/120 pass; final proxy-only rerun 11/11 pass after the Next rewrite-table assertion |
| DATA `node --test tests/auth-security.test.js` | 32/32 pass |
| Server and client TypeScript checks | pass |
| `docker compose config --quiet` | pass |

All provider calls in these suites used fake keys and mock fetches. No live Gemini request, billing change, deployment, commit, push or merge occurred.

## Pending live-provider acceptance

1. An eligible team member, complying with provider terms, must verify project access to this exact model and Free Tier, confirm the 15 RPM / 250,000 TPM / 500 RPD values in the provider console, review data-use terms and billing state, and obtain the required owner authorization. No real credential should enter the repository or client build variables.
2. TPM is **not durably metered or reserved** by the current code. The 8,000-character input cap does not prove a 250,000-input-TPM guarantee. A schema migration is required for shared token reservation and reconciliation; the proposal awaits owner approval. Provider 429 handling is a fallback, not acceptance of the TPM control.
3. Configure a server-only key, shared 32+ character consent secret, one quota scope per provider project, and exact allowed origin. Run the sanitized config check in the intended environment. For production, verify HTTPS, trusted proxy settings and secure cookies. The synthetic-canary build was inspected; repeat artifact review for the exact deployment build.
4. In an isolated, authorized instance, use synthetic non-sensitive text for a minimal live smoke: consent disclosure, one request and response, quota event, no automatic retry, cancellation, timeout, provider refusal, unavailable state, log redaction and rollback. Do not use E2EE messages or attachments. Record request counts and billing evidence without prompt or output contents.
5. Obtain separate authorization before changing either remote feature flag. Group Management remains on; Group Messaging, LiveKit and unrelated gates remain off. Preserve all existing database volumes.

## Implementation addendum (2026-11-28)

Migration 0020 and the durable TPM implementation have now been completed in the worktree and
mock-verified; this section supersedes the earlier "proposed only" status.

- `docs/phase-k4-migration-0020-implementation.md` documents the additive schema and guards.
- `docs/phase-k4-tpm-implementation-report.md` documents the reservation/reconciliation lifecycle and
  the production token-counter seam.
- `docs/phase-k4-v20-migration-validation.md` records the isolated v20 Docker run (ledger 1-20,
  integrity ok, FK [], restart idempotent).
- `docs/phase-k4-v20-cutover-proposal.md` contains the cold-backup/rollback plan.
- `docs/phase-k4-final-technical-acceptance.md` records the current GO/NO-GO boundaries.

Actual current verification: client 150 suites / 1,612 tests; server 666 tests / 629 pass / 37 TODO;
DATA AI 17/17; migration subset 75/75; light 415/415; attachments 79/79; group batches pass.
The authoritative v19 database was not migrated. Remote AI remains off; a validated production
token counter, credentials, provider terms and an authorized live smoke are still required.

## Authoritative v20 cutover closure (2026-11-28)

The v20 cutover authorized by the owner was executed with a separate-volume strategy:

- cold v19 backup taken outside the repository while services were stopped;
- new `<APPLICATION_VOLUME>` and `<APPLICATION_VOLUME>` volumes restored
  from the verified backup;
- migration 0020 applied only to the restored copy: ledger 1-20, integrity `ok`, FK `[]`,
  historical checksums unchanged, restart idempotent;
- authoritative `compose.yaml` mapping switched to the v20 pair;
- original v19/v16/legacy volumes and pre-cutover images preserved for rollback;
- authoritative synthetic acceptance: 48/48 PASS;
- targeted regression: DATA 256/256, server AI 141/141, client 206/206, TypeScript exit 0.

Remote AI remains **NO-GO** with `AI_REMOTE_ENABLED=false` and
`NEXT_PUBLIC_AI_REMOTE_READY=false`. The production model-specific token counter, provider
credentials/terms/billing, exact HTTPS origin and authorized live smoke remain pending as a separate
eligible-integration-owner task. Group Management stays on (50/20/10); Group Messaging, LiveKit,
Resend and canonical DB6 stay off. See
`docs/phase-k4-authoritative-v20-cutover-report.md` and
`docs/phase-k4-v20-authoritative-acceptance.md`.
