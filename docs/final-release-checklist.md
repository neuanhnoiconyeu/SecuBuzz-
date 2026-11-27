# SecuBuzz — Final Release Checklist & Runbook

Status: release preparation only. Nothing was committed, deployed or activated.

## 1. Release gates (keep as-is for the restricted submission)

| Gate | Value | Meaning |
| --- | --- | --- |
| `GROUPS_API_ENABLED` | `true` | Group management only (GR-GROUP-MANAGEMENT-2026-11-23) |
| `GROUP_MESSAGING_ENABLED` | `false` | Public group messaging not approved |
| `ATTACHMENTS_API_ENABLED` | `false` | Canonical DB-6B API off; main encrypted path active |
| `AI_REMOTE_ENABLED` | `false` | AI backend mounted but disabled |
| `LIVEKIT_ENABLED` | `false` | Direct calls disabled |
| `NEXT_PUBLIC_AI_REMOTE_READY` | `false` | Client AI remote off |
| `NEXT_PUBLIC_LIVEKIT_ENABLED` / `NEXT_PUBLIC_DIRECT_CALLS_ENABLED` | `false` | Client media off |

OP-10 and the `GROUP-MESSAGING` Gate_Record remain unapproved. MVP-SR-004 remains an owner decision.

## 2. Verification evidence (this candidate)

- Client Jest `npm run test:ci`: 132 suites, 1392/1392 pass.
- Server `npm test`: 653 tests, 616 pass, 0 fail, 37 todo (A1 placeholders not counted).
- DATA core + AI slice: 268/268; repository 106/106; migrations/store 31/31; atomicity 3/3 (prior).
- Browser: submission MVP 43/43; direct E2EE 40/40; 0 runtime errors; 0 plaintext leaks.
- Docker public-default smoke: health 200, HSTS, `__Host-` Secure cookies, origin 403, feature-status,
  group create 201, group message 503, `/api/ai/consent` 503 `AI_DISABLED`, `/api/calls/token` 401
  unauth, Caddy UID 1000, restart persistence, migration 15.
- Production-image HTTPS browser E2E: **blocked** (trust prerequisite D7); not substituted.

## 3. Capability matrix (concise)

IMPLEMENTED AND VERIFIED: auth, direct messaging/E2EE, realtime, encrypted attachments (main), File
Center, group management, group E2EE messaging (isolated), AI remote (mocked), direct 1:1
voice/video/screen (local), durable AI quotas.

DISABLED BY RELEASE GATE: group messaging, AI remote, direct calls (client+server flags).

BLOCKED — OWNER DECISION: Group Voice Rooms (`authorizeRoom`), MVP-SR-004, trusted HTTPS verification.

DEFERRED: AI streaming, AI file/document analysis, conversation summarization, media E2EE, call history,
canonical DB-5/DB-6, A1 format-2, Node 26, Task 8.54/F01, enterprise scale, sent-file deletion.

## 4. Git readiness (do not commit in this batch)

Changed-file inventory (high level): pre-existing OD-19/MVP/remediation tree + this batch's AI mount,
migration 0015, durable store, AI tests, migration/test-support/doc updates, and the new completion docs.

Proposed commit groups:
1. **feat(ai): mount authenticated AI API in the DATA runtime** — `DATA/server/app.js`,
   `DATA/server/ai/usageStore.js`.
2. **feat(db): durable AI usage migration** — `DATA/server/database/migrations/0018-ai-usage.sql`,
   migration/schema snapshot test updates, `DATA/docs/{schema,migrations}.md`.
3. **test(ai): durable store + mounted HTTP integration** — `DATA/tests/ai-usage-store.test.js`,
   `DATA/tests/ai-http.test.js`.
4. **docs: final MVP completion** — `docs/final-*.md`, `docs/cloud-deployment.md`, `docs/livekit.md`.

Proposed messages: `feat(ai): mount Gemini API with durable usage quotas`;
`test(ai): cover durable quotas and mounted endpoints`; `docs: final MVP completion evidence`.

PR description: summarize AI mounting + durable store + verification, note gates unchanged, deferrals,
and the blocked production HTTPS browser E2E.

Exclude from commits: `client/tmp/`, `client/tsconfig.tsbuildinfo`, `railway.toml` (if local-only), test
evidence JSON/logs. No secrets, databases or private keys. Do not delete unrelated files.

Risks: `DATA/server/app.js` route ordering (AI mounted before body parsing — verified); migration adds
tables only (verified fresh/upgrade); client test budget changes are test-only.

## 5. Railway runbook (execute only after authorization)

1. **Repository/branch**: deploy `neuanhnoiconyeu/SecuBuzz-` from the reviewed branch (merge to `main`
   only after PR review).
2. **Service**: one Railway application service, one replica (SQLite + in-process realtime).
3. **Build**: root `Dockerfile` (Caddy → DATA/realtime :5000 + Next :3001).
4. **Volume**: mount a persistent volume at `/data`.
5. **Paths**: `DB_PATH=/data/sqlite/database.sqlite`, `ATTACHMENT_STORAGE_DIR=/data/attachments`.
6. **Domain/origins**: set the exact HTTPS `AUTH_ALLOWED_ORIGINS`, no trailing slash/wildcard;
   `AUTH_TRUST_PROXY_IPS=127.0.0.1`.
7. **Secrets (server-only)**: `AUTH_*` as required; AI (`GEMINI_API_KEY`, `AI_CONSENT_SECRET`, project
   quotas) and LiveKit (`LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`) only when enabling those features.
8. **AI**: keep `AI_REMOTE_ENABLED=false` initially; when approved add provider key, quotas, exact
   `AI_ALLOWED_ORIGINS`, and set the build arg `NEXT_PUBLIC_AI_REMOTE_READY=true`.
9. **LiveKit**: keep `LIVEKIT_ENABLED=false`; when approved add the external `wss://` URL, credentials,
   and build args `NEXT_PUBLIC_LIVEKIT_ENABLED`/`NEXT_PUBLIC_DIRECT_CALLS_ENABLED` + `NEXT_PUBLIC_LIVEKIT_URL`.
10. **Health**: `/healthz` 200; container starts at migration 15.
11. **First deploy**: restricted configuration (all optional features off).
12. **Staged activation**: only after owner decisions and acceptance; one feature per change.
13. **Smoke**: health, login/cookies, origin 403, feature-status, group management, messaging disabled
    503, AI/LiveKit disabled 503/401, restart persistence.
14. **Rollback**: redeploy the previous image; migrations are forward-only — restore `sqlite-data` and
    `private-storage` together from a cold backup before running older code (ledger mismatch is
    otherwise intentional).
15. **Backup**: cold backup with no open writers of both `/data/sqlite` and `/data/attachments`; restore
    into fresh volumes first.

## 6. Recommendations

- Restricted submission MVP: **GO** (current defaults).
- Group messaging enabled: **CONDITIONAL GO** (OP-10 + Gate_Record + owner).
- AI Remote: **CONDITIONAL GO** (credentials/budget, live smoke, approval).
- Direct calls: **CONDITIONAL GO** (external LiveKit, hardware acceptance, approval; not media E2EE).
- Full public MVP: **NO-GO** until approvals.
- Canonical DB-5/DB-6: **NO-GO / deferred**.

## Phase H — Afterlife V3 UI/UX

- Status: design layer implemented; **pixel-level visual acceptance NOT VERIFIED** (implementer cannot view
  images). Auth routes (`/login`, `/signup`, `/forgot-password`, `/reset-password`) render with the Afterlife
  layer; screenshots at `client/tmp/phaseH-shots/`.
- Verified: client type-check/lint/build; `test:ci` 134 suites / 1399 tests; no backend/security changes;
  decorative fake window controls removed.
- Partial/deferred: bespoke redesign of Friends/Groups/Profile/Settings/File Center/Calls (inherit tokens);
  formal WCAG/performance audit; authenticated screenshots; raster pixel asset expansion.
- Do not mark visual acceptance or deployment complete until the owner reviews the screenshots and the
  pre-existing security/deployment blockers are resolved.

## Phase H2 — Auth reconstruction (partial)

- Auth presentation structurally rebuilt (`AuthExperience`, `AfterlifeScene`, `ChromeEmblem`,
  `afterlife-auth.css`): full-viewport pixel scene, chrome emblem, framed panel with corrected spacing,
  unified SecuBuzz Afterlife V3 branding, mobile/light/reduced-motion variants.
- Healthy local config verified (dev stack register 201 / login 200); 14 screenshots incl. authenticated
  Messenger/AI/Friends/Groups/Files/Settings in `client/tmp/phaseH2-shots/`.
- Tests/build: type-check/lint/build PASS; client 134 suites / 1399 tests PASS.
- **Not complete**: Messenger and remaining screens are not reconstructed; Motion/Animate UI/React Bits
  integration BLOCKED by npm registry TLS. Visual acceptance BLOCKED (no image input). Do not mark H2
  done or activate/deploy.
