# SecuBuzz cloud deployment (Railway, single instance)

The current competition deployment uses the [Railway and LiveKit runbook](railway-livekit-deployment.md) and a sanitized source archive.

This guide prepares a functional submission deployment from `main` (or the submission
branch) without changing the stack: Node 24, Next.js, Socket.IO, SQLite and DATA.
No Python service exists in this repository; AI is an optional unmounted Node module.

> Fast-track competition deployment: see `docs/competition-deployment.md` for the
> Railway/LiveKit/Gemini/Resend setup, restricted judge access, and the current
> rate-limit caveat. `railway.toml` is present in this repository; Railway
> config-as-code is supported for legacy services but the dashboard remains authoritative.

## Architecture

One Railway service, **one replica**, one persistent volume, one public HTTPS origin.

```
Railway edge (TLS)
      |
      v
Caddy :$PORT  (the only public listener)
  /healthz, /api/*, /socket.io*  ->  127.0.0.1:5000  (DATA + Socket.IO)
  everything else                ->  127.0.0.1:3001  (Next.js production)
```

`docker/production-entrypoint.sh` starts all three processes, forces the internal
ports, fixes persistent-volume ownership, and forwards shutdown signals. Caddy sets
`X-Forwarded-Proto: https`; DATA trusts only the loopback proxy peer.

## Why Caddy is inside the container

`client/authProxy.cjs` refuses a plain-HTTP backend when `NODE_ENV=production`, and
Railway's edge IP is not expressible as an exact `AUTH_TRUST_PROXY_IPS`. The in-container
Caddy is the trusted loopback peer, so the browser sees one same-origin HTTPS app while
DATA still enforces its Origin, CSRF, session and transport policy.

## Build

The root `Dockerfile` builds the Next.js production bundle and the DATA/backend runtime.

```powershell
docker build -t <APPLICATION_VOLUME> .
```

Build-time public values (non-secret) can be overridden as build args:

```
NEXT_PUBLIC_AUTH_MODE=api
NEXT_PUBLIC_AUTH_API_READY=true
NEXT_PUBLIC_AUTH_API_BASE_PATH=/api/auth
NEXT_PUBLIC_SECURE_CONTEXT_REQUIRED=true
NEXT_PUBLIC_REALTIME_CONTRACT_READY=false
NEXT_PUBLIC_ATTACHMENT_API_READY=false
NEXT_PUBLIC_LIVEKIT_ENABLED=false
NEXT_PUBLIC_DIRECT_CALLS_ENABLED=false
NEXT_PUBLIC_VOICE_ROOMS_ENABLED=false
NEXT_PUBLIC_LIVEKIT_URL=
NEXT_PUBLIC_AI_REMOTE_READY=false
```

`NEXT_PUBLIC_REALTIME_CONTRACT_READY=false` disables only the legacy
`ApiRealtimeConnection` contract. The secure v2 messenger, presence, group and
call-signaling transport uses same-origin `/socket.io` and does not require it.
`NEXT_PUBLIC_ATTACHMENT_API_READY=false` disables only the legacy
`YahooChatWindow` attachment uploader. Encrypted direct files and File Center use
the authenticated encrypted-attachment path (`/api/attachments/limits`) and do
not require the canonical `ATTACHMENTS_API_ENABLED` API.

Do **not** set `AUTH_BACKEND_URL` for the production image; Caddy owns `/api` and
`/socket.io`. With it unset, Next adds no proxy rewrites.

## Railway setup

1. Create a Railway project from `https://github.com/neuanhnoiconyeu/SecuBuzz-`.
2. Deploy the official branch (`main` after merge; use the submission branch for a preview).
3. Railway detects `railway.toml` and builds the root `Dockerfile`.
4. Add a persistent volume mounted at **`/data`**.
5. Set the variables from `docker/submission.env.example`. Replace
   `AUTH_ALLOWED_ORIGINS` with the exact Railway/custom HTTPS origin.
6. Keep replicas at **1**. SQLite and in-process realtime state are not multi-writer.
7. Healthcheck path: `/healthz`.

## Persistent storage

| Data | Container path | Env |
| --- | --- | --- |
| SQLite (plus WAL/SHM) | `/data/sqlite` | `DB_PATH=/data/sqlite/database.sqlite` |
| Attachment bytes | `/data/attachments` | `ATTACHMENT_STORAGE_DIR=/data/attachments` |

The entrypoint creates these directories and sets ownership to the `node` user. A
platform volume that mounts over `/data` is handled on every start.

Do not expose `/data` or port `5000` publicly.

## Environment variables

Use `docker/submission.env.example` as the source of truth. Required production values:

- `AUTH_ALLOWED_ORIGINS` — exact public HTTPS origin.
- `AUTH_TRUST_PROXY_IPS=127.0.0.1` — only the in-container Caddy peer.
- `AUTH_ALLOW_HTTP_LOCAL` unset/false.
- `DB_PATH` and `ATTACHMENT_STORAGE_DIR` on `/data`.
- `GROUPS_API_ENABLED=true`, `GROUPS_API_GATE_RECORD=GR-GROUP-MANAGEMENT-2026-11-23`,
  `GROUP_MAX_MEMBERS=50`, `GROUP_MAX_PENDING_INVITATIONS_PER_GROUP=20`,
  `GROUP_MAX_PENDING_INVITATIONS_PER_INVITEE=10`.
- `GROUP_MESSAGING_ENABLED=false` — OD-19 is implemented in isolated configuration; public activation is blocked pending the independent OP-10 review and the GROUP-MESSAGING Gate_Record.
- `ATTACHMENTS_API_ENABLED=false` — main encrypted attachments are the active MVP path.
- `AI_REMOTE_ENABLED=false`, `LIVEKIT_ENABLED=false`.

No Gemini or LiveKit credentials are required for the submission release.

## Smoke tests after deploy

1. `GET https://<host>/healthz` returns `{"status":"ok"}`.
2. `/login` and `/signup` render.
3. Register two accounts, sign in, and confirm the session survives refresh (HttpOnly
   `__Host-<APPLICATION_VOLUME>` cookie).
4. Enroll a device in each browser profile, create a direct conversation, send a message,
   reload, and confirm history. Attach a small file, send it, and download it.
5. Create a group, invite the second user, accept the invitation, view members, rename,
   and leave. Group **chat** stays disabled while `GROUP_MESSAGING_ENABLED=false`.
6. Confirm the same-origin Socket.IO endpoint is reachable:
   `GET /socket.io/?EIO=4&transport=polling` returns an Engine.IO open packet through Caddy.
7. Restart/redeploy the service and confirm accounts, messages, groups, epochs and attachments
   persist.

## Release-candidate checklist for the owner

1. Confirm the image is `<APPLICATION_VOLUME>:release-candidate` built from the approved commit.
2. Confirm one replica and the `/data` volume; `DB_PATH` and `ATTACHMENT_STORAGE_DIR` are on `/data`.
3. Confirm `AUTH_ALLOWED_ORIGINS` is the exact HTTPS origin and `AUTH_TRUST_PROXY_IPS=127.0.0.1`.
4. Confirm `GROUPS_API_ENABLED=true` with `GR-GROUP-MANAGEMENT-2026-11-23` scope, and
   `GROUP_MESSAGING_ENABLED=false`, `ATTACHMENTS_API_ENABLED=false`, AI/LiveKit off.
5. Verify `/healthz`, `/login`, `/api/auth/csrf` (`__Host-` Secure cookie) and the Socket.IO
   Engine.IO handshake.
6. After a separate group-messaging activation approval, repeat the isolated group-messaging,
   realtime, rotation, revocation, attachment and File Center checks against the deployed origin.
7. Do not claim public group messaging or independent security approval before the OP-10 review
   and the owner `GROUP-MESSAGING` Gate_Record.

## Limitations and deferred work

- Single instance only; no horizontal scaling (SQLite + in-process realtime).
- Group messaging, group attachments and group File Center support are implemented in isolated
  configuration. Public activation remains off until the independent OP-10 review and the
  `GROUP-MESSAGING` Gate_Record are complete. Group management is functional.
- Calls/LiveKit and AI remain optional and disabled; their missing credentials do not
  block messaging.
- Canonical DB-5/DB-6 acceptance (C1–C5, G1–G9, Task 8.54, F01, Node 26) is deferred.
- Per-source rate limits collapse to the loopback proxy address; per-user limits still apply.

This guide prepares deployment only. No public deployment or paid resource is created by
this repository change.

## Optional: Remote AI (disabled by default)

The Gemini AI API is mounted at `/api/ai` in the combined DATA/realtime runtime and is disabled unless
`AI_REMOTE_ENABLED=true`. With the default it answers `503 AI_DISABLED`; an invalid enabled
configuration fails closed. Migration `0018-ai-usage.sql` adds durable quota/consent tables; it runs
automatically on first start and does not change earlier migrations.

Required server variables when enabling (secrets never in `NEXT_PUBLIC_*`):

```dotenv
AI_REMOTE_ENABLED=true
AI_PROVIDER=gemini
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_API_KEY=<secret>
AI_CONSENT_SECRET=<32-512 character secret>
AI_PROJECT_RPM=<from AI Studio>
AI_PROJECT_RPD=<from AI Studio>
AI_ALLOWED_ORIGINS=https://your-app.up.railway.app
# Optional policy: AI_USER_RPM=3, AI_USER_RPD=25, AI_MAX_CONCURRENT=2, AI_TIMEOUT_MS=12000
```

Build-time public flag: `NEXT_PUBLIC_AI_REMOTE_READY=true` (only when the backend above is enabled).
AI processes only explicitly supplied text; requests carrying a Messenger `conversationId` are refused,
so encrypted conversations and attachments are never sent. Do not enable until the owner accepts the
provider terms/budget and the AI integration is approved.

## Optional: LiveKit direct calls (disabled by default)

Direct 1:1 calls are wired through the authenticated `/api/calls/token` endpoint and are disabled unless
`LIVEKIT_ENABLED=true`. The production image does **not** include a LiveKit server: provide a managed or
self-hosted LiveKit with a public `wss://` URL and ICE/TURN.

```dotenv
LIVEKIT_ENABLED=true
LIVEKIT_URL=wss://your-livekit-host
LIVEKIT_API_KEY=<secret>
LIVEKIT_API_SECRET=<at least 32 characters>
# LIVEKIT_ROOM_CONVERSATIONS is only for Voice Rooms, which remain blocked
```

Build-time public flags: `NEXT_PUBLIC_DIRECT_CALLS_ENABLED=true` (or `NEXT_PUBLIC_LIVEKIT_ENABLED=true`),
`NEXT_PUBLIC_LIVEKIT_URL=wss://your-livekit-host`, and for Voice Rooms
`NEXT_PUBLIC_VOICE_ROOMS_ENABLED=true`. The root Dockerfile exposes all three as build args.
Calls use WebRTC transport encryption to the SFU;
they are **not** media E2EE and must not be described as such. Message E2EE is independent. Revocation
(logout, session expiry/revocation, block, conversation-access removal, disconnect) ends the call and
deletes the room. Group Voice Rooms stay disabled until an approved `authorizeRoom` policy exists.

## Optional: password recovery email

Forgot/reset password endpoints (`POST /api/auth/forgot-password`, `POST /api/auth/reset-password`) work
without email delivery, but a reset link is only useful when an email provider is configured. Email is
disabled by default; delivery failures never change the generic public response.

```dotenv
PASSWORD_RESET_TTL_SECONDS=900            # 300-3600; default 15 minutes
PASSWORD_RESET_APP_ORIGIN=https://your-app.up.railway.app  # must equal AUTH_ALLOWED_ORIGINS member
PASSWORD_RESET_EMAIL_PROVIDER=resend      # only supported production adapter
PASSWORD_RESET_EMAIL_FROM=SecuBuzz <no-reply@your-verified-domain>
RESEND_API_KEY=<secret, server-only>
```

- Verify the sender domain in Resend before production use; never place the API key or sender secrets in
  `NEXT_PUBLIC_*` or any client file.
- Reset links are built only from `PASSWORD_RESET_APP_ORIGIN` (never the request Host) and are HTTPS in
  production. Tokens are 256-bit, stored only as a SHA-256 digest, single-use, expire after the configured
  TTL, and are never logged or returned by the API.
- A successful reset revokes every session for the account (schema trigger) and the user must sign in
  again. It does not touch E2EE device keys or encrypted history.
- Limits: per-source buckets for the endpoints plus a hashed per-email bucket (5 per 15 minutes).
- No real email was sent during development; automated tests use a capture mailer.
