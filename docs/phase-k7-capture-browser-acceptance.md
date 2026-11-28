# Phase K7 - Capture-Provider Browser Acceptance

Status: **PASS - FULL BROWSER RECOVERY VIA LOCAL CAPTURE MAILER; NO REAL EMAIL**

Date: 2026-11-28
Evidence: `tmp/k7/evidence/capture-browser-acceptance.json` (9/9, sanitized)
Session/E2EE evidence: `tmp/k7/evidence/password-reset-session-e2ee.json` (18/18)
UI evidence: `tmp/k7/evidence/recovery-ui-03dc0fd6/evidence.json` (14/14)

## 1. Flow verified

1. Synthetic account registration.
2. Secure browser device enrollment.
3. Encrypted direct message delivered to a second synthetic account.
4. Forgot-password request through the browser and Next proxy.
5. Reset link captured only by the isolated capture provider.
6. Password reset with a new password.
7. Old password rejected.
8. Old session revoked; realtime `session_revoked` disconnect observed.
9. Active direct call terminated after reset.
10. Existing browser signed in with the new password, same device identity and decryptable history.
11. Fresh browser required enrollment and did not imply encrypted-history recovery.

Additional browser suite (18/18) covered the same-device E2EE history and active-call revocation.
Recovery UI suite (14/14) covered keyboard focus, labels, validation, missing/expired state, light/
dark themes, desktop/mobile overflow and password visibility controls.

## 2. Capture-provider isolation

- The capture mailer was injected only into an isolated DATA backend process.
- The reset URL was written to a disposable test-scoped file and removed after the run.
- The evidence copy was sanitized: CSRF/session bodies and reset tokens were removed.
- The disposable reset SQLite database and token file were deleted.
- No capture mailbox, reset-token inspection endpoint or provider bypass exists in the
  authoritative application.
- No real email was sent and no Resend endpoint was called.

## 3. Screenshots

Recovery UI screenshots were captured under `tmp/k7/evidence/recovery-ui-03dc0fd6/`:
forgot light/dark/mobile and reset dark/mobile. They contain no account or message content.

## 4. Limitations

- Capture provider is a test adapter, not a delivery proof.
- Real Resend delivery and one authorized real-email smoke remain PENDING.
- The authoritative runtime does not expose a capture provider.
