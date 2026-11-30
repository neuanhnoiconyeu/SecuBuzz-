# Phase K5 - Direct-Call Security Acceptance

Status: **PASS FOR LOCAL REAL-SFU AND EXISTING SECURITY CONTRACTS; MEDIA E2EE NOT CLAIMED**

Date: 2026-11-28
Scope: direct-call token issuance, signaling authorization, media scope, revocation and secrets.

## 1. Security acceptance matrix

| Control | Evidence | Result |
| --- | --- | --- |
| Authenticated token issuance | Real-SFU harness only receives tokens after login; lifecycle decoded two participant JWTs | PASS |
| Session enforcement | Server LiveKit suite rejects anonymous/expired/demo sessions even if a resolver is wrong | PASS |
| CSRF enforcement | Browser token request without CSRF returned 403; server suite covers CSRF-free requests | PASS |
| Origin enforcement | Browser harness rejected unapproved Origin; server suite rejects cross-origin requests | PASS |
| Direct-conversation membership | Current DATA direct-conversation policy is rechecked for signaling and media; outsider tests pass | PASS |
| Blocked-user denial | Fresh block state denies calls and media; covered by server direct-call suites | PASS |
| Outsider denial | Non-participants cannot join or receive participant tokens | PASS |
| Room-specific grants | JWT `video.room` equals the private `direct:<sha256>` room; participant/peer identities are derived | PASS |
| Token TTL | Issued direct-call tokens are `> 0` and `<= 30` seconds, bounded by session expiry | PASS |
| No administrative grants | No `roomAdmin`, `roomCreate`, `roomList`, hidden-room or metadata-update grant | PASS |
| Publish scope | `canPublishSources` is exactly microphone/camera/screen share; data publish is false | PASS |
| Replay limitation | Short JWTs cannot be individually revoked; room deletion and session revalidation terminate the media path | PASS (documented limitation) |
| Session revocation/logout | Browser lifecycle logged out during a live call; media stopped, tracks released, new token denied | PASS |
| Authorization changes during a call | Server suites cover revocation/block/membership changes; media ends fail-closed | PASS |
| Accept/terminate races | Server suites cover accept/cancel, simultaneous cross-calls, late directory responses and slow room create/delete races | PASS |
| Credential exposure | Server-only key/secret; client build scan found no key, secret, env-name or JWT-prefix match; no tokens logged | PASS |
| Direct-message/group crypto contracts | No migration, protocol, key-schedule or group-messaging change; E2EE/group suites pass | PASS |
| Media encryption distinction | UI states LiveKit transport encryption and that end-to-end media encryption is not enabled | PASS |

## 2. Token claim evidence

Lifecycle acceptance decoded real JWTs in memory and stored only non-secret claims:

- two participant identities, both 64-character derived hashes and different from each other;
- both tokens bound to the same call-specific `direct:` room;
- `roomJoin`, `canPublish`, `canSubscribe` true; `canPublishData` and `canUpdateOwnMetadata` false;
- publish sources exactly `microphone`, `camera`, `screen_share`;
- no administrative fields;
- short expiry bounded at 30 seconds or less;
- the token response/server URL matched the configured loopback LiveKit endpoint.

Participant JWTs, API keys and API secrets were never written to evidence, logs or the client bundle.

## 3. Revocation and replay model

LiveKit access tokens are bearer capabilities. Once issued, a token cannot be individually revoked
before expiry. The implementation therefore:

- keeps admission to at most 30 seconds for direct calls;
- rechecks session state, membership and block state before and after signing;
- owns an end-to-end call signaling state machine and media lifecycle;
- deletes the private room on hang-up, decline, cancellation, revocation or call end;
- stops local capture immediately on signaling loss or authorization change;
- prevents a second device from taking over an active media session (`media_in_use`).

This is a bounded-capability model, not per-JWT revocation. It is accepted for the local restricted
MVP and must be re-reviewed before any public/TURN deployment.

## 4. Transport encryption versus media E2EE

LiveKit provides WebRTC/SFU transport encryption (DTLS/SRTP). It does **not** provide end-to-end
media encryption in this implementation. The server/SFU can carry decrypted media by design. The UI
explicitly discloses this and no E2EE media claim is made. Direct-message text and attachment E2EE
contracts are unchanged and separate from call media.

## 5. Verification counts

- server LiveKit/direct-call/DATA call suites: **51/51 PASS**
- server auth/authorization/group/E2EE/realtime suites: **88/88 PASS**
- browser lifecycle security checks: token claims, TTL, grants, multi-tab and logout included in
  **25/25 PASS**
- real-SFU harness security checks: unauthorized token 403, CSRF 403, token failure cleanup and no
  attachment-storage use included in **29/29 PASS**
- production client build scan: zero key/secret/JWT matches

## 6. Residual security decisions for activation

1. Keep exact HTTPS/WSS origins and tighten production `connect-src` to the chosen LiveKit host.
2. Store API key/secret only in the platform/server secret store; never expose them to the client.
3. Review TURN/ICE topology and DDoS/rate limits before public exposure.
4. Keep short token admission and room deletion as the revocation mechanism until a stronger
   per-session media revocation design exists.
5. Keep the transport-encryption-only disclosure; do not claim media E2EE.
