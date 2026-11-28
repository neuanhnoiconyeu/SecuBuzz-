# Phase K7 - Live Email Activation Proposal

Status: **PROPOSAL ONLY - REAL RESEND EMAIL DELIVERY NOT AUTHORIZED**

Date: 2026-11-28
Current state: capture-provider technical acceptance complete; Resend adapter ready with placeholders;
real delivery disabled.

## 1. Activation prerequisites

1. Owner approves the Resend account, plan and billing responsibility.
2. Sending domain/sender is verified in Resend.
3. `RESEND_API_KEY` is stored only in the server/platform secret store.
4. `PASSWORD_RESET_EMAIL_FROM` is the verified sender.
5. `PASSWORD_RESET_APP_ORIGIN` is the exact HTTPS application origin and is present in
   `AUTH_ALLOWED_ORIGINS`.
6. Production HTTPS/certificate and CSP/origin review completed.
7. Owner names one owner-controlled mailbox for the single authorized real-email smoke.
8. Rollback owner/window and monitoring are recorded.

## 2. Activation steps (future, not executed)

Add server-only values from the secret store:

```text
PASSWORD_RESET_EMAIL_PROVIDER=resend
RESEND_API_KEY=<server-only secret store value>
PASSWORD_RESET_EMAIL_FROM=<verified sender>
PASSWORD_RESET_APP_ORIGIN=<exact HTTPS origin>
PASSWORD_RESET_TTL_SECONDS=900
```

Recreate only the backend service. Do not expose the key to frontend/public variables. Confirm the
public client build and logs contain no key or reset token.

## 3. Authorized real-email smoke

Use one disposable synthetic account and the owner mailbox:

1. Request one reset.
2. Confirm exactly one email from the verified sender.
3. Verify the link origin is the exact allowed HTTPS origin and the expiry is 900 seconds.
4. Reset once; confirm reuse fails.
5. Confirm old password/sessions fail, new password works, existing device identity survives and a
   fresh browser still requires enrollment.
6. Do not send a second real email; test provider failure with mock/intercept.

## 4. Rollback and token policy

- Remove/disable `PASSWORD_RESET_EMAIL_PROVIDER` and the Resend key; recreate backend.
- Existing reset tokens remain valid until their expiry or single use; this is the current actual
  behavior and was not silently changed.
- Accounts, sessions, messages, attachments, groups and E2EE device keys are preserved.
- Revoke/rotate the Resend key if exposure is suspected.

## 5. Non-actions preserved

No real Resend request, credential, cloud resource, billing change, public exposure or production
deployment occurred in this batch.
