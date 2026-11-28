# Phase K8.4 - Physical Test Checklist

Status: **PENDING - NOT PERFORMED**

Use only on an owner-approved trusted private network; do not expose services publicly or disable
firewall/TLS/browser security.

## Direct calls

- [ ] Two physical devices with real microphone/camera on the approved private network.
- [ ] Direct voice call: ring, answer, two-way audio, mute/unmute, hang up, cleanup.
- [ ] Direct video call: two-way video, camera off/on, device selection, hang up, cleanup.
- [ ] Decline, caller cancel, busy, ring timeout.
- [ ] Network interruption/reconnect and terminal cleanup.
- [ ] ICE candidate reachability for both devices; TCP/UDP media path verified.
- [ ] Logout/session revocation terminates active media.

## Screen sharing

- [ ] Native screen picker opens from explicit user action.
- [ ] Window/tab/screen selection and remote rendering.
- [ ] Native browser Stop-sharing and OS source loss clean up local/remote state.
- [ ] Camera/microphone coexist; repeated start/stop.
- [ ] No recording or persistence.

## Community Voice Rooms (separate activation approval)

- [ ] Navigation/entry visible only when authorized.
- [ ] Create/rename/delete owner rules; default rooms protected.
- [ ] 2- and 3-participant bidirectional audio, mute, presence.
- [ ] Cross-room isolation.
- [ ] Capacity 32 policy review.
- [ ] Departure cleanup 30 s and empty-room expiry 300 s observed.
- [ ] Session revocation and room-deletion cleanup.

## Security/cleanup

- [ ] Exact HTTPS/WSS origins and CSP reviewed.
- [ ] No tokens/credentials in browser console or logs.
- [ ] No media recording.
- [ ] Restore loopback-only bindings after testing.
- [ ] Preserve v20 data; no v19 rollback.
