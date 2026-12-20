# Environment variable reference

Built from the committed templates (`DATA/.env.example`, `server/.env.example`, `client/.env.example`, `docker/submission.env.example`, `docker/resend.env.example`), the Compose files and the variables the source reads. It lists names, purposes and safe defaults. It never contains real values. Placeholders look like `<server-only>`.

Legend: **Secret** means the value must never be committed, logged or placed in a `NEXT_PUBLIC_*` variable. "Default" is shown only where the code or a template states it.

## Where each variable lives

| Runtime | Where it is set |
| --- | --- |
| Basic local Docker | Nothing to set. `compose.yaml` carries the values |
| Full local Docker | `compose.yaml` plus overlays. LiveKit credentials are generated into `docker/secrets/livekit/backend.env` (gitignored) by `node docker/init-livekit.cjs` |
| Optional AI (local) | Append `GEMINI_API_KEY` and `AI_CONSENT_SECRET` to `docker/secrets/livekit/backend.env` (see [AI](#ai-optional)) |
| Native development | `DATA/.env`, `server/.env`, `client/.env.local` copied from the `.env.example` templates (all `.env*` files are gitignored) |
| Hosted production image | Platform variables, based on `docker/submission.env.example`. Build-time `NEXT_PUBLIC_*` values are Docker build arguments |

## Authentication and sessions (DATA)

| Variable | Required | Default | Secret | Purpose |
| --- | --- | --- | --- | --- |
| `AUTH_ALLOWED_ORIGINS` | Yes | none (startup fails if empty) | No | Exact browser origins allowed to call the API and Socket.IO, comma-separated, no wildcards. The Docker stack uses `http://localhost:3001` |
| `AUTH_ALLOW_HTTP_LOCAL` | No | off | No | Set `true` only for local plain-HTTP development. It switches cookies to non-`__Host-` names without `Secure`. Startup refuses it when `NODE_ENV=production` |
| `AUTH_SESSION_TTL_SECONDS` | No | `28800` (8 h) | No | Session lifetime. Accepted range 300 to 604800 |
| `AUTH_TRUST_PROXY_IPS` | Production only | empty | No | Exact IP addresses of trusted TLS proxies, no CIDRs. The production image uses `127.0.0.1` (its own Caddy) |
| `AUTH_REGISTRATION_ENABLED` | No | `true` | No | `false` closes self-registration. Must be `true` or `false` |
| `NODE_ENV` | No | `development` in Compose | No | `production` enables secure-cookie and origin strictness |
| `HOST`, `PORT` | No | `127.0.0.1`, `5000` | No | DATA listener. In the Docker stack the frontend reaches it on loopback inside the shared network namespace |

Rate limits are built into DATA, not configurable here. The deployment guide records registration at 5 per hour, login at 20 per 15 minutes and CSRF at 60 per minute per source, and notes that behind a single proxy the source is shared. See [competition-deployment.md](competition-deployment.md).

## Database and storage (DATA)

| Variable | Required | Default | Secret | Purpose |
| --- | --- | --- | --- | --- |
| `DB_PATH` | Yes in Docker | `server/database/database.sqlite` in `DATA/.env.example` | No | SQLite file. Compose uses `/var/lib/secubuzz/sqlite/database.sqlite`. Migrations run on startup |
| `DB_BUSY_TIMEOUT_MS` | No | `5000` | No | SQLite busy timeout |
| `ATTACHMENT_STORAGE_DIR` | Yes in Docker | none | No | Root for encrypted attachment files. Compose uses `/var/lib/secubuzz/attachments` |
| `E2EE_ATTACHMENT_STORAGE_DIR` | No | `encrypted-attachments` next to the database | No | Override for the authenticated encrypted attachment store |
| `VOICE_CHAT_STORAGE_DIR` | No | `voice-chat-attachments` under `ATTACHMENT_STORAGE_DIR` | No | Override for Voice Room chat media |
| `AVATAR_STORAGE_DIR` | No | `avatars` next to the database | No | Override for profile avatars |

## Groups (DATA)

| Variable | Required | Default | Secret | Purpose |
| --- | --- | --- | --- | --- |
| `GROUPS_API_ENABLED` | No | `false` in the template, `true` in `compose.yaml` | No | Group management (create, invite, roles, archive) |
| `GROUPS_API_GATE_RECORD` | With gate | empty in template | No | Identifier of the approval record for the gate. The hosted example uses `GR-GROUP-MANAGEMENT-2026-11-23` |
| `GROUP_MAX_MEMBERS` | If groups on | `50` in templates | No | Members per group |
| `GROUP_MAX_PENDING_INVITATIONS_PER_GROUP`, `GROUP_MAX_PENDING_INVITATIONS_PER_INVITEE` | Policy | `20`, `10` in `compose.yaml` | No | Pending invitation caps |
| `GROUP_MESSAGING_ENABLED` | No | `false` (`true` through `compose.group-messaging.yaml`) | No | Group messaging, group attachments and group chat preferences |
| `GROUP_MESSAGING_GATE_RECORD` | With gate | none | No | Approval record. The local overlay sets `GR-GROUP-MESSAGING-LOCAL-MVP-20261128` and documents it as local only, not public-release approval |

`DATA/tests/gate-records.test.js` enforces that only approved files may enable these gates.

## Attachments (DATA)

The main encrypted attachment path for direct chats, group chats and File Center is always part of the authenticated messenger. The variables below control the separate canonical DB-6 attachment API, which stays off.

| Variable | Required | Default | Secret | Purpose |
| --- | --- | --- | --- | --- |
| `ATTACHMENTS_API_ENABLED` | No | `false` | No | Canonical DB-6 attachment API. If enabled, nine policy settings must be supplied (listed in `DATA/.env.example`) |
| `ATTACHMENTS_API_GATE_RECORD` | With gate | empty | No | Approval record |
| `ATTACHMENT_UPLOAD_TIMEOUT_SECONDS` | No | none | No | Optional process-wide upload timeout |

The composer states a server limit of 25 MB per file including encryption overhead. `shared/attachmentPolicy.ts` defines per-type caps: image 5 MB, document 10 MB, audio 20 MB, archive 25 MB, video 50 MB.

## Realtime (server)

In the Docker and hosted runtimes Socket.IO is attached to the DATA HTTP server and served on the same origin at `/socket.io`. The `REALTIME_*` variables apply to the standalone realtime process described in `server/.env.example`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `REALTIME_HOST`, `REALTIME_PORT` | `127.0.0.1`, `5100` | Standalone listener |
| `REALTIME_PATH`, `REALTIME_NAMESPACE` | `/socket.io`, `/` | Must match the client |
| `REALTIME_ALLOWED_ORIGINS` | `http://localhost:3000` | Exact allowed browser origins |
| `REALTIME_SESSION_COOKIE` | `secubuzz_session` | Session cookie name read by the standalone process |

## Media: LiveKit and Voice Rooms

| Variable | Service | Required | Secret | Purpose |
| --- | --- | --- | --- | --- |
| `LIVEKIT_ENABLED` | backend | No (`false`) | No | Enables token issuance for private calls |
| `LIVEKIT_URL` | backend | When enabled | No | `ws://localhost:7880` locally. `wss://` for hosted. Plain `ws://` is refused in production |
| `LIVEKIT_API_KEY` | backend | When enabled | **Yes** | Server-only signing key. Generated locally by `init-livekit.cjs` |
| `LIVEKIT_API_SECRET` | backend | When enabled | **Yes** | Server-only signing secret, 32 or more characters |
| `VOICE_ROOMS_ENABLED` | backend | No (`false`; `true` through `compose.voice-rooms.yaml`) | No | Group Voice Rooms catalog, chat and token admission |
| `LEGACY_VOICE_ROOMS_ENABLED` | backend | No (`false`) | No | Retired standalone community rooms. Keep `false` |
| `NEXT_PUBLIC_LIVEKIT_ENABLED` | frontend (build) | No (`false`) | No | Shows media UI |
| `NEXT_PUBLIC_DIRECT_CALLS_ENABLED` | frontend (build) | No (`false`) | No | Shows private call controls |
| `NEXT_PUBLIC_VOICE_ROOMS_ENABLED` | frontend (build) | No (`false`) | No | Shows the Voice Rooms entry in Groups |
| `NEXT_PUBLIC_LIVEKIT_URL` | frontend (build) | When enabled | No | Public WebSocket URL only. Never put the key or secret in a `NEXT_PUBLIC_*` variable |
| `NEXT_PUBLIC_LEGACY_VOICE_ROOMS_ENABLED` | frontend (build) | No (`false`) | No | Keep `false` |

Local LiveKit ports published by `compose.calls.yaml` on loopback: `7880` (signalling), `7881` (TCP), `7882/udp`.

## AI (optional)

Remote AI needs a server-side Gemini key you supply. Without it the AI endpoints stay disabled and the AI Hub shows an unavailable state. `AI_REMOTE_ENABLED` is `true` in `compose.yaml`, so the local stack only needs the secrets to start working. The hosted example keeps it `false`.

| Variable | Required | Default | Secret | Purpose |
| --- | --- | --- | --- | --- |
| `AI_REMOTE_ENABLED` | No | `false` in templates | No | Master switch. Only the exact value `true` enables it |
| `AI_PROVIDER` | With AI | `gemini` | No | Only provider |
| `GEMINI_MODEL` | With AI | `gemini-3.5-flash-lite` | No | The only allowed model, no fallback |
| `GEMINI_API_KEY` | With AI | none | **Yes** | Server-only. 20 to 512 printable characters. Never client-side |
| `AI_CONSENT_SECRET` | With AI | random per process if unset | **Yes** | 32 to 512 characters. Required in production, shared by all API processes |
| `AI_ALLOWED_ORIGINS` | With AI | none | No | Exact origins allowed to call `/api/ai` |
| `AI_PROJECT_RPM`, `AI_PROJECT_RPD`, `AI_PROJECT_TPM` | With AI | none | No | Your Google project quotas, copied from AI Studio |
| `AI_USER_RPM`, `AI_USER_RPD`, `AI_MAX_CONCURRENT` | No | `3`, `25`, `2` | No | SecuBuzz policy limits |
| `AI_MAX_INPUT_CHARS`, `AI_MAX_OUTPUT_TOKENS`, `AI_TIMEOUT_MS` | No | `8000`, `2048`, `12000` | No | Request bounds |
| `AI_QUOTA_SCOPE` | No | `default` | No | One identifier per Google project |
| `AI_LOCAL_DEV_MEMORY_QUOTA` | No | `false` | No | In-memory quota for local development. Refused in production |
| `NEXT_PUBLIC_AI_REMOTE_READY` | frontend (build) | `false` in templates, `true` in `compose.yaml` | No | Lets the client call `/api/ai` |

`npm run ai:check-config` in `server/` prints a sanitized configuration report and does not contact Google. Google may use free-tier prompts to improve its products, so SecuBuzz asks for explicit consent and refuses messenger content. See [phase9b-gemini-integration.md](phase9b-gemini-integration.md) and [phase-j4-gemini-setup.md](phase-j4-gemini-setup.md).

## Password recovery email (optional)

| Variable | Required | Default | Secret | Purpose |
| --- | --- | --- | --- | --- |
| `PASSWORD_RESET_EMAIL_PROVIDER` | No | disabled | No | `resend` is the only adapter. Otherwise delivery stays off |
| `PASSWORD_RESET_EMAIL_FROM` | With Resend | none | No | Verified sender, for example `SecuBuzz <no-reply@your-domain>` |
| `RESEND_API_KEY` | With Resend | none | **Yes** | Server-only |
| `PASSWORD_RESET_APP_ORIGIN` | With Resend | none | No | Must equal a member of `AUTH_ALLOWED_ORIGINS` |
| `PASSWORD_RESET_TTL_SECONDS` | No | `900` | No | Link lifetime, 300 to 3600 |

Encryption keys are held in the browser. Neither a database backup nor a password reset restores them, so earlier encrypted history is not readable from a browser that was never enrolled with those keys.

## Client build flags (`NEXT_PUBLIC_*`)

These are baked into the Next.js bundle at build time and are visible to every browser.

| Variable | Typical value | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_AUTH_MODE` | `api` | Real authentication against DATA |
| `NEXT_PUBLIC_AUTH_API_READY` | `true` | Enables the auth API client |
| `NEXT_PUBLIC_AUTH_API_BASE_PATH` | `/api/auth` | Same-origin API path |
| `NEXT_PUBLIC_SECURE_CONTEXT_REQUIRED` | `true` | Requires a secure context for key operations (`localhost` counts as secure) |
| `NEXT_PUBLIC_REALTIME_CONTRACT_READY` | `false` | Legacy realtime adapter only. The main messenger uses same-origin `/socket.io` regardless |
| `NEXT_PUBLIC_ATTACHMENT_API_READY` | `false` | Legacy uploader only. Encrypted attachments do not depend on it |
| `AUTH_BACKEND_URL` | `http://127.0.0.1:5000` | Server-side only. Where Next proxies `/api/*` and `/socket.io` |

## Profiles at a glance

| Setting | Basic local | Full local | Hosted core (example) |
| --- | --- | --- | --- |
| `AUTH_ALLOW_HTTP_LOCAL` | `true` | `true` | `false` |
| `GROUPS_API_ENABLED` | `true` | `true` | `true` |
| `GROUP_MESSAGING_ENABLED` | `false` | `true` | `false` |
| `LIVEKIT_ENABLED`, `NEXT_PUBLIC_LIVEKIT_ENABLED` | off | on | off |
| `VOICE_ROOMS_ENABLED` | off | on | off |
| `AI_REMOTE_ENABLED` | `true`, unavailable until a key is added | same | `false` |
| `NODE_ENV` | `development` | `development` | `production` |

