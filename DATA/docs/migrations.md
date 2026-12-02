# DB-1 migration and operations guide

The current target is version 27. Both pinned migration histories append `0026-group-voice-rooms.sql` and `0027-group-message-edits.sql` after version 25.
Read [PR #25 dual migration histories](#pr-25-dual-migration-histories) before using
the historical version-specific procedures below. A version number alone does
not identify an applied schema after version 16.

Use Node 24 (verified with 24.20.0), the existing dependencies and the Database Team workspace:

Before any migration of an existing database, satisfy the cold-backup precondition in [Version 12 group migration](#version-12-group-migration). The commands below apply pending migrations; they are not a backup procedure.

```powershell
cd D:\Projects\SecuBuzz-\DATA
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm run db:migrate
npm test
```

`DB_PATH` defaults to `server/database/database.sqlite` relative to **DATA/**, regardless of the process working directory. Absolute paths and `:memory:` are supported. This preserves the original `cd DATA` default and makes invocations from the repository root deterministic. `DB_BUSY_TIMEOUT_MS` defaults to 5000, range 0..60000. Each connection enables foreign keys, WAL (memory databases report `memory`) and the configured busy timeout. `DATA/.env` is loaded by the CLI; normal server startup continues to use dotenv. No seeds are loaded. Test fixtures are explicitly called helpers under `tests/support/`.

To target another database explicitly:

```powershell
$env:DB_PATH = 'D:\path\to\database.sqlite'
npm run db:migrate
```

Starting the existing `npm start` also applies pending migrations before mounting routes. The factory `openDatabase({ filename })` does the same; close returned connections when the owning process ends. Importing `connection.js` alone does not open a database. The old `db.js` compatibility singleton opens one connection, owned by the application process.

## Versions and transaction guarantees

| Migration | Behavior |
| --- | --- |
| `0001-legacy.sql` | Exact original four-table schema and indexes, retained as the compatibility baseline. On an accepted legacy database its CREATE IF NOT EXISTS statements leave existing records intact. |
| `0002-foundation.sql` | Adds normalized roadmap entities, profiles/timestamps/validation, relationship backfills, DM membership and shared encrypted messages, receipts, attachment metadata and audit metadata. |
| `0003-authentication.sql` | Adds private credential records, anonymous CSRF challenges, shared auth rate counters, username reservation triggers and session auth_version. Creates no credentials for existing users and leaves existing entity data intact. |
| `0004-profiles-friends.sql` | Adds relationship provenance, actor-scoped social revisions and query indexes. Existing projections remain legacy; no authenticated friendships are created. Users, sessions and Contacts are preserved. |
| `0005-conversation-provenance.sql` | Adds Conversations.origin defaulting to legacy and an authenticated direct-list index. Preserves all IDs, members, ciphertext, timestamps and earlier checksums; only an explicit friendship-approved API operation activates an existing legacy pair. |
| `0006-encrypted-message-lifecycle.sql` | Adds message provenance, stable per-conversation sequence, tombstone/revision metadata and partial wire-ID/sequence uniqueness/history indexes to Messages. All prior columns/receipts and migration versions are preserved; no legacy envelope is relabeled authenticated and no record is deleted. |
| `0007-recipient-keys.sql` | Adds immutable public DeviceKeys, signed ConversationKeyEpochs and opaque ConversationKeyWraps with permanent status transitions and ownership FKs. Rebuilds Messages to support v1/v2 plus immutable key_id. Preserves all original values, receipts, attachment references, named indexes/triggers and migration checksums. |
| `0008-authenticated-message-pins.sql` | Shared pin metadata, participant eligibility and atomic Unsend cleanup. |
| `0009-authenticated-message-reactions.sql` | Per-user reactions, revision counters and atomic Unsend cleanup. |
| `0010-encrypted-attachments.sql` | Encrypted attachment batch association, staging/retention metadata and Unsend revocation; voice reuses this contract. |
| `0011-encrypted-message-revisions.sql` | Append-only signed encrypted edits; original ciphertext and identity remain immutable. |
| `0012-groups.sql` | Version 12 (DB-5B draft): additive group extensions, membership intervals, Invitations, read positions and creation keys; backfills existing groups and adds immutable-history, overlap and replacement guards. No pre-existing row or published migration changes. |
| `0013-attachment-lifecycle.sql` | Version 13 (DB-6B reconciliation): adds canonical attachment integrity, deletion, purge and declared-format metadata; adds `AttachmentReservations`, indexes and lifecycle guards scoped to canonical (`e2ee_version IS NULL`) rows. `expires_at` is owned by `0010-encrypted-attachments.sql`; main's encrypted-attachment rows and triggers remain authoritative. |
| `0014-voice-rooms.sql` | Adds the persistent authenticated community-room catalog and protected defaults. |
| `0015-conversation-customization.sql` | Adds profile avatars, conversation themes and nicknames. This immutable file retains its recorded checksum. |
| `0016-customization-retention.sql` | Rebuilds the three customization tables with restrictive foreign keys, preserving rows and avatar revision triggers. |
| `0017-voice-room-chat.sql` | Adds `VoiceRoomMessages` and its room sequence/idempotency indexes for persistent room-scoped plaintext Voice Room chat. |
| `0018-voice-room-chat-media.sql` | Rebuilds `VoiceRoomMessages` to permit attachment-only or voice-only captions and adds `VoiceRoomAttachments` with restrictive foreign keys for room-scoped file attachments and recorded voice messages. |
| `0019-voice-room-chat-lifecycle.sql` | Additively adds nullable `edited_at` and `deleted_at` columns to `VoiceRoomMessages` for plaintext Voice Room message editing and soft-delete tombstone lifecycle. |

The runner obtains a `BEGIN IMMEDIATE` writer lock, validates existing history, applies **all** pending versions and checks foreign keys within one transaction. Failures roll back the entire pending batch, including the migration ledger and Messages rebuild. Already committed earlier versions remain intact. Success records each version once. Repeating the command reports zero migrations applied.

The ledger verifies SHA-256 checksums (CRLF normalized to LF), filenames and contiguous versions. Do not edit an applied SQL migration; add the next numbered SQL file. Missing, changed, reordered or future ledger entries fail. Migrations must contain transactional SQL only: do not embed BEGIN/COMMIT/ROLLBACK, VACUUM, attach/detach operations or connection pragma changes. Schema failure recovery is tested for exceptions and a process exiting with an open write transaction; this is not a claim of hardware power-loss testing.

The runner leaves foreign keys enabled throughout. Migration 2 rebuilds Messages before child tables exist. Migration 7 must also preserve existing MessageReceipts and Attachments: it makes transaction-local copies, removes these two dependent tables, creates/copies/renames Messages_v7, recreates their original constraints/indexes/triggers and restores every value. The foreign-key check runs before commit; a later exception rolls back the entire schema/data/ledger change. Migrations 1–6 remain byte-for-byte unchanged. Migration 7 introduces no foreign-key-disable or writable-schema pragma. See SQLite's [table-rebuild guidance](https://www.sqlite.org/lang_altertable.html#otheralter) and [foreign key behavior](https://www.sqlite.org/foreignkeys.html).

## Existing database upgrade

1. Stop every process that can open the database, close every connection and take the cold backup described below. Do not copy only the main file while WAL writers are active.
2. Test `npm run db:migrate` against a **backup copy** using an explicit `DB_PATH`. Verify application counts and required data before upgrading the source.
3. Unversioned databases must match the four-table DATA legacy schema, including its indexes and constraints. Unknown schema variants, extra objects or another team's `server/src/database` schema are rejected rather than guessed.
4. The migration preserves existing user/contact/message/log IDs and legacy fields. It creates profiles from user display names; pending contacts become requests, accepted pairs become canonical friendships, and blocked contacts become directional blocks. Contacts remain intact for provenance.
5. Messages are grouped by unordered sender/receiver pair into deterministic `legacy-dm:<hex-low>:<hex-high>` IDs with both memberships. Original payload, algorithm and times are copied exactly. Delivery/read timestamps become scoped receipts. SecurityLogs descriptions/details remain only in the legacy table; AuditLogs records metadata with a legacy-log reference.
6. Run the migration again and restart the application. The second execution must apply zero versions. Keep the backup under access control until the upgrade is accepted.

No real database is automatically rewritten by the tests. Tests create unique temporary databases. Historical DB-1 verification used an online backup copy; that is not the cold-backup precondition for a DB-5B upgrade. DB-5B validation uses disposable synthetic databases and does not authorize opening a development database or its volumes.

## Failure handling

| Code/result | Action |
| --- | --- |
| `UNSUPPORTED_LEGACY_SCHEMA` | Compare `sqlite_master`, table_info, foreign_key_list and index definitions with DATA's baseline. Obtain an explicit mapping for custom tables/columns; do not delete them or hand-edit the ledger. |
| `LEGACY_FOREIGN_KEY_VIOLATION` | Review orphaned records on a backup. Repair only with an owner-approved data decision, retaining the source backup. |
| `AMBIGUOUS_LEGACY_CONTACTS` | Opposing pending requests or conflicting statuses cannot be assigned an authoritative direction/state automatically. Decide which state is authoritative and record the decision before retrying. |
| `INVALID_LEGACY_USER` / `INVALID_LEGACY_MESSAGE` | Invalid identities, missing required timestamps, empty payloads or self messages need an explicit repair decision. No IDs or payloads are printed in errors. |
| `MIGRATION_FAILED` | Batch rolled back. Inspect the structured `cause` locally under controlled access, identify invalid legacy values or a migration defect, repair a copy and retry. CLI output omits the raw cause and SQL values. |
| `MIGRATION_HISTORY_MISMATCH` | Restore the deployed migration files or reconcile the actual application version. Never recompute ledger checksums to hide a mismatch. |
| Busy/initialization failure | Check path, filesystem permissions, dependency availability and another writer holding the lock. Release the conflicting writer and rerun; there is no blind automatic write retry. |

There is no automated down-migration. Before a committed upgrade, failure is transactional. After a committed upgrade, use a new forward repair migration or an operator-controlled restore of the consistent backup while all application processes are stopped. Do not run legacy schema.sql over the upgraded database.

SQLite files and sidecars are ignored locally. This repository already tracked `DATA/server/database/database.sqlite`, `database.sqlite-wal` and `database.sqlite-shm` before DB-1. Ignore rules cannot untrack existing files; this task deliberately neither removes nor stages them. Coordinate their eventual removal from version control separately without deleting anyone's working database.

## Version 12 group migration

`0012-groups.sql` is the version 12 DB-5B draft. Keep the migration draft isolated until the phase validation is accepted; running the application or Migration_Runner against an existing database still applies pending SQL immediately.

Merge integration: Groups was previously an unapplied `0008-groups.sql`. The team confirmed no applied Groups history needs preservation, so only its filename/version moved to 0012; the SQL body is unchanged. Messaging migrations 0008–0011 keep their existing names, checksums and contracts. Databases already at messaging version 11 append only Groups. Do not rewrite migration ledger rows in an environment with a different applied history.

Merge verification (2026-11-22): 589 DATA tests passed with `node --test --test-concurrency=1`, including fresh/upgrade/rollback property checks and a populated version-11-to-12 failure/retry fixture retaining pins, reactions, encrypted attachment metadata and revisions. The backend's 584 tests and frontend's 1,349 tests passed, along with client/server TypeScript and frontend lint. The realtime Chrome acceptance flow passed, including authenticated encryption, reconnect, device revocation and the merged dark-theme assertion. Development databases and the existing stash were not used or changed. Docker files received static validation only; no Docker executable was available for a merged-image startup test. Earlier parallel DATA runs had loopback connection resets; the complete serial run passed without retries or weakened assertions.

A database migrated to 0012 or higher cannot start under code without that migration, because the runner rejects extra ledger rows with `MIGRATION_HISTORY_MISMATCH`.

Before running the Migration_Runner on an existing database, take a cold backup while no process has the database open (every connection is closed).

For a host database, take a cold copy of `database.sqlite`, `database.sqlite-wal` and `database.sqlite-shm`, preserving every companion that exists after all connections have closed. A clean shutdown may have removed the WAL/SHM; do not create substitutes or omit companions that remain. Keep the copy private and verify a disposable copy before an upgrade.

For Docker data, use [Cold backup commands](../../docs/docker-development.md#cold-backup-commands-powershell) and [Restore into new volumes first](../../docs/docker-development.md#restore-into-new-volumes-first-powershell). That procedure stops every writer and archives both complete volume roots, `sqlite-data` and `private-storage`, together. The commands are cited here, not duplicated. Keep both archives as a pair; a database-only archive is not this backup.

The first start of an image that contains 0012 migrates `sqlite-data` at once and permanently. A failed migration stops startup. Compose Watch is not used while a migration file is a draft. Rollback after a committed upgrade is a cold-backup restore into fresh volumes using the saved application/migration revision, following the cited restore procedure (COMP-05). Retain the source volumes; do not overwrite a running database or mount upgraded data under older code. On a host, restore the pre-migration file and its retained companions with every connection closed. There is no down-migration and no backup helper or backup script is supplied (DK-06).

### Named objects added by 0012

The following inventory contains all 38 explicitly named objects. SQLite also supplies implicit primary-key indexes; the key definitions and full constraints are described in [schema.md](schema.md#version-12-group-migration).

| Kind | Names |
| --- | --- |
| Tables | `GroupExtensions`, `GroupMembershipIntervals`, `ConversationInvitations`, `GroupReadPositions`, `GroupCreationKeys` |
| Interval indexes | `uq_group_intervals_open`, `idx_group_intervals_open_joined` |
| Invitation indexes | `uq_invitations_pending`, `idx_invitations_invitee`, `idx_invitations_group`, `idx_invitations_inviter` |
| Creation-key index | `idx_group_creation_keys_conversation` |
| Extension triggers | `group_extensions_group_only`, `group_extensions_update`, `group_extensions_keep` |
| Interval triggers | `group_intervals_insert`, `group_intervals_close`, `group_intervals_keep` |
| Invitation triggers | `invitations_insert`, `invitations_transition`, `invitations_keep` |
| Read-position triggers | `group_read_positions_monotonic`, `group_read_positions_insert`, `group_read_positions_identity` |
| Creation-key immutability | `group_creation_keys_immutable` |
| Replacement guards | `group_extensions_replacement_guard`, `invitations_replacement_guard`, `group_read_positions_replacement_guard`, `group_creation_keys_replacement_guard`, `group_members_replacement_guard`, `group_owner_replacement_guard`, `group_intervals_replacement_guard` |
| Rowid identity guards | `groupextensions_row_identity`, `groupmembershipintervals_row_identity`, `conversationinvitations_row_identity`, `groupreadpositions_row_identity`, `groupcreationkeys_row_identity`, `conversationmembers_row_identity` |

`group_extensions_update` makes `history_policy` immutable and preserves identity/creation time; a changed revision must be exactly +1. Interval guards reject overlapping closed or open periods and retain closed history. Replacement guards protect schema invariants without relying on implicit DELETE triggers; valid UPSERT remains supported. The owner-approved transaction boundary additionally validates cross-table membership invariants before commit. Applying these tables does not enable group routes or feature gates and does not alter E2EE, key management or realtime security.

### Backfill rule

Every group of both origins receives one extension with NULL description, `from_joined` policy, revision 1 and the existing conversation creation time. Every existing group member receives interval 1 with the original join/leave times. `first_seq` is the lowest authenticated message sequence created at or after joining, otherwise authenticated high-water +1 (1 when there are no messages). Active `last_seq` is NULL; for a former member it is the highest authenticated sequence created at or before leaving, otherwise `first_seq - 1` (an empty closed period). The SQL compares `strftime`-normalized timestamp forms, including legacy SQLite strings; an unparseable time matches no message, narrowing visibility. No original row, ciphertext, membership timestamp or version-1-to-7 checksum changes. This conservative bootstrap is separate from subsequent sequence-based join/leave boundaries.

### Version 13 attachment migration (DB-6B reconciliation)

`0013-attachment-lifecycle.sql` adds `integrity_digest`, `deleted_at`, `purge_state`, `declared_algorithm`, and `declared_format_version` to the existing shared `Attachments` table and creates `AttachmentReservations`. It adds indexes `idx_attachments_pending_expiry`, `idx_attachments_uploader_usage`, `idx_attachments_search`, `idx_attachments_purge`, `idx_reservations_user`, `idx_reservations_conversation`, `idx_reservations_source`, and `idx_reservations_expiry`. Triggers are `attachments_immutable`, `attachments_lifecycle`, and `attachments_metadata_insert`. Because `0010-encrypted-attachments.sql` already adds `expires_at`, version 13 does not add it again. All version-13 triggers are scoped to canonical rows (`e2ee_version IS NULL`), so main's encrypted-attachment rows and their triggers remain authoritative.

The `Attachments` columns added are: nullable `integrity_digest` (with a 64-character lowercase hexadecimal syntax check), nullable `deleted_at`, `purge_state` (`not_purged` by default, constrained to `not_purged` or `purged`), nullable `declared_algorithm` (length 1..64), and nullable `declared_format_version` (length 1..64). The database does not validate the `storage_key` format, recompute a digest from private-storage bytes, or interpret descriptor identifiers. The service/provider validate keys and verify digests; SQL applies only the stated digest syntax and descriptor length checks.

For deleted attachment rows, `attachments_lifecycle` rejects every actual column-value change except an isolated `purge_state` transition from `not_purged` to `purged`. It uses NULL-safe comparisons and rejects combined purge-plus-other-column updates and purge-state reversal. Existing lifecycle, association, sender, and `deleted_at` checks remain active. This exact rule is the Project Owner-approved Task 8.4 amendment, also documented in [schema.md](schema.md#version-13-attachment-lifecycle-migration) and in the DB-6B design decision. Migration 0013 is the reconciled forward migration; this documentation does not imply feature enablement or production deployment. Migrations 0001–0012 remain unchanged.

**One-way effect and backup precondition for 0013:** the first start of an image containing `0013-attachment-lifecycle.sql` applies it to `sqlite-data` immediately and permanently. Code without migration 0013 then stops with `MIGRATION_HISTORY_MISMATCH`. Before that first start against data to keep, stop every writer and archive both complete Docker volume roots, `sqlite-data` and `private-storage`, together using the [cold-backup commands](../../docs/docker-development.md#cold-backup-commands-powershell); the [restore procedure](../../docs/docker-development.md#restore-into-new-volumes-first-powershell) restores them as a pair into fresh volumes. Compose Watch is not used while 0013 is a draft. Migration 0013 is rehearsed only in a Disposable_Project under T-6B-51. No backup helper or script exists (DK-06).

## V2.4 additive room migration

`0014-voice-rooms.sql` follows migrations 0001–0013 (renumbered from pre-merge
`0013-voice-rooms.sql` with byte-identical SQL/checksum). It creates the
independent authenticated community-room catalog and its three protected defaults.
It does not rewrite existing account, conversation, message, attachment or E2EE
records. Apply only with the canonical migration runner; repeat execution verifies
the existing ledger/checksums and applies nothing. The whole pending batch rolls
back on failure. Preserve a consistent database backup before first startup of an
updated image. The room tombstones are retained; there is no destructive down
migration. See `docs/custom-voice-rooms-v2-4.md` for authorization, token admission
limits, room deletion and verification results.

## V2.5 conversation customization retention

`0015-conversation-customization.sql` (renumbered from pre-merge `0014` with
identical normalized SHA-256
`6a132cff0ce19ee83be87c6f26b8dac3277c25fa95e654f04671cd53200d9748`) must not
have its SQL rewritten: its recorded normalized checksum is preserved verbatim.
The file contains four `ON DELETE CASCADE` and two `ON DELETE SET NULL` actions,
unlike the repository's retention policy. The migration linter grandfathers only
those six findings for that exact filename and checksum; modified content, copied
SQL and all other migrations remain subject to the normal rule.

`0016-customization-retention.sql` (renumbered from pre-merge `0015` with
byte-identical SQL/checksum) creates replacement tables, copies every customization
row, swaps the tables transactionally and restores the three avatar revision
triggers. All customization foreign keys now use `ON DELETE RESTRICT`: avatar
metadata remains owned by its user, preferences remain tied to their conversation
and referenced users, and deletion cannot silently discard customization history.
Avatar file replacement/removal continues through the explicit avatar service. No
account-erasure API is added.

The conversation API keeps the exact historical DTO as its default contract.
Callers opt into V2.5 `themeId`, `nicknames` and participant `avatarUrl` fields
with `?contractVersion=2`; the authenticated E2EE client requests and strictly
parses that version. List cursors are bound to their response contract version.

The migration runner applies 0016 with foreign keys enabled and checks
referential integrity before commit. Test this upgrade against a disposable
backup before deploying; existing V2 primary Docker ledgers recorded `0013`–`0014`
under pre-merge names before `0013-attachment-lifecycle.sql` landed on `main` and
require cold-backup migration/rebuild planning before startup on merged code.

## PR #25 dual migration histories

The first 16 migrations have identical names and checksums in both histories. The
DATA runner pins and selects one complete history from the existing ledger;
unknown or mixed histories fail closed. New databases use the main-first history.
No applied migration SQL, version, filename, checksum or ledger row is rewritten.

| History | Existing 0017 onward | Forward operations | Final version |
| --- | --- | --- | --- |
| Main-first | group epochs, AI usage, password reset, AI TPM (0017-0020) | Voice Room Chat, media, lifecycle, viewer and shared nicknames (0021-0025) | 25 |
| Fullstack-first | Voice Room Chat, media, lifecycle, viewer and shared nicknames (0017-0021) | group epochs, AI usage, password reset, AI TPM (0022-0025) | 25 |

Main-first forward files: `0021-voice-room-chat.sql`,
`0022-voice-room-chat-media.sql`, `0023-voice-room-chat-lifecycle.sql`,
`0024-viewer-conversation-nicknames.sql`, and
`0025-shared-conversation-nicknames.sql`. Fullstack-first forward files:
`0022-group-key-epochs.sql`, `0023-ai-usage.sql`,
`0024-password-reset.sql`, and `0025-ai-input-tpm.sql`.

The numbered SQL files for each historical path remain unchanged. Forward files
implement the missing operations in dependency order. The 0017 group migration
must precede group-key use; AI usage must precede AI TPM. Voice Room Chat must
precede its media rebuild and lifecycle columns. Fresh nickname tables start
empty; historical values are not inferred or backfilled. Writable DATA startup
runs migrations automatically, so existing volumes require a separately
approved cold-backup and isolated-upgrade rehearsal before deployment.

## V2.7 persistent Voice Room chat migration (fullstack-first historical 0017-0021)

`0017-voice-room-chat.sql` additively creates `VoiceRoomMessages` alongside
`idx_voice_room_messages_room_seq` and `idx_voice_room_messages_sender_request`,
bound to `VoiceRooms(room_id)` and `Users(user_id)` with `ON DELETE RESTRICT`.
Messages are stored server-side in plaintext over authenticated TLS transport (not
end-to-end encrypted) and are strictly isolated from encrypted DM/group `Conversations`
and `Messages`. Using `INTEGER PRIMARY KEY` on `message_seq` (without
`AUTOINCREMENT`, matching `0001`–`0016` and keeping schema baseline checks clean
without introducing `sqlite_sequence`) maintains monotonic room-scoped pagination
cursors while rows remain append-only.

`0018-voice-room-chat-media.sql` rebuilds `VoiceRoomMessages` transactionally
(preserving all rows, sequences, restrictive foreign keys, and indexes) to permit empty
`body` (`length(body) <= 2000`) for attachment-only or voice-only messages, and adds
`VoiceRoomAttachments` plus `idx_voice_room_attachments_room_msg` and
`idx_voice_room_attachments_staged` (with `ON DELETE RESTRICT` foreign keys to
`VoiceRooms(room_id)`, `VoiceRoomMessages(message_id)`, and `Users(user_id)`).
Room Chat files and recorded voice messages are stored cleanly in room-scoped disk
storage outside encrypted DM/group `Attachments`.

Migrations `0017-voice-room-chat.sql` and `0018-voice-room-chat-media.sql` are one-way,
preserve all existing rows and prior ledger checksums, and have no destructive
down-migration. Before upgrading an existing database or reconciling pre-merge Docker
ledgers (`0013-voice-rooms.sql`, `0014-conversation-customization.sql`), take a cold
backup of `sqlite-data` and `private-storage` together and verify the upgrade on a
disposable copy first.


## Viewer-local nicknames (canonical 0020)

Migration `0020-viewer-conversation-nicknames.sql` adds `ViewerConversationNicknames` keyed by `(conversation_id, viewer_user_id, target_user_id)`, with `idx_viewer_conversation_nicknames` indexing viewer/conversation lookups. The authenticated session supplies the viewer ID for every read, upsert and delete. Both self and peer labels are private to that viewer; shared conversation themes are unchanged. Messenger and Voice peer-label projections use this same store.

`ConversationNicknames` remains an immutable historical data source for this rollout: no automatic import, last-writer reassignment, repair, or legacy fallback is performed. New private maps start empty. Users may explicitly save new preferences. Any selective historical import requires a separately reviewed ownership mapping and explicit authorization. Voice self display remains the global profile display name; a conversation self nickname does not rename an account.

## Shared conversation nicknames (canonical 0021)

`0021-shared-conversation-nicknames.sql` adds empty `SharedConversationNicknames`,
`ConversationNicknameEvents`, and `ConversationNicknameOperations` tables, plus
`idx_conversation_nickname_events`. The new mapping is keyed by conversation and
target user. Neither historical `ConversationNicknames` nor viewer-owned
`ViewerConversationNicknames` rows are imported, overwritten, or deleted. Members
explicitly set new shared nicknames after upgrade; any history reconciliation needs
a separately reviewed policy and approval.

An authenticated conversation member may set or clear a self or peer nickname.
The immediate SQLite transaction serializes concurrent edits, records one event
for each actual value change, and remembers the actor-scoped operation ID so retries
cannot duplicate notices. No-op writes create no event or realtime hint. Events are
server-readable conversation metadata, separate from encrypted `Messages`, with
member-authorized cursor pagination. The HTTP bridge sends only an authorized
conversation ID hint through Socket.IO; clients fetch the shared snapshot and event
history. This migration is one-way. Rehearse it on an isolated v20 backup and
preserve both primary volumes before a coordinated backend/frontend update.
Voice Room labels use the shared values only when all of the viewer's eligible
direct conversations agree for that person; a missing nickname counts as the
canonical name. Conflicting self or peer names fall back to the canonical
account display name. Voice room records retain canonical names.

## Main-first DATA/Security/AI history (historical 0017-0020)

The reconciliation preserves the published upstream 0014-0016 migrations unchanged. The three local
additions are renumbered after them:

| Migration | Purpose |
| --- | --- |
| `0017-group-key-epochs.sql` | OD-19 group key epochs and group-owned proof/wrap tables. Additive; does not change direct-message envelopes. Group messaging remains gated. |
| `0018-ai-usage.sql` | Durable AI usage counters, concurrency leases and consent nonces. Stores no prompts, responses, provider credentials or consent secrets. |
| `0019-password-reset.sql` | SHA-256 password-reset token digests with expiry/consumption state. No plaintext password or raw token is stored. |
| `0020-ai-input-tpm.sql` | Additive durable AI input-token reservation/reconciliation columns and bounded quota-clock/invariant/preflight tables. Historical rows remain valid with NULL token fields; no prompt, response, credential or secret content is stored. |

The runner still validates the entire contiguous history and checksums before applying anything. Existing
local v16 ledgers that applied the pre-reconciliation local 0014-0016 names are not an ordinary v19
upgrade path and must be rejected/restored separately.
