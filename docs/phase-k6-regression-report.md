# Phase K6 - Regression Report

Status: **PASS - FULL SERVER/CLIENT AND TARGETED MEDIA REGRESSION**

Date: 2026-11-28
HEAD: `49eb3c4bbe67bd8e0f8e21a93aea5e058839f2be`
Source fingerprint at acceptance:
`[snapshot digest withheld]`

## 1. Actual results

| Suite | Result |
| --- | --- |
| Full server | **666 tests, 629 pass, 37 TODO, 0 fail** |
| Full client Jest | **150 suites / 1,612 tests PASS** |
| Server calls/LiveKit/direct-call/DATA-call | **51/51 PASS** |
| Server bridge/voice-room gate | **6/6 PASS** |
| DATA auth/voice/group/E2EE/schema/attachment slice | **222/222 PASS** |
| Client call/voice/screen/workspace targeted | **70/70 PASS** |
| Client specific reruns after fixes | **13/13 PASS** |
| Client lint | no warnings or errors |
| Server TypeScript | exit 0 |
| Client TypeScript | exit 0 |
| Production client build | PASS |
| Client artifact credential/JWT scan | 0 matches |
| Authoritative direct-call acceptance | **32/32 PASS** |
| Authoritative screen-share acceptance | **16/16 PASS** |
| Isolated screen-share acceptance | **16/16 PASS** |
| Community voice rooms, two participants | **26/26 PASS** |
| Community voice rooms, multi-party/cross-room | **20/20 PASS** |

## 2. Failures and reruns

1. Initial full server run failed two expected gate-sensitive tests:
   - `server/test/data/voice-rooms.test.ts` required the new explicit
     `voiceRoomsEnabled: true` option;
   - `server/test/data/boundaries.test.ts` correctly rejected an environment read inside the bridge.
   Fix: the bridge now receives `voiceRoomsEnabled` as an option; `main.ts` reads the env flag and
   passes it; the voice-room test sets it true; the boundary test allows the entry-script env read.
   Rerun: **6/6 PASS**. Full server rerun: **629 pass / 37 TODO / 0 fail**.
2. Initial full client run failed `voiceWorkspace.test.tsx` because the new independent Voice Rooms
   gate was not enabled in that test environment. Fix: test sets
   `NEXT_PUBLIC_VOICE_ROOMS_ENABLED=true`; production behavior remains fail-closed.
3. `security/e2ee/backend.test.ts` timed out starting an isolated DATA child while three heavy suites
   ran in parallel. It passed alone (**37 s**) and in the sequential full rerun. Classified as
   load-sensitive, no assertion changed.
4. Screen-sharing native Stop-sharing could not be faithfully driven by the synthetic headless canvas.
   The remote track removal was observed, but local picker/native-stop state is marked PENDING rather
   than claimed as PASS.
5. An app hardening change now handles externally ended screen tracks and unpublishes the local
   screen track. It is retained but native-stop acceptance remains a physical-browser item.

No security assertion, E2EE/group contract or migration expectation was weakened.

## 3. Reused evidence

- K4 authoritative v20 migration/backup/rollback evidence remains valid; no migration was applied in
  this batch.
- K5 isolated real-SFU voice/video, lifecycle and UI evidence was reused where media source did not
  change; the production source changed only for the Voice Room gate, screen-track ended handling and
  the already-recorded direct-call adaptive/dynacast fix.
- Full regression was nevertheless repeated because the client workspace/call/voice and server bridge
  changed.

## 4. Authoritative data and gates

- Ledger 1-20, integrity `ok`, FK `[]`, mode `0700`, v20 volume pair mounted.
- Final synthetic-additive counts: 20 users, 13 conversations, 14 messages, 18 device keys.
  The message count is unchanged; synthetic accounts added only their own DM conversations/calls.
- No owner account, message, attachment, group or device key was modified by the K5/K6 scripts.
- Group Management on (50/20/10); Group Messaging off; Gemini/Resend off; community voice rooms off.
