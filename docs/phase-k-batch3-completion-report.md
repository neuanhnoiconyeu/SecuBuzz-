# Phase K Batch 3 - Completion Report

Date: 2026-11-27
Branch: `feat/submission-mvp`
Runtime: authoritative v19, `http://localhost:3001`; Group Management on, Group Messaging off
Status: **BATCH 3 COMPLETE FOR INDEPENDENTLY ACTIONABLE WORK; EXTERNAL SERVICES REMAIN OFF**

## 1. Part A - SR004 refinement

`docs/phase-k2-design-refinement.md` answers K2-R01 through K2-R07:

- monotonic epoch transitions and downgrade/unknown-version rejection;
- mixed-version, offline-device, new-enrollment and unsupported-client readiness;
- malicious-server/TOFU/split-view/key-directory/compromised-web-client limitations;
- persistence/migration/rollback after hkdf-v2 data;
- full normative vector corpus;
- accurate best-effort JavaScript memory handling (no absolute zeroization claim);
- reproducible source manifest and separate Group Messaging production gate.

The proposal remains a design, not implementation. No protocol change or migration 0020 was made.
Group Messaging remains disabled. The proposal and OP-10 package now reference these refinements.

## 2. Part B - K4 Gemini readiness

- Audited the real AI Hub, server adapter, consent/privacy/quota/timeout/cancel/redaction controls.
- Verified the configured `gemini-3.5-flash-lite` model code in official Google AI documentation
  (stable model listing, 2026-11-27); no price/quota/availability claim was invented.
- Client AI tests **84/84 PASS**; server AI tests **137/137 PASS**; full baselines unchanged.
- Prepared exact env vars, setup, bounded policy, minimal synthetic live-smoke and rollback.
- Remote AI remains disabled; no key, billable request or external call.

## 3. Part C/D - K5/K6 LiveKit, screen sharing and Voice Rooms

- Audited direct signaling/ringing/accept/decline/hangup, media controls, reconnect, token scope,
  revocation/blocking and room termination.
- Server call/LiveKit tests **49/49 PASS**; client call/LiveKit/Voice Room tests **59/59 PASS**.
- Screen share start/stop/permission/cleanup covered by call tests.
- DATA catalog authorization is real: `authorizeCatalogRoom`/`prepareCatalogRoom` recheck active
  session/catalog, create a max-32 room with bounded timeouts, and re-authorize before/after token
  issuance. Voice Room authorization is independent of Group Messaging.
- DATA voice-room/recovery subset **8/8 PASS**.
- No real SFU/TURN, external credentials or two-device hardware acceptance was claimed.
- Media E2EE is not implemented; LiveKit transport encryption is not media E2EE.
- Prepared managed/self-hosted setup and owner-assisted hardware checklist. Recommended restricted
  policy: authenticated community catalog rooms; private/group-scoped Voice Rooms require separate
  approval.

## 4. Part E - K7 password recovery

- Found and fixed a real integration gap: `client/authProxy.cjs` lacked
  `/api/auth/forgot-password` and `/api/auth/reset-password`, causing browser 404s.
- Updated `authProxy.test.ts` to seven operations; **9/9 PASS**.
- Added/extended capture-provider browser acceptance: **9/9 PASS**, covering generic response,
  capture URL, reset, old-password rejection, existing-device preservation, new-device non-recovery
  and no runtime errors.
- Client reset tests 9/9; DATA recovery tests pass; no real email or Resend key.
- Prepared exact Resend sender/domain/key/origin setup and real-email smoke checklist.

## 5. Regression and runtime

| Check | Result |
| --- | --- |
| Client TypeScript/lint/build | PASS |
| Full client Jest | **150/150 suites, 1,610/1,610 tests PASS** |
| Server TypeScript | PASS |
| Full server tests | **662 tests, 625 pass, 37 TODO, 0 fail** |
| Targeted client AI/calls/reset/proxy | PASS |
| Targeted server AI/calls | PASS (137 AI, 49 calls) |
| DATA targeted voice/recovery | 8/8 PASS |
| Group security/regression | 258/258 DATA, 13/13 client, 13/13 server, 13/13 concurrency |
| Authoritative Group Management | 15/15 PASS; Group Messaging off |
| DB5/DB6 | 1/1 PASS |
| Docker v19 | healthy; migrations 1-19; integrity ok; FK 0 |

Test count changes: none. The proxy test changed its route expectation but remained one suite; the
new capture browser script is isolated evidence, not Jest. No TODO/assertion was weakened.

## 6. Authoritative state

- Group Management on (50/20/10); Group Messaging off.
- Canonical DB6, remote AI, LiveKit/Voice Rooms and Resend remain off.
- v19/v16/legacy volumes preserved.
- No commit, push, merge, deployment, external provisioning, real email or billable request.

## 7. Owner/independent decisions

1. SR004 Option A or B (recommended B); OP-10 reviewer and findings.
2. Group Messaging Gate_Record and activation authorization (separate).
3. Gemini credentials/quotas/budget/terms and live smoke.
4. LiveKit hosting/hardware acceptance; media-E2EE limitation.
5. Voice Room access policy.
6. Resend domain/key/origin and authorized real-email smoke.
7. Production HTTPS and Git commit/push authorization.

See `docs/phase-k-external-service-setup.md`, `docs/phase-k-owner-decisions.md`,
`docs/phase-k2-design-refinement.md`, `docs/phase-k4-gemini-activation-readiness.md`,
`docs/phase-k5-livekit-activation-readiness.md`, `docs/phase-k6-media-and-voice-rooms-readiness.md`,
and `docs/phase-k7-resend-activation-readiness.md`.
