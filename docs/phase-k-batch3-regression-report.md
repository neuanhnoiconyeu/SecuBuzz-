# Phase K Batch 3 - Regression Report

Date: 2026-11-27
Current source: merged `49eb3c4` plus uncommitted Phase J/K changes
Runtime: authoritative v19 after frontend/backend rebuild; Group Management on, Group Messaging off

## 1. Implementation fixes in Batch 3

- `client/authProxy.cjs` now proxies the two missing password-recovery operations:
  `/api/auth/forgot-password` and `/api/auth/reset-password`.
- `client/src/auth/__tests__/authProxy.test.ts` updated from five to seven auth operations.
- Browser capture-provider password recovery now works end-to-end through the real frontend proxy.

No cryptographic protocol, migration, feature gate or external service was changed.

## 2. Targeted results

| Area | Actual result |
| --- | --- |
| Auth proxy unit tests | **9/9 PASS** |
| Browser capture-provider recovery | **9/9 PASS** |
| Client password-reset pages/API/fields | **9/9 PASS** |
| DATA voice-room + password-recovery subset | **8/8 PASS** |
| Client AI provider/Hub tests | **84/84 PASS** |
| Server AI tests | **137/137 PASS** |
| Server LiveKit/direct-call/call-state tests | **49/49 PASS** |
| Client call/LiveKit/Voice Room tests | **59/59 PASS** |
| Authoritative `/forgot-password` browser proxy smoke | PASS (generic response, no runtime errors) |
| Authoritative Group Management (recorded Batch 2/current config) | **15/15 PASS**, Group Messaging off |
| Client group security | 13/13 PASS |
| Server group security | 13/13 PASS |
| DATA group security | 258/258 PASS |
| Group concurrency/random/atomicity/restart | 13/13 PASS |

## 3. Full/current regression evidence

| Suite | Result |
| --- | --- |
| Client TypeScript | PASS |
| Client lint | PASS |
| Client production build | PASS |
| Full client Jest | **150/150 suites, 1,610/1,610 tests PASS** |
| Server TypeScript | PASS |
| Full server tests | **662 tests, 625 pass, 37 TODO, 0 fail** |
| DATA baseline | 73 files verified post-merge; focused migration subset 216/216 |
| Browser E2EE | 40/40 PASS (unchanged direct/E2EE path; not rerun after proxy-only fix) |
| Submission MVP | 43/43 PASS on prior clean rerun (proxy-only fix does not touch E2EE/group paths) |
| DB5/DB6 | 1/1 PASS |
| Docker v19 | healthy; migrations 1-19; integrity `ok`; FK `[]` |

The proxy fix was followed by full client TypeScript/lint/build/Jest because it changes a runtime
routing file. Server/DATA/browser E2EE and Submission suites were not repeated solely for
documentation-only edits; their current baselines are recorded above. The prior Submission reconnect
flake remains documented and its clean rerun was 43/43; assertions were not weakened.

## 4. Test-count explanation

- Client remains 150 suites / 1,610 tests. The auth proxy change modified an existing test's expected
  route count; it did not add/remove tests.
- The new capture-provider browser script is an isolated acceptance harness, not a Jest suite, so it
  does not change the 1,610 count.
- Server remains 662 tests / 37 TODO; no TODO was removed or converted.
- DATA remains 73 files; focused suites were rerun where provider/proxy changes touched auth/rooms.

## 5. Remaining blockers

- Gemini remote: credentials, project RPM/RPD, budget/terms, exact origins, live smoke.
- LiveKit/calls/screen share/Voice Rooms: hosting, WSS/TURN, two-device hardware acceptance and room
  policy.
- Resend: verified sender/domain, key, exact origin and authorized real-email smoke.
- Group Messaging: OP-10, SR004 decision, Gate_Record, separate activation.
- Production HTTPS and Git authorization remain separate.
