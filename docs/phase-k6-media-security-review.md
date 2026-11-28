# Phase K6 - Media Security Review

Status: **PASS FOR LOCAL RESTRICTED MVP SECURITY CONTRACTS; TRANSPORT ENCRYPTION ONLY**

Date: 2026-11-28

## 1. Authorization and token scope

- Direct-call and community-room tokens are issued only after authenticated session, Origin and
  CSRF checks.
- Direct-call tokens are bound to a private call-specific room and the two authorized participants;
  participant identities are derived server-side.
- Community-room tokens are bound to the authenticated identity and the catalog room after DATA's
  current room authorization.
- Tokens carry join/publish/subscribe grants only: no `roomAdmin`, `roomCreate`, `roomList`, hidden
  room or metadata update; data publish is false.
- Direct-call admission TTL is at most 30 seconds; community tokens are also at most 30 seconds.
- Direct-call tokens cannot redeem community rooms; the community path rejects direct-call-shaped
  identifiers and vice versa.

## 2. Runtime isolation

- Authoritative direct calls use LiveKit `LIVEKIT_ENABLED=true`.
- Community voice rooms use the independent `VOICE_ROOMS_ENABLED=false` and
  `NEXT_PUBLIC_VOICE_ROOMS_ENABLED=false` gates. The UI is hidden and `/api/voice/token` is denied.
- Group Management remains on (50/20/10); Group Messaging remains off.
- Gemini and Resend remain off.
- Membership, block, session and Origin policies are unchanged.

## 3. Revocation and races

- Logout/session revocation terminated direct-call and screen-sharing media in browser acceptance.
- Community-room session revocation removed the participant and released tracks in isolated tests.
- Hangup, decline, cancel, deletion and call termination clean rooms and local tracks.
- Server suites cover accept/cancel races, slow room create/delete, revocation, blocked/outsider
  denial and duplicate-device media ownership.
- LiveKit JWTs are bearer capabilities and cannot be individually revoked before expiry; the accepted
  model relies on short TTL, room deletion and session revalidation.

## 4. Media encryption distinction

- LiveKit/WebRTC provides transport encryption (DTLS/SRTP), **not** end-to-end media encryption.
- The call UI explicitly states that transport encryption is used and end-to-end media encryption is
  not enabled.
- No media-E2EE implementation or claim was added.
- Message and attachment E2EE contracts are unchanged.

## 5. Screen capture privacy

- Screen capture requires an explicit user action and browser permission.
- No automatic capture, no recording, no persistence of screen content.
- Screen sharing does not use attachment/message storage.
- A second tab does not auto-start capture.
- Native browser Stop-sharing remains a physical-browser verification item.

## 6. Secrets and logs

- LiveKit credentials are server-only in ignored local files; no `NEXT_PUBLIC` secret exists.
- Client production build scan found zero API key, secret, credential variable name or JWT-prefix
  matches.
- Evidence files contain claims summaries only, never participant JWTs.
- No prompt, audio/video content, participant token or credential was logged.

## 7. Residual risks

- Loopback-only local deployment; no public WSS/TURN/ICE or CSP tightening validated.
- Physical device hardware and network interruption acceptance remain PENDING.
- Token replay bounded by short TTL/room deletion rather than per-JWT revocation.
- Community-room 300-second empty expiry was not time-waited.
