# Phase I — Regression and Release Readiness (I11)

## A. Frontend verification

| Command | Result | Log |
| --- | --- | --- |
| `npx tsc --noEmit` | **PASS** | terminal |
| `npm run lint` | **PASS** (0 warnings/errors) | terminal |
| `npm run build` | **PASS** | `client/tmp/phase-i-build-final.log` |
| `npm run test:ci` | **134 suites / 1399 tests PASS** | `client/tmp/phase-i-client-final.log` |
| `npm run test:e2ee:browser` | **40/40 PASS** (final rerun) | `client/tmp/phase-i-browser-e2ee-final.log` |
| `node scripts/verify-submission-mvp.cjs` | **43/43 PASS** (final rerun) | `client/tmp/phase-i-browser-submission-final.log` |

No test assertion was weakened. No test file was changed in Phase I. The only intentional test-facing
changes were DOM/assistive contracts preserved by design (see checkpoint).

The E2EE suite initially caught two real layout regressions introduced during reconstruction:
1. real chat content height clipped the composer at 1280×720;
2. mobile advanced settings became inaccessible when the sidebar collapsed.
Both were fixed; the suite returned to 40/40.

The disposable screenshot copy of the submission flow passed 40 checks and captured the new screenshot
states, then timed out on the final post-restart `Chats` locator. The supported suite was re-run
independently and passed all 43 checks; the flake is recorded, not hidden.

## B. Backend regression

| Command | Result |
| --- | --- |
| `server: npm run type-check` | **PASS** |
| `server: node --test test/db5_db6.test.cjs` | **1/1 PASS** |

No server, DATA, authentication, password-recovery, CSRF, E2EE or authorization code was changed in
Phase I. Client password-reset/auth coverage is included in the 1399-test suite.

## C. Migration fixture investigation (independent)

**Exact result:** targeted DATA suite (5 files) = **53 pass / 3 fail**.
Log: `client/tmp/phase-i-data-migrations.log`.

### The three failures

1. `migrations.test.js` — “fresh initialization applies ordered migrations…” expects versions
   `1..13`, actual `1..16`.
2. `baseline-checksums.test.js` — “baseline test and support files hash to the manifest…” reports
   pre-existing edits to `auth-migrations.test.js`, `e2ee-migrations.test.js` and the expected-migration
   lists in conversations/messaging/social/migrations test files; the historical d7cd40a manifest was
   itself modified in the worktree.
3. `baseline-checksums.test.js` — “messaging checkpoint exceptions…” reports the same pre-existing
   `e2ee-migrations.test.js` edit.

### Evidence that this is fixture drift, not a migration defect

- `git status --short -- DATA/server/database/migrations`:
  only untracked `0017-group-key-epochs.sql`, `0018-ai-usage.sql`, `0019-password-reset.sql`.
- `git diff --stat -- DATA/server/database/migrations`: **empty** — migrations 0001–0013 unchanged.
- Pre-existing modified test/fixture paths include `DATA/tests/auth-migrations.test.js`,
  `DATA/tests/e2ee-migrations.test.js`, `DATA/tests/groups-migrations.test.js` and
  `DATA/tests/fixtures/package-dependencies-d7cd40a.json`.
- Custom disposable verification: a fresh 0001–0013 database migrates to v16 with exactly
  `0017-group-key-epochs.sql`, `0018-ai-usage.sql`, `0019-password-reset.sql`; integrity `ok`;
  foreign keys 0; repeat run applies 0; 43 tables.
- Legacy v8 history detection remains intact: opening a disposable copy of the old volume returns
  `MIGRATION_HISTORY_MISMATCH` and does not modify the source.
- Docker v16 volume: 16 migrations, integrity `ok`, foreign keys 0.
- Old legacy volume: still 8 migrations with `0008-groups.sql`, 2 users, 6 messages, integrity `ok`,
  SHA-256 `[snapshot digest withheld]`.

**Decision:** migration SQL, ledger and enforcement were **not** modified. The outdated test
expectations and the historical manifest must be updated by the owner of the migration work in a
separate change. This is an explicit **release blocker**, not a silent pass.

## D. Docker verification

- `docker compose ps`: backend **healthy**, frontend **healthy** (2 h uptime).
- Backend healthcheck exit 0; frontend healthcheck exit 0.
- `http://localhost:3001/login` → 200.
- Real authentication and synthetic account flows passed (Compose pending-request capture and a11y/perf
  sessions).
- WebP assets served 200 with `image/webp`:
  wordmark-display 259,266 B; ghost-display 64,254 B; ribbon-display 162,130 B; night 14,566 B;
  daylight 26,726 B.
- Gates remain unchanged: `GROUPS_API_ENABLED off`, `GROUP_MESSAGING_ENABLED off`,
  `ATTACHMENTS_API_ENABLED off`.
- Current v16 volume: 16 migrations, integrity `ok`, foreign keys 0.
- Legacy volumes untouched (hash unchanged).
- No backend rebuild was performed for frontend changes; `client/src` and `client/public` are bind-mounted.

## E. Realistic browser workflows

The supported browser suites exercised signup/login, session restore, theme switching, friend requests,
friend accept, direct conversation creation, device enrollment, encrypted direct messages, encrypted
attachments, File Center download/navigation, group creation/invite/accept/rename/leave, group
encryption/epoch rotation, restart persistence, and no plaintext in captured requests.

Evidence:
- `client/tmp/phase-i-browser-e2ee-final.log`
- `client/tmp/phase-i-browser-submission-final.log`
- `client/tmp/client-e2ee-989df29b/artifacts/browser-evidence.json`
- `client/tmp/submission-mvp-916ea824/artifacts/submission-mvp-evidence.json`

## F. Release blockers

1. DATA migration test fixtures/manifest drift (3 failures) — needs an owner-approved test-baseline
   update; migration behavior itself is verified.
2. Final visual acceptance — no image inspection was possible.
3. LiveKit calls and unsupported group voice remain disabled by design.
4. No axe/Lighthouse/manual screen-reader audit; accessibility status is PARTIAL.
