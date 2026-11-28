# Phase K6 - Authoritative Community Voice Room Activation Proposal

Status: **OVERLAY PREPARED AND VALIDATED; AUTHORITATIVE ACTIVATION PENDING PHYSICAL/OWNER PREREQUISITES**

Date: 2026-11-28
Current authoritative runtime: direct calls active; community voice rooms off; v20 healthy.

## 1. Current gates

```text
LIVEKIT_ENABLED=true              # direct-call media
VOICE_ROOMS_ENABLED=false         # community catalog/token path OFF
NEXT_PUBLIC_DIRECT_CALLS_ENABLED=true
NEXT_PUBLIC_LIVEKIT_ENABLED=true
NEXT_PUBLIC_VOICE_ROOMS_ENABLED=false
```

Keep the current direct-call configuration unchanged. Community rooms require a separate owner
decision.

## 2. Proposed activation change

Set only after owner approval:

```text
VOICE_ROOMS_ENABLED=true
NEXT_PUBLIC_VOICE_ROOMS_ENABLED=true
```

Optionally add these to a reviewed activation override rather than editing the direct-call overlay.
No database migration, schema change or new cryptographic contract is required.

## 3. Prerequisites

1. Isolated acceptance complete: two-participant 26/26 and multi-participant/cross-room 20/20.
2. Owner approves the authenticated community-room access policy.
3. Physical multi-device audio/ICE acceptance completed.
4. Empty-room 300-second expiry and departure cleanup timing verified in the activation window.
5. Capacity 32, monitoring and LiveKit plan reviewed.
6. Exact origins/CSP/WSS or loopback-only scope confirmed.
7. Rollback owner and maintenance window named.

## 4. Activation sequence (future, not executed)

```powershell
# Example reviewed override adds only the voice-room flags; keep current direct-call flags.
docker compose -p secubuzz- -f compose.yaml -f compose.calls.yaml -f compose.voice-rooms.yaml up -d --wait --wait-timeout 300
```

Verify:

- `Open Voice Rooms` visible to authenticated accounts;
- catalog discovery, create/rename/delete owner rules;
- two- and three-participant audio, mute, presence, leave;
- cross-room isolation;
- session revocation and room-deletion cleanup;
- direct calls still work and private direct rooms remain capped at two;
- no errors, no secret/JWT leakage, no media recording.

## 5. Rollback

Set `VOICE_ROOMS_ENABLED=false` and `NEXT_PUBLIC_VOICE_ROOMS_ENABLED=false`, recreate
backend/frontend, and stop/remove the LiveKit service if direct calls are also being disabled.
Preserve all v20 data, accounts, messages, attachments and groups. Do not restore v19.

## 6. Remaining non-actions

- No private/group-scoped voice rooms.
- No legacy conversation-room map.
- No Group Messaging activation.
- No media E2EE claim.
- No public/cloud exposure in this proposal.

## 7. Finalization update (2026-11-28)

- `compose.voice-rooms.yaml` now exists and enables only `VOICE_ROOMS_ENABLED=true` and
  `NEXT_PUBLIC_VOICE_ROOMS_ENABLED=true`; `compose.calls.yaml` direct-call settings are preserved.
- Effective configuration with all three overlays was validated without printing secrets.
- The overlay was **not applied** to the authoritative runtime because physical two-device
  audio/ICE acceptance and owner policy/window approval remain PENDING.
- Real configured timing is now verified: departure cleanup **30 seconds**, initially empty room
  expiration **302 seconds**.
- Authoritative gates remain false; no `Open Voice Rooms` UI and no catalog token issuance.
- See `docs/phase-k6-community-voice-rooms-finalization-report.md` and
  `docs/phase-k6-community-voice-rooms-authoritative-acceptance.md`.
