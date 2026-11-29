# Phase K6 - Physical Device Test Plan

Status: **PENDING - TWO PHYSICAL DEVICES NOT AVAILABLE IN THIS BATCH**

Date: 2026-11-28
Current accepted mode: same-machine loopback synthetic media only.

## 1. Modes explicitly separated

1. **Same-machine browser acceptance** - completed with synthetic media through local LiveKit on
   loopback.
2. **Two physical devices on a trusted private network** - PENDING; requires the safe private-network
   setup below.
3. **Public Internet production** - out of scope; requires cloud/WSS/TURN, HTTPS, billing and owner
   approval.

Synthetic browser tracks are never a physical-device PASS.

## 2. Safe private-network testing proposal

Only after separate owner approval and on a trusted private network:

- **Application origin:** exact `https://<host>.<private-domain>` or a browser secure-context
  override approved for testing; no public DNS exposure.
- **LiveKit origin:** exact `wss://<livekit-host>.<private-domain>`; no wildcard certificate.
- **TLS:** trusted private CA or owner-approved local certificate; browsers must treat the origin as
  secure. Do not disable TLS verification.
- **Reachability:** bind LiveKit to the private interface only; no router port forwarding, no public
  exposure, no firewall disabling.
- **ICE candidates:** advertise the private host IP using LiveKit `node_ip`/external-IP settings for
  the test; verify both devices receive a reachable candidate.
- **Media ports:** TCP 7881 and UDP 7882 (or the reviewed alternate) open only on the private
  network segment; signaling 7880/WSS only to the two test devices.
- **CSP:** `connect-src` must include the exact WSS origin; `media-src`/`frame-src` remain unchanged.
- **Credentials:** keep the local ignored LiveKit credentials off the client; server-only secret
  store; rotate after testing if exposure is suspected.
- **Restoration:** revert LiveKit bindings and app origins to loopback-only after testing; remove any
  temporary DNS/certificate/firewall rule; keep authoritative volumes and gates unchanged.
- **AUTH_ALLOWED_ORIGINS / secure cookies:** exact HTTPS origins; no `AUTH_ALLOW_HTTP_LOCAL` in the
  physical test; trusted proxy configuration reviewed.

## 3. Physical acceptance checklist

Two devices, two distinct synthetic accounts, real microphone/camera:

1. Direct voice call: ring, answer, two-way audio, mute/unmute, hang up, cleanup.
2. Direct video call: two-way video, camera off/on, device behaviour, cleanup.
3. Incoming decline, caller cancel, busy, ring timeout.
4. Blocked/outsider denial and session revocation during a call.
5. Network interruption (Wi-Fi toggle) and reconnect.
6. Screen sharing with the native picker, native Stop sharing, permission denial and source loss.
7. Community Voice Rooms (separate approval): three participants, mute, leave, room deletion,
   cross-room isolation, capacity and empty-room expiry timing.
8. Confirm no media recording/persistence; no media-E2EE claim.
9. Record device/browser/track/timing evidence without content or credentials.

## 4. Non-actions

- Do not expose ports publicly.
- Do not open router ports.
- Do not disable firewalls or browser security.
- Do not change authoritative network bindings without separate owner approval.
- Do not activate community voice rooms as part of this plan.
