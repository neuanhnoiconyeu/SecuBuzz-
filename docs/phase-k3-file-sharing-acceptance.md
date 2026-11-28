# Phase K3 — Encrypted File Sharing Acceptance

Status: **OWNER-APPROVED FOR RESTRICTED MVP; MAIN ENCRYPTED PATH VERIFIED; CANONICAL DB6 AND DESTRUCTIVE RETENTION STAY OFF**

## Supported behavior verified

- File selection and client-side encryption before upload.
- Upload progress, cancellation and pending-batch cleanup.
- Encrypted direct/group message attachment association.
- Authorized download/decryption with exact-byte integrity checks.
- File Center list, sent/received filters, size filters, search, conversation navigation and hidden
  local view.
- Reload/reconnect and backend-restart persistence.
- Existing unsend/deletion behavior; downloaded copies cannot be remotely revoked.
- Unauthorized/outsider download and File Center access fail closed.
- Retry uses a stable encrypted batch identity; cancelled pending uploads are not committed.

Evidence:

- Submission MVP browser suite: **43/43 PASS** including direct/group attachments, cancel/retry,
  File Center, outsider denial, privacy and restart.
- Authoritative v19 synthetic browser smoke: attachment upload/download, exact bytes and encrypted
  history PASS (12/12 overall).
- DATA attachment/retention/quota/repository/HTTP suites pass in the post-merge regression set.

## Actual limits

Client (`shared/attachmentPolicy.ts`):

| Rule | Limit |
| --- | --- |
| Files per message | 5 |
| Total per message | 100 MB |
| Images | 5 MB each |
| Documents | 10 MB each |
| Audio | 20 MB each |
| Archives | 25 MB each |
| Video | 50 MB each |

Encrypted main path (`DATA/server/messaging/attachments.js`):

- Ciphertext limit default: **25 MiB** per file; `MAX_ATTACHMENT_BYTES` may override it up to
  50 MiB + 16 bytes.
- Files per message: **5**.
- Total message attachment bytes: **100 MiB + 5 × 16 bytes**.
- Pending upload TTL: **7 days**.
- Cleanup runs at most once per 60 seconds; deleted rows and orphan storage files older than TTL are
  removed; sealed/committed pending data is never silently deleted by a navigation cleanup.
- Main-path rate limits: **60 writes/minute/user** and **240 reads/minute/user** (source limits also
  apply).
- Client upload timeout: 120 seconds for binary attachments.

Canonical DB-6B limits remain configuration-only and disabled: pending TTL, purge delay, retention
interval, per-user/conversation quotas, pending count, uploads/hour and concurrency are required
settings when `ATTACHMENTS_API_ENABLED=true`; no canonical activation was performed.

## Storage and plaintext audit

Actual authoritative layout:

- Main encrypted attachment bytes are stored under
  `/var/lib/application-data` (the v19 **sqlite** volume), because the main path
  defaults its storage beside the database.
- `<APPLICATION_VOLUME>` is currently empty.
- The current encrypted file was 53 bytes; the synthetic plaintext marker and synthetic filename were
  not present in the stored bytes. File names/manifests remain inside encrypted message content.
- Metadata responses expose IDs/authorization-filtered sizes, not storage keys or ciphertext digests.
- An outsider File Center is empty and direct download is rejected (404).

No plaintext file content was logged or included in this report. The underlying synthetic file was
non-sensitive test data.

## Owner-approved restricted-MVP storage policy

The owner approved the existing SQLite-backed encrypted attachment implementation for the restricted
hackathon MVP:

1. Keep the current encrypted attachment path and storage location.
2. Preserve existing ciphertext storage, authorization and pending-upload lifecycle.
3. Keep canonical DB-6B disabled and deferred.
4. Do not migrate existing attachments or introduce another storage architecture in this batch.
5. Keep destructive automatic retention disabled.

## Future public-release assessment required

This restricted-MVP approval is not unconditional production approval. Before full public release,
assess:

- SQLite database/attachment growth and operational capacity;
- whether encrypted attachments should move to the dedicated private-storage volume;
- storage quotas and per-user/conversation usage;
- backup and restore consistency for the SQLite database plus encrypted-attachment directory;
- orphan cleanup, pending TTL and disaster recovery;
- a reviewed forward-only transfer plan if storage is moved, with no destructive deletion.

The current co-location is functional but makes database/attachment backup and restore coupled. Back
up the SQLite volume and its encrypted-attachment directory together.

## Explicit non-actions

No canonical DB6 activation, no retention policy change, no volume deletion, no owner-data deletion,
no plaintext fallback and no claim that downloaded files can be remotely revoked.
