# Phase K2 - Group Messaging Activation Report

Status: **ACTIVATED FOR RESTRICTED LOCAL MVP; PUBLIC RELEASE UNAUTHORIZED**

Date: 2026-11-28
Authoritative runtime: v20 at `http://localhost:3001`
Direct calls/screen sharing: active
Community Voice Rooms: disabled

## 1. Pre-activation recovery snapshot

- Root: `<LOCAL_PATH>`
- Durable copy: `<LOCAL_PATH>`
- SQLite archive: 1,146,880 bytes, SHA-256
  `[snapshot digest withheld]`
- Private-storage archive: 10,240 bytes, SHA-256
  `[snapshot digest withheld]`
- Restore verification: ledger 1-20, integrity `ok`, FK `[]`, 20 users, 13 conversations,
  14 messages, 5 attachments with matching hashes, group/device rows preserved, mode `0700`.

## 2. Activation configuration

New overlay `compose.group-messaging.yaml` enables only:

```text
GROUP_MESSAGING_ENABLED=true
GROUP_MESSAGING_GATE_RECORD=GR-GROUP-MESSAGING-LOCAL-MVP-20261128
```

Preserved:

```text
GROUPS_API_ENABLED=true
GROUP_MAX_MEMBERS=50
GROUP_MAX_PENDING_INVITATIONS_PER_GROUP=20
GROUP_MAX_PENDING_INVITATIONS_PER_INVITEE=10
LIVEKIT_ENABLED=true
VOICE_ROOMS_ENABLED=false
AI_REMOTE_ENABLED=false
```

No client-side build flag exists for Group Messaging; the client reads the authenticated server
feature-status response. No configuration variable was invented.

## 3. Startup command

```powershell
docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml -f compose.group-messaging.yaml up -d --wait --wait-timeout 300
```

## 4. Verification

- Effective configuration validated without printing secrets.
- Backend/frontend/LiveKit healthy; `/login` 200.
- Authoritative feature-status reports `groupMessaging=true`.
- Group Management limits unchanged.
- Migration ledger remains 1-20; no migration 0021; integrity `ok`; FK `[]`.
- v20 volume pair mounted.

## 5. Rollback

```powershell
docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml up -d --force-recreate --wait --wait-timeout 300
```

or set `GROUP_MESSAGING_ENABLED=false` and recreate backend. Preserve all v20 data, group epochs,
wraps, proofs, messages and attachments. Do not delete volumes or restore v19.
