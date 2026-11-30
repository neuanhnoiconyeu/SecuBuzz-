# Phase K6 - Community Voice Rooms Authoritative Acceptance

Status: **NOT ACTIVATED - AUTHORITATIVE GATE ACCEPTED AS DISABLED; PHYSICAL/OWNER PREREQUISITES PENDING**

Date: 2026-11-28
Runtime: v20 at `http://localhost:3001`, direct calls active, LiveKit loopback `ws://localhost:7880`

## 1. Authoritative gate verification

| Check | Result |
| --- | --- |
| `VOICE_ROOMS_ENABLED` | `false` |
| `NEXT_PUBLIC_VOICE_ROOMS_ENABLED` | `false` |
| `Open Voice Rooms` UI control | absent |
| `/api/voice/token` catalog path | denied (`403`/`503`) |
| Direct-call flags | still true |
| Group Management / Group Messaging | on / off |
| v20 ledger / integrity / FK | 1-20 / `ok` / `[]` |
| Direct voice/video calls | still accepted from prior K5 evidence |

The authoritative runtime was not changed by the isolated community-room acceptance and no owner
account, message, attachment or group was modified.

## 2. Acceptance decision

Authoritative community Voice Rooms are **not accepted for activation** in this batch because:

- physical two-device audio/ICE acceptance is PENDING;
- owner approval of the community-room policy is PENDING;
- an approved activation window and rollback owner are not yet recorded.

The technical readiness package is complete:

- isolated two-party **26/26**;
- multi-party/cross-room **20/20**;
- real timing: departure cleanup **30 s**, initial empty expiry **302 s**;
- dedicated `compose.voice-rooms.yaml` validated but not applied.

## 3. Activation acceptance to run later

Only after the prerequisites pass:

1. Apply `compose.yaml` + `compose.calls.yaml` + `compose.voice-rooms.yaml`.
2. Verify UI availability, catalog discovery and owner-only management.
3. Verify two/three-participant audio, mute, presence, cross-room isolation and session revocation.
4. Verify departure cleanup (30 s) and initial empty expiry (300 s).
5. Verify direct calls and private two-participant rooms remain functional.
6. Verify no secret/JWT leakage, no recording, no media-E2EE claim.
7. Keep v20 data and rollback to direct-call-only by removing the voice-room overlay if needed.

## 4. Rollback

Remove `compose.voice-rooms.yaml`, recreate backend/frontend with `compose.yaml` + `compose.calls.yaml`,
and preserve all v20 data. Never restore v19.
