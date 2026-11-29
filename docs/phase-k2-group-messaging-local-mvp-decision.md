# Phase K2 - Group Messaging Restricted Local MVP Decision

Status: **LOCAL FUNCTIONAL MVP AUTHORIZED; SR004 DEFERRED; OP-10 NOT PERFORMED; PUBLIC RELEASE NOT AUTHORIZED**

Date: 2026-11-28
Owner scope revision: restricted local hackathon demonstration only.

## 1. Decision

The owner explicitly revised the local project scope to prioritize functional Group Messaging:

- **Restricted local functional MVP: authorized.**
- **SR004 Option A temporarily selected:** retain the existing raw-v1 key schedule (the same raw
  32-byte epoch key is used for AES-256-GCM and HMAC nonce derivation).
- **Residual SR004 risk accepted for restricted local demonstration only.**
- **HKDF-v2, group protocol v2, envelope v4 and independent OP-10 review: deferred.**
- **Public Group Messaging release: not authorized.**

This is not independent security approval and does not mark SR004 technically resolved.

## 2. Preserved implementation

- Existing group protocol v1 and message envelope v3.
- Existing raw-v1 key schedule and group E2EE.
- Existing authentication, membership, device, epoch, message-proof and attachment authorization.
- No migration 0021; ledger remains 1-20.
- No protocol redesign or new cryptographic implementation.

## 3. Local activation record

- Local gate record: `GR-GROUP-MESSAGING-LOCAL-MVP-20261128`.
- Overlay: `compose.group-messaging.yaml`.
- Runtime: `GROUP_MESSAGING_ENABLED=true`; Group Management remains 50/20/10.
- The production Gate_Record requirement is unchanged; this local record does not authorize a
  production/public release.

## 4. Residual risk statement

Raw-v1 key reuse across AEAD and nonce derivation violates key-separation hygiene. No practical
attack is claimed, but a future protocol change is still required before public release. Until then
the feature is limited to the local restricted demonstration and must not be presented as a
security-reviewed public feature.

## 5. Boundaries

- OP-10: **not performed / not passed.**
- SR004: **deferred / not technically resolved.**
- Public release: **not authorized.**
- Group Messaging remains fail-closed outside the approved local activation.
- Rollback: disable `GROUP_MESSAGING_ENABLED`, recreate backend/frontend, preserve all v20 data and
  group ciphertext.
