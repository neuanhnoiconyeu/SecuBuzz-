# Phase K5 - Completion Report

Status: **COMPLETE FOR ISOLATED LOCAL LIVEKIT INTEGRATION AND ACCEPTANCE; AUTHORITATIVE ACTIVATION NOT PERFORMED**

Date: 2026-11-28
Authoritative runtime: v20, ledger 1-20, healthy, gates unchanged
Live Gemini: NO-GO; Group Messaging: off; LiveKit authoritative: off; K6 media/Voice Rooms: deferred

## 1. Outcome

- Existing LiveKit/direct-call implementation recovered and reused.
- Isolated local LiveKit `1.13.11` run with locally generated, ignored development credentials.
- Real SFU voice/video browser acceptance: **29/29 PASS**.
- Lifecycle/security browser acceptance: **25/25 PASS**.
- UI/UX browser acceptance: **18/18 PASS**.
- Targeted regression: server calls/LiveKit **51/51**, client calls/voice **123/123**, full client **150 suites / 1,612 tests**, DATA target
  **203/203**, server auth/group/E2EE **88/88**, client auth/E2EE/group **203/203**, LiveKit
  bootstrap **4/4**, server/client TypeScript exit 0, production client build PASS, artifact secret
  scan zero.
- Authoritative v20 verified healthy without K5 writes to its database; no owner account, message,
  group, attachment or cryptographic identity was changed.
- No commit, push, merge, deployment, cloud provisioning, billing change or authoritative call-gate
  activation.

## 2. Implementation change

One production fix: direct-call SDK rooms disable `adaptiveStream`/`dynacast`; Voice Room rooms keep
the existing behavior. This resolves remote camera re-subscription after camera off/on in a real
LiveKit SFU. No auth, migration, cryptographic or feature-gate contract changed.

Test harness additions/updates support real-SFU lifecycle and UI acceptance; they are not runtime
features.

## 3. Actual verification evidence

Evidence directory: `tmp/k5-livekit/evidence/`

- `real-sfu-acceptance.json` - 29/29
- `lifecycle-acceptance.json` - 25/25
- `call-ui-acceptance.json` - 18/18
- `livekit-infrastructure.json`, `livekit-container.txt`, `livekit-image.txt` - server/image/config
  identities without secrets
- `server-calls.log`, `client-calls.log`, `client-full.log`, `data-regression.log`,
  `server-auth-group-e2ee.log`, `client-auth-e2ee-group.log`
- `client-build.log`, `client-build-secret-scan.json`, `evidence-secret-scan.json`
- `authoritative-dbcheck.json`, `authoritative-ps.json`
- `source-fingerprint.json`

Source fingerprint at final acceptance:
`[snapshot digest withheld]`
(HEAD `49eb3c4bbe67bd8e0f8e21a93aea5e058839f2be`).

## 4. Findings and limitations

- Real SFU local media works with synthetic fake microphone/video; **physical two-device hardware
  acceptance was not performed**.
- Media uses LiveKit/WebRTC transport encryption only; **media E2EE is not implemented or claimed**.
- LiveKit Cloud/WSS/TURN/public ICE was not provisioned or tested.
- Network interruption reconnected and preserved the active call in the browser test; signaling-loss
  and revocation paths still stop/reconcile media by design.
- A second tab for the caller did not capture or claim media and did not disturb the owning call.
- Token replay cannot be revoked individually; short TTL plus room deletion and session revalidation
  is the accepted local model.
- Screen sharing and Voice Room activation remain K6.
- Local CSP is broad for `ws:`/`wss:`; production activation should tighten it.
- The isolated LiveKit container was removed after acceptance; ignored development credentials
  remain for owner reuse/rotation.

## 5. Activation decision package

See `docs/phase-k5-authoritative-activation-proposal.md`. It specifies exact server/client gates,
overlay startup, credential handling, ports, CSP/origins, rollback, physical hardware procedure and
remaining LiveKit Cloud requirements.

## 6. Decision

- Isolated local LiveKit direct voice/video integration: **ACCEPTED**.
- Direct-call security contracts: **ACCEPTED for local restricted MVP**, with documented token-replay
  and media-E2EE limitations.
- Authoritative LiveKit activation: **NOT PERFORMED; owner decision required**.
- Live Gemini: **NO-GO**.
- K6 (screen sharing/Voice Rooms): **ready to start as the next authorized task**.

## Authoritative activation addendum (2026-11-28)

The owner authorized authoritative local direct-call activation. The reviewed `compose.calls.yaml`
overlay was built and recreated with the current worktree and existing ignored local credentials.

- Authoritative direct calls are **ACTIVE**; LiveKit `1.13.11` runs loopback-only and read-only with
  all capabilities dropped.
- A separate `VOICE_ROOMS_ENABLED=false` / `NEXT_PUBLIC_VOICE_ROOMS_ENABLED=false` gate keeps
  community Voice Rooms disabled while direct calls are on.
- Authoritative real-SFU acceptance: **32/32 PASS**, with call-button and call-interface screenshots.
- Pre-activation v20 snapshot verified at
  `<LOCAL_PATH>`.
- Physical two-device hardware and media E2EE remain PENDING/unimplemented.
- Details: `docs/phase-k5-authoritative-livekit-activation-report.md`,
  `docs/phase-k5-authoritative-call-acceptance.md`.
