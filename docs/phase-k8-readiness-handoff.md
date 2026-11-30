# Phase K8 Readiness Handoff

Status: **K8 MULTI-USER ACCEPTANCE COMPLETE FOR RESTRICTED LOCAL MVP; SEE K9 HANDOFF**

Date: 2026-11-28
Baseline: authoritative v20, ledger 1-20, healthy at `http://localhost:3001`

## 1. Ready now

- Authoritative local direct voice/video calls active through pinned LiveKit `1.13.11` on loopback.
- Screen sharing locally available for direct calls with synthetic acceptance; no media recording.
- Password recovery capture-provider flow, session revocation, active-call termination and E2EE
  preservation accepted.
- Resend adapter/config contract ready with placeholders; mock success/failure tested.
- Group Management active with 50/20/10; Group Messaging off.
- File sharing, direct E2EE/group crypto, auth/session and v20 database healthy.
- Community Voice Rooms implementation and dedicated overlay technically ready; isolated 26/26,
  20/20 and real timing 30 s / 302 s PASS.

## 2. Pending external/physical items

1. Physical two-device direct-call audio/video acceptance on an approved private network.
2. Physical screen-picker and native screen-share Stop-sharing verification.
3. Community Voice Rooms: owner policy/window approval + physical two-device audio/ICE; then apply
   `compose.voice-rooms.yaml` and run authoritative acceptance.
4. Resend: verified sender/domain, real server-only key, exact HTTPS origin and one authorized
   real-email smoke.
5. Public WSS/TURN/HTTPS CSP/network review if any non-loopback deployment is authorized.
6. Media E2EE is not implemented; do not claim it.

## 3. K8 recommended scope

- Multi-user scenarios on the authoritative v20 runtime using synthetic accounts:
  direct messages/files, group management, multiple direct calls, screen sharing, session/logout
  behavior and recovery.
- At least one two-device physical call/ICE acceptance if an approved private setup is available.
- Verify owner data unaffected and capture only non-sensitive evidence.
- Keep Group Messaging, Gemini, Resend real delivery, public exposure and community Voice Rooms off
  unless separately authorized.

## 4. Safety rules carried forward

- Never restore v19 or delete v20/v19/v16/legacy volumes.
- No owner-data modification, public exposure, real email, cloud provisioning or billing.
- Preserve E2EE contracts; do not claim media E2EE.
- Use reviewed overlays and exact origins; restore loopback-only after any physical test.
- No commit/push/deploy without explicit authorization.

## 5. Key documents

- `docs/phase-k5-authoritative-livekit-activation-report.md`
- `docs/phase-k6-community-voice-rooms-finalization-report.md`
- `docs/phase-k6-community-voice-rooms-authoritative-acceptance.md`
- `docs/phase-k6-physical-device-test-plan.md`
- `docs/phase-k7-password-recovery-security-acceptance.md`
- `docs/phase-k7-capture-browser-acceptance.md`
- `docs/phase-k7-resend-configuration-report.md`
- `docs/phase-k7-regression-report.md`
- `docs/phase-k7-completion-report.md`

## K8 completion addendum (2026-11-28)

- Group Messaging is now active for the restricted local MVP through `compose.group-messaging.yaml`.
- Authoritative group smoke 12/12; isolated three-participant group 17/17; direct/file/group workflow
  evidence passed.
- SR004 raw-v1 is deferred with local-only risk acceptance; OP-10 is not performed; public release is
  not authorized.
- Direct calls/screen sharing remain active; Voice Rooms, Gemini and real Resend remain off.
- Next: `docs/phase-k9-readiness-handoff.md`.
