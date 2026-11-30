# SecuBuzz — security remediation checkpoint

Baseline: branch `feat/submission-mvp`, HEAD `0071b58`, plus the pre-existing uncommitted OD-19/MVP
working tree. Review-only batch is complete (`docs/final-mvp-security-review.md`); this batch
remediates confirmed findings. No commit/push/merge/deploy; no public gate changes.

Status values: NOT STARTED / IN PROGRESS / FIXED / VERIFIED / PARTIAL / DEFERRED /
BLOCKED — OWNER DECISION REQUIRED.

## Findings

| ID | Sev | Summary | Status | Changed files | Tests | Verified |
| --- | --- | --- | --- | --- | --- | --- |
| MVP-SR-001 | HIGH | Realtime authorization not device-aware (revoked device keeps group delivery) | VERIFIED | shared/groupRealtimeProof.ts; server/src/e2ee/index.ts; DATA/server/e2ee/{protocol,groupRepository,groupService}.js; DATA/server/messaging/group.js; server/src/data/{types,authorizer,binder,changes}.ts; server/src/realtime/{contracts,authentication,registry,authority,server,config}.ts; client groupCrypto/groupRealtime/GroupChat/AuthenticatedSocketIoClient; tests | server group-authority 3/3, data-binding 22/22, group-device-realtime 4/4, DATA groups-e2ee 8/8, browser 43/43 | Verified |
| MVP-SR-002 | MEDIUM | Group write rechecks membership revision only; no in-tx device/epoch recheck | VERIFIED | DATA/server/messaging/group.js (in-tx `verifyGroupMessageSync` via group directory); DATA/tests/groups-e2ee.test.js | groups-e2ee 8/8 (incl. revocation during async verification), atomicity 3/3, slice 262/262 | Verified |
| MVP-SR-003 | MEDIUM | `retryPending` wedges permanently-failed pending message | VERIFIED | client/src/groups/groupSession.ts (permanent cleanup + discardPending); GroupChat.tsx (discard affordance); client groupPending test | groupPending 8/8; client Jest 1392/1392 | Verified |
| MVP-SR-004 | LOW | AEAD key and nonce-HMAC key share one raw epoch key | BLOCKED — OWNER DECISION REQUIRED | none (assessment only) | n/a | Compatibility analysis in remediation report |
| MVP-SR-005 | DOC | `od19-review-package.md:185` revoked-device-room claim false | FIXED | docs/od19-review-package.md | doc review | Corrected |
| MVP-SR-006 | DOC | `od19-group-encryption-proposal.md:42-43` transactional claim overstated | FIXED | docs/od19-group-encryption-proposal.md | doc review | Corrected |
| MVP-SR-007 | LOW | Client Jest timer flake at default worker count | VERIFIED | client/package.json (`test:ci`), messengerAI + backend explicit budgets | client Jest 1392/1392 via test:ci | Verified |
| MVP-SR-008 | LOW | Production hardening (CSP/HSTS/Caddy root/image) | PARTIAL | docker/Caddyfile (HSTS), production-entrypoint.sh (unprivileged Caddy); CSP/pruning deferred | container smoke (HSTS present, Caddy UID 1000) | Verified for implemented items |

## Design decisions recorded

- **MVP-SR-001 device binding.** Realtime handshake extends the existing `ConnectionBinder` seam:
  an optional group-device possession proof (Ed25519 signature over a canonical statement binding
  the group device id and the session CSRF challenge) is verified by DATA's group key service. The
  socket is bound to `groupDeviceKeyId`; group delivery requires that bound device to be active at
  delivery time (server-authoritative DB check), and revocation proactively disconnects bound
  sockets. Direct-message authorization is unchanged. Missing/invalid device state fails closed for
  groups only.

## Progress log

- 2026-11-26: Baseline recovered. Findings re-verified against source.
  MVP-SR-001 confirmed: `server/src/realtime/authentication.ts:150-154`,
  `server/src/data/authorizer.ts:121-138`, `server/src/data/changes.ts:201-204,262-266`.
- 2026-11-26: MVP-SR-001/002/003 implemented and regression-tested. Docs 005/006 corrected.
  Client `test:ci` and per-suite budgets for 007. HSTS + unprivileged Caddy for 008.
- 2026-11-26 verification matrix:
  - Client type-check PASS; lint PASS; build:verify PASS; Jest 132 suites / 1392 tests PASS (`npm run test:ci`, 157.7 s).
  - Server type-check PASS; full suite 653 tests, 616 pass, 0 fail, 37 todo.
  - DATA slice 262/262 (groups-e2ee/http/repository/gate/openapi); atomicity 3/3; concurrency property suite interrupted (long-running, not counted).
  - Browser: submission MVP 43/43, direct E2EE 40/40, 0 runtime errors, 0 plaintext leaks.
  - Docker: hardened image built; container smoke PASS (healthz, HSTS, `__Host-` Secure cookies, origin 403, feature-status `{groupApi:true,groupMessaging:false,attachmentApi:false}`, group create 201, message 503, Caddy UID 1000, restart persistence).
- 2026-11-26: Production-image HTTPS browser E2E recorded BLOCKED (needs host trust-store CA or certificate-validation override; both outside the no-approval boundary). Production container HTTPS-equivalent API smoke performed instead; isolated browser E2E is not substituted.
