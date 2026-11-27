# OD-19 group encryption — conditionally approved implementation direction

Status: **Implementation direction conditionally approved by the Project Owner on
2026-11-25; implemented in the working tree on 2026-11-26; independent review pending.**
The supplemental group-only X25519/Ed25519 keys certified by the enrolled P-256 direct device
were selected and implemented. Isolated validation and a real-browser E2E pass. Independent
review, Gate_Record approval and public activation remain separate and are **not** complete.
No independent review or production approval is recorded here. See
`docs/od19-review-package.md` for the final protocol and reviewer checklist.

> Post-review remediation (2026-11-26): realtime device binding and the in-transaction security
> revalidation were implemented. See `docs/final-mvp-security-remediation.md`. Key separation
> (MVP-SR-004) remains an owner decision. Independent review remains pending.

## Verified implementation conflict and required disposition

The prior proposal incorrectly described the existing direct-v2 primitives. Actual code
uses ECDH P-256, ECDSA P-256/SHA-256 and RFC 9180 DHKEM(P-256, HKDF-SHA256), with
AES-256-GCM. See `client/src/security/e2ee/hpke.ts`, `protocol.ts`, `devices.ts` and
`server/src/e2ee/protocol.ts`. Published migration `0007-recipient-keys.sql` stores
65-byte P-256 public points (87 base64url characters). Existing non-extractable private
keys and TOFU device identities cannot be reinterpreted as X25519/Ed25519 keys.

The new directive explicitly selects X25519/Ed25519 for groups while preserving direct
E2EE. The proposed reconciliation is supplemental group-only X25519/Ed25519 keys,
certified by the enrolled P-256 signing device, bound to its account, immutable device
key ID, protocol domain and key version. Clients must verify that certification against
their existing trusted P-256 identity. Revocation/supersession invalidates the group keys;
no historical epoch grants follow enrollment. This additional enrollment/binding protocol
requires owner disposition before implementation. An alternative is explicit amendment
of the group algorithm choice to the existing P-256 suite. Neither is assumed approved.

## Mandatory amendments accepted for implementation

- Authoritative security state includes membership revision and current device identities,
  versions and statuses; membership revision alone is insufficient.
- Publication uses an immediate transaction and compare-and-swap against that state.
  Exactly one epoch may activate per state; retries recover the authoritative epoch.
- Exact sorted recipient wraps and all security context are covered by an epoch signature.
  Clients authenticate and unwrap their material; server structural validation cannot
  prove that malicious creators wrapped the same secret to everyone.
- Each message requires a device signature over domain, group, epoch, security state,
  sender/device, message identity, ciphertext and authenticated metadata.
- A multi-device nonce/key construction must be specified and tested before coding;
  direct-message nonce bookkeeping cannot simply be reused with a shared group key.
- Sending revalidates the security state inside the final `BEGIN IMMEDIATE` group write
  transaction: the membership revision, the current epoch, the exact active certified device
  set and the sender device/proof are re-read and re-checked synchronously (the same pure
  decision the async verifier runs) before any row is written. A revocation or epoch
  replacement committed during asynchronous verification therefore fails closed as
  `STALE_STATE`; the database triggers remain as defense in depth. Attachment association is
  bound to the same message insert and follows the same authorized path.
- New members/devices receive new epochs only; missing historical keys are explicitly
  unreadable. No escrow, plaintext recovery or retroactive grants are authorized.
- Recipient counts, request sizes, verification work, retries and key retrieval are bounded.
- Production group messaging remains disabled pending independent review, resolution of
  findings, the owner Gate_Record and separate activation authorization.

## Proposed model: per-group key epochs wrapped to every active member device

The approved group direction specifies X25519, HPKE, Ed25519 and AES-256-GCM.
Reuse compatible direct-v2 infrastructure only after resolving the device-key conflict
above. No new cipher or custom primitive is authorized.

1. **Group identity**: the group `conversation_id` plus the current
   `GroupExtensions.membership_revision`.
2. **Recipient set**: the active devices of every active group member at that revision.
   A *device set digest* commits to the exact recipient device keys.
3. **Group epoch**: a creator device generates a random AES-256-GCM group key and
   publishes a signed `GroupKeyEpoch` containing `keyId`, `epoch`, `membershipRevision`,
   the device-set digest and the creator device key. The server rejects a stale revision.
4. **Key distribution**: for every active device, publish an HPKE-wrapped copy of the
   group key (recipient device key + ephemeral public key + wrapped key). The verifier
   requires wraps to cover exactly the active recipient set; no extra, missing or removed
   device is accepted.
5. **Message**: a v2-style envelope with `keyId`, `membershipRevision`, sender proof and
   AES-GCM ciphertext. The verifier checks the epoch signature, recipient-set digest,
   current membership revision and sender membership. Removed members and stale revisions
   are rejected (`409 STALE_STATE` or `403 RECIPIENT_KEYS_UNVERIFIED`).
6. **Membership changes**: every add, remove, leave, role change or device change rotates
   the group epoch and wraps the new key to the new active device set. Future messages use
   the new epoch. Previously downloaded or decrypted content cannot be retroactively
   revoked.
7. **Attachments**: a group attachment manifest travels inside the encrypted group
   message. Ciphertext is stored by the existing encrypted attachment path; the manifest
   carries the file key/name/MIME inside the group ciphertext. Downloads are authorized by
   current active group membership and visible message state. Removed members lose future
   downloads and future keys; they cannot decrypt new messages.
8. **Multiple devices**: every active device is a recipient. Adding or revoking a device
   rotates the epoch. Historical messages remain unreadable on devices that did not receive
   their epoch, exactly like direct v2.
9. **Replay and idempotency**: message IDs remain idempotent; a message bound to an older
   `membershipRevision` is rejected as stale. Epoch IDs are immutable and unique.
10. **Failure behavior**: missing verifier/keys → `503 RECIPIENT_KEYS_UNAVAILABLE`; stale
    revision → `409 STALE_STATE`; invalid wraps/signature/recipient set → `403
    RECIPIENT_KEYS_UNVERIFIED`. No plaintext fallback, no test-only verifier in production.

## Threat model and guarantees

Protects against: an honest-but-curious server, unauthorized accounts, removed members and
stale key epochs. The server never receives plaintext message/file content or group keys.

Explicitly **not** provided: forward secrecy beyond epoch rotation, post-compromise
security, protection from a malicious member who already has a key, metadata privacy
(group names, members, timing and sizes are server-visible), or revocation of copies already
downloaded/decrypted. Key trust remains TOFU unless a separate verification ceremony is
added.

## Implemented source and schema changes

- Forward migration `0017-group-key-epochs.sql`: `GroupDeviceKeys`, `GroupKeyWraps`,
  `GroupMessageProofs`, and a `key_domain`/membership-revision/group-creator extension of the
  immutable epoch ledger. No published migration is rewritten.
- Group key directory endpoints `GET /api/groups/:id/keys`,
  `GET /api/groups/:id/keys/epochs/:keyId` and `POST /api/groups/:id/keys/epochs`; group device
  registration at `POST /api/keys/group-devices`.
- Production `groupRecipientKeyVerifier` implementing the checks above; no default permissive
  verifier.
- Client group key manager: epoch generation/wrap, per-device unwrap, group message
  encryption/decryption, attachment manifest handling and rotation on membership/device changes.
- Group UI in the Groups page: group selection, encrypted composer, history, attachments,
  shared-files display and membership-aware states.
- Group realtime is implemented on the existing Socket.IO server: active-membership room grants,
  per-delivery reauthorization, post-persistence fan-out, duplicate suppression, reconnect and a
  bounded REST fallback. Direct realtime is unchanged.

## Required verification

- Verifier unit tests: exact recipient set, missing/extra/replaced wraps, stale revision,
  removed member, revoked device, bad signature, expired/unknown key.
- Integration: add member → new epoch; remove member → future deniable; removed member
  cannot fetch new keys or download new group files; multi-device coverage.
- Attachment: encrypted group file upload/download, integrity check, removed-member denial.
- Realtime and REST fallback for group messages.
- Browser E2E with at least three accounts (owner, member, removed member).

## Reviewer and release gate

The owner must approve OD-19, name the independent reviewer (OP-10), complete the security
review, and approve the `GROUP-MESSAGING` Gate_Record before production activation. Until
then `GROUP_MESSAGING_ENABLED=false`; group management remains available.

## Recommended reviewer

An independent security reviewer who did not author the group key/verifier code, with
experience in HPKE, key wrapping and group key rotation. The DB-5D/DB-6C reviewer may be
reused if independence is documented.
