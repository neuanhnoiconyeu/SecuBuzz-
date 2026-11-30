# Phase K8 - Final Feature Matrix

Status: **ACTIVE LOCAL FEATURE SET COMPLETE; VOICE ROOMS/REAL AI/REAL EMAIL/PUBLIC ITEMS NOT ACTIVE**

Date: 2026-11-28

| Feature | Implementation | Automated acceptance | Runtime activation | Physical | External dependency / blocker |
| --- | --- | --- | --- | --- | --- |
| Registration/login/session | Complete | PASS | Active | N/A | None for local |
| Friends | Complete | PASS | Active | N/A | None |
| Direct messaging/E2EE | Complete | PASS | Active | N/A | None |
| Group Management | Complete | PASS | Active (50/20/10) | N/A | None |
| Group Messaging | Complete raw-v1 MVP | PASS (authoritative 12/12, isolated 3P 17/17) | **Active local MVP** | N/A | SR004 deferred; OP-10 not performed; public release not authorized |
| Direct attachments/File Center | Complete | PASS | Active | N/A | None |
| Group attachments/File Center | Complete | PASS | Active | N/A | None |
| Direct voice/video calls | Complete | PASS 32/32 | Active loopback | PENDING | Two physical devices/ICE |
| Screen sharing | Complete | PASS 16/16 synthetic | Active local | PENDING | Native picker/Stop-sharing |
| Community Voice Rooms | Complete | PASS 19/19 authoritative + 26/26, 20/20, 8/8 isolated | **ACTIVE local** | PENDING | Physical audio/ICE before public release |
| AI Hub / Gemini mock | Complete mock; production counter integrated | PASS client 102, server 144, DATA 17 | **Remote OFF** | N/A | Credentials, terms/billing, model/quota, HTTPS origin, live smoke |
| Password recovery / Resend | Complete capture/mock | PASS 9/9, 18/18, 14/14 | Capture only; real email OFF | N/A | Verified sender/domain, key, HTTPS origin, authorized email smoke |
| Account/security settings | Existing | PASS | Active | N/A | None |
| Navigation/theme/mobile | Existing | PASS 15/15 (Voice Rooms/AI Hub) | Active | N/A | None |
| Logout/reconnect/restart | Existing | PASS | Active | N/A | None |
| Media E2EE | Not implemented | N/A | Off | N/A | Not claimed |
| SR004/OP-10 | Deferred/not performed | Documented | N/A | N/A | Public release blocker |

## Truthful availability

- AI Hub: unavailable (remote off), no fake success.
- Password recovery: capture/mock path only; real delivery off.
- Voice Rooms: entry hidden/token denied while off.
- Group Messaging: local restricted MVP active; not public-release approved.
- Files/messages: E2EE; call/screen media transport-encrypted only.

## Active authoritative startup

```powershell
docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml -f compose.group-messaging.yaml -f compose.voice-rooms.yaml up -d --wait --wait-timeout 300
```
