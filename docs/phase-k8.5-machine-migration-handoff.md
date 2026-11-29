# Phase K8.5 - Machine Migration Handoff

Status: **READY FOR MACHINE MIGRATION WITH SECURE SECRET TRANSFER**

Date: 2026-11-28
Source workspace: `<LOCAL_PATH>`
Docker project: `secubuzz-`
Database: v20, ledger 1-20

## 1. Active runtime

```powershell
docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml -f compose.group-messaging.yaml -f compose.voice-rooms.yaml up -d --wait --wait-timeout 300
```

Active features: auth, friends, direct/group E2EE messaging, Group Management 50/20/10, Group
Messaging restricted local MVP, direct/group files, File Center, direct calls, screen sharing, and
Community Voice Rooms (local loopback). Disabled: remote Gemini and real Resend delivery.

## 2. Data volumes

- `<APPLICATION_VOLUME>`
- `<APPLICATION_VOLUME>`

Preserve `<APPLICATION_VOLUME>`, `...-private-storage-v19`, v16 pair and legacy
`<APPLICATION_VOLUME>` / `<APPLICATION_VOLUME>`. Never delete volumes or restore v19.

## 3. Pre-activation migration snapshot

Latest verified final snapshot (restart-tested):
`<LOCAL_PATH>`
- SQLite archive SHA-256 `[snapshot digest withheld]`
- Private-storage archive SHA-256 `[snapshot digest withheld]`
- Restore verification: ledger 1-20, integrity `ok`, FK `[]`, 25 users, 22 conversations,
  18 messages, 6 attachments with matching hashes, mode `0700`.

Voice Rooms pre-activation snapshot (current rollback point):
`<LOCAL_PATH>`
- SQLite archive SHA-256 `[snapshot digest withheld]`
- Private-storage archive SHA-256 `[snapshot digest withheld]`

The earlier pre-Group-Messaging snapshot remains preserved:
`<LOCAL_PATH>`.

Take a fresh verified snapshot immediately before moving machines or any later activation.

Take a fresh snapshot before any future activation (Voice Rooms/real AI/real email) and verify
ledger 1-20, integrity `ok`, FK `[]`, attachment hashes and a disposable restore.

## 4. Files/secrets to transfer carefully

- Worktree including untracked docs/overlays; no commit exists.
- `docker/secrets/livekit/backend.env` and `config.yaml` (ignored; server-only). Transfer securely,
  never commit/print.
- `docker/resend.env.example` contains placeholders only.
- No real Gemini or Resend credentials exist in this workspace.

## 5. Images/config

- Pinned LiveKit image:
  `livekit/livekit-server@sha256:[snapshot digest withheld]`
- LiveKit `1.13.11`, loopback ports `7880/7881` TCP, `7882/udp`, read-only/cap-drop.
- Rebuild backend/frontend on the new machine from the transferred worktree; do not copy running
  containers.
- Preserve exact origins, auth settings and feature gates from `compose*.yaml`.

## 6. Migration procedure

1. Transfer worktree and ignored LiveKit secrets securely.
2. Install Docker Desktop/Compose; confirm disk capacity.
3. Create fresh volumes with the same names; restore verified v20 archives with ownership/mode.
4. Build images; start the active three-overlay command.
5. Verify `/login` 200, ledger 1-20, integrity/FK, direct calls/screen sharing, Group Messaging,
   files/File Center, AI/Resend unavailable states, Voice Rooms hidden.
6. Run targeted browser acceptance and artifact scan.
7. Preserve old machine volumes/backups until owner acceptance.

## 7. Pending activations and approvals

- Community Voice Rooms: physical two-device/ICE + owner activation.
- Gemini live: eligible operator, credentials/terms/model/quota/HTTPS/live smoke.
- Resend real email: verified sender/domain/key/HTTPS/live smoke.
- Public deployment: WSS/TURN/CSP/security review.
- SR004/OP-10 for public Group Messaging; raw-v1 local MVP only.

## 8. Safety

Never expose LiveKit/app publicly, record media, modify owner data, edit the migration ledger, add
an unapproved migration, delete volumes, roll back to v19 or commit/push without authorization.
