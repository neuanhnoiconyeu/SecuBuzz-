# Phase G â€” Password Policy & Forgot Password Completion Report

Owner-authorized password-only policy trade-off: minimum length reduced to **8 characters**. Password
recovery is implemented, verified and disabled from any real email delivery (no credentials used).
No commit/push/merge/deploy and no public gate change was performed.

## 1. Password policy changes

- One backend rule: `DATA/server/auth/validation.js` â€” `MIN_PASSWORD_LENGTH = 8` (code points), max
  1024 UTF-8 bytes, no composition rules, no trimming/normalization/truncation, malformed surrogates
  rejected. Exported `passwordInvalid`/`MIN_PASSWORD_LENGTH` reused by reset.
- Client mirror: `client/src/auth/authModel.ts` â€” `AUTH_PASSWORD_MIN_CODE_POINTS = 8`; hint/message
  updated in `AuthForm.tsx`. Registration and reset both use the same rule.
- 8 characters accepted, 7 rejected; existing longer passwords and logins unaffected; Argon2id
  parameters unchanged. Documented as an explicit owner-approved trade-off (not the password-only
  recommendation).
- No change to rate limits, compromised/credential protections, hashing or session semantics.

## 2. Forgot Password implementation

- Login page link "Forgot password?" â†’ `client/src/app/forgot-password/page.tsx`.
- Email input, loading state, accessible errors, generic confirmation:
  "If an account exists for this email address, you will receive a password reset link."
- Back to sign in. No account-existence or delivery-status disclosure.
- Client API `client/src/auth/passwordResetApi.ts` performs a pre-auth CSRF bootstrap and posts to
  `/api/auth/forgot-password` same-origin; the response body is never inspected for account data.

## 3. Reset Password implementation

- `client/src/app/reset-password/page.tsx`: new + confirm password (show/hide via `PasswordField`),
  8-character and byte-bound validation, mismatch validation, loading, invalid/expired-link state and
  success confirmation with a sign-in link. Token is read from the URL and never persisted.
- Backend `POST /api/auth/reset-password` validates the token and password, hashes with the existing
  Argon2id service, and atomically consumes the token and updates the credential.

## 4. Database migration changes

- New forward-only `0019-password-reset.sql` (0001â€“0015 frozen). `PasswordResetTokens` stores only the
  SHA-256 digest of the 256-bit token, owner, issued/expiry timestamps and consumption/invalidation
  state, with an FK to `Users` and bounded active/expiry indexes.
- A new request invalidates older active tokens; expired/old rows are pruned on issue. No raw token or
  password is stored. Existing accounts are untouched.
- Fresh init, upgrade from 0015, restart persistence, atomic consumption and rollback verified.

## 5. Email delivery configuration

- `DATA/server/auth/email.js`: one production adapter (Resend HTTP API) plus a capture adapter for
  tests; disabled by default. Credentials remain server-side. Template includes the reset link, expiry
  and an ignore instruction; links are built only from `PASSWORD_RESET_APP_ORIGIN` (never the Host
  header) and are HTTPS in production.
- Delivery is fire-and-forget: a provider failure never changes the generic public response or timing,
  and raw tokens are never logged or returned. No real email was sent.

## 6. Session revocation behavior

- Updating `AccountCredentials.password_hash` fires the existing schema trigger
  `credentials_security_update`, which bumps `auth_version` and **revokes every session** for the
  account. All API/session checks then report revoked; the realtime/calling infrastructure enforces the
  revocation through its existing session revalidation and call/room teardown. The user must sign in
  again with the new password.
- The reset route also clears the session/pre-auth cookies.

## 7. E2EE compatibility assessment

- Account passwords are **not** used to protect E2EE private keys, device identities, direct/group key
  storage, IndexedDB keys or backup encryption. Keys are device-held and non-extractable; the server has
  no plaintext or escrow.
- A reset does not regenerate/delete keys, reset epochs or move private keys to the server. Historical
  encrypted content remains readable on already-enrolled devices exactly as before.
- Email recovery alone cannot recover E2EE history on a new/unenrolled device; this is documented and is
  correct behavior. No cryptographic policy change was required.

## 8. Security controls

- 256-bit tokens (`randomBytes(32)`), digest-only persistence, single-use atomic consumption
  (`BEGIN IMMEDIATE` transaction), configurable 15-minute default expiry, invalidate-others-on-reset.
- Generic responses for existing/nonexistent accounts; delivery is asynchronous to avoid provider timing
  disclosure; no token in responses or logs.
- Pre-auth CSRF proof and exact Origin enforcement (existing middleware), per-source and hashed
  per-email rate limits (5 / 15 min per email; 10 / 15 min per source), bounded request bodies.
- No security questions or insecure fallbacks; Argon2id parameters unchanged; no password truncation.
- Reset does not grant E2EE access; passwords are never emailed.

## 9. Exact test results

| Suite | Command | Result |
| --- | --- | --- |
| Client type-check | `npx tsc --noEmit` | PASS |
| Client lint | `npm run lint` | PASS (0 warnings/errors) |
| Client build | `npm run build:verify` | PASS |
| Client Jest | `npm run test:ci` | **134 suites, 1399/1399 pass** |
| DATA auth + reset + AI + migrations + repo | combined | **194/194 pass** |
| DATA migration/repository guard | included above | 136/136 (schema snapshot includes `PasswordResetTokens`, ledger ends 0016) |
| Server type-check | `npm run type-check` | PASS (exit 0) |

Regression covers: 7 rejected / 8 accepted; longer accepted; old login works; reset same policy;
generic forgot responses; valid/invalid/expired/consumed tokens; concurrent consumption; rate limits;
delivery failure; old password invalid; new password valid; sessions revoked; restart persistence;
forgot/reset page flows via component tests.

## 10. Changed-file inventory

- Backend: `DATA/server/auth/validation.js`, `service.js`, `config.js`, `email.js` (new),
  `DATA/server/database/authRepository.js`, `DATA/server/routes/auth.js`, `DATA/server/app.js`,
  `DATA/server/database/migrations/0019-password-reset.sql` (new).
- Tests/support: `DATA/tests/auth-password-reset.test.js` (new), `authModel.test.ts`, migration/snapshot
  updates (`support/groups.js`, `groups-repository.test.js`, `e2ee-migrations`,
  `attachments-0013-reconciliation`, `groups-migrations`, `auth-migrations`), heavy-suite budgets.
- Client: `authModel.ts`, `AuthForm.tsx`, `styles/auth.css`, `auth/passwordResetApi.ts` (new),
  `app/forgot-password/page.tsx` (new), `app/reset-password/page.tsx` (new),
  `auth/__tests__/passwordResetApi.test.ts` (new), `app/__tests__/passwordResetPages.test.tsx` (new).
- Docs: `DATA/docs/auth-api.md`, `DATA/docs/schema.md`, `DATA/docs/migrations.md`,
  `docker/submission.env.example`, `docs/cloud-deployment.md`, `docs/phase-g-auth-checkpoint.md`, this report.

## 11. Remaining production configuration

- `PASSWORD_RESET_EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `PASSWORD_RESET_EMAIL_FROM`,
  `PASSWORD_RESET_APP_ORIGIN` (must be an allowed origin), optional `PASSWORD_RESET_TTL_SECONDS`
  (default 900). Sender domain must be verified with the provider. Secrets are server-only.
- No Docker/Railway resource was created or deployed.

## 12. Owner decisions and external blockers

- **External blocker**: real email delivery needs provider credentials and a verified sender/domain,
  plus owner authorization. Until then delivery is disabled and automated tests use a capture mailer.
- The 8-character minimum is implemented under the owner's explicit authorization; it differs from the
  usual password-only recommendation.
- No MFA/OAuth/email-verification or unrelated features were added.

## 13. Phase H readiness

Authentication routes, pages, policy and tests are self-contained and match the existing design
(`AuthShell`, `PasswordField`, auth CSS). A later Phase H global redesign can restyle them without
touching the recovery contract. Phase H was not started.

