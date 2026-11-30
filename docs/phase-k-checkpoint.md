# Phase K Checkpoint (Batches 1-3 and K4 finalization)

Updated: 2026-11-28
Branch: `feat/submission-mvp`
Runtime: authoritative **v20** at `http://localhost:3001`; direct calls, Group Messaging and Community Voice Rooms active locally
Git: no commit, push, merge or rebase authorized

## Status

| Subphase | Status | Evidence |
| --- | --- | --- |
| K0 Evidence/release audit | **COMPLETE** | `docs/phase-k0-evidence-closure.md`, `docs/phase-k0-server-todo-assessment.md` |
| K1 Group Management activation | **COMPLETE / AUTHORITATIVE ACTIVATED & VERIFIED** | `docs/phase-k1-group-management-activation.md`; isolated + authoritative 15/15 |
| K2 Group E2EE security closure | **COMPLETE / GROUP MESSAGING STILL OFF** | `docs/phase-k2-group-security-audit.md`, SR004 proposal, OP10 package, gate record |
| K2.6 regression | **COMPLETE** | `docs/phase-k2-regression-report.md` |
| K2 design refinement (Batch 3) | **COMPLETE** | `docs/phase-k2-design-refinement.md`, source manifest |
| K4 Gemini readiness | **AUTHORITATIVE V20 ACCEPTED / REMOTE AI NO-GO** | `docs/phase-k4-authoritative-v20-cutover-report.md`, `docs/phase-k4-v20-authoritative-acceptance.md` |
| K5 LiveKit readiness | **AUTHORITATIVE DIRECT CALLS ACTIVE / 32-32 PASS** | `docs/phase-k5-authoritative-livekit-activation-report.md`, `docs/phase-k5-authoritative-call-acceptance.md` |
| K6 media/Voice Rooms readiness | **SCREEN SHARING ACCEPTED / VOICE ROOMS READY / AUTHORITATIVE OFF (PHYSICAL PENDING)** | `docs/phase-k6-community-voice-rooms-finalization-report.md` |
| K7 Resend readiness | **CAPTURE PASS / RESEND MOCK READY / REAL EMAIL OFF** | `docs/phase-k7-completion-report.md` |
| K8 Group Messaging MVP | **ACTIVE LOCAL / 12-12 AUTH + 17-17 ISOLATED 3P / PUBLIC NOT AUTHORIZED** | `docs/phase-k8-completion-report.md` |
| K8.1 Voice Rooms final | **ACTIVE LOCAL / 19-19 PASS / PHYSICAL PENDING** | `docs/phase-k8.1-voice-rooms-final-acceptance.md` |
| K8.2 Gemini completion | **MOCK/COUNTER READY / REMOTE OFF** | `docs/phase-k8.2-gemini-feature-completion.md` |
| K8.3 Resend completion | **CAPTURE/MOCK READY / REAL EMAIL OFF** | `docs/phase-k8.3-resend-feature-completion.md` |
| K8.4 full feature acceptance | **ACTIVE LOCAL SET PASS / PENDING ITEMS LISTED** | `docs/phase-k8.4-full-feature-acceptance.md` |
| K Batch 3 completion | **COMPLETE** | `docs/phase-k-batch3-completion-report.md` |
| K3 Encrypted File Sharing acceptance | **COMPLETE** | `docs/phase-k3-file-sharing-acceptance.md`; Submission 43/43 + authoritative smoke |
| Regression verification | **COMPLETE** | final client/server/browser/DATA/Docker evidence below |
| K Batch 1 completion | **COMPLETE** | `docs/phase-k-batch1-completion-report.md` |
| Authoritative Group Management activation | **APPLIED AND VERIFIED** | Groups on; Group Messaging/canonical/AI/LiveKit off |

## K0 closure

- Phase J implementation diff reviewed; no unexpected migration/protocol/gate change.
- Targeted authenticated AI Hub assertion added to `workspaceIntegration.test.tsx`; existing suite
  count remains 150/1,610.
- Group reconnect concurrent-run flake investigated; clean Submission rerun 43/43; no assertion
  weakened.
- Group atomicity/concurrency/random/restart suite rerun: 13/13 PASS.
- All 37 server TODO cases classified as deferred A1 format-2 placeholders; not restricted-MVP
  blockers.
- Automated login-page accessibility/performance smoke at desktop/mobile passed basic checks; full
  axe/manual screen-reader verification not claimed.
- Actual login-page measurements: desktop FCP 612 ms / load 699 ms; mobile FCP 192 ms / load 633 ms;
  no horizontal overflow, unlabeled buttons or images without alt.

## K1 activation

Actual env contract verified: `GROUPS_API_ENABLED`, `GROUP_MAX_MEMBERS`,
`GROUP_MAX_PENDING_INVITATIONS_PER_GROUP`, `GROUP_MAX_PENDING_INVITATIONS_PER_INVITEE`,
`GROUP_MESSAGING_ENABLED`, and production `GROUPS_API_GATE_RECORD`.

Isolated exact proposed configuration (50/20/10, group messaging off):
15/15 browser checks PASS, including create/invite/accept/decline/member/rename/leave/auth denial,
messaging-disabled distinction, reload, mobile overflow and backend restart persistence.

Owner approval was applied. Authoritative v19 now has Group Management on with 50/20/10 and Group
Messaging off. Authoritative browser acceptance passed 15/15, including direct E2EE, encrypted
attachment and session persistence. Activation/rollback is documented in
`docs/phase-k1-group-management-activation.md`.

## K3 acceptance

Main encrypted path PASS via Submission MVP 43/43 and authoritative synthetic smoke. Limits and
storage audit documented: 25 MiB ciphertext default, 5 files, 100 MiB total, 7-day pending TTL,
category client limits; encrypted bytes currently stored in the SQLite volume's
`encrypted-attachments` directory, while the dedicated private-storage v19 volume is empty. The
owner approved SQLite co-location for the restricted MVP; future public release still requires the
documented growth/backup/operational assessment. No canonical DB6 or destructive retention was
activated.

## Current final verification

- Client: 150 suites / 1,610 tests PASS; TypeScript/lint/build PASS.
- Server: 662 tests, 625 pass, 37 TODO, 0 fail; TypeScript PASS.
- DATA: 73 files verified post-merge; group concurrency/random/atomicity/restart 13/13; focused
  migration subset 216/216.
- Browser E2EE: 40/40 PASS.
- Submission MVP: 43/43 PASS on clean isolated rerun.
- DB5/DB6: 1/1 PASS.
- Docker v19: healthy; migrations 1-19; integrity/FK pass; restart/recreate idempotent.
- Feature gates: Group Management **on**; group messaging, canonical attachments, AI and LiveKit
  remain off.

## Remaining owner decisions

1. Restricted-MVP encrypted-file storage policy is approved as SQLite co-location; future public
   release still requires the documented storage/scalability/backup assessment.
2. Existing Phase J decisions remain: OP-10/SR004, AI credentials/budget, LiveKit/hardware, Voice
   Rooms policy, Resend real-email smoke, production HTTPS, Git commit/push.

No commit, push or deployment was performed. The only authoritative activation in Batch 1 is the
owner-approved Group Management switch; Group Messaging remains off.

## K2 Group E2EE security closure (Batch 2)

- Actual source audit completed; MVP-SR-001/002/003 resolved, MVP-SR-005/006 fixed, MVP-SR-004 open.
- MVP-SR-004 versioned HKDF proposal prepared; no protocol/migration implemented.
- OP-10 independent review package prepared; OP-10 is not approved.
- GROUP-MESSAGING Gate_Record prepared; **NOT APPROVED / NO-GO**.
- Security regression: client group 13/13; server group 13/13; DATA group 258/258; concurrency/
  random/atomicity/restart 13/13; Browser E2EE 40/40; Submission MVP 43/43; Group Management 15/15.
- Full client 150/1,610; server 625 pass/37 TODO/0 fail; migration subset 216/216; DB5/DB6 1/1.
- Authoritative runtime: Group Management on; Group Messaging off; canonical/AI/LiveKit unchanged.
- No commit, push, merge, deployment, protocol change or Group Messaging activation.

Required decisions: SR004 Option A/B (recommended B with explicit versioning) after OP-10; name the
independent reviewer; approve/reject GROUP-MESSAGING Gate_Record; separately authorize activation.

## Batch 3 external-service readiness (2026-11-27)

- SR004 K2-R01..R07 refinement added; source snapshot manifest added; no crypto implementation.
- AI: 84/84 client, 137/137 server; official Gemini model name checked; remote stays off.
- LiveKit/calls: 49/49 server, 59/59 client; no real SFU/hardware; media E2EE not claimed.
- Voice Rooms: DATA authorization verified, community-room policy recommendation prepared.
- Password recovery: found/fixed missing Next proxy routes; browser capture recovery 9/9; no real email.
- Full client 150/1,610; server 625 pass/37 TODO; Group Management 15/15; Group Messaging off.
- Authoritative v19 rebuilt after proxy fix: healthy; migrations 1-19; integrity ok; FK 0.
- Password-recovery proxy fix: `/api/auth/forgot-password` and `/api/auth/reset-password` restored; browser capture recovery 9/9; full client 1,610/1,610 after fix.
- Authoritative frontend/backend rebuilt with the fix; Group Management remains on and Group Messaging off.
- No external service configured/activated, no billable request, no real email, no commit/push.

## K4 finalization (2026-11-28)

- Owner-confirmed Free Tier quota: 15 project RPM, 250,000 TPM, 500 RPD; policy 3 user RPM, 25 user RPD, two concurrent, 8,000 characters, 2,048 output tokens, 12 seconds.
- Staged non-secret backend settings in Compose with `AI_REMOTE_ENABLED=false`; client remains `NEXT_PUBLIC_AI_REMOTE_READY=false`. Added exact Next proxy routes for AI consent and requests. Docker config validates; no containers or volumes changed.
- Mock acceptance: server AI 138/138, DATA AI 7/7, client AI/proxy 120/120 plus final proxy rerun 11/11, auth security 32/32; server/client type checks pass. See `docs/phase-k4-finalization-report.md` for coverage and limits.
- Durable request limits and consent accounting verified against exact RPM/RPD; TPM has no durable meter and remains an activation blocker pending a verified token bound or shared token budget.
- No credentials, live Gemini traffic, billing change, deployment, commit, push or merge. Live provider acceptance is reserved for an eligible team member under provider terms.

## K4 technical closure follow-up (2026-11-28)

- Current provider docs define TPM as input tokens per minute. SQLite migration 0018 has no token amount or durable reconciliation key; migration 0020 is proposed in `docs/phase-k4-tpm-accounting-report.md` and requires owner approval. No migration was created or applied; TPM tests remain pending implementation.
- Production Next artifact built with synthetic canaries: 128 generated files, 35 static files, zero source maps, zero secret-marker matches; same-origin AI routes verified. See `docs/phase-k4-deployment-bundle-security-report.md`.
- Focused rerun: server AI 138/138, DATA AI/auth 39/39, client AI/proxy 121/121, server and client TypeScript pass. The client gained one Next rewrite-table test; DATA 39 combines the existing 7 AI and 32 auth tests.
- Remote AI, Group Messaging and LiveKit remain off; Group Management remains on. No database volume, billing, live provider, Git or deployment action.

## K4 TPM implementation continuation (2026-11-28)

- Codex-interrupted work resumed without resetting or recreating 0020.
- Migration 0020, durable input-token/RPM/RPD/concurrency reservations, reconciliation, clock and
  invariant state, preflight attempt accounting and mock token-preflight tests are implemented.
- Fixed v19->v20 migration expectations, group snapshot/documentation guards and the reviewed
  schema-test baseline exception.
- Actual results: client 150/1,612; server 666 tests / 629 pass / 37 TODO / 0 fail; server AI 141/141;
  DATA AI 17/17; migration subset 75/75; light 415/415; attachments 79/79; group batches pass;
  baseline 11/11; DB5/DB6 1/1.
- Isolated v20 Docker: ledger 1-20, integrity ok, FK [], restart idempotent; disposable v20 resources
  removed. Authoritative v19 remains healthy and unmigrated; v19/v16/legacy volumes preserved.
- Remote AI remains **NO-GO**: no production token counter, credentials, provider terms/billing,
  exact live origin or authorized smoke. Group Management remains on; Group Messaging off.
- No commit, push, merge, deployment or authoritative v19 migration.

Owner decision: review `docs/phase-k4-v20-cutover-proposal.md` and authorize or reject a later v20
cutover; separately authorize the AI provider/token-counter/live-smoke path.

## K4 authoritative v20 cutover (2026-11-28)

Status: **COMPLETE - AUTHORITATIVE LOCAL RUNTIME IS V20; ORIGINAL V19 VOLUMES PRESERVED; LIVE AI NO-GO**

- Pre-cutover v19 verified: ledger 1-19, integrity `ok`, FK `[]`, historical checksums match,
  Group Management on (50/20/10), Group Messaging off, remote AI/LiveKit/canonical gates off.
- Schema-test baseline exception reviewed: limited to additive migration-0020 `Ai*` accounting tables;
  group E2EE/authorization assertions and migrations 0012/0017 remain unchanged.
- Cold backup (services stopped, no `down -v`):
  `<LOCAL_PATH>`;
  SQLite archive SHA-256 `[snapshot digest withheld]`,
  private archive `[snapshot digest withheld]`.
- Backup restored into disposable volumes and verified (integrity/FK/ledger/attachment hashes).
- New v20 volumes created and restored: `<APPLICATION_VOLUME>`,
  `<APPLICATION_VOLUME>`.
- Migration 0020 applied only to the restored copy: ledger 1-20, historical checksums unchanged,
  integrity `ok`, FK `[]`, AI token schema present, rerun applied nothing.
- `compose.yaml` points the authoritative `secubuzz-` project at the v20 pair; containers healthy;
  `/login` 200; restart/recreate idempotent and stable.
- Preserved: v19, v16 and legacy volumes; v19 file manifest byte-identical before/after.
- Rollback images: `<APPLICATION_VOLUME>:20261128`,
  `<APPLICATION_VOLUME>:20261128`.
- Authoritative synthetic acceptance: **48/48 PASS**.
- Targeted regression on unchanged source: DATA 256/256, server AI 141/141, client 206/206; server
  and client TypeScript exit 0. Full K4 regression evidence reused for unchanged application source.
- Remaining: live Gemini NO-GO; production model-specific token counter pending; Group
  Messaging/SR004, LiveKit, Resend and canonical DB6 remain off.
- K5: **READY** for the next authorized task.
- No commit, push, merge, deployment, live-provider request or existing-volume deletion.
- Post-cutover non-test owner activity observed (`chuongle2`, three direct messages with `chuongle`,
  and a group conversation) and preserved untouched. The automatic v19 rollback window is closed;
  recovery requires owner approval of a data-preserving plan.

## K5 local LiveKit integration (2026-11-28)

Status: **LOCAL REAL-SFU VOICE/VIDEO ACCEPTED; AUTHORITATIVE LIVEKIT GATES OFF**

- Reused existing LiveKit/direct-call implementation; no subsystem rebuild.
- Local pinned LiveKit `1.13.11` with generated ignored credentials, loopback ports and
  read-only/cap-drop container; no cloud resource or billing.
- Real-SFU browser acceptance 29/29; lifecycle/security 25/25; UI/UX 18/18.
- Server calls/LiveKit 51/51; client calls/voice 123/123; full client 150 suites/1,612; DATA target 203/203; server
  auth/group/E2EE 88/88; client auth/E2EE/group 203/203; LiveKit bootstrap 4/4.
- Server/client TypeScript exit 0; production client build pass; artifact scan found zero
  API key/secret/JWT matches.
- One production fix: direct-call SDK rooms disable adaptive/dynacast for deterministic camera
  re-enable; Voice Rooms keep prior behavior. No auth/migration/crypto/gate change.
- Authoritative v20 remains healthy (ledger 1-20, integrity ok, FK [], login 200); authoritative
  LiveKit gates remain off and no K5 process wrote to the authoritative database.
- Remaining: owner activation approval, physical two-device hardware acceptance, LiveKit
  Cloud/WSS/TURN/CSP setup, monitoring/capacity review; media E2EE not implemented.
- Activation package: `docs/phase-k5-authoritative-activation-proposal.md`.
- No commit, push, merge, deployment, authoritative activation, Gemini/Resend/Group Messaging
  activation or database rollback.

## K5/K6 authoritative direct calls + media acceptance (2026-11-28)

Status: **DIRECT CALLS ACTIVE; SCREEN SHARING LOCALLY ACCEPTED; COMMUNITY VOICE ROOMS OFF**

- Pre-activation v20 snapshot verified and preserved outside the repository:
  `<LOCAL_PATH>`.
- Reviewed `compose.calls.yaml` overlay active with pinned LiveKit `1.13.11`, loopback-only
  `7880/tcp`, `7881/tcp`, `7882/udp`, read-only container, all capabilities dropped, existing ignored
  local credentials.
- Authoritative flags: `LIVEKIT_ENABLED=true`, `NEXT_PUBLIC_DIRECT_CALLS_ENABLED=true`,
  `NEXT_PUBLIC_LIVEKIT_ENABLED=true`; independent `VOICE_ROOMS_ENABLED=false` and
  `NEXT_PUBLIC_VOICE_ROOMS_ENABLED=false`.
- Authoritative direct-call acceptance **32/32 PASS** with screenshots; JWT scope/TTL/no admin,
  mute, camera off/on, decline, cancel, ring timeout, reconnect, multi-tab and logout pass.
- Screen sharing isolated **16/16** and authoritative **16/16 PASS** with synthetic canvas; native
  browser Stop-sharing and physical picker remain PENDING.
- Community voice rooms isolated **26/26** two-party and **20/20** multi-party/cross-room PASS;
  authoritative UI/token paths remain disabled.
- Regression: full server **666/629 pass/37 TODO/0 fail**; full client **150 suites/1,612**; DATA
  target **222/222**; lint/typecheck/build pass; client artifact secret/JWT scan zero.
- Authoritative v20 healthy: ledger 1-20, integrity `ok`, FK `[]`, v20 volumes mounted. Final
  synthetic-additive counts 20 users / 13 conversations / 14 messages / 18 device keys; owner
  messages unchanged and no owner account/group/attachment modified.
- Physical two-device hardware, native screen picker Stop-sharing, 300 s empty-room timing, public
  WSS/TURN and media E2EE remain PENDING/unimplemented.
- Rollback: base `compose.yaml` without the calls overlay, or disable direct-call/LiveKit public
  flags, stop LiveKit, preserve v20 data; never restore v19.
- No commit, push, merge, deployment, cloud provisioning, billing, recording, Group Messaging,
  Gemini/Resend activation or community voice-room activation.

## K6 finalization + K7 password recovery (2026-11-28)

Status: **VOICE ROOMS READY BUT OFF; DIRECT CALLS ACTIVE; CAPTURE RECOVERY PASS; RESEND MOCK READY**

- Community Voice Rooms policy unchanged and finalized; `compose.voice-rooms.yaml` created and
  validated with the calls overlay without applying it.
- Isolated evidence reused: two-party 26/26, multi-party/cross-room 20/20. Real configured timing
  verified: departure cleanup **30 s**, initially empty room expiry **302 s** (8/8).
- Authoritative community rooms remain OFF (`VOICE_ROOMS_ENABLED=false`,
  `NEXT_PUBLIC_VOICE_ROOMS_ENABLED=false`) because physical two-device/owner prerequisites are
  PENDING.
- K7 capture-provider browser 9/9; reset session/realtime/active-call/E2EE 18/18; recovery UI 14/14;
  DATA password/auth/voice 62/62; client password/API/proxy/voice 35/35; Resend mock/config PASS.
- Existing device identity/history survive reset; fresh browser requires enrollment; old session and
  active call terminate.
- Resend adapter ready with fixed endpoint, server-only secret, 8 s timeout, generic failures and
  placeholder example; real Resend/email remains OFF.
- Final authoritative v20: ledger 1-20, integrity `ok`, FK `[]`, v20 volumes mounted, login 200;
  direct calls active; voice rooms off; Group Management on; Group Messaging/Gemini/Resend off.
- Lint/typecheck/build pass; artifact/evidence secret scan zero; full K6 server/client regression
  reused because production source is unchanged.
- K8 readiness handoff: `docs/phase-k8-readiness-handoff.md`.
- No commit, push, deployment, cloud provisioning, real email, public exposure, recording or
  database rollback.

## K8 Group Messaging MVP + multi-user acceptance (2026-11-28)

Status: **RESTRICTED LOCAL GROUP MESSAGING ACTIVE; PUBLIC RELEASE NOT AUTHORIZED**

- Pre-activation v20 snapshot verified:
  `<LOCAL_PATH>`.
- New `compose.group-messaging.yaml` enables only `GROUP_MESSAGING_ENABLED=true` plus local record
  `GR-GROUP-MESSAGING-LOCAL-MVP-20261128`; direct-call overlay preserved.
- Authoritative startup:
  `docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml -f compose.group-messaging.yaml up -d --wait --wait-timeout 300`.
- Authoritative group smoke **12/12** on the real local app, including restart persistence, file
  exact bytes and outsider denial.
- Isolated three-participant group acceptance **17/17**, including all-direction messages, dark/mobile
  UI, removal/leave and denials.
- Isolated full direct/group/file workflow: 40 functional checks passed; test-only restart
  navigation failed and restart was accepted authoritatively.
- DATA group suites 504 tests (503 pass + timeout rerun 3/3); server group 13/13; client group 17/17.
- Lint/typecheck/build pass; artifact secret scan zero.
- v20 healthy: ledger 1-20, integrity `ok`, FK `[]`, login 200; direct calls/screen share active;
  Group Messaging active; Group Management 50/20/10; voice rooms/Gemini/Resend off.
- SR004: deferred (raw-v1 risk accepted for local MVP only); OP-10 not performed; public release not
  authorized.
- K9 readiness handoff: `docs/phase-k9-readiness-handoff.md`.

## K8.1-K8.5 final feature completion (2026-11-28)

Status: **ACTIVE LOCAL SET COMPLETE; VOICE ROOMS NOW ACTIVE; REAL AI/REAL EMAIL/PUBLIC RELEASE NOT ACTIVE**

- K8.1 Voice Rooms: authoritative local activation complete; 19/19 real-app acceptance, isolated
  26/26, 20/20, timing 8/8. Physical two-device audio/ICE remains pending before public release.
- K8.2 Gemini: production `GeminiInputTokenCounter` implemented through the existing seam and wired
  in DATA when enabled; mock-verified. Server AI 144/144, DATA AI 17/17, client AI 102/102. Remote AI
  remains OFF.
- K8.3 Resend/recovery: capture 9/9, reset session/E2EE/call 18/18, UI 14/14; real email OFF.
- K8.4 integrated: Group Messaging active local; authoritative group smoke 12/12; isolated 3P 17/17;
  direct calls/screen share/files/recovery remain accepted. Full server 669/632/37/0; lint,
  TypeScript, build and artifact scan pass.
- v20 healthy: ledger 1-20, integrity `ok`, FK `[]`, correct volumes, login 200. Synthetic-inclusive
  counts 25 users/23 conversations/18 messages/52 device keys; owner data not intentionally modified.
- SR004 deferred; OP-10 not performed; public Group Messaging not authorized; media E2EE not claimed.
- K8.5 machine migration handoff: `docs/phase-k8.5-machine-migration-handoff.md`.
- No commit, push, deploy, public exposure, real AI/email request, media recording or database rollback.
- Final restart-tested v20 snapshot:
  `<LOCAL_PATH>`
  (SQLite `57924b7a...`, private `8aeba3aa...`; ledger 1-20, integrity ok, FK empty).

## K8 Voice Rooms authoritative activation (2026-11-28)

Status: **ALL AUTHORIZED LOCAL FEATURES ACTIVE; PHYSICAL/EXTERNAL PENDING**

- Voice Rooms activated with four overlays; actual app shows `Open Voice Rooms`.
- Authoritative Voice Rooms acceptance **19/19**; private calls/screen share post-activation **8/8**.
- Pre-activation snapshot:
  `<LOCAL_PATH>`.
- Active startup:
  `docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml -f compose.group-messaging.yaml -f compose.voice-rooms.yaml up -d --wait --wait-timeout 300`.
- v20 healthy; ledger 1-20; integrity ok; FK empty; login 200.
- AI remote and real Resend remain disabled; physical two-device/ICE pending before public release.
