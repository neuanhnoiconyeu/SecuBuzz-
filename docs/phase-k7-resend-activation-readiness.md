# Phase K7 - Password Recovery and Resend Activation Readiness

Status: **CAPTURE ACCEPTANCE COMPLETE; RESEND ADAPTER/CONFIG MOCK READY; REAL EMAIL DELIVERY DISABLED**

## 1. Implementation and fix found in audit

- Client pages: `/forgot-password`, `/reset-password`; API `passwordResetApi`.
- Server: generic forgot/reset endpoints, digest-only tokens, expiry, single use, session revocation,
  generic delivery-failure handling, CSRF/Origin and trusted reset URL origin.
- Migration `0019-password-reset.sql` stores reset ID/digest/expiry/consumption only.
- Capture mailer: `createCapturePasswordResetMailer`; Resend adapter: `createPasswordResetMailer`.
- **Integration fix:** `client/authProxy.cjs` previously proxied only five auth operations, so browser
  forgot/reset calls returned 404 through Next. Added `forgot-password` and `reset-password`; updated
  `authProxy.test.ts` to seven operations.
- No real email was sent and no credential was configured.

## 2. Verification evidence

| Check | Result |
| --- | --- |
| Browser capture-provider recovery | **9/9 PASS** |
| Client password reset pages/API/fields | **9/9 PASS** |
| DATA password reset/recovery tests | 4/4 PASS in the combined 8/8 suite |
| Full client suite | 1,610/1,610 tests pass after the proxy change |
| Full server | 625 pass / 37 TODO / 0 fail |

Browser capture flow verified: synthetic registration, enrolled device, generic forgot response,
capture reset URL, new-password reset, old password rejected, existing device survives reset and
signs in with the new password, new browser has no enrolled device and cannot imply encrypted
history recovery, and no runtime exceptions.

Token expiry/single-use/concurrency, invalid/reused token, rate limiting, generic delivery failure,
CSRF/Origin, trusted reset origin and restart persistence are covered by DATA tests. Password reset
does not regenerate/delete browser E2EE keys and does not recover encrypted message history on a new
device.

## 3. Required Resend configuration

```text
PASSWORD_RESET_EMAIL_PROVIDER=resend
RESEND_API_KEY=<server-only>
PASSWORD_RESET_EMAIL_FROM=<verified sender/domain>
PASSWORD_RESET_APP_ORIGIN=<exact HTTPS application origin>
PASSWORD_RESET_TTL_SECONDS=900
```

The adapter endpoint is fixed to `https://api.resend.com/emails`; credentials never reach the
browser. `configured` requires a plausible key and sender. Delivery failure is swallowed after a
fixed warning and the public response remains generic.

## 4. Resend setup

1. Verify the sending domain/sender in Resend; record the exact sender.
2. Store `RESEND_API_KEY` only in the server/platform secret store.
3. Set `PASSWORD_RESET_EMAIL_FROM` and exact `PASSWORD_RESET_APP_ORIGIN` (production HTTPS).
4. Keep token TTL bounded (default 900 s); preserve generic responses and rate limits.
5. Run capture-provider tests first; no network is required for them.
6. Obtain separate owner authorization for one real-email smoke to an owner-controlled mailbox.
7. Verify existing/missing account generic responses, expiry, reuse, concurrent reset, session
   revocation, delivery failure and current-device preservation.
8. Record only non-sensitive delivery status; never log reset tokens or recipient addresses.

## 5. Minimum authorized real-email smoke (not executed)

- Use a disposable synthetic account with an owner-controlled mailbox.
- Request one reset; verify one email arrives from the verified sender.
- Confirm the link origin is the allowed HTTPS origin, expiry duration is correct, and the token works
  once.
- Verify old password/sessions fail, new password succeeds and an existing browser device is not
  deleted.
- Test delivery failure with an invalid/mock configuration without sending a second real email.
- Do not paste API keys into chat or commit them.

## 6. Activation and rollback

Activation: owner approves sender/domain, key, exact origins, real-email recipient and smoke;
configure environment; restart/recreate; run capture then one authorized real smoke; monitor generic
responses and provider failures.

Rollback: remove/disable `PASSWORD_RESET_EMAIL_PROVIDER`/Resend key; restart/recreate. Existing reset
tokens expire naturally; no account or E2EE key is deleted. Restore generic disabled behavior.

## 7. Remaining blockers

- Resend domain/sender verification, API key and exact origin.
- Owner authorization for one real-email smoke.
- No production HTTPS browser acceptance is claimed.

## 8. K7 finalization (2026-11-28)

- Resend adapter config contract re-verified with mock/intercepted responses only: fixed endpoint,
  8 s timeout, no provider-body logging, incomplete config disabled, mock success/failure safe.
- Placeholder-only deployment example: `docker/resend.env.example`.
- Capture provider remains test-only and was removed from disposable evidence after the flow.
- Outstanding reset tokens after provider disablement remain valid until expiry/single use; this is
  the documented actual behavior.
- Real Resend credentials, verified sender/domain, exact HTTPS origin and one authorized real-email
  smoke remain PENDING.
- Details: `docs/phase-k7-resend-configuration-report.md`,
  `docs/phase-k7-live-email-activation-proposal.md`.

## 9. K8.3 feature-completion confirmation (2026-11-28)

- Recovery pages, generic responses, validation, expiry/single-use, old-password rejection, session
  revocation, active-call termination, E2EE identity/history preservation, fresh-browser enrollment,
  dark/light and mobile UI remain accepted from the K7 capture run.
- Resend adapter mock success/failure, incomplete-config disabled behavior and placeholder example
  remain validated.
- No real email, Resend request or credential was used.
