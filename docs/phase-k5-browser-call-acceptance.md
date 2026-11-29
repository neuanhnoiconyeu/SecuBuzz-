# Phase K5 - Browser Call Acceptance

Status: **PASS - REAL LOCAL LIVEKIT SFU WITH SYNTHETIC MEDIA; PHYSICAL HARDWARE NOT CLAIMED**

Date: 2026-11-28
Environment: isolated DATA/Next processes on random loopback ports, fresh v20-schema database, pinned
LiveKit server `1.13.11` at `ws://localhost:7880`.
Evidence root: `tmp/k5-livekit/evidence/`
Source fingerprint: `[snapshot digest withheld]`
(captured after the final acceptance runs; later documentation-only edits do not change runtime
source)

## 1. Real-SFU voice/video acceptance - 29/29 PASS

Script: `client/scripts/verify-authenticated-calls.cjs --isolated`
Evidence: `tmp/k5-livekit/evidence/real-sfu-acceptance.json`

Verified with headless Chrome fake microphone/video through a real LiveKit SFU:

- synthetic registration, friendship, direct conversation and authenticated call controls;
- unauthorized call token denied and CSRF-free token request denied;
- voice call: ring, answer, decoded remote audio both ways;
- microphone mute, unmute and resumed remote audio;
- hang up and full capture/peer-connection cleanup;
- video call: decoded remote audio and video frames both ways;
- camera off removes remote presentation; camera on again resumes remote video;
- video hang up cleans both participants;
- incoming decline synchronizes without capture;
- outgoing cancellation synchronizes;
- denied microphone is reported while incoming audio continues; permission recovery works;
- token-service failure stops media and releases tracks; a new call recovers;
- no attachment storage used by calls and no browser runtime exceptions.

The camera off → on case initially exposed a real SDK subscription issue. Direct calls now disable
`adaptiveStream`/`dynacast` (Voice Rooms keep their existing behavior), and the final run passed.

## 2. Lifecycle/security acceptance - 25/25 PASS

Script: `client/scripts/verify-k5-livekit-lifecycle.cjs`
Evidence: `tmp/k5-livekit/evidence/lifecycle-acceptance.json`

- two real participant JWTs decoded: private room, derived identities, no admin grants, publish
  sources microphone/camera/screen only, TTL 30 seconds or less;
- network interruption (browser context offline/online) reconnects and preserves the active call;
- a second tab for the caller does not capture or claim media, does not disturb the owning tab, and
  closing it does not end the call;
- logout/session revocation stops media, releases tracks and denies another token;
- no browser runtime exceptions.

## 3. UI/UX acceptance - 18/18 PASS

Script: `client/scripts/verify-k5-call-ui.cjs`
Evidence: `tmp/k5-livekit/evidence/call-ui-acceptance.json`

- outgoing call panel reports `Ringing` before media capture;
- incoming dialog shows caller, call kind and Answer/Decline actions;
- incoming controls are keyboard reachable by tabbing;
- active voice interface exposes microphone, camera, hang-up and the transport-encryption disclosure;
- accepted call captures synthetic microphone on both endpoints;
- light and dark themes apply through the existing theme preference;
- active video interface renders a local video element under the dark theme;
- mobile 390x844 incoming and active call layouts have no horizontal overflow;
- reduced-motion preference is active and the call UI still works;
- no browser runtime exceptions.

## 4. Failures and reruns

1. Initial Y4M fixture had too few frames; extended the synthetic fixture.
2. Camera off → on did not resume remote video under adaptive/dynacast; fixed direct-call SDK
   construction as described above.
3. A later run hit a Chrome fake-device `NotFoundError` on the default device; the harness now uses
   the stable synthetic Y4M source.
4. Terminal `Close call` can be clicked before end synchronization completes; the harness now retries
   dismissal until the terminal panel is dismissed. This is expected UI behavior, not a failure.
5. Lifecycle-script isolated start first used an invalid isolated Next build directory; corrected to
   the existing `.next-e2ee-*` convention.
6. UI-script outgoing panel was initially queried as a dialog; it is an `aside` labelled
   `Call with <peer>`. Theme bootstrap also re-applied the initial theme on reload; corrected.
7. Final runs: real-SFU 29/29, lifecycle 25/25, UI 18/18.

## 5. Limitations

- Synthetic fake media, not physical microphone/camera or two-device hardware.
- No LiveKit Cloud, WSS, TURN or public-network ICE.
- No media E2EE claim; only WebRTC/SFU transport encryption.
- Screen sharing and Voice Rooms remain K6 scope.
