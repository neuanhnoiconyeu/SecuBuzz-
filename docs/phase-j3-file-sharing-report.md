# Phase J3 — Encrypted File Sharing and File Center Report

Status: **MAIN ENCRYPTED PATH IMPLEMENTED AND VERIFIED; CANONICAL DB-6B DEFERRED**

## Supported path

- Client encryption before upload: `client/src/messaging/authenticatedAttachments.ts`,
  `encryptedAttachmentCrypto.ts`, `encryptedAttachments.ts` shared contract.
- Server storage/auth: `DATA/server/messaging/attachments.js` (main path), canonical
  `DATA/server/attachments/*` and `canonicalAttachments.js` (disabled alternate path).
- File Center: `client/src/components/files/FileManagementCenter.tsx`, `/api/attachments/mine`.
- Association is tied to the sender/uploader, message and conversation; downloads require the same
  conversation access policy and revalidate after block/removal.
- Size, aggregate count, ciphertext size, MIME/type, filename length and quota checks are enforced.
- Attachments are encrypted client-side; the server receives ciphertext only.
- Group attachments reuse the authenticated encrypted ledger and group access policy.
- File Center search/filter and conversation navigation operate on authorized metadata only.
- Retention/quota cleanup is for the canonical DB-6B path and is disabled off; the main path does not
  introduce a new global deletion policy.

## Verification

- Submission MVP browser suite **43/43 PASS** includes direct encrypted attachment upload/download,
  exact-byte round trip, File Center, metadata privacy, outsider denial, group attachment,
  cancellation, unsent/cancelled cleanup and restart persistence.
- DATA attachment suites passed in the post-merge batches: HTTP/service/retention/quota/repository/
  storage-contract/validation/policy and reconciliation. Retention tests include startup sweep,
  txt/group failure handling, bounded batches, quotas and restart idempotence.
- Full DATA regression baseline: 73 test files verified after merge; focused migration subset
  216/216. No DATA source change was made for J3.
- Authoritative v19 main-path behavior was exercised by the synthetic browser smoke (attachment
  upload/download, exact bytes).

## Security notes

- Filenames and manifests remain inside encrypted message content; metadata responses expose
  authorization-filtered IDs/sizes, never storage keys or ciphertext digests.
- No plaintext fallback, client-selected storage path, remote revocation claim or new deletion policy
  was added.
- Deleted/unsent content cannot be revoked from copies already downloaded by recipients.
- Canonical DB-6B remains off; it is not required for the current MVP main encrypted path.

## Owner decisions

See `docs/phase-j3-storage-policy-decisions.md`. No retention or canonical API activation was made.
