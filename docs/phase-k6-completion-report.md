# Phase K6 - Completion Report

Status: **K5 AUTHORITATIVE DIRECT CALLS ACTIVE; K6 SCREEN SHARING ACCEPTED; COMMUNITY VOICE ROOMS ISOLATED-ACCEPTED BUT NOT AUTHORITATIVELY ACTIVATED**

Date: 2026-11-28
Authoritative runtime: v20, ledger 1-20, healthy at `http://localhost:3001`
LiveKit: pinned `1.13.11`, loopback-only `ws://localhost:7880`

## 1. Final state

- Authoritative local direct calls: **ACTIVE** (`LIVEKIT_ENABLED=true`,
  `NEXT_PUBLIC_DIRECT_CALLS_ENABLED=true`, `NEXT_PUBLIC_LIVEKIT_ENABLED=true`).
- Voice and video call controls visible in the direct-conversation header.
- Real local SFU voice/video acceptance: **32/32 PASS**.
- Screen sharing: isolated **16/16** and authoritative **16/16 PASS** with synthetic capture.
- Community voice rooms: isolated **26/26** two-party and **20/20** multi-party/cross-room PASS;
  authoritative gates remain **OFF** pending owner approval.
- Group Management remains on (50/20/10); Group Messaging, Gemini, Resend and private/group voice
  rooms remain off.
- No owner data modified by acceptance; only synthetic accounts/DM conversations were added.

## 2. Implementation changes

1. Independent community voice-room gate:
   - server `VOICE_ROOMS_ENABLED` option/env read in the entry script;
   - client `NEXT_PUBLIC_VOICE_ROOMS_ENABLED`;
   - authoritative direct-call overlay sets both false.
2. Screen-share hardening for externally ended capture tracks, including local unpublish and live
   screen-track state; native browser Stop-sharing remains PENDING physical verification.
3. K5 direct-call adaptive/dynacast fix preserved.

No schema migration, cryptographic contract, message/attachment E2EE change or unrelated redesign
was introduced.

## 3. Verification evidence

- `tmp/k6/evidence/authoritative-calls-228653f4/` - 32/32 + screenshots.
- `tmp/k6/evidence/authoritative-screen-share-873ea803/` - 16/16.
- `tmp/k6/evidence/screen-share-isolated.json` - 16/16 (native stop pending).
- `tmp/k6/evidence/community-voice-rooms-2p.json` - 26/26.
- `tmp/k6/evidence/community-voice-rooms-multiparty.json` - 20/20.
- Full server 666/629/37/0; full client 150/1,612; DATA 222/222; lint/typecheck/build pass;
  artifact secret/JWT scan zero.
- Pre-activation v20 snapshot: `<LOCAL_PATH>`.

## 4. Accurate limitations

- Physical two-device audio/video/screen-share/hardware acceptance: **PENDING**.
- Native browser screen picker Stop-sharing: **PENDING** physical browser.
- Community-room 300-second empty expiry: configuration-verified, not time-waited.
- Media is WebRTC transport-encrypted only; **media E2EE is not implemented or claimed**.
- Loopback-only local runtime; no public WSS/TURN/HTTPS exposure.
- LiveKit JWT replay is bounded by short TTL and room deletion, not per-token revocation.

## 5. Activation / rollback

- Community voice-room proposal: `docs/phase-k6-authoritative-activation-proposal.md`.
- Physical test plan: `docs/phase-k6-physical-device-test-plan.md`.
- Direct-call rollback: base Compose without `compose.calls.yaml`, or disable the direct-call/LiveKit
  public flags; stop LiveKit; preserve v20 data; never restore v19.

## 6. Decision and next step

- Authoritative local direct calls: **ACCEPTED**.
- Screen sharing locally for direct calls: **ACCEPTED with native physical-stop pending**.
- Community voice rooms: **ISOLATED ACCEPTED, AUTHORITATIVE ACTIVATION PENDING OWNER APPROVAL**.
- K7 readiness: **READY** for the next authorized task, with physical-device and public-network
  acceptance still separate.

## Community Voice Rooms finalization addendum (2026-11-28)

- Dedicated `compose.voice-rooms.yaml` overlay prepared and validated with the direct-call overlay;
  it enables only the two Voice Room gates.
- Isolated acceptance reused and extended: two-party 26/26, multi-party/cross-room 20/20.
- Configured real timing verified: departure cleanup **30 s**, initially empty room expiry **302 s**.
- Authoritative community rooms remain **OFF** (`VOICE_ROOMS_ENABLED=false`,
  `NEXT_PUBLIC_VOICE_ROOMS_ENABLED=false`) because physical two-device audio/ICE acceptance and
  owner activation approval remain PENDING.
- Direct calls and screen sharing remain active; v20 data is unchanged.
- See `docs/phase-k6-community-voice-rooms-finalization-report.md` and
  `docs/phase-k6-community-voice-rooms-authoritative-acceptance.md`.
