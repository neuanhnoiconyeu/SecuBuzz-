# Phase J7 — Resend Setup Guide

Status: **NOT CONFIGURED; REAL EMAIL NOT AUTHORIZED**

## Required configuration

| Variable | Requirement |
| --- | --- |
| `PASSWORD_RESET_EMAIL_PROVIDER` | `resend` to enable the adapter; absent/other = disabled |
| `RESEND_API_KEY` | server-only API key; never commit or expose to the client |
| `PASSWORD_RESET_EMAIL_FROM` | verified sender, e.g. `SecuBuzz <no-reply@verified-domain>` |
| `PASSWORD_RESET_APP_ORIGIN` | exact allowed application origin used in the reset link |
| `PASSWORD_RESET_TTL_SECONDS` | 300-3600; default 900 |
| `AUTH_ALLOWED_ORIGINS` | exact HTTPS origin(s); production cookies/HTTPS enforced |

## Procedure

1. Verify the sending domain/sender in Resend.
2. Store `RESEND_API_KEY` only in the server/platform secret store.
3. Set the exact app origin and sender; no wildcard/trailing-slash origin.
4. Keep the reset TTL bounded and rely on digest-only token storage and single use.
5. Run the capture-provider tests first; they must pass without network.
6. Obtain separate owner authorization for one real-email smoke to an owner-controlled mailbox.
7. Verify generic responses for existing/missing accounts, expiry, reuse, concurrent reset, session
   revocation and delivery failure.
8. Record only non-sensitive delivery evidence; never log tokens, addresses or provider response
   bodies.

## Security notes

- The reset link grants password account access only; it does not restore E2EE keys/history.
- Do not regenerate/delete browser encryption keys after password reset.
- Do not expose account existence or provider diagnostics.
- Keep HTTPS/Origin/CSRF enforcement unchanged.

## Remaining owner decision

Approve provider/domain, credentials, real-email test recipient and production delivery policy.
