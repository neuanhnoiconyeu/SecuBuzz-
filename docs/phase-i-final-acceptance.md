# Phase I — Final Acceptance

Date: 2026-11-27
Branch / HEAD: `feat/submission-mvp` / `0071b58` (unchanged)
Runtime: Docker Compose, `http://localhost:3001`

**Status: PHASE I AND PHASE I.1 ARE CLOSED.** The owner completed the external review of the Phase I.1
screenshot package and migration-baseline proposal and explicitly authorized closure and the six-file
test-only migration correction.

No commit, push, merge, deploy, production feature activation, migration SQL/ledger/manifest change,
security-policy change, external-service configuration, Docker volume operation or Phase J implementation
was performed.

## Owner-approved closure decisions

- Preserve the current Afterlife UI/UX.
- Preserve Midnight Pixel and Daybreak artwork.
- Preserve desktop vertical navigation and adaptive mobile/tablet layouts.
- Keep the unified native semantic cursor system.
- Keep `AfterlifeTooltip`.
- Keep the compact device enrollment disclosure.
- Preserve the attachment upload-reason title.
- Keep Sign Out in the mobile More menu.
- Do not initiate another UI redesign.
- Apply the reviewed six-file test-only migration baseline correction.

## Authorized migration correction (actual files)

| File | Correction applied |
| --- | --- |
| `DATA/tests/migrations.test.js` | expected versions 1-13 → 1-16 |
| `DATA/tests/conversations-migrations.test.js` | append 0014, 0015, 0016 |
| `DATA/tests/messaging-migrations.test.js` | append 0014, 0015, 0016 |
| `DATA/tests/social-migrations.test.js` | append 0014, 0015, 0016 |
| `DATA/tests/auth-migrations.test.js` | remove two trailing blank lines |
| `DATA/tests/e2ee-migrations.test.js` | remove three trailing blank lines |

The raw disposable-copy diff was not applied. The current originals were inspected and only these six
authorized corrections were applied. `git diff --stat` for the six: **7 insertions / 7 deletions**.
No other DATA source, test fixture, migration file or runtime file was changed for this correction.

Preserved unchanged: historical `baseline-d7cd40a.json`, `MANIFEST_SHA256`, `PUBLISHED` checksums,
`DC01_RULES`, `MESSAGING_CHECKPOINT_DIGESTS`, migration SQL 0001–0016, migration runner, migration ledger
and all security assertions.

## Exact verification results

| Check | Result |
| --- | --- |
| Previously failing targeted suite (5 files) | **56/56 pass** |
| Full eight-file migration suite | **67/67 pass** |
| Fresh migration | **v16**, 16 applied, 43 tables |
| Fresh repeat | **applied `[]`** |
| v13 → v16 upgrade | v13 → **v16**; exactly `0017-group-key-epochs.sql`, `0018-ai-usage.sql`, `0019-password-reset.sql` |
| Upgrade repeat | **applied `[]`** |
| Latest-DB history mismatch | **`MIGRATION_HISTORY_MISMATCH`**, history remains 16 |
| Historical checksum protection | PASS in the 67/67 suite; historical manifest unchanged |
| Fresh/upgrade integrity | **`ok`** |
| Fresh/upgrade foreign keys | **0** violations |
| Legacy v8 volume (read-only copy) | **`MIGRATION_HISTORY_MISMATCH`**; source unchanged |
| Docker v16 volume (read-only copy) | 16 migrations, 43 tables, integrity `ok`, FK 0, Users 11 |
| Legacy volume | SHA-256 `[snapshot digest withheld]`; 8 migrations/`0008-groups.sql`; 2 users; 6 messages; integrity `ok`; FK 0 |
| Docker backend/frontend | **healthy**; `/login` 200 |
| Feature gates | `GROUPS_API_ENABLED`, `GROUP_MESSAGING_ENABLED`, `ATTACHMENTS_API_ENABLED` all **off** |
| Client regression | **134 suites / 1399 tests pass** |
| Browser E2EE / submission | **40/40** / **43/43** |
| Server typecheck / DB5-DB6 | **PASS** / **1/1 PASS** |

Evidence:

- `client/tmp/phase-i1-authorized-targeted.log` — 56/56.
- `client/tmp/phase-i1-authorized-full.log` — 67/67.
- `client/tmp/phase-i1-migration-final-check.json` — fresh/upgrade/mismatch/integrity.
- Read-only Docker diagnostics (terminal evidence): legacy v8 mismatch, v16 16/43/integrity/FK/Users 11,
  legacy SHA-256/ledger/users/messages/integrity.
- `client/tmp/phase-i1-client-final.log` — 134 suites / 1399 tests.
- `client/tmp/phase-i1-browser-e2ee-final.log` — 40/40.
- `client/tmp/phase-i1-browser-submission-final.log` — 43/43.
- `client/tmp/phase-i1-a11y.json`, `phase-i1-axe.json`, `phase-i1-responsive.json`, `phase-i1-perf.json`.

## Preserved non-blocking limitations

- This model cannot view images; the owner accepted the external screenshot package. The 48-shot evidence
  is at `client/tmp/phase-i1-final-shots/` with `manifest.json`.
- No manual screen-reader session and no Lighthouse/Core Web Vitals/FPS trace. axe-core found 0 violations;
  color-contrast remains incomplete over gradients/pseudo-elements. Accessibility status is PARTIAL.
- Browser-suite timing flakes are recorded in `docs/phase-i1-regression-final.md`; final supported runs
  passed 40/40 E2EE and 43/43 submission.
- The canonical DB-6B attachment API, group messaging, remote AI and LiveKit remain off; calls are
  transport-encrypted, not media E2EE (D6). No external credentials or recovery email were configured.

## Phase J prerequisites / readiness

Phase I closure is not a Phase J activation instruction. Remaining prerequisites are owner decisions,
Gate_Records and credentials:

- OP-10 independent review (D9) and MVP-SR-004 key-schedule decision (D1) for public group messaging.
- Group management Gate_Record; current runtime Groups API is off.
- Gemini provider terms/quota/secrets (D3/D4) for remote AI.
- LiveKit hosting, TURN/WSS, credentials and two-device hardware acceptance (D5/D8); media E2EE is separate
  (D6); group Voice Rooms is separately deferred.
- Canonical attachment API/retention review.
- Production HTTPS/browser verification (D7), staged activation order (D10), Git integration (D11) and public
  deployment authorization (D12).

The complete read-only capability inventory is `docs/phase-j-readiness-handoff.md`. **Phase J implementation
has not begun.**
