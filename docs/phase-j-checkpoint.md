# Phase J Checkpoint

Updated: 2026-11-27
Authoritative runtime: `http://localhost:3001`, merged-source v19 Docker Compose
Source: merged `49eb3c4` plus uncommitted Phase J worktree changes
Git: no commit, push, merge or rebase authorized

## Status

| Subphase | Status | Evidence |
| --- | --- | --- |
| J0 Baseline/integration audit | COMPLETE | `docs/phase-j-baseline-audit.md` |
| J1 Group management | COMPLETE / VERIFIED LOCALLY; authoritative gate off | `docs/phase-j1-group-management-report.md` |
| J2 Group E2EE/messaging | COMPLETE / VERIFIED LOCALLY; blocked by OP10/SR004/gate | `docs/phase-j2-group-e2ee-report.md`, review package, gate draft |
| J3 Encrypted files/File Center | COMPLETE; main path verified; canonical DB6 deferred | `docs/phase-j3-file-sharing-report.md`, storage decisions |
| J4 AI/SecuBot | COMPLETE / VERIFIED WITH MOCKS; live blocked | `docs/phase-j4-ai-integration-report.md`, setup guide |
| J5 Direct calls | COMPLETE / LOCAL TESTS; external/hardware blocked | `docs/phase-j5-livekit-direct-calls-report.md`, setup guide |
| J6 Screen sharing/Voice Rooms | COMPLETE; media gates off; room policy decision | `docs/phase-j6-screen-sharing-voice-rooms-report.md` |
| J7 Password recovery | COMPLETE / CAPTURE VERIFIED; Resend blocked | `docs/phase-j7-password-recovery-report.md`, setup guide |
| J8 Full-stack integration | COMPLETE for independently actionable flows | `docs/phase-j8-integration-report.md` |
| J9 Final release readiness | COMPLETE; restricted submission GO / public NO-GO | final completion, matrix, decisions, security, regression, release docs |

## Final current-tree evidence

- Client: 150 suites / 1,610 tests PASS; TS/lint/build PASS.
- Server: 662 tests, 625 pass, 37 TODO, 0 fail; TS PASS.
- DATA: 73 files verified post-merge; focused migration subset 216/216.
- Browser E2EE: 40/40 PASS.
- Submission MVP: 43/43 PASS on clean rerun; first concurrent run flaked at group reconnect after
  29 passes; no assertions weakened.
- DB5/DB6: 1/1 PASS.
- Docker v19: migrations 0001-0019, integrity ok, FK 0, restart/recreate idempotent, gates off.
- Authoritative v19 browser smoke: 12/12 initial; later registration-rate-limited retry documented.

## Current Phase J changes

- AI Hub directly mounted in the real authenticated workspace; truthful unavailable state when
  remote AI is off; same-origin CSRF bootstrap when remote readiness is explicitly enabled.
- Prior post-merge fixes retained: secure-status distinction, desktop More removal, direct
  attachment historical-read authorization, group-device transport allowlist, truthful
  incompatible-service contract error.
- No security boundary weakened; no migration or volume changed.

## Open blockers

- Group-management activation: owner gate/config.
- Group messaging: OP-10, MVP-SR-004, Gate_Record.
- Canonical DB6/retention: owner policy.
- AI: credentials/budget/model verification/live smoke.
- LiveKit/calls/Voice Rooms: hosting/credentials/WSS/TURN/two-device hardware.
- Resend: verified domain/key/real-email smoke.
- Production HTTPS: D7 certificate/staging origin.
- No commit/push/deploy; gates remain off.

## Final state

Phase J implementation is complete for independently actionable work. The authoritative runtime is
in the restricted default configuration. Stop at final acceptance; activation is owner-controlled.
