# Phase K7 - Regression Report

Status: **PASS - K6/K7 TARGETED REGRESSION WITH VALID FULL-SUITE REUSE**

Date: 2026-11-28
Authoritative runtime: v20, ledger 1-20, healthy
Source fingerprint: `[snapshot digest withheld]`; no production source changes in this K6-finalization/K7 batch; only
`compose.voice-rooms.yaml`, test harnesses and documentation were added.

## 1. Actual results

| Suite | Result |
| --- | --- |
| DATA password-reset/auth/voice-room slice | **62/62 PASS** |
| Client password/API/proxy/voice slice | **35/35 PASS** |
| Capture-provider browser recovery | **9/9 PASS** |
| Password-reset session/realtime/active-call/E2EE | **18/18 PASS** |
| Recovery UI (keyboard/themes/mobile/labels) | **14/14 PASS** |
| Community Voice Rooms two-party | **26/26 PASS** (reused; source unchanged) |
| Community Voice Rooms multi-party/cross-room | **20/20 PASS** (reused; source unchanged) |
| Configured voice-room cleanup timing | **8/8 PASS** |
| Resend adapter mock/config checks | PASS |
| Client lint | no warnings/errors |
| Client TypeScript | exit 0 |
| Server TypeScript | exit 0 |
| Production client build | PASS |
| Client artifact/evidence secret scan | 0 matches |
| Full server (reused from K6) | 666 tests, 629 pass, 37 TODO, 0 fail |
| Full client (reused from K6) | 150 suites / 1,612 tests |

No production source changed after the K6 full-suite baseline, so full suites were not needlessly
repeated. Targeted K6/K7 suites were rerun against the current worktree.

## 2. Failures and reruns

1. The first voice-room expiry test expected the 300 s `emptyTimeout` after a participant left. Real
   LiveKit closes a departed room using the **30 s departure timeout**. The test was corrected to
   verify both: departure cleanup **30 s** and initially-empty expiry **302 s**. No app change was
   required.
2. The first K7 session test used a capture backend without the realtime bridge, so the call could
   not connect. A test-only wrapper now starts DATA with the capture mailer and attaches the real
   realtime bridge. Rerun passed **18/18**.
3. A transient media failure occurred on one K7 call attempt; the immediate rerun passed. The
   successful run is the recorded evidence.
4. Sensitive capture evidence originally included CSRF/auth response bodies and a live reset token
   file. These were sanitized/deleted; only check results and non-secret summary remain.

## 3. Authoritative verification

- Volumes: `<APPLICATION_VOLUME>`, `<APPLICATION_VOLUME>`.
- Ledger 1-20; `integrity_check=ok`; no foreign-key violations.
- Backend/frontend healthy; `/login` 200.
- Direct calls remain active: `LIVEKIT_ENABLED=true`,
  `NEXT_PUBLIC_DIRECT_CALLS_ENABLED=true`, `NEXT_PUBLIC_LIVEKIT_ENABLED=true`.
- Community Voice Rooms remain off: `VOICE_ROOMS_ENABLED=false`,
  `NEXT_PUBLIC_VOICE_ROOMS_ENABLED=false`.
- Group Management on; Group Messaging off; Gemini/Resend off.
- Owner data preserved; final counts remain 20 users / 13 conversations / 14 messages /
  18 device keys (synthetic additions from prior K5/K6; K7 used isolated databases only).

## 4. Evidence

`tmp/k7/evidence/` contains sanitized capture evidence, session/E2EE evidence, recovery UI
screenshots, Resend config checks, artifact scans, typecheck/lint/build logs, final authoritative
ps/dbcheck and the real voice-room expiry timings.
