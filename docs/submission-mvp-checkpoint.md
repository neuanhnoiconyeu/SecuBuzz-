# Submission MVP checkpoint (2026-11-25; OD-19 update 2026-11-26)

**Current state (2026-11-26):** OD-19 group encryption, group messaging, group attachments and
group File Center support are implemented in the working tree and verified in isolated tests and a
real-browser E2E. Public group messaging is still **BLOCKED** pending the independent OP-10 review
and the `GROUP-MESSAGING` Gate_Record. `GROUP_MESSAGING_ENABLED=false` remains the production
configuration. See `docs/od19-review-package.md` and the "DeepSeek OD-19 recovery" section below.

## Workspace and Git

- Sole active workspace: `<LOCAL_PATH>`
- Branch: `feat/submission-mvp`
- HEAD: `0071b58d970d43f5043e920c8a5050f548b2387c` (`main` = `origin/main`, PR #22 merged)
- No commit, push, merge or deployment was performed in this batch.
- Historical backups `<APPLICATION_VOLUME>` and `<APPLICATION_VOLUME>` were not modified.

## Completed in this batch

1. Verified the actual end-to-end client/backend wiring. Direct auth, profiles/friends,
   direct E2EE messaging/history, encrypted direct attachments, pins/reactions/revisions
   and realtime direct messaging were already connected.
2. Direct-chat reliability:
   - Automatic REST fallback when the live Socket.IO transport is disconnected.
   - Newly created direct conversations refresh live state before selection.
   - Encrypted attachment request timeout raised from 15 s to 120 s to match the client.
3. Group management (functional, messaging still blocked):
   - New `RemoteGroupsService`, group model, Groups workspace UI and navigation entry.
   - Create, rename/description, members, invite by user search, accept/decline invitations,
     cancel pending invitations, remove members, leave, archive.
   - Same-origin `/api/groups/*` rewrites and SessionApi allowlist.
   - Honest disabled state when the server gate is off.
4. Shared files:
   - A per-conversation "Shared files" list with authenticated encrypted downloads.
5. Deployment:
   - Root production `Dockerfile` (Next.js build + DATA/backend runtime + Caddy).
   - `docker/Caddyfile`, `docker/production-entrypoint.sh`, `railway.toml`.
   - `docker/submission.env.example`, `docs/cloud-deployment.md`.
   - `docs/submission-mvp-release-policy.md` for the owner decision.
6. Validation (see below), including a production image build and disposable smoke test.

## Current task

Owner review of the completed OD-19 implementation, independent OP-10 security review, Gate_Record
approval, then commit/PR approval. The isolated implementation scope is complete: group Socket.IO
realtime, reconnect, duplicate suppression, in-flight upload cancellation/retry and nonce hardening
are included.

## Modified / added source files

Modified:
- `.dockerignore`
- `DATA/server/start.js`
- `client/authProxy.cjs`
- `client/next.config.js`
- `client/src/auth/httpAuthService.ts`
- `client/src/components/messenger/MainNavigation.tsx`
- `client/src/components/messenger/RealMessengerWorkspace.tsx`
- `client/src/components/messenger/SecureConversationPanel.tsx`
- `client/src/components/messenger/SecureConversationPanel.module.css`

Added:
- `client/src/groups/groupModel.ts`
- `client/src/groups/remoteGroupsService.ts`
- `client/src/components/groups/GroupsPage.tsx`
- `client/src/components/groups/GroupsPage.module.css`
- `Dockerfile`
- `docker/Caddyfile`
- `docker/production-entrypoint.sh`
- `docker/submission.env.example`
- `railway.toml`
- `docs/cloud-deployment.md`
- `docs/submission-mvp-release-policy.md`
- `docs/submission-mvp-checkpoint.md`

Preserved untracked, not part of the proposed commit:
- `.kiro/specs/db5-db6-canonical-integration/.config.kiro`
- `.kiro/specs/db5-db6-canonical-integration/tasks.meta.json`
- `client/artifacts/phase8-8/`, `client/artifacts/phase8-8-hotfix/`

Generated `client/tsconfig.tsbuildinfo` was restored after validation.

## Validation results

| Check | Result |
| --- | --- |
| Client type-check | PASS |
| Client lint | PASS (no warnings/errors) |
| Client production build (`build:verify`) | PASS |
| DATA focused backend suite (groups, gates, OpenAPI, group messages, encrypted attachments, canonical attachment service/repository, audit, DM replay) | **221/221 PASS** |
| Server integration (encrypted attachments, authenticated attachment boundary, encrypted edits/client compatibility, pins, reactions, edits, unsend) | **56/56 PASS** |
| Production Docker image build (`<APPLICATION_VOLUME>:mvp`) | PASS |
| Disposable image smoke: `/healthz`, `/login`, `/api/auth/csrf` with `__Host-` Secure cookies | PASS |
| Secret / generated-file / container cleanup | PASS (no secrets added; smoke container and volume removed) |

Not performed:
- Full browser two-user E2E over public HTTPS.
- Canonical C1â€“C5/G1â€“G9, Windows canonical, Task 8.54, F01 investigation, Node 26.
- Public deployment or paid resource creation.

## Remaining blockers

1. **Public group messaging activation is BLOCKED by the pending independent review and
   `GROUP-MESSAGING` Gate_Record.** The production group verifier, X25519/Ed25519 epochs, HPKE
   wraps, sender proofs, rotation, group attachments and File Center support are implemented and
   tested in isolated configuration. The owner must name the independent OP-10 reviewer, complete
   the review, resolve findings, approve the Gate_Record and separately authorize activation.
   `GROUP_MESSAGING_ENABLED=false` stays in production configuration. Group management remains
   available under `GR-GROUP-MANAGEMENT-2026-11-23`.
2. Browser E2E passed on an isolated local stack (see below); public-host deployment and a
   public-host browser run were not performed.
3. Canonical DB-5/DB-6 acceptance and F01/Node 26 remain deferred.
4. Calls/LiveKit and AI remain optional and off; they do not block messaging.

## Final completion batch (second pass, 2026-11-25)

- **File Management Center** added: authorized metadata endpoint `GET /api/attachments/mine`
  (no filenames/storage keys/ciphertext), client-side decrypted names, All/Received/Sent
  tabs, search, conversation/type filters, date/size sorting, downloads, navigation to the
  source conversation, local â€œhide hereâ€, pagination, loading/empty/error states.
- **Groups UI fixes**: accepted 201/204 responses, member limit corrected to 50, activation-
  aware reload, accessible list labels, refresh control, layout/scroll fix.
- **Files UI fixes**: activation-aware reload (hidden-section stale-data bug) and accessible
  file list.
- **OD-19 proposal** written at `docs/od19-group-encryption-proposal.md` (not approved or
  implemented in production).
- **File lifecycle policy** written at `docs/file-lifecycle-policy.md`; sent-file deletion
  for all remains an owner decision.
- **Real-browser E2E** added at `client/scripts/verify-submission-mvp.cjs` and passed 31/31
  checks: registration, login/session, friendship, direct DM + realtime, encrypted direct
  attachment upload/download/integrity, File Center download/navigation, outsider denial,
  group create/invite/accept/member visibility/rename/leave, explicit group-message
  unavailability, restart persistence, no plaintext message/file leak, no runtime errors.
  Evidence: `client/tmp/submission-mvp-<id>/artifacts/submission-mvp-evidence.json`.
- Existing `client/scripts/verify-client-e2ee.cjs` also passed with 39 checks (direct E2EE,
  device rotation, revocation, history recovery, account switching).
- Server integration File Center assertions added to
  `server/test/integration/encrypted-attachments.test.ts` (authorized listing, outsider
  empty, unsend removal); suite passes 6/6.

### Additional modified/added files

Modified: `server/test/integration/encrypted-attachments.test.ts`,
`client/src/components/messenger/RealMessengerWorkspace.tsx`,
`client/src/components/messenger/MainNavigation.tsx`,
`client/src/components/groups/GroupsPage.tsx`, `client/src/groups/remoteGroupsService.ts`,
`client/src/app/globals.css`, `client/scripts/verify-submission-mvp.cjs`.

Added: `client/src/components/files/FileManagementCenter.tsx`,
`client/src/components/files/FileManagementCenter.module.css`,
`docs/od19-group-encryption-proposal.md`, `docs/file-lifecycle-policy.md`.

### Final open blocker

Public group messaging and group file sharing remain **BLOCKED** by the pending independent
OP-10 review and `GROUP-MESSAGING` Gate_Record. The implementation exists and is verified in
isolated configuration; production group messaging remains disabled.

## Resume instructions

From `<LOCAL_PATH>`:

```powershell
git status --short
cd client; npm run type-check; npm run lint; npm run build:verify
cd ..\DATA; $env:NODE_ENV='test'; node --test --test-concurrency=1 tests/groups-http.test.js tests/groups-gate.test.js tests/groups-openapi.test.js tests/groups-messages.test.js tests/attachments-http.test.js tests/attachments-service.test.js tests/attachments-repository.test.js tests/audit-metadata.test.js tests/dm-fixtures-replay.test.js
cd ..\server; $env:NODE_ENV='test'; node --test --test-concurrency=1 test/integration/encrypted-attachments.test.ts test/integration/authenticated-attachment-boundary.test.ts test/integration/encrypted-edits-client.test.ts test/integration/client-compatibility.test.ts test/data/pins.test.ts test/data/reactions.test.ts test/data/edits.test.ts test/data/unsend.test.ts
cd ..; docker build -t <APPLICATION_VOLUME>:mvp .
```

Do not enable `GROUP_MESSAGING_ENABLED`, canonical attachments, calls or AI without the
required owner decision. Do not weaken auth, CSRF, E2EE or group membership authorization.

## DeepSeek OD-19 recovery and completion (2026-11-26)

### Recovery

- Working tree matched the OpenCode checkpoint exactly (`feat/submission-mvp`, HEAD `0071b58`);
  no Codex Astra OD-19 implementation, migration, test or checkpoint update existed. No newer work
  was overwritten.
- The unrelated `chuong-fullstack` stash was left untouched. No commit, push, merge, reset or
  deployment was performed.

### Implemented

- Supplemental group device keys: X25519 agreement + Ed25519 signing, certified by the enrolled
  direct P-256 device; new `GroupDeviceKeys` registry and endpoints.
- Per-group epochs in the immutable epoch ledger with `key_domain='group'`, membership revision and
  device-set digest; HPKE wraps in `GroupKeyWraps`; atomic publication and stale-state refusal.
- Authenticated version-3 group messages with AES-256-GCM, HMAC-derived nonce, Ed25519 sender
  proof and `GroupMessageProofs`; direct v2 remains isolated and refused for groups.
- Production `groupRecipientKeyVerifier` with exact active-device verification, epoch signature,
  revision/digest binding, sender-device proof and fail-closed directory handling.
- Client group key manager, group epoch generation/open/rotation, authenticated history decryption,
  group chat UI, authorized Socket.IO group rooms, duplicate suppression, reconnect and bounded REST
  fallback.
- Group in-flight upload cancellation, visible progress, pending discard and pending-message retry.
- Nonce hardening: the HMAC nonce binds the epoch, account and physical group device, and a durable
  IndexedDB nonce reservation runs before encryption.
- Group encrypted attachments through the existing encrypted attachment ledger, with group
  membership/history authorization, File Center group metadata and encrypted-name resolution.
- Reviewer package at `docs/od19-review-package.md`; OpenAPI/schema/migration documentation updates.
- Tests: `server/test/e2ee/group-protocol.test.ts`, `DATA/tests/groups-e2ee.test.js`,
  `client/src/groups/__tests__/groupCrypto.test.ts`, and contract/route/snapshot updates.

### Current security decisions

- Group keys are never sent to the server; the server sees only public keys, wraps and signatures.
- Group device keys are bound to an active direct device; revoked direct devices fall out of the
  authoritative device set.
- Group messages persist with the existing `Messages` row and `envelope_version` 2 storage tag;
  the authenticated wire format is version 3, projected from `GroupMessageProofs`.
- Nonce = HMAC-SHA256(group key, label, group, keyId, sender, sender group device, message id)
  truncated to 12 bytes. A durable IndexedDB reservation runs before encryption. Different senders
  and different devices of the same account derive different nonces; the same device/id cannot
  encrypt different plaintext twice. Persisted retries re-submit the same envelope bytes.
- `GROUP_MESSAGING_ENABLED=false` remains the production value. Group messaging is only enabled in
  the isolated browser/DATA test configuration.

### Latest validation

| Check | Result |
| --- | --- |
| Server full suite (`npm test`) | **648 tests, 611 pass, 0 fail** (37 skipped by suite design) |
| Server type-check | PASS |
| DATA group suites (repository/http/gate/openapi/security/migrations/history/pagination/atomicity/restart/invitations/model/policy/concurrency/random/messages/E2EE) | PASS (0 failures across the focused runs) |
| Client Jest | **1384/1384 PASS** |
| Client type-check / lint / production build | PASS |
| Submission MVP browser E2E | **43/43 PASS**, exit 0, runtime errors 0, plaintext leaks 0 |
| Direct E2EE browser regression | **40/40 PASS**, exit 0 |
| Production Docker build | PASS (`<APPLICATION_VOLUME>:release-candidate`, rebuilt after the final code change) |
| Final production smoke | `/healthz`, `/login`, `/api/auth/csrf`, `__Host-` Secure cookie, Socket.IO Engine.IO handshake, migration 14, restart health 200 |
| Production container smoke (`/healthz`, `/login`, `/api/auth/csrf`, `__Host-` Secure cookies) | PASS |
| Container restart and migration persistence | PASS; image database at migration 14 with all three new group tables |
| Conflict-marker / secret scan | PASS (only pre-existing synthetic test patterns) |

Evidence:
- `client/tmp/submission-mvp-b2a80c02/artifacts/submission-mvp-evidence.json` (43 checks: direct,
  group Socket.IO delivery, duplicate suppression, reconnect, cancellation, group file, File Center,
  rotation, removed-member denial, restart).
- `client/tmp/client-e2ee-2f323443/artifacts/browser-evidence.json` (40 direct E2EE checks).
- Final DATA slice after the last code change: `groups-e2ee`, `groups-http`, `groups-repository`,
  `groups-gate`, `groups-openapi` â€” 260/260 pass.
- Final server full suite after the last code change: 648 tests, 611 pass, 0 fail.
- Full logs were kept outside the repository under the session temp directory.

### Release-readiness classification (developer self-verification only)

- **WORKING:** direct auth/E2EE/realtime/files/File Center; group management; OD-19 group epochs,
  text, attachments, Socket.IO rooms, duplicate suppression, reconnect, rotation, removed-member
  denial and persistence in isolated configuration.
- **WORKING (isolated UI validation):** in-flight group upload cancellation, pending discard and
  pending-message retry.
- **PARTIAL:** if a cancelled upload was accepted by the server after the client abort, the pending
  row is reconciled by the existing TTL cleanup; the client does not claim it deleted the row.
- **PARTIAL:** the production image received smoke and Socket.IO handshake verification; the full
  browser E2E ran against the isolated development stack, not the production image or public cloud.
- **BLOCKED:** public group-messaging activation and independent OP-10 approval / Gate_Record.
- **DEFERRED:** canonical DB-5/DB-6 acceptance, standalone sent-file deletion, administrative file
  deletion, AI/LiveKit activation, Node 26 migration and historical F01/Task 8.54 work.

### Remaining requirements / next actions

1. Independent OP-10 security review using `docs/od19-review-package.md`; resolve or accept
   findings in writing.
2. Owner approval of the proposed `GROUP-MESSAGING` Gate_Record and separate activation
   authorization. Until then `GROUP_MESSAGING_ENABLED=false`.
3. Group Socket.IO realtime fan-out is **implemented**: authorized group rooms, per-delivery
   reauthorization, duplicate suppression, reconnect, pending-message retry and bounded REST
   fallback. Direct realtime remains unchanged and tested.
4. Group in-flight upload cancellation is implemented with visible progress, pending discard and a
   clear cancelled state. If the server accepted a pending upload after an abort, the existing TTL
   cleanup remains the reconciliation path; the client does not claim the server row was removed.
5. Group management gate `GR-GROUP-MANAGEMENT-2026-11-23` scope should be reviewed as part of the
   release record.
6. `client/tsconfig.tsbuildinfo` is modified by the verification build; restore it if the owner wants
   a generated-file-free diff.
7. Commit/PR creation requires separate owner approval; no commit or push was performed.
