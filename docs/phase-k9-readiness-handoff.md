# Phase K9 Readiness Handoff

Status: **ALL AUTHORIZED LOCAL FEATURES ACTIVE INCLUDING VOICE ROOMS; PHYSICAL/EXTERNAL ITEMS PENDING**

Date: 2026-11-28
Baseline: authoritative v20, ledger 1-20, healthy at `http://localhost:3001`
Current startup:
`docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml -f compose.group-messaging.yaml up -d --wait --wait-timeout 300`

## 1. Ready now

- Group Messaging active for restricted local MVP; Group Management 50/20/10.
- Direct voice/video calls and screen sharing active on loopback LiveKit `1.13.11`.
- Private/group E2EE, files, File Center, auth/session, password recovery capture and session
  revocation accepted.
- Authoritative group smoke 12/12; isolated three-participant group 17/17.
- v20 data, v19/v16/legacy volumes preserved; direct calls unaffected.
- Resend adapter/config mock-ready; real delivery off.

## 2. Pending / not authorized

- SR004 is deferred (raw-v1 risk accepted for local MVP only); OP-10 not performed.
- Public Group Messaging release not authorized.
- Physical two-device audio/ICE and native screen-picker Stop-sharing remain PENDING.
- Community Voice Rooms authoritative activation remains PENDING.
- Real Resend delivery, verified sender/domain, exact HTTPS origin and one real-email smoke remain
  PENDING.
- Public/WSS/TURN/cloud deployment and media E2EE remain out of scope.

## 3. Recommended K9 scope

- Verify Group Messaging with more synthetic participants and UI states if desired.
- Physical two-device calls/ICE if an approved private setup is available.
- Real Resend smoke only under separate owner authorization.
- Keep Group Messaging local-only; do not present raw-v1 as security-approved for public release.
- Preserve v20 data and existing direct-call/screen-share configuration.

## 4. Safety rules

- No v19 rollback, volume deletion or owner-data modification.
- No public exposure, cloud provisioning, billing or real email without explicit authorization.
- No claim of OP-10, SR004 resolution or media E2EE.
- No commit/push/deploy without explicit authorization.

## 5. Key evidence/docs

- `docs/phase-k2-group-messaging-local-mvp-decision.md`
- `docs/phase-k2-group-messaging-activation-report.md`
- `docs/phase-k8-group-messaging-functional-acceptance.md`
- `docs/phase-k8-multi-user-acceptance.md`
- `docs/phase-k8-regression-report.md`
- `docs/phase-k8-completion-report.md`
- `tmp/k8/evidence/`

## 6. K8.1-K8.5 addendum (2026-11-28)

- Voice Rooms remain technically ready but authoritative OFF; physical two-device/ICE + owner
  activation pending.
- Production Gemini token counter is integrated and mock-verified; remote AI remains OFF.
- Resend/capture remains ready; real email remains OFF.
- Active local startup is the four-overlay command including Voice Rooms.
- Full server 669/632/37/0; lint/typecheck/build/artifact scans pass.
- Machine migration handoff: `docs/phase-k8.5-machine-migration-handoff.md`.

## 7. Final localhost activation addendum (2026-11-28)

- Community Voice Rooms are **active locally** after authoritative 19/19 acceptance; physical
  two-device audio/ICE remains pending before public release.
- Active startup:
  `docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml -f compose.group-messaging.yaml -f compose.voice-rooms.yaml up -d --wait --wait-timeout 300`.
- Private calls/screen sharing post-activation 8/8; Group Messaging remains active.
- Gemini live and real Resend remain disabled with external-team prerequisites documented.
