# Phase J5 — LiveKit Direct Voice and Video Calls Report

Status: **IMPLEMENTED AND VERIFIED LOCALLY WITH MOCKS/UNITS; BLOCKED — EXTERNAL LIVEKIT / HARDWARE / OWNER**

## Implementation

- Client: direct-call state machine, signaling, runtime, incoming/ringing UI, call controls, floating
  call window, media tracks, mute/camera, reconnect, hang-up, cleanup and fullscreen display modes in
  `client/src/calls/*` and `client/src/components/calls/*`.
- Server: direct call signaling/state, LiveKit token handler in `server/src/livekit/*` and DATA
  bridge. Tokens are short-lived, bound to the call participant/session and room; media tokens are
  not issued from a caller-supplied arbitrary room.
- Authorization: direct-call media grants require authenticated accepted call state and current
  participant authorization; blocked/permission changes are rechecked; logout/session revocation
  cleanup is covered by call/realtime tests.
- Voice/video and screen share publication use LiveKit media grants (`MICROPHONE`, `CAMERA`,
  `SCREEN_SHARE`); screen sharing is presented in J6.
- LiveKit transport encryption is **not** media E2EE. The UI must not claim media E2EE.

## Verification

- Client full suite includes direct-call machine, UI, media runtime, history, reconnect, fullscreen,
  and live direct-call tests; all 1,610 baseline tests passed before J4 AI-only wiring.
- Server full suite includes direct-call, signaling, media, LiveKit config/token and DB5/DB6 tests;
  625 pass / 37 TODO / 0 fail.
- Authoritative runtime has `LIVEKIT_ENABLED=false` and client media flags false; calls show truthful
  unavailable/preview states.
- `compose.calls.yaml` is an optional local LiveKit overlay and is not part of the authoritative
  runtime; its local secret files are absent.
- No real LiveKit service, TURN/WSS infrastructure or billable/external media call was used.

## Blockers and decisions

- LiveKit hosting/credentials, WSS/TURN, CSP/network review (D5).
- Two-physical-device acceptance with real microphone/camera and screen share (D8).
- Media E2EE policy: not implemented; transport encryption only (D6).
- Owner authorization to enable direct calls and LiveKit in an environment.

See `docs/phase-j5-livekit-setup.md`.
