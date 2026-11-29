# Phase K2.4 - OP-10 Independent Group E2EE Review Package

Status: **SELF-CONTAINED REVIEW MATERIAL PREPARED; OP-10 IS NOT APPROVED AND WAS NOT PERFORMED**

This package is an AI-assisted engineering artifact. It is not an independent security review, not
an OP-10 acceptance, and not an activation record. A qualified reviewer independent of the
implementation must issue the actual review.

## 1. Review scope and requested outcome

Review authoritative group messaging protocol
`<APPLICATION_VOLUME>` version 1 / message envelope version 3, including:

- group-device registration and direct-device certification;
- HPKE key wraps and epoch publication;
- message authentication, nonce derivation and durable reservations;
- realtime device proof and per-delivery authorization;
- membership/device revocation, historical access and group attachments;
- pending/retry behavior and concurrent epoch/membership races;
- MVP-SR-004 key-schedule options.

Requested outcome: resolve or formally accept every finding; determine whether the current raw-v1
schedule is acceptable for a restricted local activation, and whether the proposed versioned HKDF
schedule must be implemented before any public activation.

## 2. Threat model and assumptions

Threats considered:

- malicious or compromised server/storage attempting to decrypt group content;
- a revoked device or removed member attempting future or historical access;
- forged group devices, substituted recipient sets, forged epochs/signatures/wraps;
- tampered ciphertext, metadata, sender identity or replay;
- nonce reuse by two tabs/devices or retry paths;
- epoch/membership revocation racing with an in-flight send;
- unauthorized attachment download or substitution;
- session/CSRF/Origin theft and realtime grant staleness;
- rollback/downgrade of a future key-schedule design.

Assumptions:

- WebCrypto in supported browsers provides the declared primitives; HPKE/Ed25519/X25519 implementations
  are correct as tested.
- Direct-device TOFU identity and the authenticated server session are the trust anchors.
- The server does not see private keys, unwrapped group keys or plaintext.
- DATA transactions, unique indexes and SQLite triggers provide the stated atomicity.
- A revoked device that previously held an epoch retains that historical plaintext/key; no
  retroactive revocation is claimed.
- Clock skew, quotas and rate limits are bounded by the existing configuration.

## 3. Architecture and trust boundaries

- Client: direct P-256 device identity; group X25519/Ed25519 device; IndexedDB device/epoch/nonce/
  pending stores; group session and realtime client.
- Server library: protocol parsing, group registration/certification verification, epoch planning,
  message evaluation, realtime proof checks.
- DATA: authoritative group membership/devices/epochs/wraps/proofs/messages/attachments, transactions
  and triggers.
- Realtime: authenticated Socket.IO handshake, device-bound connection, per-delivery authority.
- Storage: ciphertext and public metadata only; no group private key or plaintext.

## 4. Protocol specification summary

Canonical labels and versions:

- `GROUP_PROTOCOL = { name: '<APPLICATION_VOLUME>', version: 1 }`
- `GROUP_ENVELOPE_VERSION = 3`
- Device statement: `<APPLICATION_VOLUME>` version 1
- Device ID: SHA-256 of `<APPLICATION_VOLUME>` version 1
- Recipient digest: `<APPLICATION_VOLUME>` version 1
- Epoch statement: `<APPLICATION_VOLUME>` version 1
- Wrap HPKE info: `<APPLICATION_VOLUME>` version 1
- Message AAD: `<APPLICATION_VOLUME>` version 3
- Message signature statement: `<APPLICATION_VOLUME>` version 3
- Nonce statement: `<APPLICATION_VOLUME>` version 1

Device certification:

1. Generate non-extractable X25519 and Ed25519 key pairs.
2. Export raw public keys and bind user, direct device, physical device, key version and creation time.
3. Direct P-256 device signs the canonical statement.
4. Server verifies direct-device signature and active direct ownership; DB triggers enforce identity,
   uniqueness, revocation and limits.

Epoch:

- Random 32-byte epoch key; random 16-byte key ID; epoch number/predecessor; membership revision;
  exact active certified device set digest.
- HPKE wrap to every active group device using epoch/recipient-bound info.
- Ed25519 creator signature covers all epoch fields and ordered wraps.
- Server validates current state, exact recipient set, creator active device and signature; writes in
  the authoritative transaction.

Message:

- AES-256-GCM content; AAD binds group, epoch/key ID, membership revision, device-set digest, message
  ID, sender/device/name, timestamp and type.
- Ed25519 sender device signature covers ciphertext, IV and authenticated metadata.
- Server/recipient verify device certification, active sender state, epoch, revision/digest,
  signature and authorization before accepting/delivering.

Nonce:

- `iv = HMAC-SHA256(raw nonce key, canonical nonce statement)[0..12]`.
- Statement binds conversation, key ID, sender, sender group device and message ID.
- Client durably reserves `(group:conversation:keyId, iv)` before encryption; reservation failure
  fails closed; retries submit exact bytes without re-encryption.

Realtime:

- Handshake includes group-device key ID plus Ed25519 proof over the CSRF/session-bound statement.
- DATA verifies active device; connection is bound to the device.
- Every group delivery rechecks current membership and active device; revoked device sockets close.
- A missing proof receives no group events.

Revocation/history:

- Removed members lose future keys/history/attachment access.
- Revoked devices cannot decrypt new epochs or receive deliveries.
- Devices that already held an epoch retain historical readability; no retroactive revocation.
- New devices/members receive new epochs only.

## 5. Actual source references

Client:

- `client/src/groups/groupCrypto.ts` - device generation/certification, epoch creation/open, message
  AAD/signature, nonce derivation, encrypt/decrypt.
- `client/src/groups/groupSession.ts` - epoch cache, pending/retry/discard, decrypt/realtime/history.
- `client/src/groups/groupApi.ts`, `groupRealtime.ts`, `groupModel.ts`.
- `client/src/components/groups/GroupChat.tsx`, `GroupsPage.tsx`.

Shared/server:

- `shared/groupRealtimeProof.ts`.
- `server/src/e2ee/groupProtocol.ts`, `groupRegistration.ts`, `groupEpochs.ts`, `groupEnvelope.ts`,
  `groupEvaluation.ts`, `groupVerifier.ts`, `codec.ts`, `signatures.ts`.
- `server/src/realtime/authentication.ts`, `authority.ts`, `messages.ts`, `contracts.ts`.
- `DATA/server/e2ee/group*.js`, `DATA/server/groups/*.js`, `DATA/server/routes/groups.js`.
- `DATA/server/messaging/group.js` (in-transaction recheck/insert).
- `DATA/server/database/migrations/0012-groups.sql`, `0017-group-key-epochs.sql`.
- `DATA/server/database/groupRepository.js`, `groupKeyRepository.js`.

## 6. Test evidence

| Area | Result |
| --- | --- |
| Client group crypto/pending | 13/13 PASS |
| Server group protocol/device-realtime/boundaries | 13/13 PASS |
| DATA group E2EE/HTTP/repository/gate | 258/258 PASS |
| Group atomicity/concurrency/random/restart | 13/13 PASS |
| Isolated Submission MVP (groups enabled only in harness) | 43/43 PASS |
| Browser E2EE direct | 40/40 PASS |
| Authoritative Group Management | 15/15 PASS; group messaging off |
| Full client | 150 suites / 1,610 tests PASS |
| Full server | 662 tests, 625 pass, 37 TODO, 0 fail |

Coverage includes invalid device certificates/signatures, unauthorized registration, revoked devices,
removed members, stale revisions/epochs, malformed wraps, nonce failure, duplicates, ambiguous
transport/pending recovery, reconnect, concurrent membership/epoch changes, attachment denial and
plaintext absence. The 37 server TODOs are deferred A1 format-2 placeholders and are not group E2EE
passes.

## 7. Test vectors

Current raw-v1 illustrative vector (not a substitute for the normative test corpus):

```text
raw key = [snapshot digest withheld]
nonce statement = ["<APPLICATION_VOLUME>",1,"group-vector","AAAAAAAAAAAAAAAAAAAAAA","alice","AliceGroupDeviceAAAAAAAAAAAAAAAAAAA","11111111-1111-4111-8111-111111111111"]
iv = fcd03b5d2dfd6a1141b76d70
```

Proposed hkdf-v2 derivation vector (design only; not implemented):

```text
salt  = [snapshot digest withheld]
aead  = [snapshot digest withheld]
nonce = [snapshot digest withheld]
iv    = 3a383d17bf407596d0291786
```

A future implementation must add normative vectors for epoch/wrap/open and AES-GCM message
encryption/decryption under both schedules.

## 8. Outstanding findings and decisions

- **MVP-SR-004 OPEN:** same raw epoch key feeds AES-GCM and HMAC nonce derivation; LOW defense-in-depth.
  Owner decision and independent review required before a schedule change. Proposal:
  `docs/phase-k2-sr004-key-schedule-proposal.md` (recommended Option B with explicit v2/v4 versioning).
- **OP-10 NOT APPROVED:** this package invites review; it does not self-approve.
- **MVP-SR-005/006:** current documentation reflects per-delivery revocation and full in-transaction
  recheck.
- **MVP-SR-008 hardening:** CSP/pruning and broader production hardening remain separate from group
  cryptography.
- No current-protocol security regression was found in K2.3.
- Historical access limitation and revoked-device historical keys require reviewer/owner acceptance.

## 9. Reviewer acceptance criteria

The independent reviewer must:

1. Re-derive the device certification and active-device binding.
2. Verify epoch signature, exact recipient set, wrap construction and HPKE info binding.
3. Verify message AAD/signature, nonce construction, durable reservation and retry/idempotency.
4. Verify per-delivery realtime authorization, revocation and reconnect behavior.
5. Verify removed/revoked-member historical-access policy and attachment authorization.
6. Reproduce the relevant automated tests or request equivalent evidence.
7. Assess MVP-SR-004 and either accept raw-v1 in writing or require the versioned design.
8. Confirm no plaintext/private-key path reaches the server.
9. Record findings, residual risks and an explicit activation recommendation.

No Group Messaging activation is permitted before that review and the owner Gate_Record.

## 10. K2 review-finding response

K2-R01..R07 are answered in `docs/phase-k2-design-refinement.md`. Review must specifically assess:
monotonic/downgrade rejection; mixed-version/offline/new-device readiness; malicious-server/TOFU/
split-view/endpoint compromise; persistence/migration/rollback after hkdf-v2 data; the full normative
vector corpus; best-effort JavaScript memory handling; and the reproducible source snapshot plus the
separate GROUP-MESSAGING production gate. These are limitations/requirements, not implementation
approval.
