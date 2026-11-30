# Phase K8.3 - Password Recovery and Resend Feature Completion

Status: **CAPTURE/MOCK FEATURE COMPLETE; REAL EMAIL DELIVERY DISABLED**

Date: 2026-11-28
Evidence: K7 capture 9/9, reset session/E2EE/call 18/18, recovery UI 14/14, Resend mock checks.

## 1. Verified feature

- Forgot-password page and login navigation.
- Email validation and generic confirmation for existing/missing accounts.
- Reset-password page, password rules, confirmation, visibility controls and invalid/expired state.
- 900 s default TTL; digest-only storage; atomic single use; concurrent reset protection.
- Old password rejected; new password accepted; all sessions revoked; realtime terminated; active
  direct call terminated.
- Existing E2EE device identity and encrypted history preserved; fresh browser requires enrollment.
- Rate limiting, CSRF/Origin, trusted reset origin and Host-header-independent link construction.
- Dark/light and mobile recovery UI.

## 2. Resend readiness

- Fixed endpoint `https://api.resend.com/emails`, server-only key, 8 s timeout, fixed warning on
  failure, no provider body logging, generic public result.
- Incomplete configuration remains disabled.
- Mock success/failure works; placeholder example `docker/resend.env.example`.
- No real email or Resend request was made.

## 3. Real-email checklist

1. Verify sender/domain in Resend and record the exact sender.
2. Store `RESEND_API_KEY` only in the server secret store.
3. Set exact HTTPS `PASSWORD_RESET_APP_ORIGIN` and include it in allowed origins.
4. Keep `PASSWORD_RESET_TTL_SECONDS=900`.
5. Recreate backend; verify UI still shows generic confirmation.
6. Conduct one owner-authorized smoke to an owner-controlled synthetic mailbox.
7. Verify link origin, one-time use, expiry, session/call revocation, E2EE preservation and no
   token/recipient logging.
8. Revoke/rotate the key on rollback.

## 4. Remaining blockers

- Verified sender/domain, real key, production HTTPS origin and one authorized real-email smoke.
- Outstanding tokens remain valid until expiry/use after provider disablement; this is documented and
  not silently changed.
