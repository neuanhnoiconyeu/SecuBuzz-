# Phase K5 - Authoritative Call Acceptance

Status: **32/32 PASS AGAINST AUTHORITATIVE V20 WITH REAL LOCAL LIVEKIT SFU**

Date: 2026-11-28
Origin: `http://localhost:3001`
Evidence: `tmp/k6/evidence/authoritative-calls-228653f4/`
Source fingerprint: `[snapshot digest withheld]`

## 1. Test boundary

- Two new synthetic accounts only (`authcall-*`); no owner account, owner message, owner attachment,
  owner group or owner cryptographic identity was modified.
- Headless Chrome with synthetic fake microphone/video through the real authoritative LiveKit SFU.
- Physical microphone/camera/two-device acceptance is **PENDING**; synthetic media is not a hardware
  PASS.

## 2. Accepted lifecycle

| Check | Result |
| --- | --- |
| Authoritative login 200 and unauthenticated API 401 | PASS |
| Voice/video call controls visible in the direct-conversation header | PASS |
| Outgoing ringing and incoming dialog | PASS |
| Voice call: answer, two-way synthetic audio | PASS |
| Microphone mute/unmute and resumed audio | PASS |
| Voice hangup and media cleanup | PASS |
| Video call: two-way synthetic audio and video | PASS |
| Camera off/on and reliable re-subscription | PASS |
| Video hangup and cleanup | PASS |
| Incoming decline and outgoing cancel synchronization | PASS |
| Ring timeout without media capture | PASS |
| Real JWT capture: private room, derived identity, no admin grants, TTL <= 30 s | PASS |
| Network interruption and reconnect | PASS |
| Multiple tab does not capture a second media session; owning call survives | PASS |
| Logout/session revocation terminates media | PASS |
| No browser runtime exceptions | PASS |
| No attachment storage use for call media | PASS |

The conversation header screenshot is `conversation-call-buttons.png`; call states are captured in
`incoming-outgoing-voice.png`, `incoming-voice-dialog.png`, `active-voice-call.png` and
`active-video-call.png`.

## 3. Security and gate observations

- Community Voice Rooms are not exposed on the authoritative runtime and `/api/voice/token` is
  disabled.
- An unauthorized direct-call token request is denied.
- Community-room token paths reject direct-call-shaped identifiers; direct-call room names remain
  private `direct:<sha256>`.
- No API key, secret or participant JWT was written to evidence or browser storage by the harness.

## 4. Busy/block/outsider coverage

Server security suites cover simultaneous/busy calls, blocked-user denial, outsider denial, accept /
cancel races, late directory responses and authorization changes. These were re-run in the full
server regression (666 tests, 629 pass, 37 TODO, 0 fail).

## 5. Remaining limitations

- Physical two-device hardware acceptance remains PENDING.
- Transport encryption only; media E2EE is not implemented or claimed.
- Local loopback runtime only; no public WSS/TURN exposure.
