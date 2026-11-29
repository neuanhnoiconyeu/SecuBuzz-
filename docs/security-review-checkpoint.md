# SecuBuzz final MVP security review — progress checkpoint

Status values: NOT STARTED / IN PROGRESS / VERIFIED / FINDINGS IDENTIFIED / BLOCKED.

Workspace: `<LOCAL_PATH>`
Branch: `feat/submission-mvp`
HEAD: `0071b58`
Review type: review-only. No implementation, migration, policy or gate changes; no commit/push/deploy.

## Recovery note

At recovery time no GLM-authored `final-mvp-security-review.md` or `security-review-checkpoint.md`
existed. Recoverable predecessor state: `docs/submission-mvp-checkpoint.md`,
`docs/od19-review-package.md`, and evidence JSONs
`client/tmp/submission-mvp-b2a80c02` (43/43) and `client/tmp/client-e2ee-2f323443` (40/40).
No prior stable finding IDs existed to preserve. All results below were re-executed or directly
verified in this review; fresh browser evidence is under `client/tmp/submission-mvp-0185875e`
and `client/tmp/client-e2ee-ba7382b0`.

## Section status

| Sec | Area | Status | Key evidence |
| --- | --- | --- | --- |
| A | OD-19 cryptography | FINDINGS IDENTIFIED | groupProtocol/Verifier/Envelope/Evaluation/Registration/Epochs; client groupCrypto |
| B | Nonce safety | VERIFIED | storage.ts reserveNonce; groupCrypto nonce; groupSession retry |
| C | Epoch and membership consistency | FINDINGS IDENTIFIED | group.js two-tx; groupService publish; 0007+0014 triggers |
| D | Realtime authorization | FINDINGS IDENTIFIED | authentication/registry/authority; changes.ts; authorizer.ts |
| E | Wire version and storage isolation | VERIFIED | group.js project/legacy; 0014 proof triggers |
| F | Attachments and File Center | VERIFIED | app.js mounts; messaging/attachments.js; file lifecycle |
| G | Production auth and configuration | VERIFIED | Dockerfile, entrypoint, Caddyfile, env example, next.config, authProxy; live container |
| H | Database migration 0014 | VERIFIED | 0014 + 0007; container migration/restart |
| I | Test evidence and skipped tests | VERIFIED | server 648/611/0/37todo; client 1384/1384; DATA 260+221; browser 43+40 |
| J | Production-image browser verification | BLOCKED (documented) | build + API smoke done; full browser E2E needs HTTPS origin (production fail-fast) |
| K | Release gate assessment | VERIFIED | GR-GROUP-MANAGEMENT-2026-11-23 scope; GROUP-MESSAGING unapproved |

## Findings register (stable IDs)

| ID | Severity | Summary | Submission | Public group activation |
| --- | --- | --- | --- | --- |
| MVP-SR-001 | HIGH | Realtime authorization is not device-aware; revoked device of active member keeps group ciphertext delivery until client-triggered rotation | No | Yes (blocks) |
| MVP-SR-002 | MEDIUM | Group message write transaction rechecks membership revision only; `verifyGroupMessageSync` unused; device-set/epoch change in async-verify window not rechecked (sender-device-active enforced by DB trigger) | No | Yes (blocks or written acceptance) |
| MVP-SR-003 | MEDIUM | `retryPending` leaves permanently-failed pending record; no discard UI; composer wedged per group | No | Yes (blocks) |
| MVP-SR-004 | LOW | AES-GCM key and HMAC nonce key imported from same raw epoch key (no HKDF separation) | No | No (recommend) |
| MVP-SR-005 | DOC | `od19-review-package.md:185` "revoked devices lose the room" is false | No | Yes (fix before OP-10) |
| MVP-SR-006 | DOC | `od19-group-encryption-proposal.md:42-43` overstates transactional device/epoch revalidation | No | Yes (fix before OP-10) |
| MVP-SR-007 | LOW | Client Jest timer flakes at default parallelism (AI-messenger/backend suites) | No | No |
| MVP-SR-008 | LOW | Hardening: CSP unsafe-inline/unsafe-eval, no HSTS, Caddy root, dev deps in runtime image | No | No |

## Executed verification (commands and outcomes)

- `npm --prefix server test` → 648 tests, 611 pass, 0 fail, 0 skipped, 37 todo.
- `npm --prefix client test -- --maxWorkers=2` → 131 suites, 1384/1384 pass (119 s). Default-worker runs had 4–7 five-second timer timeouts in `messengerAI.test.tsx` / `backend.test.ts`; both suites pass in isolation.
- `NODE_ENV=test node --test --test-concurrency=1 tests/groups-e2ee.test.js tests/groups-http.test.js tests/groups-repository.test.js tests/groups-gate.test.js tests/groups-openapi.test.js` (DATA) → 260/260.
- `NODE_ENV=test node --test --test-concurrency=1` 9-file resume slice (DATA) → 221/221.
- `node scripts/verify-submission-mvp.cjs` → 43/43, runtimeErrors 0, plaintextLeaks 0.
- `node scripts/verify-client-e2ee.cjs` → 40/40, runtimeErrors 0, plaintextLeaks 0.
- `docker build -t <APPLICATION_VOLUME>:audit .` → success (config digest `sha256:a75072bc…`).
- Container public-default smoke → healthz/login/CSRF/`__Host-` cookies/wrong-origin 403/feature-status `{groupApi:true,groupMessaging:false,attachmentApi:false}`/group create 201/group message 503 FEATURE_UNAVAILABLE/restart persistence. Container and audit image removed after test.

## Remaining questions

1. Should device revocation force server-side epoch rotation and grant refresh (owner/OP-10 decision)?
2. Are realtime grants intended to be device-scoped? Implementation is user-scoped.
3. Is `verifyGroupMessageSync` intended to be wired into the DATA write transaction?
4. Confirm A1 `E01` known-failing placeholder remains out of scope for this release.
5. Restore `client/tsconfig.tsbuildinfo` before commit if a generated-file-free diff is required.

## Next action

Complete `docs/final-mvp-security-review.md` and return the consolidated report. No remediation in this batch.
