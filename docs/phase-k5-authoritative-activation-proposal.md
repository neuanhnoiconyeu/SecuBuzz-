# Phase K5 - Authoritative LiveKit Activation Proposal

Status: **PROPOSAL ONLY - AUTHORITATIVE CALL GATES REMAIN OFF; OWNER APPROVAL REQUIRED**

Date: 2026-11-28
Baseline: authoritative v20, ledger 1-20, Group Management on (50/20/10), Group Messaging off,
remote AI off. Automatic rollback to v19 is not safe because v20 contains post-cutover owner data.

## 1. Exact gates

Server (authoritative backend environment / secret store):

```text
LIVEKIT_ENABLED=true
LIVEKIT_URL=wss://<exact-livekit-host>
LIVEKIT_API_KEY=<server-only secret>
LIVEKIT_API_SECRET=<server-only secret>
```

Client public flags (safe, non-secret):

```text
NEXT_PUBLIC_DIRECT_CALLS_ENABLED=true
NEXT_PUBLIC_LIVEKIT_ENABLED=true
NEXT_PUBLIC_LIVEKIT_URL=wss://<exact-livekit-host>
```

Keep disabled until this proposal is approved:

- `LIVEKIT_ROOM_CONVERSATIONS` legacy room map remains empty unless separately reviewed.
- Screen sharing and Voice Rooms remain K6; do not enable them as part of direct calls.
- Group Messaging, Gemini, Resend and unrelated gates remain off.

Local development may use `compose.calls.yaml`, which sets the client flags and loads
`docker/secrets/livekit/backend.env`. That overlay is not active on the authoritative project.

## 2. Local overlay startup (isolated or owner-approved authoritative)

1. Generate local credentials once (never overwrite existing):
   `node docker/init-livekit.cjs`
2. Confirm the ignored files exist and are not tracked:
   `docker/secrets/livekit/backend.env`, `docker/secrets/livekit/config.yaml`
3. Start with the existing overlay:

```powershell
docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml up -d --wait --wait-timeout 300
```

The overlay publishes only loopback ports `127.0.0.1:7880`, `127.0.0.1:7881` and
`127.0.0.1:7882/udp`, attaches LiveKit to the backend network namespace, and runs the pinned image
`livekit/livekit-server@sha256:[snapshot digest withheld]`
read-only with all capabilities dropped.

For isolated acceptance without touching authoritative gates, run the pinned server with the same
generated config on loopback and use disposable DATA/Next processes + a fresh database (the harness
used in this batch).

## 3. Credentials and configuration handling

- API key/secret are server-only; never `NEXT_PUBLIC_*`, never committed, never logged.
- `docker/secrets/` is ignored by Git and excluded from Docker build contexts.
- Local config: `auto_create: false`, `max_participants: 2`, `node_ip: 127.0.0.1`,
  `use_external_ip: false`; generated API key 36 chars and secret 96 chars.
- Production should use the platform secret store, not checked-in files.
- Rotate credentials by coordinated server/SFU restart; do not expose the old or new secret.
- Verify the client production artifact contains no API key, secret or JWT.

## 4. Ports and network

Local loopback:

- `7880/tcp` WebSocket/HTTP signaling
- `7881/tcp` WebRTC TCP fallback
- `7882/udp` WebRTC media

Production:

- Exact WSS endpoint with trusted TLS.
- Public UDP/TCP media ports or a reviewed TURN service.
- Firewall/security-group rules for the chosen ports.
- One authoritative replica assumption remains; LiveKit room state is external to SQLite.
- CSP `connect-src` should be tightened from broad `ws:`/`wss:` to the exact LiveKit/SFU host where
  practical; current local CSP permits the loopback WebSocket.

## 5. Pre-activation verification

Run on the isolated/owner-approved instance:

1. `node docker/init-livekit.cjs` and confirm no credential output.
2. `docker compose ... config --quiet`.
3. Backend/frontend healthy; `/login` 200.
4. Real-SFU voice and video calls with synthetic accounts: ring, accept, decline, cancel, mute,
   camera on/off, hang up and cleanup.
5. Token claim check: private room, derived identity, no admin grants, TTL <= 30 s.
6. Unauthorized/CSRF/Origin/outsider/block/session-revocation denial.
7. Network interruption/reconnect, multiple tabs, logout termination.
8. Physical two-device hardware procedure below.
9. Confirm no media-E2EE claim and no secrets in logs/client bundle.

## 6. Physical two-device hardware acceptance

Required before claiming real device acceptance:

1. Two physical devices, distinct browsers/accounts, real microphone/camera.
2. Authorized voice call: ring, answer, two-way audio, mute/unmute, hang up, cleanup.
3. Authorized video call: two-way video, camera off/on, device behaviour, hang up, cleanup.
4. Decline, caller cancel, missed/ring timeout, self/busy/blocked/outsider denial.
5. Session revocation/logout during a call: media ends, no new token.
6. Network interruption/reconnect and terminal cleanup.
7. Optional K6: screen share start/stop and call-end cleanup.
8. Record participant/track/timing evidence only; never record call content or credentials.
9. Confirm media is transport-encrypted only, not E2EE.

## 7. Rollback

1. Set `LIVEKIT_ENABLED=false`; set `NEXT_PUBLIC_DIRECT_CALLS_ENABLED=false` and
   `NEXT_PUBLIC_LIVEKIT_ENABLED=false` (or remove the overlay).
2. Recreate backend/frontend without the calls overlay:

```powershell
docker compose -p secubuzz- -f compose.yaml up -d --force-recreate --wait --wait-timeout 300
```

3. Stop/remove the isolated LiveKit service and terminate active rooms.
4. Preserve call history rows, accounts, messages, groups and the v20 volumes.
5. Rotate LiveKit credentials if exposure is suspected.
6. Verify `/login` 200, direct messaging/E2EE, Group Management and the v20 ledger 1-20.
7. Do not roll the database back to v19; v20 contains post-cutover owner data.

## 8. Remaining LiveKit Cloud / production requirements

- Hosting choice and cost/plan approval.
- WSS/TLS certificate, DNS and exact allowed origins.
- TURN/ICE topology, public UDP reachability and firewall review.
- Secret-store integration and credential rotation procedure.
- Rate/DDoS limits, monitoring, room concurrency and capacity review.
- Two-device hardware acceptance and owner activation authorization.
- CSP tightening and public-security review.
- Media E2EE remains unimplemented and must not be claimed.
