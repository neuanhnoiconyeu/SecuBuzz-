# Phase K8 - Multi-User Acceptance

Status: **PASS FOR LOCAL SYNTHETIC MULTI-USER MVP; PHYSICAL/TWO-DEVICE AND PUBLIC ITEMS PENDING**

Date: 2026-11-28
Authoritative runtime: v20, ledger 1-20, healthy at `http://localhost:3001`

## 1. Integrated multi-user evidence

| Area | Evidence | Result |
| --- | --- | --- |
| Authentication/session restore | Isolated three-user and full workflow; authoritative smoke logins | PASS |
| Private E2EE messaging | Isolated full workflow (direct message decrypted); K4/K5/K7 authoritative evidence | PASS |
| Group messaging | Authoritative smoke 12/12; isolated three-participant 17/17 | PASS |
| Group management | Group creation/invite/accept/rename/remove/leave; K1/K6 evidence | PASS |
| Direct file sharing | Isolated full workflow and K4/K5 authoritative attachment evidence | PASS |
| Group file sharing | Authoritative exact-byte download; isolated exact-byte download | PASS |
| File Center | Authorized metadata/download, group file visibility, outsider denial | PASS |
| Direct calls | K5/K6 authoritative real-SFU 32/32 | PASS |
| Screen sharing | K6 isolated 16/16 and authoritative 16/16 synthetic capture | PASS |
| Logout/session revocation | K5 direct-call logout, K6 room revocation, K7 reset revocation | PASS |
| Password recovery | Capture browser 9/9; reset session/E2EE/call 18/18 | PASS |
| Device identity preservation | Existing device identity and history survive reset | PASS |
| Restart persistence | Authoritative group history/attachment; K4/K5 call/file/group evidence | PASS |

## 2. Authoritative state

- Volume pair: `<APPLICATION_VOLUME>` / `<APPLICATION_VOLUME>`.
- Migration ledger 1-20; integrity `ok`; foreign keys `[]`.
- Backend/frontend/LiveKit healthy; `/login` 200.
- Direct calls and screen sharing remain active.
- Group Messaging is active for the restricted local MVP.
- Community Voice Rooms remain off; Gemini/Resend real delivery off; Group Management on.

## 3. Synthetic data note

K5-K8 acceptance added synthetic accounts, groups, messages, devices and attachments. Owner
accounts/messages were not intentionally modified. Final synthetic-inclusive counts observed after
K8 group acceptance were 25 users, 23 conversations, 18 messages and 52 device keys; these include
test-fixture churn from repeated synthetic device enrollment and group runs.

## 4. Pending items

- Physical two-device direct-call audio/video and ICE acceptance.
- Native screen-picker/Stop-sharing physical verification.
- Community Voice Rooms authoritative activation (physical/owner prerequisites).
- Real Resend delivery, verified sender/domain, exact HTTPS origin and one authorized real-email smoke.
- Any public/cloud/WSS/TURN deployment.
- Media E2EE remains unimplemented and unclaimed.

## 5. Scope statement

This is a local synthetic multi-user MVP acceptance. It is not a public-release security approval and
does not mark SR004 resolved or OP-10 passed.
