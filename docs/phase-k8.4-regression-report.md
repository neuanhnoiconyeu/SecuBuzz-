# Phase K8.4 - Regression Report

Status: **PASS FOR ACTIVE LOCAL FEATURE SET; EXTERNAL/PHYSICAL ITEMS PENDING**

Date: 2026-11-28
HEAD: `49eb3c4bbe67bd8e0f8e21a93aea5e058839f2be`
Final source fingerprint: `[snapshot digest withheld]`

## 1. Results

| Suite | Result |
| --- | --- |
| Full server (after AI counter change) | **669 tests, 632 pass, 37 TODO, 0 fail** |
| Server AI/config/counter | **144/144 PASS** |
| DATA AI HTTP/usage/migration | **17/17 PASS** |
| Client AI Hub/provider/workspace | **102/102 PASS** |
| DATA all group suites | 504 tests: 503 pass + timeout rerun 3/3; no assertion failure |
| Server group authority/protocol/realtime | **13/13 PASS** |
| Client group crypto/pending/workspace | **17/17 PASS** |
| Authoritative group smoke | **12/12 PASS** |
| Isolated three-participant group | **17/17 PASS** |
| Isolated full direct/group/file workflow | 40 functional checks passed; harness restart navigation failed |
| Voice Rooms isolated two-party / multi-party / timing | **26/26 / 20/20 / 8/8 PASS** (reused) |
| Voice Rooms/AI Hub UI theme/navigation/mobile | **15/15 PASS** |
| Authoritative Voice Rooms activation | **19/19 PASS** |
| Post-Voice-Rooms private call/screen share | **8/8 PASS** |
| Password recovery capture / session-E2EE / UI | **9/9 / 18/18 / 14/14 PASS** (reused) |
| Client lint | no warnings/errors |
| Client/server TypeScript | exit 0 |
| Production client build | PASS |
| Client artifact secret/JWT scan | 0 matches |

## 2. Failures and reruns

- DATA `groups-random` property exceeded the batch timeout once; it passed 3/3 alone. No assertion
  failure.
- Isolated full workflow restart navigation (`Chats` after reload) failed in the harness; restart
  persistence was separately accepted on the authoritative runtime.
- Authoritative group setup hit authentication rate limits and synthetic device-slot churn. The final
  clean run used existing synthetic accounts and revoked only their own old synthetic device slots.
- New AI counter test initially failed TypeScript indexing; fixed with an explicit `assert.ok(call)`.
  No runtime assertion changed.
- No security/E2EE/group/auth assertion was weakened.

## 3. Authoritative verification

- Ledger 1-20; integrity `ok`; foreign keys `[]`; v20 volume pair mounted.
- Backend/frontend/LiveKit healthy; `/login` 200.
- Group Messaging active for restricted local MVP; Group Management 50/20/10.
- Direct calls/screen sharing active; Voice Rooms/Gemini/real Resend off.
- Synthetic-inclusive counts: 25 users, 23 conversations, 18 messages, 52 device keys. Owner data was
  not intentionally modified.

## 4. Evidence

`tmp/k8/evidence/` contains group smoke/three-party evidence, full logs, AI counter tests, final
dbcheck, combined overlay validation, snapshot hashes and the final fingerprint.
