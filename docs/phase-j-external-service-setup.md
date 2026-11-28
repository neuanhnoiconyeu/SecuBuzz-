# Phase J — External Service Setup

No external service was provisioned, configured, paid for or contacted during Phase J.

## Gemini AI

See `docs/phase-j4-gemini-setup.md`.

Required: server-only `GEMINI_API_KEY`, `AI_CONSENT_SECRET`, `AI_PROJECT_RPM/RPD`, exact
`AI_ALLOWED_ORIGINS`, provider/model confirmation, budget/terms approval, live-smoke authorization.
Client build flag `NEXT_PUBLIC_AI_REMOTE_READY=true` only after server setup. No browser key.

## LiveKit calls and Voice Rooms

See `docs/phase-j5-livekit-setup.md`.

Required: LiveKit hosting (Cloud or self-hosted WSS/TURN), `LIVEKIT_URL`, `LIVEKIT_API_KEY`,
`LIVEKIT_API_SECRET`, client call flags, CSP/connect-src and two-device hardware acceptance. The
optional `compose.calls.yaml` requires local secret files created by `node docker/init-livekit.cjs`.
Media is transport-encrypted only; no media E2EE claim.

## Resend password recovery

See `docs/phase-j7-resend-setup.md`.

Required: verified sender/domain, server-only `RESEND_API_KEY`,
`PASSWORD_RESET_EMAIL_FROM`, exact `PASSWORD_RESET_APP_ORIGIN`, HTTPS and an authorized real-email
smoke. Use the capture provider for local tests.

## Production HTTPS / browser acceptance

D7 requires a trusted staging HTTPS origin or a scoped removable local CA. Do not disable certificate
validation. `localhost`/`127.0.0.1` are development-only loopback origins; production must use exact
HTTPS origins and `__Host-` Secure cookies.

## Docker configurations

- Base application: `docker compose -p secubuzz- -f compose.yaml up -d --wait --wait-timeout 300`.
- Optional media development: add `-f compose.calls.yaml` only with local LiveKit secrets and
  separate approval.
- Isolated integration: use temporary ports, temporary database/attachment roots and synthetic
  accounts; never point at the authoritative volumes.
- Future production: use the existing deployment/Caddy configuration, persistent volume, exact HTTPS
  origin, backups and staged activation; not performed here.

## Credential handling

Never paste keys into chat, commit them, place Gemini keys in `NEXT_PUBLIC_*`, log tokens/prompts, or
send real recovery email/billable requests without separate authorization.
