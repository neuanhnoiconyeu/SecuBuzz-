# Phase K7 - Password Recovery Security Acceptance

Status: **PASS FOR CAPTURE/MOCK TECHNICAL ACCEPTANCE; REAL EMAIL DELIVERY DISABLED**

Date: 2026-11-28
Evidence:
`tmp/k7/evidence/password-reset-session-e2ee.json`,
`tmp/k7/evidence/capture-browser-acceptance.json`,
`tmp/k7/evidence/resend-config-check.json`

## 1. Token and account security

| Control | Result |
| --- | --- |
| Generic forgot response for existing and nonexistent accounts | PASS |
| 256-bit-style 43-char base64url reset token; SHA-256 digest-only persistence | PASS (source + DATA tests) |
| Default TTL 900 seconds; configured bound respected | PASS |
| Atomic single-use consumption; concurrent reset exactly one winner | PASS |
| Invalid, expired and reused token rejection | PASS |
| Per-email/source rate limiting | PASS |
| CSRF required for forgot/reset | PASS (client API tests + DATA auth suite) |
| Origin enforcement | PASS (shared auth middleware suite) |
| Trusted reset-link origin must equal an allowed application origin | PASS (`mismatchedOriginRejected`) |
| Host-header independence | PASS (reset URL built from configured origin, not request Host) |
| Generic delivery-failure handling | PASS (mock provider failure stays generic) |
| Minimum 8-character password and max UTF-8-bytes validation | PASS |
| Old password rejected, new password accepted | PASS |
| All existing sessions revoked after password change | PASS |
| Realtime session termination | PASS (`session_revoked` disconnect observed) |
| Active direct call terminated after reset revocation | PASS (18/18 session/E2EE/call suite) |
| Reset token survives server restart until expiry | PASS (DATA restart test) |

## 2. Session/E2EE active-call evidence

The focused isolated browser suite (18/18) established:

- synthetic account with enrolled E2EE device and an encrypted direct message;
- active two-party voice call through real LiveKit;
- capture-provider reset while the call was connected;
- old password rejected, old session `/api/auth/me` 401;
- call media terminated for both participants after session revocation;
- the existing device signed in with the new password with the same device identity;
- the pre-reset encrypted message remained decryptable on that device;
- a fresh browser had no enrolled device and could not claim encrypted-history recovery.

## 3. E2EE preservation

Password reset updates only `AccountCredentials.password_hash`; the schema trigger bumps
`auth_version` and revokes sessions. It does not delete `DeviceKeys`, regenerate browser identities,
clear IndexedDB, rotate conversation keys or rewrite messages. The browser suite confirms same-device
identity and history preservation plus fresh-browser limitations.

## 4. Residual limitations

- No real email delivery, Resend API request, external credential or production HTTPS smoke.
- Physical/e2e acceptance remains capture-provider/mock only.
- Outstanding reset tokens after disabling the provider remain valid until expiry or use; see the
  Resend rollback note.
- Reset-token links are bearer capabilities; short TTL and single use are the bounded controls.
