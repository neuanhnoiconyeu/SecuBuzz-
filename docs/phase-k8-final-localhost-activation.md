# Phase K8 - Final Localhost Activation

Status: **VOICE ROOMS ACTIVE; ACTIVE LOCAL FEATURE SET FUNCTIONAL; EXTERNAL LIVE PROVIDERS/PHYSICAL ACCEPTANCE PENDING**

Date: 2026-11-28
Application: `http://localhost:3001`
Database: v20, ledger 1-20, integrity `ok`, FK `[]`
Active startup:

```powershell
docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml -f compose.group-messaging.yaml -f compose.voice-rooms.yaml up -d --wait --wait-timeout 300
```

## 1. Pre-activation snapshot

- Root: `<LOCAL_PATH>`
- Durable copy: `<LOCAL_PATH>`
- SQLite archive SHA-256:
  `[snapshot digest withheld]`
- Private-storage archive SHA-256:
  `[snapshot digest withheld]`
- Restore verification: ledger 1-20, integrity `ok`, FK `[]`, 25 users, 23 conversations,
  18 messages, 6 attachments with matching hashes, mode `0700`.

## 2. Voice Rooms authoritative activation

Both flags are now active on the authoritative runtime:

- `VOICE_ROOMS_ENABLED=true`
- `NEXT_PUBLIC_VOICE_ROOMS_ENABLED=true`
- Direct calls, Group Management, Group Messaging and files remain active.
- Runtime remains loopback-only; no media recording.

Authoritative Voice Rooms acceptance: **19/19 PASS**:
navigation visible; create/discover/join/leave; three participants; bidirectional audio; mute
propagation; presence; reconnect; owner rename; session revocation removal; dark/mobile;
room deletion/disconnect; no runtime errors.

Post-activation private calls/screen share: **8/8 PASS**:
private voice audio, private video track, screen-share start/stop and cleanup all work while Voice
Rooms are active.

Isolated evidence reused: two-party 26/26, multi-party/cross-room 20/20, cleanup timing 8/8
(departure 30 s, empty room 302 s).

## 3. Feature status matrix

| Feature | Implementation | Localhost activation | Functional acceptance | Remaining prerequisite |
| --- | --- | --- | --- | --- |
| Auth/sessions | Complete | Active | PASS | None |
| Friends | Complete | Active | PASS | None |
| Direct E2EE messaging | Complete | Active | PASS | None |
| Group Management | Complete | Active 50/20/10 | PASS | None |
| Group Messaging | Complete raw-v1 MVP | Active restricted local | PASS (authoritative 12/12; isolated 3P 17/17) | SR004/OP-10/public release not approved |
| Direct/group files + File Center | Complete | Active | PASS | None |
| Direct voice/video | Complete | Active loopback | PASS 32/32 prior + post-activation call smoke | Physical two-device/ICE PENDING |
| Screen sharing | Complete | Active local | PASS synthetic + post-activation smoke | Native picker/Stop-sharing physical PENDING |
| Community Voice Rooms | Complete | **Active local** | PASS 19/19 authoritative + isolated | Physical two-device audio/ICE PENDING before public release |
| AI Hub | Complete mock; production counter integrated | **Disabled remote** | PASS mock/local 102/144/17 | Eligible operator + credentials/terms/model/quota/HTTPS/live smoke |
| Password recovery | Complete capture/mock | Capture only | PASS 9/9, 18/18, 14/14 | Verified Resend sender/domain/key/HTTPS + authorized real-email smoke |
| Navigation/UI | Complete | Active | PASS 15/15 Voice Rooms/AI Hub themes/mobile | None |
| Account/security settings | Existing | Active | PASS | None |

## 4. AI/SecuBot blocker (consolidated)

Live Gemini remains disabled. A single authorized-team-member checklist is required:

1. Provider eligibility and terms/billing/budget approval.
2. Server-side Gemini key and consent secret in the secret store.
3. Verified `gemini-3.5-flash-lite` access and real project RPM/RPD/TPM.
4. Exact HTTPS allowed origin and production quota scope.
5. Run `npm run ai:check-config`.
6. Enable in a restricted instance and set `NEXT_PUBLIC_AI_REMOTE_READY=true`.
7. Run one authorized synthetic smoke covering all six actions, cancel/timeout, quota, provider
   error, consent and privacy refusal.
8. Never expose keys in client flags or logs.

Mock output is not presented as real AI output.

## 5. Real password recovery blocker

Real Resend delivery remains disabled. Required:

- verified Resend sender/domain;
- server-only API key;
- exact trusted HTTPS `PASSWORD_RESET_APP_ORIGIN`;
- one owner-authorized synthetic mailbox smoke;
- verify one-time use, expiry, session/call revocation and E2EE history preservation.

Capture-provider tests are not real email-delivery proof.

## 6. Authoritative v20

- Ledger 1-20; SQLite integrity `ok`; no FK violations; v20 volume pair mounted.
- Login 200; backend/frontend/LiveKit healthy.
- Group Management on; Group Messaging on local; Voice Rooms on local; AI/Resend real off.
- Existing owner data preserved; synthetic acceptance records remain.

## 7. Outstanding manual prerequisites

- Physical two-device direct call/video/ICE and native screen picker/Stop-sharing.
- Physical Voice Rooms audio/ICE before public release.
- Live Gemini and real Resend authorizations.
- Public deployment/WSS/TURN/CSP/security review.
- SR004/OP-10 for public Group Messaging.
- Restart validation: `docker compose ... restart` followed by the four-overlay `up -d --wait`
  retained `VOICE_ROOMS_ENABLED=true`, `NEXT_PUBLIC_VOICE_ROOMS_ENABLED=true`,
  `GROUP_MESSAGING_ENABLED=true`, direct-call flags and LiveKit health; login remained HTTP 200.
