# Phase J — Regression Report

Date: 2026-11-27
Current source: merged `49eb3c4` plus uncommitted Phase J worktree changes
Runtime: authoritative v19 `http://localhost:3001`

## Final current-tree results

| Suite | Actual result |
| --- | --- |
| Client TypeScript | PASS |
| Client lint | PASS |
| Client production build | PASS |
| Full client Jest | **150/150 suites, 1,610/1,610 tests PASS** |
| Server TypeScript | PASS |
| Full server tests | **662 tests: 625 pass, 37 TODO, 0 fail** |
| DATA full regression | 73 test files verified post-merge; DATA source unchanged by Phase J |
| Focused DATA migration/interface subset | **216/216 PASS** |
| DB5/DB6 interface | **1/1 PASS** |
| Browser E2EE | **40/40 PASS** |
| Submission MVP | **43/43 PASS** on isolated rerun |
| Docker v19 | migrations 1-19, integrity `ok`, FK 0, restart/recreate idempotent |
| Authoritative v19 browser smoke | 12/12 PASS initially; later retry registration-rate-limited |

## Timing/flake record

The first Phase J Submission MVP run was executed concurrently with the Browser E2EE suite and
stopped after 29 passing checks at the group reconnect assertion:

- Failure: `getByText('Live delivery connected')` not visible after taking Bob offline/online.
- The same run had already passed group creation, invitation, membership, live group message,
  duplicate suppression and group attachment.
- The backend log showed normal connection churn and no application error; runtime errors and plaintext
  leaks remained zero.
- A clean isolated rerun of the same suite, without the concurrent browser E2EE load, passed
  **43/43**.

Classification: **TIMING/LOAD FLAKE**, not a source failure. Assertions were not weakened and the
retry was recorded. The final Browser E2EE run passed 40/40 independently.

## Test-count explanation

- Baseline client: 150 suites / 1,610 tests.
- Phase J client count remains 1,610 after AI workspace wiring; no test was removed or skipped.
- The two extra tests relative to the earlier 1,608 baseline are the post-merge group-device
  allowlist test and incompatible-contract fallback test.
- Server remains 662 tests with 37 TODO; TODO markers were not removed.
- DATA remains 73 files; no DATA production code/migration changes were made in Phase J.

## Failures and boundaries

- No product failure remains in the tested restricted scope.
- Group messaging, AI remote, LiveKit media, Voice Rooms and real recovery email remain disabled
  because their external/owner/security approvals are absent, not because of a hidden test pass.
- Production HTTPS browser acceptance remains blocked by D7; no manual screen-reader acceptance was
  performed.
