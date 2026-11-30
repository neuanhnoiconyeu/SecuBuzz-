# Phase K5 - LiveKit Direct Calls Activation Readiness

Status: **AUTHORITATIVE LOCAL DIRECT CALLS ACTIVE; COMMUNITY VOICE ROOMS AND PHYSICAL HARDWARE PENDING**

## 1. Actual implementation audit

- Server token/config: `server/src/livekit/{config,http}.ts`.
- Client calling: `client/src/calls/*`, `client/src/voice/*`, `client/src/components/calls/*`.
- Signaling/state: DATA direct-call service and realtime bridge.
- Voice/video/screen share publications use LiveKit track grants; screen share is covered in K6.
- There is no separate media server inside the application; LiveKit is external/optional infrastructure.

Verified behavior from source/tests:

- outgoing call, incoming ring, accept, decline, cancel, hangup;
- call state synchronization across devices and revisions;
- microphone/camera controls, permission-denied handling and capture release;
- reconnect/synchronization and terminal cleanup;
- accepted-call media tokens only, bound to the two authenticated endpoints and a private room;
- short admission TTL (direct/catalog max 30 seconds; legacy configured room max 300 seconds);
- session/CSRF/Origin checks, current membership/block and accepted signaling required;
- session revocation, hangup, disconnect and room creation failure fail closed and delete/stop media;
- no caller-supplied identity, arbitrary room, arbitrary signaling metadata or oversized payload.

## 2. Test evidence

| Area | Result |
| --- | --- |
| Server LiveKit/direct-call/call-state suites | **49/49 PASS** |
| Client call UI/live calls/LiveKit hooks | **59/59 PASS** |
| Full server baseline | 662 tests, 625 pass, 37 TODO, 0 fail |
| Full client baseline | 150 suites, 1,610 tests pass |
| Browser real-SFU script | Available (`client/scripts/verify-authenticated-calls.cjs`); **not executed** |
| Two-device hardware acceptance | **NOT PERFORMED** |

Synthetic/local media and mocked SFU tests are not two-device hardware acceptance and are not a live
LiveKit service claim.

## 3. Configuration options

### Managed LiveKit Cloud

- `LIVEKIT_ENABLED=true`
- `LIVEKIT_URL=wss://<exact-livekit-host>`
- `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` in server/platform secrets
- Client `NEXT_PUBLIC_DIRECT_CALLS_ENABLED=true`, `NEXT_PUBLIC_LIVEKIT_ENABLED=true`,
  `NEXT_PUBLIC_LIVEKIT_URL` matching the WSS endpoint
- Exact `AUTH_ALLOWED_ORIGINS`; CSP/connect-src, TURN/ICE reachability

### Self-hosted LiveKit

- Same server/client variables with a self-hosted WSS endpoint.
- Optional local overlay `compose.calls.yaml` requires
  `docker/secrets/livekit/backend.env` and `config.yaml`; initialize with
  `node docker/init-livekit.cjs`. Not required for the base application and not used by the
  authoritative v19 runtime.

## 4. Security notes

- Media tokens are scoped to the authenticated participant and room and are not arbitrary room
  grants.
- Token admission is short; a token already issued cannot be individually revoked, so revocation
  terminates the media room/authorization path rather than relying on the JWT alone.
- LiveKit transport encryption is SFU transport security, **not media E2EE**. No media-E2EE claim is
  made.
- No external service, credentials, TURN or billable call was configured or used.

## 5. Owner-assisted hardware checklist

1. Use two physical devices with distinct browsers/accounts and real microphone/camera.
2. Authorized voice call: dial, ring, accept, audio both ways, mute/unmute, hang up, cleanup.
3. Authorized video call: camera on/off, both-way video, device switch if available.
4. Decline, cancel, missed/ring timeout, busy/self/blocked/outsider cases.
5. Session revoke/logout while in call; verify media room termination and no new token.
6. Network interruption/reconnect and terminal cleanup.
7. Screen share start/stop and call-end cleanup.
8. Confirm UI does not claim media E2EE. Record participant/track evidence without content.

## 6. Activation and rollback

1. Owner chooses hosting and supplies credentials, WSS/TURN and hardware acceptance window.
2. Configure server/client flags and exact HTTPS origins.
3. Run a two-device acceptance with synthetic accounts; verify token scope, revocation, block,
   reconnect, cleanup and screen share.
4. Keep direct calls disabled on the authoritative runtime until approval.

Rollback: set `LIVEKIT_ENABLED=false`, client call flags false, recreate, terminate active rooms,
preserve call history/data; revoke/rotate credentials if needed. No volume deletion.

## 7. Remaining blockers

- LiveKit hosting/credentials/WSS/TURN, CSP/network review.
- Two-device hardware acceptance (D8).
- Owner activation authorization; media E2EE remains unimplemented.

## 8. Local real-SFU integration (2026-11-28)

- Ran pinned LiveKit server `1.13.11` locally on loopback with generated, ignored development
  credentials from `docker/init-livekit.cjs`; no cloud resource or authoritative gate was used.
- Real headless-browser SFU acceptance: **29/29 PASS** (voice, video, mute, camera off/on, decline,
  cancel, permission denial, token failure, cleanup).
- Lifecycle/security: **25/25 PASS** (JWT claims/TTL/no admin grants, network reconnect, multiple
  tabs, logout/session revocation).
- UI/UX: **18/18 PASS** (incoming/outgoing, controls, keyboard, light/dark, mobile, reduced motion).
- Targeted regression: server calls/LiveKit 51/51, client calls/voice 123/123, full client 150 suites/1,612, DATA target 203/203,
  server auth/group/E2EE 88/88, client auth/E2EE/group 203/203, TypeScript and production build pass,
  client artifact scan zero secrets/JWTs.
- One production fix: direct-call SDK rooms disable adaptive/dynacast to make camera re-enable
  deterministic; Voice Rooms keep prior behavior.
- No authoritative LiveKit gate, volume, migration, owner data or cryptographic contract changed.
- Remaining blockers are now: owner activation approval, physical two-device hardware acceptance,
  LiveKit Cloud/WSS/TURN/CSP production setup, monitoring/capacity review, and the explicit
  transport-encryption-only media limitation. Media E2EE is still not implemented.
- Details: `docs/phase-k5-local-livekit-integration-report.md`,
  `docs/phase-k5-browser-call-acceptance.md`, `docs/phase-k5-direct-call-security-acceptance.md`,
  `docs/phase-k5-authoritative-activation-proposal.md`, `docs/phase-k5-completion-report.md`.

## 9. Authoritative direct-call activation (2026-11-28)

- The owner authorized authoritative local direct-call activation. The reviewed `compose.calls.yaml`
  overlay is active with the pinned LiveKit `1.13.11` image, loopback-only ports and existing ignored
  local credentials.
- Authoritative real-SFU direct voice/video acceptance: **32/32 PASS**, including mute, camera
  off/on, decline, cancel, ring timeout, reconnect, multi-tab, logout and JWT claim checks.
- Community Voice Rooms remain disabled by the independent server/client gate. They are not implied
  by direct-call activation.
- Physical two-device hardware acceptance and native screen-picker Stop-sharing remain PENDING.
- Media is WebRTC transport-encrypted only; media E2EE is not implemented.
- Details: `docs/phase-k5-authoritative-livekit-activation-report.md`,
  `docs/phase-k5-authoritative-call-acceptance.md`.
