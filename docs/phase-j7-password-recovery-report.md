# Phase J7 — Password Recovery Email Report

Status: **IMPLEMENTED; CAPTURE-PROVIDER VERIFIED LOCALLY; REAL EMAIL BLOCKED — EXTERNAL SERVICE / OWNER**

## Implementation

- Client: `/forgot-password`, `/reset-password`, reset API and password fields.
- Server: generic forgot-password response, Reset_Token generation, digest-only storage, 15-minute
  default TTL, single-use/concurrent consumption, password policy, session revocation, CSRF/Origin.
- Migration `0019-password-reset.sql` stores only reset IDs, token SHA-256 digests, issue/expiry and
  consumption/invalidation timestamps.
- Mailer: `DATA/server/auth/email.js` supports a capture adapter for local tests and a Resend HTTP
  adapter; delivery failure is generic and never leaks account existence/token.
- Password reset does not recover E2EE history or browser keys on an unenrolled device; it does not
  regenerate/delete encryption keys.

## Verification

- DATA `auth-password-reset.test.js` covers generic response, token extraction, minimum password,
  single use, concurrent reset, invalid/expired token, rate limit, delivery failure and restart.
- Client password-reset page/API/PasswordField tests pass in the full client suite.
- Server auth suites pass; no real email was sent.
- Capture provider is the only delivery used in local verification.

## Blockers

- Resend requires a verified sender/domain, server-only API key, `PASSWORD_RESET_EMAIL_FROM`,
  exact `PASSWORD_RESET_APP_ORIGIN`, HTTPS and an authorized real-email smoke.
- Do not configure external paid services or send real recovery email without separate owner
  authorization.
- No claim is made that password reset recovers encrypted message history.

See `docs/phase-j7-resend-setup.md`.
