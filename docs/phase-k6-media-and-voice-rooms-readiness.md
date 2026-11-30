# Phase K6 - Screen Sharing and Voice Rooms Readiness

Status: **SCREEN SHARING ACCEPTED AND LOCALLY AVAILABLE; COMMUNITY VOICE ROOMS ISOLATED-ACCEPTED / AUTHORITATIVE OFF; PHYSICAL HARDWARE PENDING**

## 1. Screen sharing audit

- Client call controls expose explicit Share screen/Stop sharing; the media runtime uses LiveKit
  `SCREEN_SHARE` publication.
- Start/stop, permission denial, call termination and component unmount release the screen track and
  presentation state.
- Remote screen tracks are rendered in the call stage; responsive display modes and fullscreen paths
  are covered by call UI tests.
- Screen-sharing tests are included in the 59 client call/voice tests (including
  `callWindowDisplayModes` and `liveDirectCalls`), all passing.
- Screen sharing is part of direct calls and remains unavailable while direct/media gates are off.
- No browser permission or real device can be proven by synthetic tests; hardware acceptance remains
  required.

## 2. Voice Rooms authorization audit

Actual DATA composition:

- `DATA/server/voice/rooms.js` requires an active authenticated session, catalog room existence and
  owner/member rules for writes.
- `server/src/data/bridge.ts:95-106` supplies `authorizeCatalogRoom` from DATA's authoritative
  `voiceRooms.authorize`; it is not caller-supplied.
- `prepareCatalogRoom` creates a LiveKit room with max 32 participants, empty timeout 300 s and
  departure timeout 30 s, then re-authorizes the session and catalog row before a token is returned.
- Catalog token admission is at most 30 seconds; the token is scoped to the authenticated identity
  and computed catalog room. No arbitrary room/identity is accepted.
- Deleting a room cancels/reaps the LiveKit room; tombstone cleanup retries and never reopens
  admission. Session/logout and catalog changes fail closed.
- Catalog room review: rooms are community rooms visible to signed-in users, not group-membership
  rooms. Voice Room authorization is independent of Group Messaging and does not require enabling it.

Targeted evidence:

- DATA voice-room/password-reset suite: **8/8 PASS** (voice-room tests plus recovery tests).
- Client call/Voice Room tests: **59/59 PASS** across six suites.
- Server LiveKit/call suites: **49/49 PASS**, including catalog token/room-deletion/unauthorized cases.
- No live external LiveKit service or hardware was used.

## 3. Access-policy recommendation

For the restricted MVP, keep the existing **authenticated community catalog rooms** model:

- any signed-in active account may discover/join a catalog room;
- only the room owner may rename/delete;
- default rooms are protected and cannot be user-managed;
- no group-membership restriction is implied or activated.

If the owner wants private/group-scoped Voice Rooms, that requires a separate policy/contract and
must not be achieved by enabling Group Messaging. Group Voice Rooms remain deferred.

## 4. External requirements and acceptance

- LiveKit host/WSS/TURN and server/client media flags.
- Two-device/browser acceptance for join/leave, mic, reconnection, room cleanup, session/logout,
  removed/deleted room, outsider denial and screen share.
- Review the 32-member/empty-timeout/departure-timeout and 30 s token admission values against the
  chosen LiveKit plan.
- Confirm no media-E2EE claim; transport encryption is not media E2EE.

## 5. Activation and rollback

Activation: owner approves room policy and LiveKit setup; configure the isolated/authorized instance;
run browser/hardware checks; then enable the media gate.

Rollback: disable client media/call flags and `LIVEKIT_ENABLED`; terminate active rooms; preserve
catalog rows/tombstones and do not delete volumes. Group Messaging stays off independently.

## 6. Remaining blockers

- Owner room-access policy approval (community vs private/group).
- LiveKit external setup and hardware acceptance.
- Media E2EE and Group Voice Rooms remain unimplemented/deferred.

## 7. K6 isolated and local acceptance (2026-11-28)

- Screen sharing: isolated **16/16** and authoritative **16/16 PASS** with an explicit synthetic
  canvas source. Start/stop, repeated cycles, permission denial, camera/mic coexistence, network
  reconnect, multi-tab, hangup and logout cleanup passed. Native browser Stop-sharing and physical
  screen-picker behavior remain PENDING.
- Community voice rooms: isolated two-party **26/26** and multi-party/cross-room **20/20 PASS**,
  including three concurrent participants, mute propagation, cross-room isolation, session
  revocation, invalid tokens and departure cleanup.
- A dedicated `VOICE_ROOMS_ENABLED` / `NEXT_PUBLIC_VOICE_ROOMS_ENABLED` gate separates community
  rooms from direct calls. Authoritative values remain `false`; no `Open Voice Rooms` UI and no room
  token issuance are exposed.
- Three participants coexisted despite LiveKit's global `max_participants: 2`; catalog rooms request
  their own `maxParticipants: 32`, while direct rooms remain capped at two.
- The 300-second empty-room expiry is configuration-verified but not time-waited; departure cleanup
  and room deletion were observed.
- No schema migration, cryptographic change or private/group voice-room activation occurred.
- Details: `docs/phase-k6-screen-sharing-acceptance.md`,
  `docs/phase-k6-community-voice-rooms-acceptance.md`,
  `docs/phase-k6-media-security-review.md`,
  `docs/phase-k6-authoritative-activation-proposal.md`.

## 8. Finalization update (2026-11-28)

- Dedicated `compose.voice-rooms.yaml` prepared and validated, but **not applied**.
- Real timing now verified: departure cleanup 30 s, initially empty room expiry 302 s.
- Authoritative community rooms remain off pending physical two-device audio/ICE and owner
  activation approval.
- Details: `docs/phase-k6-community-voice-rooms-finalization-report.md`,
  `docs/phase-k6-community-voice-rooms-authoritative-acceptance.md`.
