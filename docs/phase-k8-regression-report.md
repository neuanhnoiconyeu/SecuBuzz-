# Phase K8 - Regression Report

Status: **PASS FOR RESTRICTED LOCAL GROUP MESSAGING / MULTI-USER MVP**

Date: 2026-11-28
HEAD: `49eb3c4bbe67bd8e0f8e21a93aea5e058839f2be`
Source fingerprint: `[snapshot digest withheld]`

## 1. Results

| Suite | Result |
| --- | --- |
| DATA all `groups-*.test.js` | 504 tests; 503 pass + 1 batch timeout with no assertion failure; timeout file rerun **3/3 PASS** |
| Server group authority/protocol/realtime | **13/13 PASS** |
| Client group crypto/pending + workspace | **17/17 PASS** |
| Isolated three-participant group acceptance | **17/17 PASS** |
| Isolated full submission/group workflow | **40 functional checks passed**; harness-only restart navigation failed |
| Authoritative group smoke | **12/12 PASS** (incl. backend restart persistence) |
| Client lint | no warnings/errors |
| Client TypeScript | exit 0 |
| Server TypeScript | exit 0 |
| Production client build | PASS |
| Client artifact secret/JWT scan | 0 matches |
| Full server (reused; production source unchanged) | 666 tests, 629 pass, 37 TODO, 0 fail |
| Full client (reused; production source unchanged) | 150 suites / 1,612 tests |

## 2. Failures and reruns

- DATA property `groups-random` exceeded the 240 s batch timeout under the full group suite; it
  passed **3/3** when rerun alone. No assertion failed.
- The isolated full workflow passed 40 functional checks and failed only its test-only restart
  navigation (`Chats` button after reload). Restart persistence was verified separately on the
  authoritative runtime with group history and attachment.
- Authoritative acceptance setup encountered login rate limiting and synthetic device-slot churn.
  The final clean acceptance used existing synthetic accounts, revoked only their own old synthetic
  device slots, and did not touch owner accounts.
- Selector/test-harness issues (invitation list shape, member-count refresh, delayed UI state) were
  fixed without weakening product assertions.

## 3. Authoritative runtime

- v20 volumes mounted; ledger 1-20; integrity `ok`; FK `[]`; login 200; LiveKit 200.
- Group Messaging active for local MVP; Group Management 50/20/10.
- Direct calls/screen sharing active.
- Community Voice Rooms, Gemini and real Resend delivery off.
- Final synthetic-inclusive counts: 25 users, 22 conversations, 18 messages, 52 device keys. These
  include synthetic K8 group/message/device fixtures; no owner account/content was intentionally
  modified.

## 4. Evidence

`tmp/k8/evidence/` contains authoritative group smoke, three-participant group acceptance, group
logs, DATA/server/client group logs, lint/typecheck/build logs, final dbcheck, pre-activation snapshot
hashes and the source fingerprint.
