# SecuBuzz — Final MVP Security Remediation

Review-only baseline: `docs/final-mvp-security-review.md` (findings MVP-SR-001…008).
This batch remediates confirmed findings, adds regression coverage, corrects security documentation and
re-verifies the release candidate. It is **not** independent OP-10 approval and does **not** enable
public group messaging. No commit/push/merge/deploy was performed.

- Workspace: `<LOCAL_PATH>` · Branch: `feat/submission-mvp` · Baseline HEAD: `0071b58`
- Model: DeepSeek V4.1 Flash
- Status tracking: `docs/security-remediation-checkpoint.md`

---

## 1. Executive summary

All P0 findings are remediated and verified. The submission MVP (group messaging disabled) remains
deployable under the existing release policy. Public group-messaging activation stays **blocked**:
the remediation closes the device-revocation and transactional revalidation gaps, but public
activation still requires independent OP-10 review, a `GROUP-MESSAGING` Gate_Record and separate
owner authorization. One LOW finding (cryptographic key separation) is a **documented owner
decision**, and two LOW hardening items are deferred with reasons.

| Finding | Severity | Status |
| --- | --- | --- |
| MVP-SR-001 realtime device awareness | HIGH | **VERIFIED** |
| MVP-SR-002 in-transaction revalidation | MEDIUM | **VERIFIED** |
| MVP-SR-003 pending-message recovery | MEDIUM | **VERIFIED** |
| MVP-SR-004 AEAD/nonce key separation | LOW | **BLOCKED — OWNER DECISION REQUIRED** |
| MVP-SR-005 reviewer-package claim | DOC | **FIXED** |
| MVP-SR-006 proposal transactional claim | DOC | **FIXED** |
| MVP-SR-007 reproducible client tests | LOW | **VERIFIED** |
| MVP-SR-008 bounded hardening | LOW | **PARTIAL** (HSTS + unprivileged Caddy done; CSP/pruning deferred) |

No CRITICAL finding exists. Direct messaging, auth/session, and the approved gates are unchanged.

---

## 2. Original findings register (preserved)

From `docs/final-mvp-security-review.md`:

- **MVP-SR-001 (HIGH)** — Revoked device of an active group member kept receiving group ciphertext
  until a client-triggered epoch rotation; realtime actor carried no device identity;
  `canReceive` checked session+membership only; device revocation emitted keys-changed hints only.
- **MVP-SR-002 (MEDIUM)** — Group write transaction rechecked membership revision only;
  `verifyGroupMessageSync` was exported but unused; recipient device-set/epoch changes in the async
  verification window were not rechecked (sender-device activity was enforced by a DB trigger).
- **MVP-SR-003 (MEDIUM)** — `retryPending` left permanently-failed pending records; no discard UI;
  composer wedged per group.
- **MVP-SR-004 (LOW)** — AES-256-GCM key and HMAC nonce key imported from the same raw epoch key.
- **MVP-SR-005/006 (DOC)** — reviewer package and proposal overstated revoked-device room loss and
  transactional revalidation.
- **MVP-SR-007 (LOW)** — client Jest timer flakes at default worker parallelism.
- **MVP-SR-008 (LOW)** — CSP `unsafe-inline`/`unsafe-eval`, no HSTS, root Caddy, dev deps in image.

---

## 3. Finding-by-finding remediation status

### MVP-SR-001 — VERIFIED
Group realtime authorization is now bound to a verified active group device. Direct messaging is
unchanged. See §8 for the guarantees.

### MVP-SR-002 — VERIFIED
The final group write transaction re-runs the pure group decision against freshly read membership,
epoch, active certified device set and sender proof. See §9.

### MVP-SR-003 — VERIFIED
Permanent failures clear the pending record; an explicit discard affordance exists; uncertain
failures retain the exact envelope. See §10.

### MVP-SR-004 — BLOCKED — OWNER DECISION REQUIRED
Compatible-without-a-version-marker implementation is not possible. See §7.

### MVP-SR-005 / MVP-SR-006 — FIXED
Documents now describe the post-remediation implementation and record remaining limitations. See §11.

### MVP-SR-007 — VERIFIED
`npm run test:ci` (`jest --maxWorkers=2`) plus explicit per-suite budgets for the two load-sensitive
suites. No assertion was weakened. See §12.

### MVP-SR-008 — PARTIAL
Implemented: HSTS at Caddy and unprivileged Caddy (verified in-container). Deferred with reasons:
CSP `unsafe-inline`/`unsafe-eval` (Next.js hydration), runtime-image pruning (runtime dependency
risk), and any assumption about the platform edge. See §15.

---

## 4. Root causes and implemented corrections

### MVP-SR-001
Root cause: realtime authority was user-scoped; the actor `{userId,sessionId,displayName}` carried no
device identity, and device revocation was not authoritative for sockets.
Correction:
- New shared canonical statement `shared/groupRealtimeProof.ts`
  (`<APPLICATION_VOLUME>\ngroupDeviceKeyId\ncsrfToken`) signed by the group Ed25519 device key.
- Handshake `auth` accepts an optional `groupDevice {groupDeviceKeyId, signature}`; a malformed claim
  is refused. The connection binder validates it via DATA's group key service
  (`realtimeDevice`): active device, owned by the actor, certifying direct device active, valid
  Ed25519 signature over the statement with the session's validated CSRF challenge.
- `BoundConnection`/`HandshakeGrant`/`Connection` carry `groupDeviceKeyId`. Per-delivery `canReceive`
  for groups requires membership AND an active bound device (`realtimeAuthorize(context,id,device)`),
  read from DATA on every delivery.
- On `keys-actor` revocation the change observer calls `revalidateGroupDevices`, which closes sockets
  bound to a now-inactive device. Per-delivery authorization remains the authoritative control.
- Client: `signGroupRealtimeProof` re-signs per connection attempt; `GroupRealtime` passes the proof;
  `AuthenticatedSocketIoClient` includes it; `GroupChat` supplies the group session identity.

### MVP-SR-002
Root cause: async verifier read state, but the write transaction rechecked only membership revision.
Correction: inside the `BEGIN IMMEDIATE` write, for v3 envelopes, `groupDirectory.read()` re-reads the
current state and `protocol.verifyGroupMessageSync` re-runs the complete decision (membership,
current epoch, device-set digest, wraps, sender device + signature) before any insert. Failures are
`STALE_STATE`. No async work occurs inside the transaction; DB triggers remain defense in depth.

### MVP-SR-003
Root cause: `retryPending` mirrored `send()` for success but not for permanent failure, and the UI had
no discard. Correction: permanent failures (`E2eeError`, `stale_state`, `permanent`) remove the pending
record; a state read failure and transport errors keep it; no-current-epoch removes it; corrupt
records are removed; `discardPending()` is exposed and wired to a user-visible button. Nonce
reservations are never released.

---

## 5. Source references (primary changes)

- `shared/groupRealtimeProof.ts` (new) — canonical realtime proof statement.
- `server/src/e2ee/index.ts` — exports the statement for DATA; boundary test updated (see §12).
- `server/src/realtime/authentication.ts` — optional `groupDevice` auth claim; grant carries the device.
- `server/src/realtime/contracts.ts` — `GroupDeviceClaim`, `ConnectionCredentials.groupDevice`,
  `BoundConnection.groupDeviceKeyId`, `RealtimeAuthorizer.canReceive(...,device)`,
  `groupDeviceActive?`.
- `server/src/realtime/{registry,authority,server,config}.ts` — connection grant/device, per-delivery
  device pass-through, `revalidateGroupDevices`, optional-method validation.
- `server/src/data/{types,authorizer,binder,changes}.ts` — DATA seam, device-aware `canReceive`,
  proof verification wiring, revocation effect.
- `DATA/server/e2ee/{protocol,groupRepository,groupService}.js` — protocol exposure, active-device
  lookups, `realtimeDevice` proof verification.
- `DATA/server/messaging/group.js` — device-aware `realtimeAuthorize`, `realtimeDeviceActive`, in-tx
  `verifyGroupMessageSync`.
- `client/src/groups/{groupCrypto,groupRealtime,groupSession}.ts` — proof signing, proof provider,
  pending cleanup + discard.
- `client/src/realtime/AuthenticatedSocketIoClient.ts` — optional proof in the handshake.
- `client/src/components/groups/GroupChat.tsx` — proof provider, discard affordance.
- `docker/Caddyfile`, `docker/production-entrypoint.sh` — HSTS, unprivileged Caddy.
- `client/package.json` — `test:ci`.

---

## 6. Regression test inventory

| Test | Location | Coverage |
| --- | --- | --- |
| Device-aware authority | `server/test/data/group-authority.test.ts` | fail-closed without device; revoked device denied; direct unchanged; `groupDeviceActive` |
| Handshake + revocation E2E | `server/test/integration/group-device-realtime.test.ts` | multi-device, revoke one, survivor access, proactive close, reconnect rejection, malformed claims, direct unchanged |
| DATA proof + revocation | `DATA/tests/groups-e2ee.test.js` | valid Ed25519 proof binds active device; bad signature/foreign account rejected; revocation nulls proof + delivery |
| In-tx revalidation | `DATA/tests/groups-e2ee.test.js` | a recipient device revoked during async verification → `STALE_STATE`, rollback (only control message persists) |
| Pending recovery | `client/src/groups/__tests__/groupPending.test.ts` | permanent vs transient, no-epoch, success retry, discard without nonce release, corrupt cleanup |
| Boundary surface | `server/test/e2ee/boundaries.test.ts` | index export list + allowed shared import; new shared module purity asserted |

Stale-epoch and replacement-epoch behavior is covered by the existing group-protocol/verifier
tests and the browser rotation/removal checks; the new in-tx test proves the write-path refusal.

---

## 7. Cryptographic compatibility assessment (MVP-SR-004)

- Current: `openGroupEpoch` imports one raw 32-byte group key as both AES-256-GCM `key` and
  HMAC-SHA256 `nonceKey`; protocol labels separate message classes but not key material.
- Separation requires deriving subkeys (e.g. HKDF-SHA256 with distinct `info`). That changes the AEAD
  key and the nonce key for every epoch. Historical ciphertext was produced with the raw key, and the
  epoch/envelope representation carries **no key-schedule version marker** (`version` is fixed at 3;
  the epoch has no suite/key-schedule field).
- Consequences: introducing separation without a version marker would make existing messages
  unreadable and break interoperability between clients; adding a marker is a wire/epoch change and a
  cryptographic-suite decision; historical compatibility would require dual-schedule handling.
- Per the remediation rules, this is **BLOCKED — OWNER DECISION REQUIRED**. Proposed compatible
  design (for owner/OP-10 approval, not implemented):
  1. Add a `keySchedule` discriminant to the epoch (or a new wire/suite version) defaulting to
     "raw-v1" for existing epochs and "hkdf-v2" for new epochs.
  2. New epochs derive `aeadKey = HKDF(raw, "<APPLICATION_VOLUME>")` and
     `nonceKey = HKDF(raw, "<APPLICATION_VOLUME>")`; wraps and signatures cover the discriminant.
  3. Clients select the schedule from the epoch; preserved epochs decrypt with raw-v1.
  4. Deterministic vectors + historical-compatibility tests; no silent reinterpretation.
- No cryptographic behavior was changed. Nonce-safety guarantees are unchanged.

---

## 8. Device revocation guarantees (post-remediation)

- Group delivery requires a handshake proof of possession of an **active** group device belonging to
  the authenticated account. Client-provided ids alone are not accepted.
- The bound device is re-checked against DATA on **every** delivery; revocation withholds delivery.
- A direct-device revocation removes its certified group devices from the active set; the change
  observer also **proactively closes** bound sockets (promptness), but is not the only control.
- A connection without a valid proof receives **no** group events (fail closed). Direct conversations
  are unaffected.
- Missing/invalid device state fails closed. Reconnect and grant refresh re-verify authoritative state.
- Enforcement is server-side and does not depend on client cooperation.
- A current epoch excluding revoked devices is required before further protected sends: the verifier
  and the new in-transaction recheck reject messages whose epoch/device-set no longer matches the
  active state (`STALE_STATE`/`RECIPIENT_KEYS_UNVERIFIED`), forcing a replacement epoch.
- Remaining limitation: revoked devices retain historical epochs they already held (no retroactive
  revocation) and still receive account-level key-change hints; they cannot decrypt new-epoch ciphertext
  and message deliveries are refused. Realtime room removal alone is not claimed as sufficient.

---

## 9. Transactional security-state guarantees (post-remediation)

For a v3 group message insert, inside one `BEGIN IMMEDIATE` write transaction DATA re-reads and
re-checks:
- the current membership revision and the envelope/epoch revision;
- the current epoch is the named epoch (a superseded epoch fails);
- the exact active certified device-set digest equals the epoch/envelope digest;
- epoch wraps match the active device set; the creator device is active and the epoch signature valid;
- the sender group device is active, owned by the actor, and its signature over the message is valid;
- the sender is a member.
Any failure is `STALE_STATE` with no write. The async verifier only narrows work; it is never the sole
authority. No async/network work runs inside the transaction. DB triggers (sender-device active,
proof/domain guards) remain defense in depth. Attachment association is bound to the same insert.

---

## 10. Pending-message recovery behavior (post-remediation)

- Recoverable/uncertain failures retain the exact encrypted envelope; retries re-submit the same
  bytes/id (no re-encryption, no nonce reuse).
- Confirmed permanent failures (`E2eeError`, `stale_state`, `permanent`) and no-current-epoch clear the
  pending record, so the composer is not wedged.
- Explicit discard removes an unconfirmed pending message; it does not release nonce reservations and
  does not delete cryptographic identity. Server-side ambiguous attachment batches reconcile through
  the existing TTL lifecycle.
- An already-committed message is reconciled as idempotent (`duplicate`) and marked sent, not unsent.
- Browser restart re-attempts recovery; permanent failures no longer recreate a lock.
- UI exposes "Discard pending message" while a pending record is present.

---

## 11. Documentation corrections

- `docs/od19-review-package.md` realtime section rewritten: device-bound handshake, per-delivery
  active-device check, proactive close, in-transaction revalidation, removed-member behavior, and the
  revoked-device historical-access limitation. A remediation pointer was added.
- `docs/od19-group-encryption-proposal.md` transactional claim replaced with the implemented in-tx
  revalidation description and a remediation pointer.
- The historical security review (`docs/final-mvp-security-review.md`) is preserved unchanged; these
  documents no longer describe planned behavior as implemented.

---

## 12. Automated verification results

| Suite | Command | Result |
| --- | --- | --- |
| Client type-check | `npm run type-check` | PASS (exit 0) |
| Client lint | `npm run lint` | PASS — no warnings/errors |
| Client build | `npm run build:verify` | PASS |
| Client Jest | `npm run test:ci` (`jest --maxWorkers=2`) | **132 suites, 1392/1392 pass**, 157.7 s |
| Server type-check | `npm run type-check` | PASS (exit 0) |
| Server full suite | `npm test` | **653 tests, 616 pass, 0 fail, 37 todo**, 0 cancelled |
| DATA slice | groups-e2ee/http/repository/gate/openapi | **262/262 pass** |
| DATA atomicity | `groups-atomicity.test.js` | **3/3 pass** |
| DATA concurrency property | `groups-concurrency.test.js` | **INTERRUPTED** (single randomized case ~12 min); not counted as passed |

The 37 server `todo` entries are the pre-existing A1 format-2 placeholders and are **not** counted as
passed. Client suite grew from 1384 to 1392 (8 new pending tests); server from 611 to 616 pass
(4 realtime + 1 authority test).

---

## 13. Browser verification results

- Submission MVP workflow (`node scripts/verify-submission-mvp.cjs`, isolated configuration):
  **43/43 PASS**, `runtimeErrors=0`, `plaintextLeaks=0`.
  Evidence: `client/tmp/submission-mvp-d14b4bdb/artifacts/submission-mvp-evidence.json`.
  This run exercised the new device-bound group handshake end-to-end (group rooms connected, group
  message delivery, X25519/HPKE decrypt, duplicate suppression, reconnect, rotation after leave,
  removed-member denial, restart persistence).
- Direct E2EE regression (`node scripts/verify-client-e2ee.cjs`): **40/40 PASS**, 0 errors/leaks.
  Evidence: `client/tmp/client-e2ee-59577e6f/artifacts/browser-evidence.json`.

These are isolated-stack browser runs (the existing harness), **not** production-image browser runs.

---

## 14. Production-image HTTPS verification

- Hardened image built from the working tree: `<APPLICATION_VOLUME>:remediation`
  (manifest `sha256:[snapshot digest withheld]`); image and
  container removed after testing.
- Production container smoke with the documented public-default configuration:
  - Health `/healthz` 200; `/login` 200; HSTS `max-age=15552000` present.
  - `__Host-<APPLICATION_VOLUME>`/`__Host-<APPLICATION_VOLUME>` with `Secure; HttpOnly; SameSite=Lax`.
  - Wrong `Origin` → 403; unauthenticated unauthorised paths → 401.
  - Authenticated: register 201, feature-status `{groupApi:true,groupMessaging:false,attachmentApi:false}`,
    group create 201, group message submit **503** (gate), restart → health 200 and group persisted.
  - Caddy runs as UID 1000 (unprivileged); Next/DATA already run as `node`.
- **Browser E2E against the production image over HTTPS: BLOCKED.** A trustworthy local HTTPS run
  requires either (a) installing a local CA into the host trust store (explicit owner approval
  required; not done) or (b) bypassing/scoping browser certificate validation (prohibited). The
  existing browser harness also targets a spawned dev stack, not an external image. The isolated
  browser runs (§13) are **not** presented as a substitute for production-image browser E2E; this gap
  remains open.

---

## 15. Deferred hardening

- CSP `script-src 'unsafe-inline' 'unsafe-eval'`: tightening needs nonce-based Next.js integration;
  removing it risks breaking hydration. Deferred, not waived.
- Runtime image includes devDependencies/test artifacts: safe pruning needs a validated production
  install step that preserves Next/DATA/Socket.IO runtime deps. Deferred.
- Platform-edge behavior (e.g. whether Railway adds/strips HSTS) is not assumed; HSTS is emitted by
  Caddy and verified in-container. Edge behavior remains unverified.

---

## 16. Remaining owner decisions

1. **MVP-SR-004 key separation** — approve the proposed versioned key-schedule design (or accept the
   current raw-key sharing with rationale). Not implemented.
2. Optional: authorize a trusted local CA for production-image HTTPS browser E2E, or accept the
   isolation/blocker.
3. Reconfirm the submission release policy (group management on, group messaging off) and the
   public-activation prerequisites.

---

## 17. Remaining independent OP-10 requirements

- Independent OP-10 review of the post-remediation package (corrected reviewer package is the basis).
- Written resolution/acceptance of recorded limitations (revoked-device historical access; pending
  attachment TTL reconciliation; rate-limit source collapse; key-separation decision).
- Approval of the `GROUP-MESSAGING` Gate_Record and separate activation authorization; keep
  `GROUP_MESSAGING_ENABLED=false` until then.

This batch is AI-assisted and is **not** OP-10 approval.

---

## 18. Release-gate status (unchanged)

- `GROUPS_API_ENABLED=true` under `GR-GROUP-MANAGEMENT-2026-11-23` (management only).
- `GROUP_MESSAGING_ENABLED=false` — public group messaging remains disabled and unapproved.
- `ATTACHMENTS_API_ENABLED=false` (canonical DB-6B off); main encrypted attachment path active.
- `AI_REMOTE_ENABLED=false`, `LIVEKIT_ENABLED=false`.
- Canonical DB-5/DB-6 acceptance, Task 8.54/F01, Node 26, A1 format-2 remain deferred.

---

## 19. Final changed-file inventory

Application/security source:
- `shared/groupRealtimeProof.ts` (new)
- `server/src/e2ee/index.ts`
- `server/src/realtime/{authentication,contracts,registry,authority,server,config}.ts`
- `server/src/data/{types,authorizer,binder,changes}.ts`
- `DATA/server/e2ee/{protocol,groupRepository,groupService}.js`
- `DATA/server/messaging/group.js`
- `client/src/groups/{groupCrypto,groupRealtime,groupSession}.ts`
- `client/src/realtime/AuthenticatedSocketIoClient.ts`
- `client/src/components/groups/GroupChat.tsx`

Tests:
- `server/test/data/group-authority.test.ts`, `server/test/integration/group-device-realtime.test.ts` (new),
  `server/test/integration/data-binding.test.ts`, `server/test/e2ee/boundaries.test.ts`,
  `server/test/support/fixtures.ts`
- `DATA/tests/groups-e2ee.test.js`
- `client/src/groups/__tests__/groupPending.test.ts` (new)
- `client/src/components/ai/__tests__/messengerAI.test.tsx`,
  `client/src/security/e2ee/__tests__/backend.test.ts`
- `client/package.json` (`test:ci`)

Deployment/docs:
- `docker/Caddyfile`, `docker/production-entrypoint.sh`
- `docs/od19-review-package.md`, `docs/od19-group-encryption-proposal.md`
- `docs/security-remediation-checkpoint.md` (new), `docs/final-mvp-security-remediation.md` (this file)

No database migration was modified. Nonce reservations are never released on discard.

---

## 20. Release recommendation

**Submission MVP with group messaging disabled: GO**, under the existing release-policy restrictions
(single replica, persistent `/data`, backend/`/data` not exposed, messaging/canonical attachments/AI/
LiveKit off). P0 findings are fixed and verified; no new security blocker was introduced.

**Public MVP with group messaging enabled: NO-GO** until independent OP-10 review, written resolution
of the remaining limitations (including the MVP-SR-004 owner decision and the production-image HTTPS
browser gap), and an approved `GROUP-MESSAGING` Gate_Record with separate authorization.

**Canonical DB-5/DB-6 acceptance: deferred**; not addressed here.

No commit, push, merge, deployment, or public group-messaging activation was performed.
