# SecuBuzz hosted release handoff

Configuration A is the restricted core release. Configuration B adds Group Messaging and media after their respective approvals. Both profiles keep remote Gemini disabled. The local release commit is separate from publication and activation.

## Historical SQLite publication decision

The historical SQLite snapshot has one potentially private account whose synthetic provenance is unverified. The three SQLite paths are absent from the release tree and remain on disk locally. The historical commit `db2be15` is already an ancestor of `origin/main` and of the other published branches, so the public history of this repository already contains the snapshot, and `origin/main` tracked the three files in its tree before this release. Publishing the release to `main` does not add a new copy. The release commit removes the files from the tree but cannot remove them from history without a rewrite of published history, which was not performed. Provenance verification stays an owner action. [Release inventory](release-inventory.md#legacy-sqlite)

- **Option A — verify provenance privately.** The owner checks the original account-creation context or fixture records against the snapshot and WAL in a private environment. Record only a disposition and its evidence reference. Retain the existing Git history. Consider the original branch for publication only if the review establishes that disclosure is safe and the owner authorizes it separately.
- **Option B — distribute the sanitized source.** Use the local source ZIP from the release checkpoint for review. It carries release source, pinned dependencies, migrations, tests, application assets, documentation, licenses and attribution. It excludes the Git object database, historical SQLite files, local environment and credential files, and browser/runtime evidence. If repository delivery is required, authorize a new repository with its first commit based on the reviewed export. Keep the original repository and history. The clean export or new history cannot remove data already reachable on the original remote or copies made from it. [GitHub sensitive-data guidance](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)

## OP-10 independent review

The Project Owner records the reviewer and acceptable report format under T-5D-01. The reviewer must be independent of the code under review. The canonical task ledger allows a person or agent who did not write that code. For this hosted decision, a qualified independent human should assess the design, examine the final implementation, evaluate residual risk and issue the signed-off findings and verdict. AI-generated notes and automated tests are supporting evidence. T-5D-28 requires findings with severity and a verdict. Under T-5D-29, each finding needs a validated fix or the owner's written acceptance. T-5D-30/31 require a separate dated hosted Gate_Record tied to the final candidate. [Canonical task ledger](../.kiro/specs/db5-db6-canonical-integration/tasks.md#tasks) · [K2 review package](phase-k2-op10-independent-review-package.md)

Review the final candidate commit and its exact migration manifest. Inspect these boundaries:

| Scope | Source |
| --- | --- |
| Device certification, epoch wrapping and publication, nonce reservation, pending sends, historical decryption and edits | `client/src/groups/groupCrypto.ts`, `client/src/groups/groupSession.ts`, `shared/groupMessageEdits.ts`, `server/src/e2ee/group*.ts` |
| Group membership, history, receipts and write-time rechecks | `DATA/server/routes/groups.js`, `DATA/server/messaging/group.js`, `DATA/server/database/groupRepository.js`, `DATA/server/database/groupKeyRepository.js`, pinned migrations including 0022 and 0027 |
| Session and per-delivery authority, attachment scope and production gates | `server/src/data/bridge.ts`, `server/src/data/authorizer.ts`, `server/src/realtime/authentication.ts`, `server/src/realtime/authority.ts`, `DATA/server/features/config.js`, `DATA/server/routes/attachments.js` |

**Threat model.** Consider outsiders and removed members, revoked or substituted devices, stale or replayed state, concurrent membership and epoch changes, and modified ciphertext, wraps or revision chains. Review denial of service, stale views and equivocation by a compromised server. Device identity is TOFU. An active compromised browser can access that device's plaintext and keys.

**Invariants.** A send or edit binds the certified sender device, authorized recipient set, conversation, epoch, membership revision, operation and ciphertext. The write transaction rechecks authority after verification. Missing or test-only verifiers in production, unsupported versions, stale revisions and malformed inputs fail closed. Nonce reservation is durable across retries, which reuse the admitted bytes. Revocation stops future admission and delivery. A formerly authorized device may retain keys it already held. History, receipts and attachments follow current membership and the allowed history interval. Secrets and plaintext stay out of server responses, storage and logs.

Run focused tests from the repository root with disposable fixtures:

```powershell
node --test --test-concurrency=1 DATA/tests/groups-gate.test.js DATA/tests/gate-records.test.js DATA/tests/groups-e2ee.test.js DATA/tests/groups-security.test.js DATA/tests/groups-messages.test.js DATA/tests/groups-history.test.js DATA/tests/groups-concurrency.test.js DATA/tests/groups-restart.test.js DATA/tests/dual-history-migrations.test.js
node --test --test-concurrency=1 server/test/e2ee/group-protocol.test.ts server/test/data/group-authority.test.ts server/test/integration/group-device-realtime.test.ts server/test/integration/encrypted-attachments.test.ts
npm --prefix client test -- --runInBand --runTestsByPath src/groups/__tests__/groupCrypto.test.ts src/groups/__tests__/groupPending.test.ts
```

For acceptance, record final-candidate Validation_Runner groups `data`, `server` and `client` for C1–C5. Record G1–G9 source guards, Windows supplemental results, exact tree and any known baseline exceptions separately. Exercise the isolated browser flow with device enrollment, text/edit/attachment round trips, reconnect, member removal and device revocation. The previous checkpoint recorded 88 focused DATA group checks and 34 server group/media checks. Earlier K2 and browser runs cover restricted local scope. [Validation_Runner commands and guards](../.kiro/specs/db5-db6-canonical-integration/tasks.md) · [Checkpoint evidence](release-inventory.md#evidence)

| Finding ID | Severity and invariant | Candidate reference | Evidence and impact | Fix or owner acceptance | Regression evidence and reviewer verdict |
| --- | --- | --- | --- | --- | --- | --- |
| _Reviewer entry_ | | | | | |

The human reviewer signs the final verdict for the exact candidate, including OD-19/SR004, scope and residual risks. The owner accepts the named report and each unresolved finding in writing, approves the hosted Gate_Record and authorizes activation separately.

## SR004 permanent correction

Raw-v1 imports the same random group epoch secret as both the AES-GCM content key and the HMAC-SHA256 nonce key. This violates key separation and makes the security properties of both uses depend on the same key material. The existing assessment treats it as a defense-in-depth finding with no demonstrated practical attack. It affects the group encryption path, including protected message edits and group attachment message envelopes. Direct E2EE and the LiveKit media path use separate flows. The November 28 risk acceptance covers only the restricted local MVP. [Current client key handling](../client/src/groups/groupCrypto.ts) · [Local-only decision](phase-k2-group-messaging-local-mvp-decision.md)

1. Obtain approval of the versioned HKDF-v2 design before changing the protocol. Derive separate non-extractable AEAD and nonce keys with distinct HKDF-SHA256 domain labels from each newly wrapped epoch secret. Keep the raw-v1 reader for historical ciphertext.
2. Define and authenticate the group v2 epoch and v4 envelope formats. Bind schedule and version in the signed epoch and message statements, applicable wrap context, AAD and revision verification. Update the client, server verifier and DATA transaction together. Require monotonic epochs and reject unknown suites, relabeling and downgrade.
3. Add the next forward migration after the pinned ledger 27 to persist schedule metadata for epochs and proofs as required by the approved design. Validate both accepted migration lineages. Keep original ciphertext, wraps and revision chains byte-for-byte. Server support ships first. Enable new epochs only when all active participating devices support the new suite. Old devices fail closed. Rollback stops new sends and preserves v4 data for compatible readers.
4. Verify normative derivation, wrap/open, nonce, AAD, signature and historical-decrypt vectors. Cover offline and mixed-version devices, downgrade, stale edits and revision chains, nonce uniqueness across writes and retries, rotation and revocation, restart, both migration histories, backup/restore and rollback. Add physical browser interoperability and independent review of the final candidate.

This is a coordinated client, protocol/verifier, DATA persistence and rollout change. Estimate one to two engineering weeks for implementation and tests after design approval, plus independent review and fixes. Hosted Group Messaging stays disabled through correction, review and Gate_Record approval. [SR004 proposal](phase-k2-sr004-key-schedule-proposal.md) · [Compatibility and test refinement](phase-k2-design-refinement.md)

## Competition profiles

| Setting | A — Restricted Core Release | B — Full Approved Release |
| --- | --- | --- |
| Features | API authentication, direct E2EE, authorized encrypted attachments and File Center, approved Group Management, original branding and Ambient UI | All of A plus hosted Group Messaging, group attachments and customization, private calls, screen sharing and group-scoped Voice Rooms with room chat and voice notes |
| Build `NEXT_PUBLIC_AUTH_MODE`, `NEXT_PUBLIC_AUTH_API_READY`, `NEXT_PUBLIC_AUTH_API_BASE_PATH`, `NEXT_PUBLIC_SECURE_CONTEXT_REQUIRED` | `api`, `true`, `/api/auth`, `true` | Same |
| Build `NEXT_PUBLIC_REALTIME_CONTRACT_READY`, `NEXT_PUBLIC_ATTACHMENT_API_READY`, `NEXT_PUBLIC_LEGACY_VOICE_ROOMS_ENABLED`, `NEXT_PUBLIC_AI_REMOTE_READY` | All `false` | All `false` |
| Build `NEXT_PUBLIC_LIVEKIT_ENABLED`, `NEXT_PUBLIC_DIRECT_CALLS_ENABLED`, `NEXT_PUBLIC_VOICE_ROOMS_ENABLED`, `NEXT_PUBLIC_LIVEKIT_URL` | `false`, `false`, `false`, empty | `true`, `true`, `true`, exact approved `wss://<project>.livekit.cloud` |
| Runtime `GROUPS_API_ENABLED`, `GROUPS_API_GATE_RECORD` and limits | `true`, `GR-GROUP-MANAGEMENT-2026-11-23`. `GROUP_MAX_MEMBERS=50`, `GROUP_MAX_PENDING_INVITATIONS_PER_GROUP=20`, `GROUP_MAX_PENDING_INVITATIONS_PER_INVITEE=10` | Same |
| Runtime `GROUP_MESSAGING_ENABLED`, `GROUP_MESSAGING_GATE_RECORD` | `false`, unset | `true`, actual approved hosted record. Requires the SR004 correction and OP-10 disposition first |
| Runtime `LIVEKIT_ENABLED`, `VOICE_ROOMS_ENABLED`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | `false`, `false`, remaining values unset | `true`, `true`, exact URL from the build, server-only key and secret |
| Runtime `LEGACY_VOICE_ROOMS_ENABLED`, `ATTACHMENTS_API_ENABLED`, `AI_REMOTE_ENABLED` | All `false`. Gemini credentials, AI consent secret and attachment gate record unset | Same |

Both profiles set `NODE_ENV=production`, `PORT=8080`, `DATA_ROOT=/workspace/DATA`, `DB_PATH=/data/sqlite/database.sqlite`, `DB_BUSY_TIMEOUT_MS=5000`, `ATTACHMENT_STORAGE_DIR=/data/attachments`, `AUTH_ALLOWED_ORIGINS=<exact HTTPS origin>`, `AUTH_TRUST_PROXY_IPS=127.0.0.1`, `AUTH_ALLOW_HTTP_LOCAL=false` and `AUTH_SESSION_TTL_SECONDS=28800`. Same-origin API and Socket.IO power the current messenger and attachment path. The false legacy build flags cover older interfaces. Group Messaging uses server feature discovery. Build the selected image once with the flags above, use separate competition storage, provision synthetic accounts, set the registration block, and rehearse the shared quota with staggered activity and `Retry-After`. [Exact build and startup commands](cloudflare-tunnel-deployment.md#build-and-start-the-isolated-competition-app) · [Acceptance checklist](final-deployment-checklist.md)

## Hosting requirements and owner actions

Cloudflare Tunnel is the prepared option. The production image uses Caddy on port 8080, with DATA and Next on container loopback, and one durable SQLite and attachment volume. An alternative host must support the image or an equivalent supported runtime, startup permissions, durable writable storage and backup, same-origin TLS and WebSocket ingress, restricted judge access and registration closure. Media also requires an eligible LiveKit project and verified provider connectivity. The deployment treats Virginia Tech Discovery as an unverified option. The owner must confirm the exact service and obtain authorization for persistent workloads, storage, inbound judge traffic and outbound connectivity before any university deployment. University research-computing descriptions alone establish none of those permissions for Discovery. [Virginia Tech ARC compute services](https://arc.vt.edu/services/compute.html)

1. Choose the SQLite publication route and authorize distribution separately from the local commit.
2. Confirm the hosting provider, exact HTTPS hostname, Group Management scope, judge roster, access policy and registration closure for Configuration A.
3. Appoint the independent human reviewer, approve the SR004 design and disposition, and approve the final hosted Gate_Record for Configuration B. Confirm an eligible LiveKit project, private credentials, quotas and external acceptance before activating media.
4. Approve connector startup and URL sharing separately after the selected profile passes acceptance. Keep remote Gemini off in both profiles.
