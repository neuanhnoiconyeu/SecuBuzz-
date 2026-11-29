# Phase K5 - Authoritative LiveKit Activation Report

Status: **AUTHORITATIVE LOCAL DIRECT CALLS ACTIVE; COMMUNITY VOICE ROOMS REMAIN DISABLED**

Date: 2026-11-28
Compose project: `secubuzz-`
Authoritative v20 volumes: `<APPLICATION_VOLUME>`, `<APPLICATION_VOLUME>`
Runtime: `http://localhost:3001`; LiveKit `ws://localhost:7880`
Migration ledger: 1-20; SQLite integrity `ok`; foreign keys `[]`

No public exposure, cloud provisioning, billing, media recording, database rollback, commit, push or
deployment occurred.

## 1. Pre-activation recovery snapshot

A consistent v20 snapshot was taken while application services were stopped, before activation:

- Root: `<LOCAL_PATH>`
- Durable copy: `<LOCAL_PATH>`
- SQLite archive: 1,126,400 bytes, SHA-256
  `[snapshot digest withheld]`
- Private-storage archive: 10,240 bytes, SHA-256
  `[snapshot digest withheld]`
- Restore verification: ledger 1-20, integrity `ok`, FK `[]`, 16 users, 11 conversations,
  14 messages, 5 attachments with matching hashes, groups/devices preserved, mode `0700`.
- Previous backups were not overwritten.

## 2. Activation configuration

The reviewed overlay `compose.calls.yaml` was used with the existing ignored credentials. Existing
credentials were not overwritten.

| Item | Value |
| --- | --- |
| LiveKit image | `livekit/livekit-server@sha256:[snapshot digest withheld]` |
| LiveKit version | `1.13.11` |
| Server URL | `ws://localhost:7880` |
| Published ports | `127.0.0.1:7880/tcp`, `127.0.0.1:7881/tcp`, `127.0.0.1:7882/udp` |
| LiveKit container | read-only, `cap_drop: ALL`, `no-new-privileges`, backend network namespace |
| Backend flags | `LIVEKIT_ENABLED=true`, `LIVEKIT_URL=ws://localhost:7880`, `VOICE_ROOMS_ENABLED=false` |
| Frontend flags | `NEXT_PUBLIC_DIRECT_CALLS_ENABLED=true`, `NEXT_PUBLIC_LIVEKIT_ENABLED=true`, `NEXT_PUBLIC_VOICE_ROOMS_ENABLED=false`, `NEXT_PUBLIC_LIVEKIT_URL=ws://localhost:7880` |
| Untouched gates | Group Management on (50/20/10); Group Messaging off; AI remote off; Resend off |

Both backend and frontend images were rebuilt from the accepted worktree and the entire stack was
recreated with the overlay. Build-time public flags were not assumed to apply from a browser reload.

Startup workflow now:

```powershell
docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml up -d --wait --wait-timeout 300
```

## 3. Independent Voice Room gate

Direct-call activation previously shared the LiveKit/Voice Room switch. A small, explicit gate was
added so activating direct calls cannot expose community voice rooms:

- server: `VOICE_ROOMS_ENABLED` (default false) controls catalog token/room wiring;
- client: `NEXT_PUBLIC_VOICE_ROOMS_ENABLED` (default false) controls the community Voice Rooms UI and
  voice-room connection;
- authoritative overlay sets both false.

Verified on the authoritative runtime: no `Open Voice Rooms` control; `/api/voice/token` returns
`503`/forbidden; direct-call tokens remain scoped to private `direct:` rooms.

## 4. Runtime verification

| Check | Result |
| --- | --- |
| Backend/frontend healthy; `/login` 200 | PASS |
| LiveKit HTTP/WS endpoint 200; container running | PASS |
| Loopback-only published ports | PASS |
| LiveKit read-only/cap-drop/no-new-privileges | PASS |
| v20 volumes mounted; no migration applied | PASS |
| Ledger 1-20; integrity `ok`; FK `[]` | PASS |
| Direct-call voice/video through real SFU | PASS |
| Community Voice Rooms hidden and token path disabled | PASS |
| Group Management on; Group Messaging/AI/Resend off | PASS |

Authoritative call acceptance: **32/32 PASS**. Screenshots and evidence are under
`tmp/k6/evidence/authoritative-calls-228653f4/`.

## 5. Rollback

Disable direct calls without deleting data or rolling back the database:

1. Stop the stack.
2. Use base `compose.yaml` only, or set `NEXT_PUBLIC_DIRECT_CALLS_ENABLED=false` and
   `NEXT_PUBLIC_LIVEKIT_ENABLED=false` in a reviewed override.
3. Recreate backend/frontend without the calls overlay.
4. Stop/remove the LiveKit service; active rooms terminate.
5. Verify `/login` 200, direct E2EE, groups/files and ledger 1-20.
6. Preserve v20 volumes and owner data. Never restore v19.

## 6. Remaining limitations

- Local same-machine synthetic acceptance only; physical two-device hardware remains PENDING.
- Media is WebRTC transport-encrypted, not end-to-end encrypted. No media-E2EE claim.
- Loopback-only; no public WSS/TURN/HTTPS exposure.
- Community Voice Rooms remain disabled pending separate owner approval.
