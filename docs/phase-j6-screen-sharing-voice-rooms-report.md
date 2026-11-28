# Phase J6 — Screen Sharing and Voice Rooms Report

Status: **SCREEN SHARE IMPLEMENTED; VOICE ROOM CATALOG AUTHORIZATION IMPLEMENTED; MEDIA GATES DISABLED**

## Screen sharing

- Initiation is explicit through the call controls (`Share screen` / `Stop sharing`).
- Uses LiveKit SCREEN_SHARE publication; remote screen tracks render in the call stage.
- Stop/cleanup runs when sharing stops, the call ends, the call layer unmounts, or media state is no
  longer connected.
- Permission denial and media errors are surfaced through the existing device-error UI; call media
  state remains fail-closed.
- Owner-approved responsive call presentation is retained; no redesign was introduced.

## Voice Rooms

- Catalog data: migration `0014-voice-rooms.sql`, `DATA/server/voice/rooms.js`, client
  `VoiceRoomsWorkspace`/`useRoomCatalog`.
- Room creation, rename/delete ownership, list/discovery, name/id validation, CSRF/Origin checks,
  rate limits, idempotent creation, tombstones and protected default rooms are implemented and tested.
- **Authorization finding:** the previously reported missing authorizeRoom authority is now
  implemented in the current tree: `server/src/data/bridge.ts` supplies `authorizeCatalogRoom` and
  `prepareCatalogRoom`; `DATA/server/voice/rooms.js` requires an authenticated active session and a
  current catalog room; `server/src/livekit/http.ts` rechecks the authorization before and after
  token issuance. A caller-supplied room ID alone does not mint a token.
- Catalog rooms currently behave as authenticated community rooms (visible to signed-in users), with
  owner-controlled management; group-membership-only rooms are not the current catalog policy and
  Group Voice Rooms remain deferred.
- LiveKit token issuance remains disabled in the authoritative runtime.

## Verification

- Client full suite includes screen-share/call media tests and custom room/catalog/voice workspace
  tests; server and DATA LiveKit/voice-room suites pass.
- No real media room, external LiveKit service or hardware acceptance was performed.
- Authoritative feature flags remain off.

## Owner decisions / blockers

- LiveKit hosting/credentials/WSS/TURN and two-device media acceptance (D5/D8).
- Voice Room access policy: confirm whether catalog rooms remain community-wide or require
  conversation/group membership. Group Voice Rooms require separate approval (D2).
- Media E2EE is not implemented and must not be claimed.
- No authoritative media gate was activated.
