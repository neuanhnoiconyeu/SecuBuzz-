# Phase K6 - Screen Sharing Acceptance

Status: **ISOLATED AND AUTHORITATIVE SYNTHETIC SCREEN SHARING PASS; NATIVE BROWSER STOP ACTION PENDING**

Date: 2026-11-28
Isolated evidence: `tmp/k6/evidence/screen-share-isolated.json`
Authoritative evidence: `tmp/k6/evidence/authoritative-screen-share-873ea803/evidence.json`

## 1. Boundary

Screen capture used an explicit synthetic canvas source returned by an overridden
`getDisplayMedia`. The desktop was never captured. Physical browser screen-picker UX and native
browser Stop-sharing remain **PENDING** because the headless canvas source cannot faithfully emulate
the OS picker lifecycle.

Screen sharing has no separate activation gate. It is coupled to direct calls and was enabled
locally only after the isolated direct-call screen-sharing acceptance passed. It introduced no new
schema, policy or network exposure.

## 2. Results

Isolated: **16/16 PASS**. Authoritative: **16/16 PASS**.

| Check | Result |
| --- | --- |
| Explicit user action starts capture; no automatic capture | PASS |
| Local indicator and remote screen stage render | PASS |
| Start/stop removes remote stage and ends capture track | PASS |
| Repeated start/stop cycles | PASS |
| Microphone/camera coexist with screen sharing | PASS |
| Permission denial is explained and voice stays connected | PASS |
| Network interruption while sharing reconnects | PASS |
| Second tab never auto-starts screen capture | PASS |
| Call termination while sharing releases tracks/resources | PASS |
| Logout/session revocation stops sharing and media | PASS |
| No attachment storage use / no runtime exceptions | PASS |
| Native browser Stop-sharing | **PENDING physical browser** |

The app was hardened to treat an externally ended screen track as sharing stopped and to unpublish
the local screen track. The headless harness could remove the remote track but could not reliably
prove the local control-state transition, so no native-stop PASS is claimed.

## 3. Screenshots

- `screen-share-local.png` - local sharing indicator and controls.
- `screen-share-remote.png` - remote synthetic screen stage.
- Authoritative run screenshots are in `tmp/k6/evidence/authoritative-screen-share-873ea803/`.

## 4. Privacy and cleanup

- Capture requires an explicit click and browser permission path.
- No screen content is recorded or persisted.
- No shared-screen bytes use attachment/message storage.
- Hangup, logout and revocation stop local tracks and close media resources.
- Mobile viewport UI is responsive; actual mobile-browser screen capture was not claimed.

## 5. Remaining work

- Physical desktop browser screen picker, native Stop sharing, and OS source-loss testing.
- Optional mobile-browser screen-capture support assessment.
