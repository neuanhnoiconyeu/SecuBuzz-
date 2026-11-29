# Phase K5 - Local LiveKit Integration Report

Status: **LOCAL LIVEKIT VOICE/VIDEO INTEGRATION VERIFIED WITH REAL SFU; AUTHORITATIVE CALL GATES REMAIN OFF**

Date: 2026-11-28
Workspace: `<LOCAL_PATH>`
Branch: `feat/submission-mvp`
Authoritative database: v20 (ledger 1-20)
Authoritative runtime: `http://localhost:3001`, healthy

No commit, push, merge, deployment, cloud provisioning, LiveKit Cloud credential or authoritative
feature activation was performed.

## 1. Recovered existing implementation

The existing calling subsystem was reused rather than rebuilt:

- server LiveKit config/token/lifecycle: `server/src/livekit/{config,http,directCalls}.ts`
- server call protocol/router: `server/src/calls/*`, `server/src/data/calls.ts`
- DATA direct-call authorization and realtime bridge: `server/src/data/bridge.ts`,
  `DATA/server/app.js`
- client signaling/media/UI: `client/src/calls/*`, `client/src/voice/*`,
  `client/src/components/calls/*`
- existing real-SFU harness: `client/scripts/verify-authenticated-calls.cjs`
- local overlay and credential bootstrap: `compose.calls.yaml`, `docker/init-livekit.cjs`

Completed before this batch: signaling lifecycle, token scoping, session/CSRF/Origin checks,
membership/block checks, media cleanup, reconnect logic, screen-sharing code, Voice Room code and
mock/unit tests. Not previously verified: real local LiveKit SFU media, camera re-enable after
off/on, browser network interruption, multiple tabs, real JWT claim inspection, and browser UI
acceptance across themes/mobile/reduced motion.

## 2. Isolated local infrastructure

Local development credentials were generated with `node docker/init-livekit.cjs` into the ignored
`docker/secrets/livekit/` directory. No credential was printed, committed or placed in a
`NEXT_PUBLIC_*` variable.

| Item | Value |
| --- | --- |
| LiveKit server image | `livekit/livekit-server@sha256:[snapshot digest withheld]` |
| LiveKit server version | `1.13.11` |
| `livekit-server-sdk` | `^2.19.3` |
| `livekit-client` | `^2.24.1` |
| Server URL | `ws://localhost:7880` (loopback development only) |
| TCP ports | `127.0.0.1:7880`, `127.0.0.1:7881` |
| UDP port | `127.0.0.1:7882` |
| Container hardening | read-only rootfs, `/tmp` tmpfs, `cap_drop: ALL`, `no-new-privileges` |
| API key / secret length | 36 / 96 characters from local CSPRNG |
| Room defaults | `auto_create: false`, `max_participants: 2`, `node_ip: 127.0.0.1`, no external IP |
| Credential files | ignored by `.gitignore` (`secrets/`) and excluded by `.dockerignore` (`**/secrets`) |

The existing Docker overlay `compose.calls.yaml` remains the documented repository convention for
attaching a local LiveKit service to the backend namespace with loopback-only ports. For isolated
acceptance the pinned server was run behind the same generated `config.yaml` and loopback ports while
the browser harness started disposable DATA/Next processes on random ports with a fresh database.

LiveKit room creation/deletion was exercised by the direct-call lifecycle: private
`direct:<sha256>` rooms, two-participant limit, short empty/departure timeouts and deletion on call
end. LiveKit logs showed only expected client-initiated data-channel close warnings at call teardown;
no room or token errors occurred.

## 3. Production source change

One targeted production fix was required:

`client/src/voice/livekitConnection.ts` now constructs the browser SDK room with
`adaptiveStream`/`dynacast` disabled for direct calls only; Voice Rooms retain their existing
adaptive/dynacast behavior. The real-SFU run showed that after camera off → on, the remote peer did
not resume the re-published camera track with adaptive streaming enabled. Disabling those two
small-room optimizations for direct calls made camera re-enable deterministic in the real SFU test.
No cryptographic, authentication, authorization, migration or gate contract changed.

Test-harness-only changes: the existing real-SFU script now uses a longer synthetic Y4M fixture,
retries terminal-panel dismissal while end synchronization completes, and two new isolated
acceptance scripts cover lifecycle and UI. These are not runtime features.

## 4. Verification results

| Area | Result |
| --- | --- |
| Real-SFU voice/video browser acceptance | **29/29 PASS** |
| Real-SFU lifecycle (tokens/reconnect/multi-tab/logout) | **25/25 PASS** |
| Call UI/themes/mobile/keyboard/reduced motion | **18/18 PASS** |
| Server LiveKit/direct-call/DATA call suites | **51/51 PASS** |
| Client call/voice suites | **123/123 PASS** |
| Full client Jest | **150 suites / 1,612 tests PASS** |
| DATA auth/voice/group/E2EE/schema slice | **203/203 PASS** |
| Server auth/authorization/group/E2EE/realtime slice | **88/88 PASS** |
| Client auth/E2EE/group/attachment slice | **203/203 PASS** |
| `docker/init-livekit.test.cjs` | **4/4 PASS** |
| Server TypeScript | exit 0 |
| Client TypeScript | exit 0 |
| Production client build | PASS |
| Production client artifact secret/JWT scan | 0 matches for API key/secret, env names or JWT prefix |

Authoritative v20 verification after isolated work: ledger 1-20, integrity `ok`, FK `[]`, login 200,
backend/frontend healthy, v20 volume pair mounted, owner-data snapshot unchanged from the K4 close
(16 users / 11 conversations / 14 messages / 18 device keys). No K5 process connected to the
authoritative database. Authoritative `NEXT_PUBLIC_LIVEKIT_ENABLED=false` and no direct-call flag are
present; no LiveKit server environment exists in the authoritative containers.

## 5. Remaining limitations

- Browser acceptance used headless Chrome with synthetic fake microphone/video, not physical
  hardware. Two-device hardware acceptance remains required (see activation proposal).
- Media is protected by LiveKit/WebRTC transport encryption, **not** end-to-end media encryption.
  No media-E2EE claim is made.
- LiveKit Cloud, WSS, TURN and public-network ICE were not provisioned or tested.
- Screen-sharing and community Voice Rooms remain K6 scope.
- Production CSP currently allows `wss:`/`ws:` broadly; activation should tighten `connect-src` to
  the exact LiveKit host where practical.
- The local LiveKit container was removed after acceptance; generated ignored credentials remain
  available for the owner to reuse or rotate.
