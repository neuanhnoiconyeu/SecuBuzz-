# Phase K6 - Community Voice Rooms Acceptance

Status: **ISOLATED MULTI-PARTICIPANT ACCEPTANCE PASS; AUTHORITATIVE ACTIVATION REMAINS DISABLED**

Date: 2026-11-28
Evidence:
`tmp/k6/evidence/community-voice-rooms-2p.json` (26 checks),
`tmp/k6/evidence/community-voice-rooms-multiparty.json` (20 checks)

## 1. Architecture and gate

Community voice rooms remain the existing authenticated community catalog:

- any signed-in active account can discover/join;
- only the owner may rename/delete;
- default rooms are protected;
- private/group-scoped rooms and legacy conversation-room mappings remain off.

A dedicated gate now separates community rooms from direct calls:

- `VOICE_ROOMS_ENABLED=true` on the server and `NEXT_PUBLIC_VOICE_ROOMS_ENABLED=true` on the client
  are required for isolated community rooms;
- the authoritative overlay sets both false while direct calls stay active.

No schema migration, new authorization policy or cryptographic change was introduced.

## 2. Isolated acceptance results

Two-participant suite: **26/26 PASS**.

- authenticated catalog discovery; unauthenticated catalog rejected;
- room creation with session-derived owner; peer sees persisted room without owner controls;
- unauthorized rename/delete rejected; CSRF missing rejected;
- two participants join, receive real SFU audio, mute/unmute propagates;
- reload/rejoin preserves room metadata and media;
- microphone permission denial supports listen-only participation;
- owner delete disconnects both media sessions and denies further tokens;
- default Lounge join/leave; mobile no horizontal overflow;
- no attachment APIs used; no browser runtime exceptions.

Multi-participant/cross-room suite: **20/20 PASS**.

- three accounts join concurrently and coexist with three participants;
- this proves the LiveKit global `max_participants: 2` default does not constrain the explicit
  catalog room limit of 32;
- token for an invalid room and a direct-call-shaped room id is denied;
- cross-room A/B/C isolation: participants in different rooms see only their room's roster and no
  cross-room audio;
- duplicate session tab does not add a duplicate visible participant;
- logout/session revocation removes the participant and releases media; revoked session cannot
  request another room token;
- departing participants clean media tracks.

## 3. Capacity and lifecycle settings

- Catalog rooms request `maxParticipants: 32`, `emptyTimeout: 300` seconds and
  `departureTimeout: 30` seconds.
- Direct-call rooms still request `maxParticipants: 2` separately.
- The 300-second empty-room expiry was configuration-verified but not time-waited in this batch;
  departure cleanup and room deletion were observed. This timing item remains a residual test task
  for the physical/activation acceptance window.

## 4. Authoritative state

- `VOICE_ROOMS_ENABLED=false`; `NEXT_PUBLIC_VOICE_ROOMS_ENABLED=false`.
- Authoritative UI has no `Open Voice Rooms` control.
- `/api/voice/token` is disabled/forbidden on the authoritative runtime.
- Direct-call activation did not expose community rooms.

## 5. Remaining before authoritative activation

- Owner approval of the community-room policy.
- Physical multi-device audio/ICE acceptance.
- Timed empty-room expiry and capacity monitoring review.
- Exact CSP/origin/network plan for any non-loopback deployment.

## 6. Finalization addendum (2026-11-28)

- Real timing is now verified: departure cleanup **30 s**, initially empty room expiry **302 s**.
- `compose.voice-rooms.yaml` exists and was validated with the calls overlay but was not applied.
- Authoritative community rooms remain disabled pending physical two-device/owner approval.
- Latest evidence: `tmp/k6/evidence/community-voice-rooms-expiry.json` (8/8).
