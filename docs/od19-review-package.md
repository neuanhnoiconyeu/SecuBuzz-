# OD-19 group encryption â€” reviewer package

Status: **Implementation complete in the working tree; independent OP-10 security review and the
`GROUP-MESSAGING` Gate_Record are still pending. Public group messaging is not activated.**

This package is reviewer input, not a security approval. The author of the implementation cannot
serve as the independent reviewer or fabricate the OP-10 approval.

> Post-review remediation (2026-11-26): the findings in `docs/final-mvp-security-review.md` were
> addressed in the working tree. See `docs/final-mvp-security-remediation.md`. The realtime and
> transactional sections below now describe the post-remediation implementation. Independent OP-10
> review and the `GROUP-MESSAGING` Gate_Record remain pending.

## 1. Scope and decision

The owner approved the amended OD-19 direction: per-group key epochs, AES-256-GCM content
encryption, X25519 agreement, HPKE per-device key wrapping, Ed25519 signatures, exact active
recipient-device verification, membership/device-state binding, atomic epoch publication and
rotation on membership and device changes.

Direct E2EE keeps its existing P-256/ECDSA/ECDH suite. Groups use a supplemental X25519/Ed25519
device key certified by the already-enrolled direct P-256 signing device. This resolves the
published-key conflict without reinterpreting existing non-extractable P-256 identities.

Production activation remains blocked by:
- the independent OP-10 review,
- resolution of every accepted finding,
- the owner-approved `GROUP-MESSAGING` Gate_Record,
- a separate activation authorization.

`GROUP_MESSAGING_ENABLED=false` remains the production configuration.

## 2. Final protocol

### 2.1 Domain separation labels

| Label | Purpose |
| --- | --- |
| `<APPLICATION_VOLUME>` | Direct P-256 device certification of a group key pair |
| `<APPLICATION_VOLUME>` | Content-addressed group device id |
| `<APPLICATION_VOLUME>` | Signed group epoch statement |
| `<APPLICATION_VOLUME>` | HPKE `info` for one recipient wrap |
| `<APPLICATION_VOLUME>` | Digest of the exact active recipient device set |
| `<APPLICATION_VOLUME>` | Ed25519 sender signature statement |
| `<APPLICATION_VOLUME>` | AES-GCM additional authenticated data |
| `<APPLICATION_VOLUME>` | HMAC input for the per-message nonce (client-side only) |

### 2.2 Group device key

An enrolled direct device `D` (P-256 agreement/signing, self-signed in `DeviceKeys`) certifies:

```
["<APPLICATION_VOLUME>", 1, userId, directDeviceKeyId, deviceId, keyVersion,
 createdAt, x25519PublicKey, ed25519PublicKey]
```

The certification is a P-256 ECDSA/SHA-256 signature by `D.signingPublicKey`. The group device id is:

```
sha256-base64url(["<APPLICATION_VOLUME>", 1, userId, directDeviceKeyId, deviceId,
                  keyVersion, x25519PublicKey, ed25519PublicKey])
```

`GroupDeviceKeys` has a composite foreign key to `DeviceKeys(device_key_id,user_id)`. A group key
cannot be registered without an active direct device of the same account and browser device id.

### 2.3 Key epoch

A creator device generates a random 32-byte AES-256-GCM group key. It publishes:

```
["<APPLICATION_VOLUME>", 1, conversationId, keyId, epoch, previousKeyId,
 membershipRevision, deviceSetDigest, creatorUserId, creatorGroupDeviceKeyId, createdAt,
 sorted[[recipientUserId, recipientGroupDeviceKeyId, enc, ciphertext], ...]]
```

signed with Ed25519 by the creator's group signing key. `enc` is the 32-byte X25519 HPKE
encapsulated key; `ciphertext` is the 48-byte HPKE ciphertext (32-byte key + 16-byte tag).

The device-set digest commits to the group and revision:

```
sha256-base64url(["<APPLICATION_VOLUME>", 1, conversationId, membershipRevision,
                  sorted[[userId, groupDeviceKeyId], ...]])
```

### 2.4 Message envelope

Wire format version 3:

```json
{
  "id": "â€¦", "conversationId": "â€¦", "senderId": "â€¦", "senderName": "â€¦",
  "timestamp": "â€¦", "type": "text",
  "encryption": {
    "version": 3, "algorithm": "AES-256-GCM", "encoding": "base64",
    "keyId": "â€¦", "membershipRevision": 1, "deviceSetDigest": "â€¦",
    "senderGroupDeviceKeyId": "â€¦", "iv": "â€¦", "ciphertext": "â€¦", "signature": "â€¦"
  }
}
```

The Ed25519 sender signature covers the domain label, group, epoch, revision, device-set digest,
sender id, sender group device, message id, sender name, timestamp, type, IV and ciphertext. AES-GCM
additional data covers the same metadata except the signature.

## 3. Cryptographic construction

- Agreement: X25519.
- Signatures: Ed25519 (epoch and sender proofs).
- Direct-device certification: ECDSA P-256 / SHA-256 (IEEE P1363).
- Key wrapping: RFC 9180 mode_base, DHKEM(X25519, HKDF-SHA256), HKDF-SHA256, AES-256-GCM
  (`kemId 0x0020`, `kdfId 0x0001`, `aeadId 0x0002`).
- Content encryption: AES-256-GCM, 128-bit tag.
- No custom cipher and no plaintext fallback.

The server verifies public data only: key encodings, signatures, recipient sets, revisions and
digests. It never receives an X25519 private key, an unwrapped group key or message plaintext.

## 4. Nonce strategy

The IV is not random per send. It is derived:

```
iv = HMAC-SHA256(groupKey,
  ["<APPLICATION_VOLUME>", 1, conversationId, keyId, senderId,
   senderGroupDeviceKeyId, messageId])[0..12]
```

The derivation binds the epoch key id, the account and the physical group device. Before encryption
the client reserves `(group:conversationId:keyId, iv)` in the account-scoped IndexedDB nonce store.
If the reservation is already held, encryption fails closed with `nonce_failed` and no ciphertext is
produced. The HMAC key is non-extractable; the group key is non-extractable after the initial
wrap/open. The direct-message nonce bookkeeping is not reused.

This establishes:
- different senders, and different devices of the same account, derive different nonces even for the
  same message id;
- different message ids derive different nonces;
- epoch changes change both the HMAC key and the bound `keyId`;
- two tabs of the same device and message id cannot encrypt different plaintext under the same
  nonce: the second reservation fails before encryption;
- a persisted retry re-submits the same envelope bytes (`retryPending`), so it does not re-encrypt;
- a re-encryption after a crash with the same device/id fails closed rather than risking reuse.

Server-side duplicate rejection is a second layer, not the primary nonce protection.

## 5. Epoch lifecycle and rotation

- One immutable `ConversationKeyEpochs` row per group epoch, `key_domain='group'`.
- Epoch order and `previousKeyId` are enforced by the existing immutable ledger trigger.
- Publication runs inside the group service `BEGIN IMMEDIATE` transaction; a stale revision,
  wrong device set, missing/extra/substituted wrap, bad signature or unknown creator device is
  refused and nothing is written.
- A membership change increments `membership_revision`; a device enrolment/revocation changes the
  active device set and therefore the digest. Both make older epochs unusable for new messages.
- Clients publish a new epoch when the current epoch does not cover the current state, and retry by
  re-reading the authoritative state.
- Historical epochs remain readable by devices that received their wrap; devices that did not
  receive a wrap get an explicit unreadable/missing-key state.
- No retroactive grants, no server escrow, no automatic history re-encryption.

## 6. Authorization model

- Group device registration: session + CSRF; the direct device named by the body must be active,
  belong to the actor, and certify the group keys.
- Group state/epoch reads: `groups.groupRead` + `visibleGroup` (active member of an
  authenticated, unarchived group). Removed members receive the uniform 404.
- Epoch publication: `groups.groupWrite` + `visibleGroup`; the authoritative membership list and
  active direct-device join are read in the same transaction.
- Message verification: the production `createGroupKeyVerifier` reads one consistent directory
  snapshot; the message service rechecks membership/revision in its write transaction.
- Attachments: the encrypted attachment service uses `groups.groupWrite`/`groupRead` for group
  conversations and rechecks current membership; group messaging must be enabled.
- File Center enumeration joins active group membership and the group history policy.
- There is no default/permissive group verifier. Missing verifier, directory failure, malformed
  state, test-only verifier in production and timeouts fail closed (`503`), not open.

## 6.1 Group realtime authorization

Group realtime reuses the existing authenticated Socket.IO server, handshake, CSRF proof, session
resolver, room manager and event gate. There is no second realtime server or second auth path.

- The DATA authorizer combines direct conversation grants with active, authenticated, unarchived
  group memberships. The client cannot request a room.
- Group realtime delivery is bound to a verified active device. The handshake accepts an optional
  group-device possession proof (an Ed25519 signature over a canonical statement binding the group
  device id to the session's validated CSRF challenge). DATA verifies the signature against its
  active certified device directory and binds the connection to that device; a malformed claim is
  refused, and a connection without a valid claim receives no group events (fail closed). Direct
  conversations do not require a group device.
- `canReceive` checks the direct policy first and then, for group conversations, DATA's current
  membership AND that the connection's bound group device is still active, for every delivery, even
  when a cached room grant exists.
- A direct-device revocation removes its certified group devices from the active set. Delivery is
  withheld on the next authorization check, and the change observer proactively closes sockets bound
  to the revoked device. This is a per-delivery server check, not a client-cooperative one; it does
  not rely on room removal alone.
- Removed members lose the room on the next grants refresh (their membership is gone) and are
  re-authorised per delivery. Group membership routes trigger DATA's existing `refreshAllAccess`
  path.
- Group messages are persisted by the same group store before `message:new` is fanned out. The final
  write transaction re-runs the pure group decision against freshly read security state (membership
  revision, current epoch, active certified device set, sender proof); a change committed during
  asynchronous verification fails closed as `STALE_STATE`. A failed fan-out is recovered by REST
  history without a duplicate because message ids are idempotent.
- Group epoch publication and group device registration emit the existing keys-changed events with
  the authoritative group epoch.
- Duplicate realtime events are suppressed by message identity and the durable pending/row state.
  Reconnect re-handshakes (re-signing the device proof), re-grants rooms and refreshes authoritative
  history.
- The client keeps a bounded REST fallback: 15 s while live, 7 s while offline, plus immediate
  loads after realtime events. It does not poll for expected realtime delivery.
- Group delivery acknowledgements use the same group receipt store; no receipt is claimed after a
  failed decrypt or authorization check.
- Remaining limitation: an account that is still a group member but whose device was revoked keeps
  its account-level key-change hint subscription; it cannot decrypt new-epoch ciphertext and its
  message deliveries are refused. Historical epochs the revoked device already held remain readable
  to it (no retroactive revocation), which is inherent to the threat model.

## 7. Schema changes (forward migration `0014-group-key-epochs.sql`)

- `ConversationKeyEpochs` gains `key_domain` (`direct`/`group`), nullable `membership_revision`,
  nullable `creator_group_device_key_id`, plus domain/owner guards.
- New `GroupDeviceKeys` (certified X25519/Ed25519 keys, active/superseded/revoked).
- New `GroupKeyWraps` (exact recipient wraps, `enc`, `wrapped_ciphertext`, immutable).
- New `GroupMessageProofs` (wire-version-3 epoch/revision/digest/sender-device/signature proof for
  a stored ciphertext).
- A domain guard prevents a direct epoch from being used in a group and a group epoch from being
  used in a direct conversation.
- No published migration is modified. No direct message row or direct trigger is changed.

### Storage representation

Group messages reuse the existing `Messages` row and its `key_id` foreign key. `envelope_version`
2 is the storage tag for the AES-256-GCM ciphertext; the authenticated wire format is version 3 and
is projected from `GroupMessageProofs`. This avoids a destructive rebuild of `Messages` and keeps
the existing encrypted attachment commit triggers authoritative. The direct v2 parser is
untouched and a direct v2 envelope is still refused for a group.

## 8. Source inventory

Server protocol:
- `server/src/e2ee/groupProtocol.ts`
- `server/src/e2ee/groupRegistration.ts`
- `server/src/e2ee/groupEpochs.ts`
- `server/src/e2ee/groupEnvelope.ts`
- `server/src/e2ee/groupEvaluation.ts`
- `server/src/e2ee/groupVerifier.ts`
- `server/src/e2ee/index.ts`

DATA:
- `DATA/server/database/migrations/0014-group-key-epochs.sql`
- `DATA/server/e2ee/groupRepository.js`
- `DATA/server/e2ee/groupDirectory.js`
- `DATA/server/e2ee/groupService.js`
- `DATA/server/e2ee/service.js`, `DATA/server/e2ee/protocol.js`
- `DATA/server/messaging/group.js`, `DATA/server/messaging/validation.js`
- `DATA/server/messaging/attachments.js`
- `DATA/server/routes/groups.js`, `DATA/server/routes/keys.js`, `DATA/server/app.js`
- `DATA/server/database/groupRepository.js`

Realtime bridge:
- `server/src/data/authorizer.ts`, `server/src/data/binder.ts`, `server/src/data/changes.ts`
- `server/src/realtime/messages.ts`, `server/src/realtime/server.ts`

Client:
- `client/src/groups/groupCrypto.ts`
- `client/src/groups/groupApi.ts`
- `client/src/groups/groupSession.ts`
- `client/src/groups/groupRealtime.ts`
- `client/src/components/groups/GroupChat.tsx`
- `client/src/components/groups/GroupsPage.tsx`
- `client/src/components/files/FileManagementCenter.tsx`
- `client/src/auth/httpAuthService.ts`, `client/authProxy.cjs`

Tests:
- `server/test/e2ee/group-protocol.test.ts`
- `server/test/data/group-authority.test.ts`
- `server/test/e2ee/boundaries.test.ts` (updated)
- `DATA/tests/groups-e2ee.test.js`
- `DATA/tests/groups-*.test.js` (contract/route/snapshot updates)
- `client/src/groups/__tests__/groupCrypto.test.ts`
- `client/scripts/verify-submission-mvp.cjs`

## 9. Verification evidence

- Server: `npm test` â€” 648 tests, 611 pass, 0 fail (37 skipped by existing suite design);
  `npm run type-check` pass.
- DATA: focused group suites pass, including 106/106 repository, 80/80 HTTP, 77/77
  gate/openapi/security, 130/130 history/pagination/atomicity/restart/invitations/model,
  35/35 policy/concurrency, 3/3 random, 11/11 messages, plus 6/6 group E2EE integration tests.
  The final focused slice (`groups-e2ee`, `groups-http`, `groups-repository`, `groups-gate`,
  `groups-openapi`) is 260/260.
- Client: `npm run type-check`, `npm run lint`, `npm run build:verify` pass; Jest 1384/1384.
- Browser: submission MVP 43/43 checks pass, including group Socket.IO delivery, duplicate
  suppression, reconnect, in-flight upload cancellation, group file, File Center, rotation after
  removal, removed-member denial, restart persistence and no plaintext/network runtime errors.
  Evidence: `client/tmp/submission-mvp-b2a80c02/artifacts/submission-mvp-evidence.json`.
- Direct E2EE browser regression: 40/40 pass. Evidence:
  `client/tmp/client-e2ee-2f323443/artifacts/browser-evidence.json`.
- Docker: `<APPLICATION_VOLUME>:release-candidate` built; container `/healthz`, `/login`,
  `/api/auth/csrf` and the Socket.IO Engine.IO handshake returned 200 with `__Host-` Secure
  cookies; restart with the same volume returned 200 and the database was at migration 14 with
  `GroupDeviceKeys`, `GroupKeyWraps` and `GroupMessageProofs`.

## 10. Known limitations and reviewer focus

- TOFU device trust remains; the server is not an independent identity verifier.
- Metadata (group name, members, timing, sizes, sender, key ids) remains server-visible.
- A malicious member who has a key can wrap a different secret for other members; recipients can
  detect this only by comparing out-of-band or by trusting the signed epoch creator.
- No forward secrecy or post-compromise security beyond epoch rotation.
- Downloaded/decrypted content cannot be revoked; removed members lose future keys/downloads only.
- Removed members' earlier messages remain in history for devices that already have the epoch.
- New devices/members do not receive historical epochs.
- Group realtime is implemented on the existing Socket.IO server with per-delivery reauthorization
  and a bounded REST fallback. It is verified in isolated browser configuration, not public
  deployment.
- In-flight group upload cancellation is implemented with visible progress, cancel, pending discard
  and pending-message retry. If the server accepted a pending upload after an abort, the existing
  TTL cleanup is the reconciliation path; the client does not claim the server row was removed.
- The E2E group run uses isolated test configuration; production `GROUP_MESSAGING_ENABLED=false`.

## 11. Review checklist

- [ ] Confirm the supplemental X25519/Ed25519 certification binding and its trust assumptions.
- [ ] Confirm the canonical statements, labels and length checks.
- [ ] Confirm the HMAC-derived nonce strategy, physical-device binding, durable reservation and
      idempotency interaction.
- [ ] Confirm group realtime per-delivery reauthorization, revocation, duplicate suppression and
      reconnect/REST fallback.
- [ ] Confirm in-flight upload cancellation, pending discard and pending-message retry behavior.
- [ ] Confirm exact-recipient wrap equality, digest binding and revision checks.
- [ ] Confirm atomic publication/CAS behavior under concurrent publication.
- [ ] Confirm membership and device-change rotation and fail-closed stale-state behavior.
- [ ] Confirm removed-member key/history/download denial.
- [ ] Confirm client-side epoch and sender signature verification.
- [ ] Confirm no server key/plaintext path and no permissive verifier.
- [ ] Confirm the storage-tag representation and direct-envelope isolation.
- [ ] Confirm file manifest authentication and attachment substitution checks.
- [ ] Confirm the known limitations are accurately disclosed.
- [ ] Review the test evidence and reproduce the browser run if required.

## 12. Proposed `GROUP-MESSAGING` Gate_Record (not approved)

```
Gate_Record: GROUP-MESSAGING (PROPOSED â€” NOT APPROVED)
Management gate: GR-GROUP-MANAGEMENT-2026-11-23
Implementation: OD-19 X25519/Ed25519 per-group epochs, HPKE wraps, Ed25519 sender proofs
Independent reviewer: OP-10 (to be named; must not be the implementation author)
Review status: PENDING
Findings: none accepted yet
Production configuration: GROUP_MESSAGING_ENABLED=false
Activation: BLOCKED until the review is complete, findings are resolved or accepted in writing,
the owner approves this record, and a separate activation authorization is issued.
```
