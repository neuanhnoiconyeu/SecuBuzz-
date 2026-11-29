# Phase J3 — Storage Policy Decisions

Status: **OWNER DECISIONS REQUIRED FOR ACTIVATION; CURRENT MAIN PATH UNCHANGED**

## Current authoritative behavior

- Main encrypted attachment path is active; canonical DB-6B attachment API is off.
- Private storage volume: `<APPLICATION_VOLUME>`.
- Encrypted files are associated with direct/group messages through the authenticated ledger.
- Main-path attachment deletion/unsend follows existing message behavior; previously downloaded
  copies cannot be remotely revoked.
- Canonical retention job is disabled with the canonical API; no new retention job is active on the
  authoritative main path.
- Migration 0016 rebuilds customization tables and retention-oriented schema; it does not authorize
  deletion of user message/file content.

## Decisions required before changing policy

1. Whether to activate canonical DB-6B attachment API at all.
2. Canonical pending TTL, purge delay, retention interval, per-user/conversation quotas, upload
   rate/concurrency limits and private storage root.
3. Whether any main-path pending-upload cleanup should be scheduled, and the owner-approved retention
   window.
4. Whether group file retention differs from direct file retention.
5. Backup/restore and orphan reconciliation ownership for the private volume.
6. User-facing disclosure for irreversible download/retention limits.

## Non-actions

- No retention job was enabled.
- No file deletion policy was added.
- No existing file or volume was deleted.
- No canonical endpoint was exposed.
- No claim was made that downloaded copies can be revoked.

Recommended default: keep canonical DB-6B deferred and the main encrypted path as the restricted
submission behavior until the owner approves a storage policy and, if needed, DPIA/retention review.
