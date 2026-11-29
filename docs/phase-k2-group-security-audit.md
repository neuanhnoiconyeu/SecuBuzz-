# Phase K2.1 - Group E2EE Security Implementation Audit

Date: 2026-11-27
Scope: current merged source plus Phase K Batch 1 authoritative runtime
Status: **CURRENT PROTOCOL AUDITED; MVP-SR-004 REMAINS AN OPEN DESIGN/OWNER DECISION; OP-10 NOT APPROVED**

This is an internal engineering audit, not independent OP-10 approval.

## 1. Current protocol facts

- Group protocol name/version: `<APPLICATION_VOLUME>` version 1.
- Message envelope: version 3.
- Device certification: enrolled direct P-256 device signs the canonical group-device statement.
- Group suite: X25519 agreement, Ed25519 signatures, RFC 9180 mode_base
  DHKEM(X25519, HKDF-SHA256) / HKDF-SHA256 / AES-256-GCM for HPKE wraps.
- Content: AES-256-GCM with a canonical AAD binding conversation, key ID, membership revision,
  device-set digest, message identity, sender/device, sender name, timestamp and type.
- Epoch: exact sorted HPKE wraps, membership revision, device-set digest, creator group device,
  previous key ID and signature.
- Nonce: HMAC-SHA256 over a canonical label/epoch/sender/device/message-id statement, first 12 bytes;
  the client durably reserves it before encryption.
- Key schedule: one raw 32-byte epoch key is used for both AES-GCM content key and HMAC nonce key
  (MVP-SR-004).

## 2. Lifecycle and trust boundaries

### Device registration/certification

- Client generates non-extractable X25519/Ed25519 group keys and certifies the public statement with
  its active direct P-256 signing device (`client/src/groups/groupCrypto.ts:149-171`).
- Server parses the registration, verifies the direct-device certification and active direct-device
  ownership (`server/src/e2ee/groupRegistration.ts`, DATA group repository/triggers).
- A group device is bound to one direct device/user/device ID; unique active indexes, key-version and
  device-limit triggers fail closed.
- Device status transitions are active/superseded/revoked; direct-device revocation removes its
  certified group devices from the active set.

### Epoch lifecycle

- Server publication planning requires:
  - active membership and matching membership revision;
  - current epoch continuity (`epoch + 1`, previous key ID);
  - exact sorted active certified device set and digest;
  - a wrap for every active device and no extra recipient;
  - creator device of the actor;
  - valid Ed25519 epoch signature;
  - bounded canonical timestamp.
- `DATA` writes the epoch only inside the authoritative group transaction; unique state indexes and
  retries recover one epoch under concurrency.
- The client verifies the epoch signature, creator device, recipient set and own HPKE wrap before
  caching/decrypting.

### Message authentication

- Server async verifier loads the authoritative group key state, verifies sender device proof,
  epoch/revision/digest, signature and recipient context.
- The final `DATA` `BEGIN IMMEDIATE` write re-reads state and runs the synchronous pure decision before
  inserting; a revocation/epoch change in the async window becomes `STALE_STATE`
  (`DATA/server/messaging/group.js:179-193`).
- Duplicate message identity is idempotent only for identical fingerprint/proof; substitutions fail.

### Realtime

- Socket handshake binds a verified active group device via an Ed25519 proof over the CSRF/session
  context (`server/src/realtime/authentication.ts`, `shared/groupRealtimeProof.ts`).
- Per-delivery authorization checks current membership and the bound device's active status
  (`server/src/realtime/authority.ts`; DATA `realtimeAuthorize`).
- A connection without a valid device claim receives no group events; direct conversations remain
  available.
- Direct-device revocation closes bound sockets promptly and also fails per-delivery authorization.

### Revocation and history

- Removed members lose future keys, history and attachment authorization through membership checks.
- Revoked devices cannot decrypt new epochs or receive group deliveries.
- Historical epochs already held by a revoked/removed device remain readable to that device; there
  is no retroactive key revocation. This is the documented threat-model limitation.
- New devices/members do not receive historical epochs.

### Attachments

- Group attachment bytes are encrypted client-side and associated with the committed group message
  through the authenticated attachment ledger.
- Download authorization reuses conversation/group visibility; outsider/removed-member access is
  denied. Tests cover encrypted group upload, association, listing and revocation.

### Nonce/retry

- The HMAC-derived 12-byte nonce is bound to epoch, conversation, sender, group device and message ID.
- A durable reservation prevents two tabs/devices with the same id from encrypting different
  plaintext under one nonce.
- Retry re-submits the exact persisted envelope; no re-encryption. Permanent failures clear pending;
  uncertain transport failures retain it; explicit discard exists; nonce reservations are retained.

## 3. Historical findings reconciliation

| Finding | Current status | Actual evidence |
| --- | --- | --- |
| MVP-SR-001 realtime not device-aware | **RESOLVED** | group-device handshake proof, per-delivery `canReceive(..., groupDeviceKeyId)`, active-device recheck, revocation socket close; server group/realtime tests |
| MVP-SR-002 only membership revision rechecked in write transaction | **RESOLVED** | synchronous state re-read + complete group decision in final transaction; DATA group test explicitly covers it |
| MVP-SR-003 permanently failed pending message wedges composer | **RESOLVED** | permanent cleanup, corrupt/stale cleanup, explicit discard; `groupPending` tests |
| MVP-SR-004 shared AEAD/nonce raw key | **OPEN - DESIGN/OWNER DECISION** | current `groupCrypto.ts:269-273,278-300,320-327`; proposal in `docs/phase-k2-sr004-key-schedule-proposal.md` |
| MVP-SR-005 revoked-device room-loss documentation | **FIXED** | current review package distinguishes per-delivery refusal and historical-key limitation |
| MVP-SR-006 transactional-revalidation overstatement | **FIXED** | current proposal/package describe full in-transaction recheck accurately |
| MVP-SR-007 test timer flake | **MITIGATED** | `test:ci` maxWorkers=2 and per-suite budgets; current full client suite passes |
| MVP-SR-008 production hardening | **PARTIAL / NOT GROUP PROTOCOL** | HSTS/unprivileged Caddy addressed historically; CSP/pruning remains separate release hardening |

## 4. Security regression evidence

Run in K2.3:

- Client group crypto/pending tests: **13/13 PASS**.
- Server group protocol/device-realtime/boundary tests: **13/13 PASS**.
- DATA group E2EE/HTTP/repository/gate suites: **258/258 PASS**.
- Group atomicity/concurrency/random/restart: **13/13 PASS**.
- Isolated group browser/Submission MVP: **43/43 PASS**.
- Browser direct E2EE: **40/40 PASS**.
- Authoritative Group Management acceptance: **15/15 PASS**; group messaging remains off.

The suites cover invalid certificates/signatures, unauthorized registration, revoked devices,
removed members, stale revisions/epochs, malformed wraps, nonce-reservation failure, duplicate
messages, ambiguous transport/pending retry, reconnect/refresh, concurrent epoch/membership changes,
attachment denial and server-side plaintext absence.

## 5. Coverage gaps / unresolved

- No hkdf-v2 implementation, mixed-version vector or downgrade test exists because the design is not
  approved/implemented.
- No independent cryptographer review; OP-10 remains pending.
- Historical-access limitation and key-reuse risk require written owner/OP-10 acceptance or the
  approved versioned design.
- Media E2EE is separate and not part of group messaging.
- No manual hardware acceptance is relevant to group messaging; browser evidence is synthetic.

## 6. Conclusion

The current raw-v1 group protocol is internally consistent and passes its security regression suite.
MVP-SR-004 remains the sole cryptographic design blocker for public group messaging, alongside OP-10
and the GROUP-MESSAGING Gate_Record. No protocol or security policy was changed by this audit.
