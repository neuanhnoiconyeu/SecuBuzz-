# Phase I.1 — Migration Baseline Review

Status: **APPLIED — VERIFIED — CLOSED** (owner-authorized, 2026-11-27).

The owner explicitly authorized the reviewed six-file, test-only correction. Only the six authorized
corrections were applied to the current original files; the raw disposable-copy diff was not applied
blindly. No migration SQL, migration ledger, historical manifest, checksum constant, DC-01 enforcement,
runner, or security assertion was changed.

## 1. Authorized changes actually applied

| File | Applied change |
| --- | --- |
| `DATA/tests/migrations.test.js` | expected versions `[1..13]` → `[1..16]` (line 14) |
| `DATA/tests/conversations-migrations.test.js` | append `0014-group-key-epochs.sql`, `0015-ai-usage.sql`, `0016-password-reset.sql` (line 21) |
| `DATA/tests/messaging-migrations.test.js` | append the three migrations (line 11) |
| `DATA/tests/social-migrations.test.js` | append the three migrations (line 25) |
| `DATA/tests/auth-migrations.test.js` | remove the two non-permitted trailing blank lines; list line unchanged from prior authorized DC-01 update |
| `DATA/tests/e2ee-migrations.test.js` | remove the three non-permitted trailing blank lines; DC-01 lines/max-version unchanged from prior authorized update |

`git diff --stat` for the six files: **7 insertions / 7 deletions** across six test files. No other DATA
file was modified for this closure. The historical `baseline-d7cd40a.json`, `MANIFEST_SHA256`,
`PUBLISHED` checksums, `DC01_RULES`, `MESSAGING_CHECKPOINT_DIGESTS`, migration SQL 0001–0016, the
migration runner and every migration ledger row remain untouched.

## 2. Actual repository verification (not the disposable copy)

| Check | Command | Result |
| --- | --- | --- |
| Previously failing targeted suite | 5 files: migrations, groups-migrations, baseline-checksums, auth, e2ee | **56/56 pass** (`client/tmp/phase-i1-authorized-targeted.log`) |
| Full eight-file migration suite | + conversations, messaging, social | **67/67 pass** (`client/tmp/phase-i1-authorized-full.log`) |
| Fresh migration | disposable fresh DB | **v16**, 16 applied, 43 tables, integrity `ok`, FK 0 |
| Repeat fresh | `migrate` again | **applied `[]`** |
| v13 → v16 upgrade | disposable 0001–0013 then full directory | v13 → **v16**, applied exactly `0014`, `0015`, `0016`, integrity `ok`, FK 0 |
| Repeat upgrade | `migrate` again | **applied `[]`** |
| History mismatch rejection | latest v16 DB against only 0001–0013 | **`MIGRATION_HISTORY_MISMATCH`**, history remains 16, integrity `ok`, FK 0 |
| Historical checksum protection | baseline-checksums tests in the 67/67 suite | PASS; historical manifest unchanged |
| Legacy v8 volume (read-only copy) | `migrate-diag` | **`MIGRATION_HISTORY_MISMATCH`**; source volume untouched |
| Legacy volume evidence | read-only copy | SHA-256 `[snapshot digest withheld]`; 8 migrations/`0008-groups.sql`; 2 users; 6 messages; integrity `ok`; FK 0 |
| Docker v16 evidence | read-only copy | 16 migrations; 43 tables; integrity `ok`; FK 0; Users 11 |

Evidence: `client/tmp/phase-i1-migration-final-check.json`, `phase-i1-authorized-targeted.log`,
`phase-i1-authorized-full.log`, plus the disposable proposal logs retained for history.

## 3. Why integrity protection remains intact

- The historical manifest and its pinned SHA-256 are unchanged.
- The DC-01 guard still restores the permitted list tails and hashes every other byte.
- The migration runner still rejects missing/changed/reordered ledger prefixes, future versions,
  checksum drift, disabled FKs and nested transactions.
- No migration checksum was recomputed, no ledger row was edited, and no enforcement branch was weakened.
- The only changes are current-release expectations on the seven authorized DC-01 lines and removal of
  non-permitted EOF blank lines in two files.

## 4. Owner-approved decisions recorded

Preserve the current Afterlife UI/UX; preserve Midnight Pixel/Daybreak artwork; preserve desktop vertical
navigation and adaptive mobile/tablet layouts; keep the native semantic cursor system; keep
`AfterlifeTooltip`; keep the compact device-enrollment disclosure; preserve the attachment upload-reason
title; keep Sign Out in the mobile More menu; do not initiate another UI redesign.

## 5. Remaining limitations

No migration blocker remains. Non-blocking limitations are the external visual/tooling limits recorded in
the accessibility/performance reports (no manual screen-reader session, no Lighthouse trace, axe
color-contrast incompletes over gradients/pseudo-elements) and the recorded browser-suite timing flakes.
Phase I and I.1 are closed; Phase J implementation has not started.
