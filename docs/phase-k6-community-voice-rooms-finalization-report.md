# Phase K6 - Community Voice Rooms Finalization Report

Status: **TECHNICALLY READY; AUTHORITATIVE ACTIVATION REMAINS PENDING PHYSICAL/OWNER PREREQUISITES**

Date: 2026-11-28
Authoritative project: `secubuzz-`
Current runtime: direct calls active; community Voice Rooms OFF.

## 1. Policy finalization

The existing authenticated community-room policy is retained without new moderation, ownership or
access exceptions:

- authenticated active accounts may discover/join community rooms;
- room creation follows the authenticated session owner;
- only the owner may rename/delete; default rooms cannot be user-managed;
- catalog rooms request **32 participants**, **300 s empty timeout**, **30 s departure timeout**;
- private direct-call rooms remain **2 participants**;
- private/group-scoped voice rooms and legacy conversation-room mappings remain disabled.

No schema migration, cryptographic change or new authorization contract was required.

## 2. Dedicated overlay

`compose.voice-rooms.yaml` was added and validated with the calls overlay:

```yaml
services:
  backend:
    environment:
      VOICE_ROOMS_ENABLED: "true"
  frontend:
    environment:
      NEXT_PUBLIC_VOICE_ROOMS_ENABLED: "true"
```

Effective-config validation (without printing secrets) confirmed:

- direct-call flags remain true and LiveKit remains pinned to the accepted digest;
- `VOICE_ROOMS_ENABLED=true` / `NEXT_PUBLIC_VOICE_ROOMS_ENABLED=true` only when this overlay is
  included;
- Group Management stays on; Group Messaging and AI remote stay off.

The overlay was **not applied** to the authoritative runtime.

## 3. Isolated acceptance

| Suite | Result |
| --- | --- |
| Community rooms, two participants | **26/26 PASS** |
| Community rooms, multi-party/cross-room | **20/20 PASS** |
| Configured cleanup timing | **8/8 PASS** |

Timing measured against real LiveKit:

- departure cleanup after the last participant: **30 seconds**;
- initially empty room expiration: **302 seconds** (configured 300).

The multi-party suite confirms three simultaneous participants, mute propagation, cross-room
isolation, duplicate-tab non-duplication, session revocation/removal, invalid token denial and
departure cleanup. Direct-call two-participant limits and private room names remain separate.

## 4. Physical/activation gate

Physical two-device audio/ICE acceptance is **PENDING**. The existing private-network test plan
requires owner-approved TLS/origins, private-network ICE advertisement, restricted firewall scope
and restoration to loopback. No public exposure or router/firewall changes were made.

Therefore the authoritative community Voice Rooms gates remain:

```text
VOICE_ROOMS_ENABLED=false
NEXT_PUBLIC_VOICE_ROOMS_ENABLED=false
```

The authoritative UI does not expose `Open Voice Rooms`; the catalog token path is denied.

## 5. Remaining manual steps

1. Owner approval of the authenticated community-room policy.
2. Physical two-device audio/ICE acceptance on an approved private test network.
3. Review capacity/monitoring and the exact activation window/rollback owner.
4. Apply the dedicated overlay only after those prerequisites pass.
5. Run the authoritative Voice Room acceptance checklist and keep direct calls working.
