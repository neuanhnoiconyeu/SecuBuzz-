# Phase K8.1 - Community Voice Rooms Final Acceptance

Status: **AUTHORITATIVE LOCAL ACTIVATION COMPLETE (19/19); PHYSICAL TWO-DEVICE ACCEPTANCE PENDING**

Date: 2026-11-28
Combined overlay validation:
`docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml -f compose.group-messaging.yaml -f compose.voice-rooms.yaml config --quiet` → exit 0.

## 1. Configuration compatibility

Effective combined configuration (validated without printing secrets):

- `GROUPS_API_ENABLED=true`, `GROUP_MESSAGING_ENABLED=true`, limits 50/20/10;
- `LIVEKIT_ENABLED=true`, direct-call flags true;
- `VOICE_ROOMS_ENABLED=true` only when `compose.voice-rooms.yaml` is included;
- `NEXT_PUBLIC_VOICE_ROOMS_ENABLED=true` only with that overlay;
- `AI_REMOTE_ENABLED=false`.

The current authoritative runtime still has `VOICE_ROOMS_ENABLED=false` and
`NEXT_PUBLIC_VOICE_ROOMS_ENABLED=false`.

## 2. Isolated acceptance reused

- Two-participant community room suite: **26/26 PASS**.
- Multi-participant/cross-room suite: **20/20 PASS** (3 simultaneous participants).
- Real cleanup timing: **8/8 PASS** — departure cleanup 30 s, initially empty room expiry 302 s.

Verified: authenticated catalog, room creation, discovery, join/leave, multiple participants,
bidirectional audio, mute/unmute, presence, cross-room isolation, duplicate-tab non-duplication,
session revocation, owner rename/delete rules, default-room protection, mobile no-overflow, explicit light/dark themes, and no attachment/recording storage.

Direct calls remain separately capped at two participants; catalog rooms request 32. Three
participants coexisting proves the global LiveKit default does not constrain the explicit room
capacity.

## 3. Policy

- Authenticated accounts discover/join community rooms.
- Creation and owner rename/delete follow existing rules.
- Max 32 participants; empty timeout 300 s; departure timeout 30 s.
- Private direct rooms remain two participants.
- Private/group-scoped rooms and legacy mappings remain disabled.

No new moderation/ownership exception was introduced.

## 4. Authoritative activation

The owner authorized restricted-local Voice Rooms activation with physical two-device acceptance
deferred to before public release. The four-overlay stack was activated:

```powershell
docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml -f compose.group-messaging.yaml -f compose.voice-rooms.yaml up -d --wait --wait-timeout 300
```

Authoritative acceptance: **19/19 PASS**. The actual application shows `Open Voice Rooms`; three
synthetic users created/discovered/joined a room, received bidirectional audio, mute presence,
reconnected, owner-renamed, one session was revoked, the room was deleted and all media cleaned up.
Dark/mobile UI passed. Private calls and screen sharing still pass after activation.

Pre-activation snapshot:
`<LOCAL_PATH>`.

Physical two-device microphone/camera/ICE acceptance remains **PENDING** before public release.

Rollback: drop `compose.voice-rooms.yaml` and recreate; preserve v20 data, Group Messaging and direct
calls.
