# SecuBuzz competition deployment (fast-track)
> **Deployment target changed (REL-02).** The owner selected a self-hosted Cloudflare Tunnel. Use [cloudflare-tunnel-deployment.md](cloudflare-tunnel-deployment.md) for setup, backups and operations. Railway sections 1, 3 (Edge Rules) and the Railway variables are superseded. Application variables, feature gates, the access model, provider notes and the validation list below still apply.

Status: deployment preparation only. No public deployment, paid resource, or provider activation is performed by this document.

Branch: `feat/competition-deployment` (based on `main` at `573e668`).

Architecture: one Railway service, one replica, one persistent volume at `/data`, root `Dockerfile`, Caddy as the same-origin HTTPS front door, Next.js production, DATA + Socket.IO, SQLite, encrypted attachments.

## 1. Railway setup

1. Create/select a Railway project and connect `https://github.com/neuanhnoiconyeu/SecuBuzz-`.
2. Deploy branch `feat/competition-deployment` (or `main` after merge).
3. Railway builds the root `Dockerfile`; `railway.toml` sets Dockerfile builder, `/healthz` healthcheck, and restart policy.
4. Add **one** persistent volume mounted at **`/data`**.
5. Keep **exactly one replica**. SQLite and in-process Socket.IO are single-writer.
6. Generate a public HTTPS domain (Railway `*.up.railway.app` or custom domain).
7. Set the service variables from §2. Replace `AUTH_ALLOWED_ORIGINS` with the exact HTTPS origin (no trailing slash, no wildcard).
8. Healthcheck path: `/healthz`. Restart policy: `ALWAYS`.
9. Recommended resources: ~1 vCPU and ~1 GB RAM to start; monitor and adjust.
10. Enable daily volume backups (Railway volume Backups tab).

Railway injects `PORT`; the entrypoint defaults Caddy to 8080 and keeps backend 5000 / Next 3001 on loopback. Do not expose ports 5000 or 3001.

## 2. Environment variables

### Build-time public values (Docker build args / Railway build variables)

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
NEXT_PUBLIC_LEGACY_VOICE_ROOMS_ENABLED=false
NEXT_PUBLIC_LIVEKIT_URL=
NEXT_PUBLIC_AI_REMOTE_READY=false
```

`NEXT_PUBLIC_*` values are embedded in the Next.js bundle at build time. Changing them requires a rebuild. Never place secrets in `NEXT_PUBLIC_*`.

### Runtime values

```
NODE_ENV=production
DATA_ROOT=/workspace/DATA
PORT=8080
DB_PATH=/data/sqlite/database.sqlite
DB_BUSY_TIMEOUT_MS=5000
ATTACHMENT_STORAGE_DIR=/data/attachments
AUTH_ALLOWED_ORIGINS=https://<exact-host>
AUTH_TRUST_PROXY_IPS=127.0.0.1
AUTH_SESSION_TTL_SECONDS=28800
AUTH_ALLOW_HTTP_LOCAL=false
GROUPS_API_ENABLED=true
GROUPS_API_GATE_RECORD=GR-GROUP-MANAGEMENT-2026-11-23
GROUP_MAX_MEMBERS=50
GROUP_MAX_PENDING_INVITATIONS_PER_GROUP=20
GROUP_MAX_PENDING_INVITATIONS_PER_INVITEE=10
GROUP_MESSAGING_ENABLED=false
ATTACHMENTS_API_ENABLED=false
AI_REMOTE_ENABLED=false
LIVEKIT_ENABLED=false
LEGACY_VOICE_ROOMS_ENABLED=false
```

`docker/submission.env.example` is the source of truth for placeholders.

### Readiness flag reconciliation

These flags are intentionally false and do **not** disable the main secure messenger paths:

- `NEXT_PUBLIC_REALTIME_CONTRACT_READY=false` disables only the legacy `ApiRealtimeConnection` contract. The main `RealMessengerWorkspace` uses `SecureRealtimeWorkspace` / same-origin `/socket.io` for direct messages, presence, group messaging and call signaling. The 35-check isolated acceptance connected over this v2 transport with the legacy flag unset/false.
- `NEXT_PUBLIC_ATTACHMENT_API_READY=false` disables only the legacy `YahooChatWindow` uploader. `SecureConversationPanel` uses `/api/attachments/limits` and the authenticated encrypted-attachment path for direct files, File Center and group attachments.
- `ATTACHMENTS_API_ENABLED=false` disables the canonical DB-6 attachment API only. It does not disable the main encrypted attachment path.
- `GROUP_MESSAGING_ENABLED=false` is deliberate: the 35-check group messaging/attachment evidence was collected with Group Messaging enabled in an isolated HTTP test stack, so it does **not** authorize Group Messaging for the hosted deployment. Group Messaging remains blocked by OP-10/SR004/Gate_Record.

## 3. Access model and rate limits

The backend sees all requests from the in-container Caddy as `127.0.0.1`. Per-source limits therefore apply globally:

- registration: 5/hour
- login: 20/15 minutes
- CSRF: 60/minute
- group/attachment source limits also collapse

For the competition:
- Use a **restricted-access judge demo** with pre-provisioned accounts.
- Create at most five accounts per hour; stagger provisioning.
- Share credentials privately; one account/browser profile per judge.
- Instruct judges to enroll the browser device and not clear storage (E2EE keys are not recoverable by password reset while email is disabled).
- Do not promote public registration.
- **Pre-provisioned accounts alone are not access control.** After provisioning, close public registration at the Railway edge.
- Do not trust arbitrary client-supplied forwarding headers. A fair per-IP limiter requires a separately approved DATA change; it is not part of this deployment prep.

### Required registration lock (Railway Edge Rules)

Railway Edge Rules can block by path. After creating the judge accounts, add this rule set under **Service → Settings → Edge → Edge Rules → Edit as JSON** (requires a public domain and an edge-rule allowance on the plan):

```json
{
  "version": 1,
  "rules": [
    {
      "description": "Close public registration and signup",
      "priority": 10,
      "enabled": true,
      "if": {
        "or": [
          { "attr": "http.path", "op": "matches", "value": "/api/auth/register*" },
          { "attr": "http.path", "op": "matches", "value": "/signup*" }
        ]
      },
      "then": {
        "action": "block",
        "params": { "status": 403, "body": "Registration is closed" }
      }
    }
  ]
}
```

This blocks new accounts while leaving login available for the pre-provisioned judges. If the Railway plan does not include edge rules, put the custom domain behind Cloudflare and block the same paths with a Cloudflare WAF custom rule, or place the whole app behind Cloudflare Access with a judge email allowlist. Do not deploy without one of these controls.

For stronger whole-app restriction, Cloudflare Access (Zero Trust) with a judge email allowlist on a custom domain is preferred over an open login page.

## 4. LiveKit Cloud (optional media)

Keep media disabled for the core demo. When enabling:

1. Create a LiveKit Cloud project (Build plan is sufficient for competition scale).
2. Record the `wss://` URL, API key, and API secret (server-only).
3. Build with:
   ```
   NEXT_PUBLIC_LIVEKIT_ENABLED=true
   NEXT_PUBLIC_DIRECT_CALLS_ENABLED=true
   NEXT_PUBLIC_LIVEKIT_URL=wss://<project>.livekit.cloud
   # NEXT_PUBLIC_VOICE_ROOMS_ENABLED=true   # only after Voice Rooms approval
   ```
4. Set runtime:
   ```
   LIVEKIT_ENABLED=true
   LIVEKIT_URL=wss://<project>.livekit.cloud
   LIVEKIT_API_KEY=<server-only>
   LIVEKIT_API_SECRET=<server-only-min-32-chars>
   VOICE_ROOMS_ENABLED=false   # true only after approval
   ```
5. Verify browser media permissions, HTTPS secure context, token issuance, two-device audio/video, screen sharing, reconnect, revocation, and cleanup.
6. Direct calls/voice are transport-encrypted to the SFU, **not media E2EE**. Do not claim media E2EE.
7. Physical-device acceptance remains required; synthetic Chromium media is not physical acceptance.

Do not self-host LiveKit inside the Railway application service; Railway public networking is HTTP/HTTPS, not a UDP media path.

## 5. Gemini and Resend (optional)

### Gemini AI
Keep `AI_REMOTE_ENABLED=false` for the competition submission unless the owner approves provider terms, budget, and privacy review.

When enabling:
```
AI_REMOTE_ENABLED=true
AI_PROVIDER=gemini
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_API_KEY=<server-only>
AI_CONSENT_SECRET=<server-only-32-to-512-chars>
AI_ALLOWED_ORIGINS=https://<exact-host>
AI_PROJECT_RPM=<from AI Studio>
AI_PROJECT_TPM=<from AI Studio>
AI_PROJECT_RPD=<from AI Studio>
AI_USER_RPM=3
AI_USER_RPD=25
AI_MAX_CONCURRENT=2
AI_TIMEOUT_MS=12000
```
Build with `NEXT_PUBLIC_AI_REMOTE_READY=true`. Preserve consent, quota, origin, and encrypted-message privacy boundaries. Run a live provider smoke only after owner approval.

### Resend email
Keep email disabled for the competition submission unless the owner approves a verified sender domain and provider use.

When enabling:
```
PASSWORD_RESET_TTL_SECONDS=900
PASSWORD_RESET_APP_ORIGIN=https://<exact-host>
PASSWORD_RESET_EMAIL_PROVIDER=resend
PASSWORD_RESET_EMAIL_FROM=SecuBuzz <no-reply@verified-domain>
RESEND_API_KEY=<server-only>
```
Verify the sender domain in Resend. Never put the key or sender secrets in `NEXT_PUBLIC_*` or client files. Run a live reset smoke only after approval.

## 6. Feature activation order

1. Core: registration/login/session, friends, presence, direct E2EE messaging, encrypted files, File Center, group management.
2. Optional media: direct calls + screen sharing via LiveKit Cloud; physical-device acceptance.
3. Optional Voice Rooms: after media acceptance and separate authorization.
4. Optional AI and email: after provider/terms/budget approval.
5. Group Messaging/group attachments: remain disabled until OP-10, SR004 owner decision, and the `GROUP-MESSAGING` Gate_Record are complete.

Keep `GROUP_MESSAGING_ENABLED=false`, `ATTACHMENTS_API_ENABLED=false`, `AI_REMOTE_ENABLED=false`, and `LIVEKIT_ENABLED=false` until the corresponding approvals exist.

## 7. Validation

Do not rerun the full historical regression suite. After deployment:

> The existing 35-check isolated workflow used an HTTP development stack with
> `GROUP_MESSAGING_ENABLED=true`. It validates the implementation of direct
> E2EE, encrypted files, File Center and group E2EE, but it does **not**
> authorize Group Messaging for this deployment and it does not validate
> production `__Host-` cookies, HTTPS origin handling, or the hosted
> configuration. The hosted smoke below is mandatory.

1. `GET https://<host>/healthz` → 200 `{"status":"ok"}`.
2. `/login` renders over HTTPS; session cookie is `__Host-` + Secure + HttpOnly + SameSite=Lax.
3. Two-account E2EE message and encrypted attachment:
   ```
   SECUBUZZ_BASE_URL=https://<host> \
   SECUBUZZ_ACCOUNT_A_USERNAME=... SECUBUZZ_ACCOUNT_A_PASSWORD=... \
   SECUBUZZ_ACCOUNT_B_USERNAME=... SECUBUZZ_ACCOUNT_B_PASSWORD=... \
   node client/scripts/verify-hosted-deployment.cjs
   ```
   The script checks health, secure session, login, friendship, E2EE message, reload persistence, and exact-byte encrypted attachment download.
4. Media (if enabled): two physical devices, audio/video, screen share, reconnect, revocation.
5. Provider smoke (if enabled): AI consent/quota and password reset delivery.
6. Restart/redeploy: data and attachments persist.
7. Backup/restore rehearsal.
8. Confirm no secrets in logs, no public 5000/3001, and origin rejection for a foreign origin.

## 8. Deployment gates

- Owner authorization is required before creating paid Railway resources, activating LiveKit/Gemini/Resend, or exposing a public URL.
- Group Messaging remains blocked by OP-10/SR004/Gate_Record.
- Keep restricted-local acceptance evidence distinct from public-production acceptance.
- No historical database upload or restoration.

## Brand identity (SecuBuzz)

Official product: **SecuBuzz**; user-facing ambient design: **SecuBuzz Ambient**. Primary wordmark:
**SECUBUZZ** (Bungee) with Space Grotesk body copy. The product mark/mascot is the **original purple
ghost-with-headphones artwork** (`client/public/afterlife/ghost-mascot.png`), restored exactly as
authored; the favicon (ICO + 16/32 PNG) and Apple touch icon use this same ghost artwork, resized
onto transparent squares. No new logo concepts are included. Assets: `client/public/branding`; rationale:
`docs/brand-identity.md`. Internal `afterlife` identifiers are preserved; visible AFTERLIFE
branding is not restored.
