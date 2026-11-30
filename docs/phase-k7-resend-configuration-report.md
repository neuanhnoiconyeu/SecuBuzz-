# Phase K7 - Resend Configuration Report

Status: **CONFIGURATION READY WITH PLACEHOLDERS; REAL RESEND REQUESTS DISABLED**

Date: 2026-11-28
Evidence: `tmp/k7/evidence/resend-config-check.json`
Example: `docker/resend.env.example` (placeholders only)

## 1. Verified contract

| Check | Result |
| --- | --- |
| Provider selected only by `PASSWORD_RESET_EMAIL_PROVIDER=resend` | PASS |
| Server-only `RESEND_API_KEY`; never in client flags or artifacts | PASS |
| Fixed endpoint `https://api.resend.com/emails` | PASS |
| Sender `PASSWORD_RESET_EMAIL_FROM` required | PASS |
| Exact trusted `PASSWORD_RESET_APP_ORIGIN` equals an allowed origin | PASS |
| Default `PASSWORD_RESET_TTL_SECONDS=900` | PASS |
| Incomplete Resend configuration remains disabled and sends nothing | PASS |
| Authorization header present only on the server request | PASS |
| Mock success returns delivered | PASS |
| Mock non-OK and thrown network failure return not delivered without throwing | PASS |
| Reset link is present only in the recipient email body | PASS |
| Capture adapter records deliveries in memory only | PASS |
| Production HTTP/local-auth configuration rejected | PASS |
| No credential or reset token logged | PASS (source review + no log lines) |

The adapter uses an 8-second AbortController timeout, `redirect: 'error'`, never reads provider
response bodies, and never logs the recipient, token or key. Public forgot responses remain generic.

## 2. Deployment environment example

`docker/resend.env.example` contains placeholders only:

```text
PASSWORD_RESET_EMAIL_PROVIDER=resend
RESEND_API_KEY=replace-with-server-only-secret-store-value
PASSWORD_RESET_EMAIL_FROM=SecuBuzz <<REDACTED_EMAIL>>
PASSWORD_RESET_APP_ORIGIN=https://app.example.invalid
PASSWORD_RESET_TTL_SECONDS=900
```

Do not commit a real key. Use the platform/server secret store and an exact HTTPS origin.

## 3. Rollback behavior

Disabling the provider removes delivery but does not delete accounts or E2EE keys. Reset tokens
already issued remain valid until their TTL/use unless code policy is changed; the current policy is
therefore "provider disabled, existing links remain usable until natural expiry/single use." This is
documented rather than silently altered.

## 4. Remaining blockers

- Resend domain/sender verification and real key (not configured).
- Owner authorization for one real-email smoke to an owner-controlled mailbox.
- Production HTTPS origin/certificate and exact CSP/origin review.
