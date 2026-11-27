# SecuBuzz — Final MVP Security Review

Review type: AI-assisted technical review batch. **Not** formal independent OP-10 approval.
Review-only: no implementation, migration, policy or feature-gate changes were made; nothing was
committed, pushed, merged or deployed. Synthetic accounts, disposable storage, and a disposable
local container were used only.

- Workspace: `<LOCAL_PATH>`
- Branch: `feat/submission-mvp`
- Baseline HEAD: `0071b58`
- Working tree: 75-path uncommitted OD-19/MVP implementation (pre-existing, preserved)
- Reviewer: DeepSeek V4.1 Flash (taking over from GLM 5.3 Max)
- Date: 2026-11-26

---

## 1. Recovered GLM progress

At recovery time there was **no** GLM-authored `docs/final-mvp-security-review.md` or
`docs/security-review-checkpoint.md`; the prior session ended before either deliverable was written.
Recoverable predecessor state was:

- `docs/submission-mvp-checkpoint.md` (developer self-verification and release classification).
- `docs/od19-review-package.md` (OD-19 reviewer package).
- Browser evidence `client/tmp/submission-mvp-b2a80c02` → 43/43 checks.
- Browser evidence `client/tmp/client-e2ee-2f323443` → 40/40 checks.
- No stable finding IDs existed to preserve.

Because no verified review record survived, this review **independently re-executed** the full
verification matrix and produced fresh evidence (`client/tmp/submission-mvp-0185875e`,
`client/tmp/client-e2ee-ba7382b0`). Predecessor findings were re-derived from source and confirmed,
not assumed. Section status is tracked in `docs/security-review-checkpoint.md`.

---

## 2. Executive summary

The submission-MVP configuration is **security-acceptable for deployment as configured**
(group management on, **group messaging disabled**, canonical attachments off, AI/LiveKit off),
subject to the release-policy restrictions. Direct E2EE, realtime, encrypted attachments and the
File Center were verified end-to-end in a real browser (43/43), direct E2EE regressions passed
(40/40), the production image builds and enforces its security controls, and all automated suites
pass (server 611 pass / 0 fail / 37 deliberate todos; client 1384/1384; DATA 260/260 and 221/221).

Public activation of **group messaging** is **not** approved. Three confirmed defects and two
material documentation errors must be resolved or formally accepted first:

- **MVP-SR-001 (HIGH)** — realtime authorization is not device-aware: a revoked device belonging to
  a still-active group member keeps receiving group ciphertext until a *client-triggered* epoch
  rotation occurs. The reviewer package's claim that revoked devices lose the room on the next grants
  refresh is **false**.
- **MVP-SR-002 (MEDIUM)** — the group message write transaction rechecks only membership revision;
  `verifyGroupMessageSync` is exported but never used. Recipient device-set/epoch changes inside the
  async-verify window are not rechecked (sender-device revocation *is* blocked by a DB trigger).
- **MVP-SR-003 (MEDIUM)** — a permanently failed group send via `retryPending` wedges the pending
  record with no UI discard path, blocking that group's composer.
- **MVP-SR-004 (LOW)** — the AES-256-GCM key and the HMAC nonce key are imported from the same raw
  epoch key; HKDF subkey separation is recommended.
- **MVP-SR-005 / MVP-SR-006 (documentation)** — the reviewer package and proposal misstate
  revoked-device room loss and transactional revalidation; both must be corrected before OP-10.

No CRITICAL finding was identified. No plaintext or private-key path to the server was found.

---

## 3. Reviewed source inventory

Server (Kiro realtime/data bridge):
`server/src/realtime/authentication.ts`, `registry.ts`, `authority.ts`;
`server/src/data/changes.ts`, `authorizer.ts`, `bridge.ts`, `main.ts`;
`server/src/e2ee/groupProtocol.ts`, `groupVerifier.ts`, `groupEnvelope.ts`,
`groupEvaluation.ts`, `groupRegistration.ts`, `groupEpochs.ts`.

DATA (API/persistence):
`DATA/server/app.js`; `DATA/server/messaging/group.js`, `attachments.js`;
`DATA/server/routes/groups.js`; `DATA/server/groups/service.js`;
`DATA/server/e2ee/groupService.js`, `groupRepository.js`, `groupDirectory.js`, `protocol.js`, `service.js`;
`DATA/server/database/groupRepository.js`;
`DATA/server/database/migrations/0007-recipient-keys.sql`, `0014-group-key-epochs.sql`;
`DATA/server/auth/{validation,config,service,security}.js`;
`DATA/server/features/{config,gate}.js`; `DATA/server/start.js`.

Client:
`client/src/groups/{groupCrypto,groupSession,groupApi,groupRealtime}.ts`;
`client/src/security/e2ee/storage.ts`;
`client/src/components/groups/GroupChat.tsx`;
`client/src/realtime/{AuthenticatedSocketIoClient,createRealtimeClient}.ts`,
`SecureRealtimeWorkspace.ts`;
`client/src/components/messenger/ApiRealtimeConnection.tsx`;
`client/next.config.js`, `client/authProxy.cjs`.

Deployment/tests:
`Dockerfile`, `docker/production-entrypoint.sh`, `docker/Caddyfile`, `docker/submission.env.example`;
`client/scripts/verify-submission-mvp.cjs`, `client/scripts/verify-client-e2ee.cjs`;
`server/test/integration/a1-acceptance-foundation.test.ts`, `server/test/support/a1-catalog.ts`;
`docs/*` as listed in section 1.

---

## 4. Confirmed findings

Severity scale: CRITICAL / HIGH / MEDIUM / LOW / INFORMATIONAL.
"Submission" = submission MVP with `GROUP_MESSAGING_ENABLED=false`. "Public" = public group
messaging activation.

### MVP-SR-001 — Realtime group delivery is not device-aware (revoked device keeps receiving)
- **Severity:** HIGH **Confidence:** High
- **Source:** `server/src/realtime/authentication.ts:150-154` (actor = userId/sessionId/displayName);
  `server/src/realtime/registry.ts:7-18,47-73` (grants keyed per user);
  `server/src/realtime/authority.ts:13-24` (per-delivery `canReceive`);
  `server/src/data/authorizer.ts:121-138` (`canReceive` = active session + membership only);
  `server/src/data/changes.ts:62-64,201-204,262-266` (device revoke → `keys-actor` →
  `notifyKeysChanged` hints only).
- **Violated requirement:** Reviewer package §realtime: "Removed members and revoked devices lose the
  room on the next grants refresh and are re-authorised per delivery"
  (`docs/od19-review-package.md:185-186`). Removed members *do* (membership rechecked); revoked
  devices *do not* — device identity never enters the realtime actor or `canReceive`.
- **Evidence:** Device-key revocation is classified `keys-actor`, which only emits keys-changed
  hints; it does not revoke room grants or sessions. Realtime rooms are user-scoped, so a revoked
  device (same user, still a group member) keeps its subscription and keeps receiving
  `message:new` for the group. Epoch rotation that excludes the revoked device is client-triggered
  (next sender detects stale state), not automatic on revocation.
- **Impact:** A lost/compromised device that still holds an active session and the current epoch key
  continues to receive and decrypt new group ciphertext until a rotation is triggered. Metadata
  (sender, timing, ids) is also still delivered. Confidentiality window is unbounded in practice if
  no member sends/rotates.
- **Correction (recommended, not implemented):** On device revocation, force an authoritative grant
  refresh *and* require epoch rotation before further sends (e.g. mark epoch stale / reject sends
  until a post-revocation epoch exists), and/or add device identity to the realtime actor and
  re-check device key state per delivery. Correct the reviewer-package claim.
- **Regression test:** With a connected member device, revoke it; assert its group room is removed
  (or that it receives no further `message:new`) within a bounded interval, and that new sends
  occur only under an epoch excluding it.
- **Submission:** Does **not** block (group messaging disabled; no group ciphertext flows).
- **Public activation:** **Blocks** until fixed or accepted in writing.

### MVP-SR-002 — Group commit rechecks membership revision only (no in-transaction device/epoch recheck)
- **Severity:** MEDIUM **Confidence:** High
- **Source:** `DATA/server/messaging/group.js:132-201` (prep tx → async verify → write tx rechecking
  `membership_revision` at ~174); `server/src/e2ee/groupEvaluation.ts:98`
  (`verifyGroupMessageSync` exported but unused by DATA runtime);
  `DATA/server/database/migrations/0014-group-key-epochs.sql` (`group_message_proof_insert`
  enforces sender-device *active* at insert).
- **Violated requirement:** `docs/od19-group-encryption-proposal.md:42-43` claims sending
  "revalidate[s] current membership, device status and epoch state transactionally".
  (The reviewer package is more accurate: `od19-review-package.md:165-167` says
  membership/revision only.)
- **Evidence:** Direct messages call `verifyRecipientKeysSync` inside the `BEGIN IMMEDIATE` commit
  transaction (`docs/e2ee-recipient-key-integration.md:121`). Group sends do not: between the async
  verifier (timeout up to 2000 ms) and the write transaction, a recipient device revocation or epoch
  change is not rechecked. Sender-device revocation **is** caught by the 0014 insert trigger.
- **Impact:** Bounded TOCTOU window: a message could commit with wraps for a device revoked during
  verification, or under an epoch superseded during the window. No plaintext leak to non-members;
  consequence is at most one message readable by a just-revoked device / unreadable-by-new-device,
  within ~2 s.
- **Correction:** Wire `verifyGroupMessageSync` (or an equivalent device-set/epoch check) into the
  write transaction, or document the trigger-based guarantee precisely and accept the residual
  window in the reviewer package.
- **Regression test:** Revoke a recipient device / publish a new epoch concurrently with a slow
  verifier; assert the message either commits under current state or is refused `STALE_STATE`.
- **Submission:** Does **not** block. **Public activation:** **Blocks** or requires written acceptance.

### MVP-SR-003 — Permanently failed pending group message wedges the composer
- **Severity:** MEDIUM (availability) **Confidence:** High
- **Source:** `client/src/groups/groupSession.ts:181-197` (`retryPending` has no
  permanent-failure cleanup, unlike `send()` at 170-178); `groupSession.ts:153` (sending blocked
  while a pending row exists); `client/src/components/groups/GroupChat.tsx:295-296` (only "Cancel
  upload"/"Retry send", no discard for a pending message).
- **Violated requirement:** Checkpoint claims working "pending discard"; actual "pending discard"
  refers to pending *files* during upload cancellation, not a wedged pending *message*.
- **Evidence:** On `retryPending`, a `pending_stale` state (`:186-187`) or a permanent submit
  failure (`:188-196`, e.g. 409 `stale_state`) leaves the pending record in place. `send()` then
  throws `E2eeError('pending_message')` for that group indefinitely. No UI action clears it.
- **Impact:** A user can be permanently unable to send in a group until IndexedDB is cleared manually.
- **Correction:** Apply the same permanent-failure cleanup as `send()` in `retryPending`, and add a
  user-visible discard affordance for a stuck pending message.
- **Regression test:** Force a `stale_state` on retry; assert the pending row is removed and a new
  send succeeds.
- **Submission:** Does **not** block. **Public activation:** **Blocks** (group chat usability).

### MVP-SR-004 — AES-GCM key and HMAC nonce key share one raw epoch key
- **Severity:** LOW (defense-in-depth) **Confidence:** High
- **Source:** `client/src/groups/groupCrypto.ts:289,302` (`material.key` for AES-256-GCM and
  `material.nonceKey` for HMAC-SHA256 imported from the same 32-byte epoch key).
- **Violated requirement:** Cryptographic key separation / domain separation at the key level.
- **Evidence:** Protocol labels separate messages, but the same raw key bytes are used for two
  primitives.
- **Impact:** No known practical attack; violates hygiene and complicates future protocol changes.
- **Correction:** Derive independent subkeys (e.g. HKDF-SHA256 with distinct info labels) for AEAD and
  nonce HMAC.
- **Regression test:** Crypto vector test asserting distinct derived subkeys and stable ciphertexts.
- **Submission:** Does **not** block. **Public activation:** Recommended before activation.

### MVP-SR-005 — Documentation error: revoked-device room loss
- **Severity:** Documentation (material) **Confidence:** High
- **Source:** `docs/od19-review-package.md:185-186`.
- **Detail:** Claim is true for removed members, false for revoked devices (see MVP-SR-001).
- **Correction:** Correct before OP-10; the reviewer package is the review basis.
- **Submission:** No direct effect. **Public activation:** Must be corrected before review/approval.

### MVP-SR-006 — Documentation error: transactional revalidation overstated
- **Severity:** Documentation (material) **Confidence:** High
- **Source:** `docs/od19-group-encryption-proposal.md:42-43`.
- **Detail:** Only membership revision is rechecked in-transaction; device-set/epoch state is not.
- **Correction:** Align with `od19-review-package.md:165-167` and the DB-trigger mitigation.
- **Submission:** No direct effect. **Public activation:** Correct before review/approval.

### MVP-SR-007 — Client Jest timer flakes at default parallelism
- **Severity:** LOW (test infrastructure) **Confidence:** High
- **Source/Evidence:** Default-worker runs produced 4–7 "Exceeded timeout of 5000 ms" failures in
  `client/src/components/ai/__tests__/messengerAI.test.tsx` and
  `client/src/security/e2ee/__tests__/backend.test.ts`; both pass in isolation (16/16) and the full
  suite passes 1384/1384 with `--maxWorkers=2` on this 8-logical-CPU host.
- **Correction:** Give the timer-heavy suites explicit `jest.setTimeout`, or document/standardize the
  constrained-worker invocation. AI is disabled in this release.
- **Submission:** Does **not** block. **Public activation:** Does **not** block.

### MVP-SR-008 — Production hardening notes
- **Severity:** LOW **Confidence:** High
- **Details:** CSP `script-src` allows `'unsafe-inline' 'unsafe-eval'` (`client/next.config.js:37`);
  no HSTS header (TLS terminated at platform edge); Caddy runs as root in the container
  (`docker/production-entrypoint.sh:35-36`); devDependencies and test files are copied into the
  runtime image (`Dockerfile:53`).
- **Impact:** Reduced defense-in-depth; no direct exploit identified.
- **Correction:** Tighten CSP where feasible, add HSTS at the edge/Caddy, run Caddy unprivileged,
  prune dev artifacts for production.
- **Submission:** Does **not** block. **Public activation:** Recommended.

### INFORMATIONAL — verified non-issues
- Socket.IO Engine.IO transport handshake returns a sid with a valid `Origin` but no session; the
  application authorizes on the authenticated protocol layer (unauthenticated `/api/groups/*` → 401;
  wrong `Origin` → 403). Standard Engine.IO behavior, consistent with the review package.
- `NEXT_PUBLIC_REALTIME_CONTRACT_READY=false` only disables the legacy
  `createRealtimeClient`/`SocketIoRealtimeClient` path; active direct and group realtime use
  `AuthenticatedSocketIoClient` unconditionally (`SecureRealtimeWorkspace.ts:68`,
  `client/src/groups/groupRealtime.ts:23`). The flag is not a realtime kill switch.
- 96-bit truncated HMAC nonce has a birthday bound of roughly 2^48 messages per epoch key —
  probabilistic, **not** mathematically collision-free.
- Per-source rate limits collapse to the loopback proxy peer behind Caddy; per-user limits remain
  (documented limitation).
- `client/tsconfig.tsbuildinfo` is modified by verification builds (restore before commit if a
  generated-file-free diff is desired).

---

## 5. Unresolved security questions

1. Should device revocation force server-side epoch rotation and an authoritative grant refresh, or is
   a bounded client-triggered window acceptable? (Owner/OP-10 decision; drives MVP-SR-001.)
2. Are realtime grants intended to be device-scoped? Current implementation is user-scoped; the
   reviewer package's wording implies otherwise.
3. Was `verifyGroupMessageSync` intended to be wired into DATA's write transaction, or superseded by
   the `group_message_proof_insert` trigger? Complete the integration or the documentation before
   public activation.
4. Is the A1 `E01` known-failing placeholder and the 37 A1 format-2 todos confirmed out of scope for
   this release?
5. Sent-file deletion for all recipients remains unimplemented (accepted limitation, see §8 and
   `docs/file-lifecycle-policy.md`).

---

## 6. Cryptographic assessment (OD-19)

- **Suite:** HPKE RFC 9180 mode_base, DHKEM(X25519, HKDF-SHA256) `0x0020`, HKDF-SHA256 `0x0001`,
  AES-256-GCM `0x0002`; group device keys X25519 agreement + Ed25519 signing, certified by an enrolled
  direct P-256 device; canonical protocol name/version and distinct labels
  (`<APPLICATION_VOLUME>*`) in `server/src/e2ee/groupProtocol.ts`.
- **Server exposure:** Server persists only public keys, HPKE wraps, signatures, digests and
  ciphertext (`0007`/`0014` schema constraints); no server-side plaintext or private-key path found.
- **Verification:** Exact recipient wrap verification (device set, order, recipient binding),
  client-side epoch verification (signature, digest, revision), client-side sender-device proof
  verification; AES-GCM binds authenticated metadata via AAD; historical epochs immutable and retained.
- **Weakness:** Key-separation (MVP-SR-004) and the transactional recheck gap (MVP-SR-002).
- **Assessment:** Cryptography is sound for the isolated configuration; MVP-SR-004 is defense-in-depth.

---

## 7. Nonce safety assessment

- **Construction:** `nonce = HMAC-SHA256(groupKey, label, group, keyId, sender, senderGroupDevice,
  messageId)` truncated to 12 bytes (`client/src/groups/groupCrypto.ts`).
- **Reservation:** Atomic IndexedDB `add` with composite key `[accountId,'nonce',[materialId,iv]]`
  (`client/src/security/e2ee/storage.ts:77-83`) runs **before** encryption; `ConstraintError`
  prevents reuse across tabs.
- **Persistence/retry:** Pending envelope is persisted (`putIfAbsent('group-pending', groupId, …)`)
  before submit; retries re-submit identical bytes; no re-encryption; reservations never released.
- **Restart/eviction:** Restart preserves pending and keys; eviction is all-or-nothing (losing the DB
  loses non-extractable private keys → re-enrollment → rotation), so eviction does not cause reuse.
- **Bound:** 96-bit truncated HMAC gives a birthday bound near 2^48 messages per epoch key —
  probabilistic, not collision-free. Documented guarantees are supported by the implementation,
  provided the truncated-bound language is kept probabilistic.
- **Assessment:** Sound; no reuse path found.

---

## 8. Epoch and membership assessment

- **Publication:** Atomic within the group service `BEGIN IMMEDIATE` transaction
  (`DATA/server/e2ee/groupService.js:99-132` inside `groups/service.js:338-349`,
  `database/groupRepository.js:139`); unique `(conversation_id, epoch)` serializes concurrent
  creators; `0007` `key_epochs_order`/`key_epochs_immutable`/`key_epochs_keep` apply to group epochs;
  `0014` adds `key_domain`, `membership_revision`, `creator_group_device_key_id` and domain guards.
- **Binding:** Device-set digest, membership revision, stale rejection
  (`planGroupEpochPublication` reasons: invalid_publication, not_member, stale_state,
  stale_publication, epoch_out_of_order, device_set_digest_mismatch).
- **Membership changes:** Removed members are denied in the write transaction (membership revision)
  and per delivery; new members/devices do not receive historical epochs (documented model).
- **Revoked devices:** New epochs exclude them, but rotation is not automatic on revocation
  (MVP-SR-001); in-transaction device-set recheck gap (MVP-SR-002, sender-device activity enforced by
  the `group_message_proof_insert` trigger).
- **Attachment association:** Same membership/history authorization boundary; see §10.
- **Assessment:** Strong for normal flows; revoke/rotation coupling is the principal gap.

---

## 9. Realtime authorization assessment

- **Handshake/auth:** Session cookie + CSRF proof + explicit `Origin` allowlist; single authenticated
  Socket.IO server (no second auth path).
- **Grants:** Authoritative `listConversationIds` (direct interaction-allowed + active/unarchived group
  membership); clients cannot request rooms.
- **Per-delivery:** `canReceive` re-checks DATA for every delivery (session + membership; direct policy
  first) — **not** device state (MVP-SR-001).
- **Membership revocation:** Works (social change → `refreshAllAccess` → room recompute; per-delivery
  401/denial).
- **Device revocation:** Not authoritative for rooms; keys-changed hints only.
- **Persistence before fan-out:** Group store persists before `message:new`; failed fan-out recovered
  via REST history with idempotent ids; duplicate suppression; reconnect re-handshakes/re-grants;
  bounded REST fallback.
- **Assessment:** Sound except the device-revocation gap; correct MVP-SR-005 wording.

---

## 10. Attachment and File Center assessment

- **Active path:** Encrypted attachments reuse the existing encrypted binary ledger; the group service
  is the authorization boundary. Canonical DB-6B API stays disabled (`ATTACHMENTS_API_ENABLED=false`)
  and the mount is mutually exclusive (`DATA/server/app.js:107-120`).
- **Authorization:** Two-phase authenticated upload, ownership/conversation/group binding, membership
  and history authorization before download/pagination; removed members denied; downloads fail after
  unsend (bytes removed); TTL cleanup; cancellation discards pending files; client-side filename
  decryption; no server-side plaintext filename indexing; File Center cursor is actor-bound.
- **Evidence:** Browser run verified encrypted send/download byte equality, outsider denial,
  File Center listing/download/navigation, and no plaintext filename/storage-key/ciphertext-digest
  leakage in the file index.
- **Assessment:** Verified sound for direct and group (isolated) paths.

---

## 11. Database migration assessment (0014)

- **Compatibility:** Additive only; `ConversationKeyEpochs` gains `key_domain` (default `'direct'`),
  `membership_revision`, `creator_group_device_key_id`; existing direct rows unaffected. New
  `GroupDeviceKeys`, group-key wrappers/proofs tables; `0001`–`0013` untouched.
- **Guards/triggers:** `group_epoch_domain_insert` binds creator/device/conversation; direct-domain
  guard prevents group epochs on non-group conversations; `group_message_proof_insert` requires an
  authenticated v2-stored message, matching `key_id`, group-domain epoch, and an **active** sender
  device; FK enforcement and ON DELETE RESTRICT preserved; epoch immutability/order/retention from
  `0007` apply.
- **Persistence:** Container restart retained data at migration 14 (healthz 200, group persisted);
  fresh-init and upgrade are covered by the DATA migration suites (in the 260/260 slice).
- **Assessment:** Sound and compatible.

---

## 12. Production configuration assessment

- **Cookies:** `__Host-<APPLICATION_VOLUME>` / `__Host-<APPLICATION_VOLUME>` with `Secure; HttpOnly;
  SameSite=Lax` (observed live); session cleared on CSRF issuance.
- **CSRF:** Required on mutations; wrong `Origin` → 403 (observed); explicit HTTPS origin allowlist.
  Production **fail-fasts** on a non-HTTPS `AUTH_ALLOWED_ORIGINS` (observed: DATA refuses to start and
  the container exits 1 — positive control).
- **Proxy/listeners:** Only trusted proxy is in-container Caddy at `127.0.0.1`; DATA and Next bind
  loopback (`127.0.0.1:5000` / `:3001`); Caddy is the sole `$PORT` front door and forces
  `X-Forwarded-Proto: https`.
- **Logging:** Reason codes only; no secrets found in observed logs.
- **Rate limiting:** Per-user and per-source limits present (history 120/min, submit 60/min + 240/min
  per source, delete 60, read 120); per-source collapse to loopback documented.
- **Persistence:** `/data` SQLite + attachments with a single-replica requirement.
- **Build flags:** `NEXT_PUBLIC_AUTH_API_READY=true` and `NEXT_PUBLIC_SECURE_CONTEXT_REQUIRED=true`
  are correct; `NEXT_PUBLIC_REALTIME_CONTRACT_READY=false` gates only the legacy client (active
  realtime unaffected); `NEXT_PUBLIC_ATTACHMENT_API_READY=false` correctly keeps canonical
  attachments off. No flag prevents an intended MVP function.
- **Security headers:** CSP/X-Frame-Options/nosniff/Referrer-Policy present; no HSTS (edge); CSP
  allows `unsafe-inline`/`unsafe-eval` for scripts (MVP-SR-008).
- **Assessment:** Meets the release policy; hardening items only.

---

## 13. Skipped-test inventory

The server suite reports **37 `todo`** (not failures; `0` skipped/failed). All are generated at
`server/test/integration/a1-acceptance-foundation.test.ts:204` from `server/test/support/a1-catalog.ts`
and `docs/a1-rollback-protection-design.md`, as unimplemented **A1 format-2** rollback-protection
acceptance contracts ("approvals and runtime implementation required"). They are **not** OD-19 group
tests and are pre-existing by design.

Families (37 cases): `A01–A17` (17), `M01–M10` (10), `S01–S02` (2), `C01–C03` (3), `F01–F02` (2),
`R01–R03` (3). Titles are the design-doc rows (e.g. A01 "Existing rebind-edit probe…", A09 "Lower/
equal/higher valid revisions…", M07 "Crash/abort during upgrade…", S01 "Corrupt/missing record/store…",
R02 "Full frontend/backend/DATA, TS/lint and protocol boundaries…"). There is also one
`E01` known-failing foundation check (separate A1 workstream).

**Skip condition:** deliberately unimplemented (`test.todo`), gated on A1 format-2 approval/implementation.
**Release relevance:** none for the submission MVP or OD-19; the A1 traceability test (`T01`) asserts the
catalog and invariants. **Execution required:** they must be implemented/run before any A1 format-2
release, not before this submission. Skipped/todo tests were **not** counted as passed.

---

## 14. Automated verification evidence

| Suite | Command | Result |
| --- | --- | --- |
| Server | `npm --prefix server test` | 648 tests, **611 pass, 0 fail**, 0 cancelled, 0 skipped, **37 todo**, 296,529 ms |
| Client | `npm test -- --maxWorkers=2` | 131 suites, **1384/1384 pass**, 119 s |
| Client (default workers) | `npm test` | 4–7 five-second timer timeouts (MVP-SR-007); suites pass isolated; not product defects |
| DATA slice A | `NODE_ENV=test node --test --test-concurrency=1 groups-e2ee groups-http groups-repository groups-gate groups-openapi` | **260/260 pass**, 140,559 ms |
| DATA slice B (resume) | 9-file groups/attachments/audit/dm slice | **221/221 pass**, 278,651 ms |

---

## 15. Browser verification evidence

- Submission MVP workflow (`node scripts/verify-submission-mvp.cjs`, isolated config: `NODE_ENV=test`,
  `AUTH_ALLOW_HTTP_LOCAL=true`, `GROUP_MESSAGING_ENABLED=true`, synthetic accounts, disposable SQLite):
  **43/43 PASS**, runtimeErrors 0, plaintextLeaks 0.
  Evidence: `client/tmp/submission-mvp-0185875e/artifacts/submission-mvp-evidence.json`
  (predecessor corroboration: `client/tmp/submission-mvp-b2a80c02`, 43/43).
  Covered: auth, direct E2EE send/decrypt over realtime, encrypted attachment byte equality,
  file-index metadata minimization, File Center download/navigation, outsider denial, group
  create/invite/accept, group Socket.IO delivery, X25519/HPKE decrypt, duplicate suppression,
  reconnect, upload cancellation, group file, rotation after member leave, removed-member denial,
  restart persistence, no plaintext in requests, no runtime exceptions.
- Direct E2EE regression (`node scripts/verify-client-e2ee.cjs`): **40/40 PASS**, runtimeErrors 0,
  plaintextLeaks 0. Evidence: `client/tmp/client-e2ee-ba7382b0/artifacts/browser-evidence.json`
  (predecessor: `client/tmp/client-e2ee-2f323443`, 40/40). Includes non-extractable keys, peer-key
  trust warning, later-device historical-key limits, device revocation blocking new sends, account
  switching isolation, no plaintext in requests, no runtime exceptions.

---

## 16. Production-image verification results

- **Build:** `docker build -t <APPLICATION_VOLUME>:audit .` from the working tree → **success**;
  config digest `sha256:[snapshot digest withheld]`.
  (Image and container removed after testing. Pre-existing predecessor images were not modified.)
- **Public-default smoke (documented config: group management on, group messaging off, canonical
  attachments off):**
  - Non-HTTPS `AUTH_ALLOWED_ORIGINS` → DATA refuses to start (`realtime.data.start_failed`), container
    exits 1 (positive fail-fast).
  - With HTTPS origin: `/healthz` 200; `/login` 200 `text/html`; `/api/auth/csrf` 200 with
    `__Host-<APPLICATION_VOLUME>` `Secure; HttpOnly; SameSite=Lax` (Max-Age 599) and cleared session cookie.
  - Wrong `Origin` → 403; `/socket.io/?EIO=4&transport=polling` → 403 without `Origin`, 200 Engine.IO
    sid with valid `Origin`.
  - Authenticated: register 201 (`requires-login`), login 200; `feature-status` →
    `{"groupApi":true,"groupMessaging":false,"attachmentApi":false}`; group create 201; group message
    submit → **503 FEATURE_UNAVAILABLE** (gate refuses before validation); unauth feature-status 401.
  - `docker restart` → `/healthz` 200, login OK, created group persisted (migration 14/data intact).
- **Blocker (reported, not bypassed):** a full *browser* E2E against the production image cannot run on
  this host without weakening production controls: production rejects non-HTTPS origins (verified) and
  uses `Secure; __Host-` cookies, so local plain-HTTP browser auth is impossible; a local HTTPS edge
  would need a trusted certificate and host mapping. Per the no-modification restriction, this was not
  forced. Browser E2E was completed against the isolated stack instead. This matches the checkpoint's
  honest `PARTIAL` classification (`docs/submission-mvp-checkpoint.md:255-256`).
  No source modification was required or made.

---

## 17. Gate_Record scope assessment

- **GR-GROUP-MANAGEMENT-2026-11-23:** Confirmed as owner-approved for **group management API
  activation** only (create/invite/members/leave/transfer/archive with required limits
  `GROUP_MAX_MEMBERS=50`, `GROUP_MAX_PENDING_INVITATIONS_PER_GROUP=20`,
  `GROUP_MAX_PENDING_INVITATIONS_PER_INVITEE=10`). It does **not** authorize group messaging or public
  deployment. Docs consistent: `release-policy.md:11`, `checkpoint.md:108,273`,
  `cloud-deployment.md:86,115`, `od19-review-package.md:324`; `submission.env.example` matches.
- **GROUP-MESSAGING Gate_Record:** remains **unapproved**; not claimed anywhere. Public group messaging
  stays disabled.
- **OP-10:** independent review remains **pending**.
- **Other gates:** canonical attachments disabled (no gate claimed); AI and LiveKit off; canonical
  DB-5/DB-6 acceptance deferred. Runtime confirms management on / messaging off.

---

## 18. Release blockers

**Submission MVP (group messaging disabled): none blocking.** Only recommended pre-deploy actions:
fix MVP-SR-005 wording (one-line doc correction) so the reviewer package is accurate; note MVP-SR-007
invocation for reproducible CI; restore `client/tsconfig.tsbuildinfo` if a clean diff is required.

**Public MVP (group messaging enabled): blocked** by
MVP-SR-001 (HIGH), MVP-SR-002 (MEDIUM), MVP-SR-003 (MEDIUM), and doc corrections MVP-SR-005/006,
pending OP-10 completion and a `GROUP-MESSAGING` Gate_Record. MVP-SR-004 is recommended before
activation.

**Canonical DB-5/DB-6 acceptance: deferred** (Task 8.54, C1–C5/G1–G9, Windows canonical evidence,
F01, Node 26).

---

## 19. Prioritized remediation plan

1. **MVP-SR-001 (HIGH):** make device revocation force epoch rotation + grant refresh (or device-aware
   realtime authorization). Correct `od19-review-package.md:185`.
2. **MVP-SR-002 (MEDIUM):** wire an in-transaction device-set/epoch recheck (or formally document the
   trigger-based guarantee and accept the window). Correct `od19-group-encryption-proposal.md:42-43`.
3. **MVP-SR-003 (MEDIUM):** clean permanent failures in `retryPending` + add a discard affordance.
4. **MVP-SR-004 (LOW):** HKDF-separate AEAD and nonce keys.
5. **MVP-SR-007 (LOW):** explicit timeouts or constrained-worker CI invocation.
6. **MVP-SR-008 (LOW):** CSP/HSTS/root-Caddy/image-slimming hardening.
7. Complete OP-10 with corrected docs; then approve `GROUP-MESSAGING` before enabling.

---

## 20. Remaining independent OP-10 requirements

- Independent reviewer must re-derive MVP-SR-001/002 acceptance or fixes; this review is AI-assisted,
  not OP-10.
- Corrected reviewer package (MVP-SR-005/006) is the review basis.
- Written resolution or risk acceptance for MVP-SR-001/002/003 and the residual TOCTOU window.
- Confirmation of the A1 format-2 scope exclusion and the 37 todos.
- Owner approval of the `GROUP-MESSAGING` Gate_Record plus separate activation authorization; keep
  `GROUP_MESSAGING_ENABLED=false` until then.

---

## 21. Final release recommendation

**Submission MVP with group messaging disabled: GO for submission deployment**, constrained by the
release policy: one replica, persistent `/data`, backend port/`/data` not exposed, `GROUP_MESSAGING_ENABLED=false`,
`ATTACHMENTS_API_ENABLED=false`, AI/LiveKit off. Evidence supports direct E2EE, realtime, encrypted
attachments, File Center, group management, disabled group messaging, secure cookies, origin/CSRF
enforcement, and restart persistence. Recommended prior doc fix: MVP-SR-005. This is not canonical
DB-5/DB-6 acceptance and not OP-10 approval.

**Public MVP with group messaging enabled: NO-GO** until MVP-SR-001, MVP-SR-002, MVP-SR-003 are fixed
or accepted in writing, docs are corrected, OP-10 is completed, and a `GROUP-MESSAGING` Gate_Record is
approved with separate activation authorization.

**Full canonical DB-5/DB-6 acceptance: deferred**; no action in this release.

No implementation, migration, policy or gate changes were made in this review. No commit, push, merge
or deploy was performed.
