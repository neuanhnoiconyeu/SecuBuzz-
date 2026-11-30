# Phase J4 — Gemini Setup Guide

Status: **DO NOT ACTIVATE UNTIL OWNER APPROVAL; NO BILLABLE REQUESTS**

## Required server-only variables

| Variable | Requirement |
| --- | --- |
| `AI_REMOTE_ENABLED` | exactly `true` only for authorized activation |
| `AI_PROVIDER` | `gemini` |
| `GEMINI_MODEL` | currently `gemini-3.5-flash-lite`; verify in AI Studio |
| `GEMINI_API_KEY` | server-only, 20-512 printable characters, no whitespace |
| `AI_PROJECT_RPM`, `AI_PROJECT_RPD` | real AI Studio project limits; no defaults |
| `AI_CONSENT_SECRET` | 32-512 characters, shared by all API processes |
| `AI_ALLOWED_ORIGINS` | exact HTTPS origin(s), comma-separated, no wildcard |
| `AI_USER_RPM`, `AI_USER_RPD`, `AI_MAX_CONCURRENT` | policy limits; defaults 3 / 25 / 2 |
| `AI_TIMEOUT_MS`, `AI_MAX_OUTPUT_TOKENS` | bounded provider settings |
| `AI_QUOTA_SCOPE` | one identifier per Google project |
| `AI_LOCAL_DEV_MEMORY_QUOTA` | local only; refused in production |

Client build flag: `NEXT_PUBLIC_AI_REMOTE_READY=true` only after the server is configured. This flag
contains no secret.

## Configuration procedure

1. Decide provider terms/data disclosure with the owner; the UI discloses free-tier Gemini data use.
2. Create/confirm the Google AI Studio project, model access, budget and real RPM/RPD.
3. Store the key, consent secret and quotas in the server/platform secret store; never commit or send
   them in chat.
4. Set exact allowed origins and `AI_QUOTA_SCOPE`.
5. Run `npm run ai:check-config` in `server/`; it makes no network call and omits secret values.
6. Deploy a restricted test instance with remote AI enabled only for that instance.
7. Run an authorized small live smoke: consent → one request → cancel/error cases → quota rejection.
8. Document provider request/response and cost evidence without logging prompts or outputs.

## Quotas/budget

- Google applies project RPM/RPD; SecuBuzz applies user RPM/RPD, concurrency and a breaker.
- Do not invent project limits. Set a project budget/alerts in Google before activation.
- Largest input is bounded at the AI contract; output tokens are bounded.
- No automatic retries, paid fallback, model switch, streaming or background calls.

## Data handling

- Only text explicitly entered/selected and consented is sent.
- Messenger context, decrypted history, attachment contents and keys are not sent.
- Server logs must not contain prompts, outputs, keys, session/CSRF/consent tokens.
- Free-tier terms may allow provider use/review; the UI disclosure must remain visible.

## Authorized live smoke (not executed)

- Use synthetic accounts, a disposable database, one small non-sensitive phrase and a separate owner
  authorization.
- Verify disabled/unconfigured/consent/quota/rate-limit/provider-error/cancel behavior before success.
- Do not enable authoritative AI gates merely because this smoke passes; record evidence and update
  the activation matrix.
