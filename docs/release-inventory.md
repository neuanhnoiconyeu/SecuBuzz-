# SecuBuzz release inventory

This inventory records the competition release tree and its validation evidence. [Hosted release handoff](competition-hosted-release-handoff.md) · [Cloudflare runbook](cloudflare-tunnel-deployment.md) · [Feature matrix](competition-feature-activation-matrix.md) · [Activation checklist](final-deployment-checklist.md)

## Git state

| Item | Value |
| --- | --- |
| Branch and checkpoint base | `feat/competition-deployment`, `092b40d` before the authorized local commit |
| Starting state | 171 staged paths, 143 unstaged paths, and 43 untracked paths. Staged and unstaged counts overlap |
| Commit inventory | 296 changed paths (113 added, 178 modified, 5 deleted). The 295 CF-FINAL paths include the checkpoint media corrections. The final local commit adds the hosted release handoff |
| Migrations | Both accepted lineages and their pinned manifest, including `0026-group-voice-rooms.sql` and `0027-group-message-edits.sql` |
| Excluded | Untracked root `package.json` containing `{}`, provider credentials, private runtime env, logs, backups and unrelated generated artifacts. The changed TypeScript build cache is marked for removal from tracking and kept locally |
| Legacy SQLite | Three runtime files marked for removal from tracking and kept locally. They match their original Git blobs |
| Git publication | On December 2 the owner authorized publication to `main`. It goes through a pull request from one release commit based on `origin/main`. The earlier intermediate commits and the original branch are not pushed. The historical SQLite snapshot is already part of the public history of `main` (see Legacy SQLite) |

Three shipped SQL migrations have a trailing blank line covered by their pinned SHA-256 checksums. Path-specific Git whitespace attributes preserve those bytes. Four related source and test files had incidental blank lines removed from EOF. Migration tests exercised both tracked historical lineages.

### Legacy SQLite

`DATA/server/database/config.js` defaults to `server/database/database.sqlite` for a standalone DATA runtime, and tests create their own databases. Commit `db2be15` first tracked the database, `-shm` and `-wal`. The read-only copy, including the WAL, contains one user and zero contacts, messages and security logs. The user has a person-name-shaped display value, no recognized fixture indicators and no populated credential or contact fields in that row. The worktree files match the Git blobs. Synthetic provenance remains unverified, so treat the account identity as potentially private. The check emits only counts and classifications.

On December 1, `git ls-remote --heads origin` returned eight heads. All eight descend from `db2be15`. The proposed competition branch is absent on origin and also descends from that commit. The push would add a named path to the already reachable SQLite history. Index deletions leave the historical blobs reachable. Publication check on December 2: `db2be15` is an ancestor of `origin/main`, and `origin/main` still tracked the three files in its tree. The release commit removes them from the tree and adds no new SQLite object. They stay in history, because purging them needs a rewrite of published history, which this release does not do. Verifying the account provenance remains an open owner action.

1. Keep the approved checkpoint local while the owner checks original fixture provenance privately. Consider the proposed push only if that evidence safely classifies the record and the owner explicitly approves publication.
2. If the record is real or provenance stays uncertain, publish only a reviewed export from the staged tree or a separate clean-history release repository after owner authorization. Verify that the export and any repository history exclude the SQLite files, runtime data and credentials. Preserve the current branch and local database.
3. If the existing origin exposure needs remediation, refer it to the repository owner for coordinated handling of refs, pull requests, forks and caches. A clean release repository prevents another copy through the release but does not remove the exposure already on origin. [GitHub sensitive-data removal guidance](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)

### Proposed commit and push

The owner authorized the local commit below. The push requires safe SQLite classification and separate publication approval.

```powershell
git diff --cached --check
git commit -m "Prepare SecuBuzz competition release and Cloudflare pre-activation"
git push --set-upstream origin refs/heads/feat/competition-deployment:refs/heads/feat/competition-deployment
```

### Recovery checkpoint

The reported `%TEMP%\secubuzz-rel01\01-rel02-start` was unavailable at takeover. `tmp/cf-final-recovery-cNKJv3/` preserves the original HEAD, status, binary index and worktree patches, and all 43 original untracked files. It is local and ignored by Git. To recover, check out the recorded HEAD in a separate worktree, apply `index.patch` with `git apply --index`, apply `worktree.patch` with `git apply`, and copy the `untracked/` directory contents into that worktree. Keep the current worktree as evidence during recovery.

## Evidence

| Evidence | Result |
| --- | --- |
| REL-01 regression reused | Client 178 suites and 1,802 tests passed. Server 649 passed, zero failed, 37 historical TODO. DATA 1,024 passed, zero failed, and P-01 timed out under parallel load and passed its isolated rerun |
| REL-01 production image reused | `secubuzz-rel01-prod:local` and `secubuzz-competition:local` point to image `11ef7d792711`, built with the core public flags. Prior fresh and restarted volume checks reached ledger 27, integrity `ok` and zero foreign-key violations |
| REL-02 evidence reused | Compose profiles, loopback binding, separate competition volume and online SQLite plus attachments backup and restore rehearsal. Restore reached ledger 27 and passed integrity checks |
| CF-FINAL focused tests | 46 passed across DATA auth security, dual migration histories and gate records. The trusted HTTPS and spoofed-IP cases passed |
| CF-FINAL Caddy smoke | Existing competition image on an isolated loopback port with tmpfs at `/data`. Health 200, foreign origin 403, secure bootstrap cookies and registration rate responses 400/400/400/400/400/429 with changing IP headers. Test container stopped |
| CF-FINAL development runtime | Existing backend, LiveKit and frontend containers restarted after Docker Desktop recovery, using the original volumes. Local port 3001 returned HTTP 200. No migration, reset, or volume operation was performed on development data |
| CF-FINAL tunnel boundary | No local connector process or container observed. No public hostname, DNS, provider or connector action taken |
| Staged-content hygiene | Index whitespace, credential patterns and protected paths checked. No private credentials in added release content |
| Release checkpoint | Focused host checks passed: 88 DATA Group Messaging/security and gate checks, 13 DATA room checks, 34 server group/media checks, and 120 client checks in 8 suites. The server media subset passed again after the DATA room gate correction. The production startup check verifies group catalog, creation and existing-room chat stay closed with the switch off. The client test verifies scoped Cloud HTTPS origins and denial for malformed or disabled settings |

Prior release logs remain in `tmp/release-readiness/`. [Competition data evidence](competition-data-integration.md) · [Product remediation evidence](competition-remediation.md)

## Remaining release conditions

- Build the approved core or media profile once. Media needs the exact LiveKit endpoint and eligible account, private server credentials, capacity review, and physical-device/web acceptance. Remote Gemini is off for both profiles.
- Confirm the hosted Group Management scope, Cloudflare account and domain, Access roster, WAF registration block and separate activation approval. Shared source quotas still require pre-provisioned accounts, closed registration, staggered activity and `Retry-After`.
- Prior performance evidence places Socket.IO ACK medians below 200 ms, with sender feedback and recipient rendering above their original targets. The recorded owner acceptance still applies. The validated deployment architecture uses one backend and a persisted migration-27 SQLite volume.

## Hosted Group Messaging gate completion matrix

| Gate | Required evidence | Existing evidence | Missing evidence and implementation | Required tests and owner action |
| --- | --- | --- | --- | --- |
| OP-10, T-5D-01 and T-5D-28/29 | Reviewer independent of the code under review. Accepted report format with severity and verdict per finding. Review the prepare/verify/write path, actual verifier and production refusal of test-only verifiers, version refusal, stale state, history and receipts, log hygiene, and the OD-19 decision | K2 review package and design refinement, development security audit, raw-v1 client/DATA/server coverage and restricted local acceptance | Owner-named reviewer and current-revision independent report. Correct each confirmed finding with a regression test or record written risk acceptance. No protocol change is required merely to select a reviewer | Reproduce group E2EE/security, membership and device revocation, attachment/nonce and retry protections. Owner records the reviewer and report format, then accepts the report and any residual findings |
| MVP-SR-004 and OD-19 | Resolve the raw-v1 key reuse between AES-GCM and HMAC nonce derivation. Review the chosen schedule, downgrade protection, mixed-version readiness, historical reads and rollback | November 28 Option A acceptance for the restricted local MVP. Reviewed proposal materials describe versioned HKDF-v2 for future epochs, with explicit group v2/envelope v4 | Hosted schedule decision and independent review remain open. The local decision calls for a protocol change before public release. Once approved, add authenticated version and schedule labels, distinct subkeys, compatibility and rollout controls, and forward persistence as required. Preserve raw-v1 history | Normative HKDF and protocol vectors, old-ciphertext reads, tamper/downgrade/unknown-version rejection, mixed clients, revocation and restart/rollback. Owner approves the selected design and disposition alongside the independent reviewer |
| Hosted GROUP-MESSAGING Gate_Record, T-5D-30/31 | Dated `GR-GROUP-MESSAGING-<date>` in `DATA/docs/gate-records.md` citing exact source revision, OP-10 report and disposition, OD-19 choice, Validation_Runner C1 plus companion Windows evidence and GROUP-MANAGEMENT status | Group Management stage record, Phase K2 draft, restricted localhost record, Linux/Windows baseline and focused host evidence | Approved hosted record and final-candidate Validation_Runner evidence. The production setting checks ID syntax, so the operations record and approval remain essential. No hosted switch changed | Gate-record verifier, final candidate C1–C5 and G1–G9 checks under the agreed scope, then isolated browser acceptance including Group Messaging and rollback. Owner approves the hosted record and separately authorizes activation |

[Canonical OP-10 and phase-gate tasks](../.kiro/specs/db5-db6-canonical-integration/tasks.md) · [Independent review package](phase-k2-op10-independent-review-package.md) · [SR004 proposal](phase-k2-sr004-key-schedule-proposal.md) · [Local-only decision](phase-k2-group-messaging-local-mvp-decision.md) · [Hosted gate draft](phase-k2-group-messaging-gate-record.md) · [Authoritative records](../DATA/docs/gate-records.md)

The gate preparation used focused host tests and kept the existing full regression as baseline evidence. The K2 draft predates migrations 0026 and 0027 and the current edit, customization and group-room integrations. An independent review and gate record need the final hosted candidate, including its current bridge, protocol and persistence code. Hosted Group Messaging remains disabled.
