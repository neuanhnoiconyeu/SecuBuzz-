# SecuBuzz competition deployment on Cloudflare Tunnel

For the temporary, email-restricted competition demo, use the [Protected Quick Tunnel runbook](cloudflare-quick-deployment.md).

The release checkpoint prepares the hosted core build and its conditional media configuration. External changes require the project owner's approval and an eligible operator. Hosted Group Messaging and remote AI stay off. See the [feature activation matrix](competition-feature-activation-matrix.md) and [release inventory](release-inventory.md).

## Network and data

```text
Judge browser -- HTTPS / WebSocket --> Cloudflare Access and WAF
                                               |
                                        Cloudflare Tunnel
                                               |
               cloudflared -- HTTP --> app:8080 (Caddy, private Compose network)
                                           |-- API, Socket.IO, health --> 127.0.0.1:5000 (DATA)
                                           '-- Pages and assets --------> 127.0.0.1:3001 (Next.js)
```

The competition Compose project is `secubuzz-competition`. Its sole persistent mount is `secubuzz-competition-data:/data` with SQLite under `/data/sqlite` and attachment storage under `/data/attachments`. Its published port binds to `127.0.0.1:8080`. The existing development project on host port 3001 is private and must stay outside the tunnel routes. Use an empty competition volume and synthetic data. Keep development databases, messages, attachments, browser keys and cookies out of competition storage.

### Source limits

Caddy forwards API and Socket.IO requests to DATA over loopback. It overwrites `X-Forwarded-Proto` for transport security, and DATA's exact trusted peer list authorizes that scheme assertion. Express client-IP proxy trust is disabled. REST limiters use the socket peer and realtime forwarding uses the handshake peer. The tunnel route and host loopback reach the same Caddy listener, so the present design does not authenticate a Cloudflare client-IP assertion to the limiter. `CF-Connecting-IP`, `Forwarded`, `X-Real-IP` and `X-Forwarded-For` do not choose DATA's source bucket. [Cloudflare HTTP headers](https://developers.cloudflare.com/fundamentals/reference/http-headers/)

Keep the existing source and account limits. Registration shares five attempts per hour, login shares twenty per fifteen minutes, and CSRF bootstrap shares sixty per minute. Other source budgets are also shared, including across REST and Socket.IO where DATA uses the same limiter. Limit the roster to named judges, provision before launch, stagger logins and uploads, and honor `Retry-After` on HTTP 429. A noisy or compromised allowed account can still exhaust a source budget. If judges cannot complete the rehearsal within those limits, hold URL distribution and use a supervised session on the isolated competition app. An optional edge per-IP rule can filter traffic but cannot divide a DATA source bucket.

## Owner prerequisites

1. **Cloudflare.** Confirm the account operator is eligible under Cloudflare's terms, has permission to administer the account, owns or is authorized to use the DNS zone, and has permissions for Tunnel, Access, WAF and DNS. Confirm the plan's Access seats and rule capacity for the roster. Reserve a stable single-label HTTPS hostname such as `secubuzz.example.com`. Use a remotely managed named tunnel, with its HTTP route to `app:8080` and its token stored only on the host. Set up exact-email Access for the whole hostname and enable **Protect with Access** on the route with the correct team and application audience. Configure the registration block below before starting the connector. [Cloudflare terms](https://www.cloudflare.com/terms/) · [Account limits](https://developers.cloudflare.com/cloudflare-one/account-limits/) · [Tunnel setup](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel/) · [Access setup](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) · [Origin parameters](https://developers.cloudflare.com/tunnel/reference/origin-parameters/) · [WAF custom rules](https://developers.cloudflare.com/waf/custom-rules/)
2. **LiveKit Cloud.** An authorized customer who meets the provider's age and legal-capacity requirements must confirm an eligible project and approve its plan. Confirm WebRTC participant minutes, transfer and concurrency for the judging window and check the account's billing status. Use the project's canonical `wss://<project>.livekit.cloud` URL and keep the API key and secret server-only. Verify project and regional HTTPS, WSS, UDP media and TURN fallback from judge networks. [LiveKit terms](https://livekit.com/legal/terms-of-service) · [Quotas](https://docs.livekit.io/deploy/admin/quotas-and-limits/) · [Firewall guidance](https://docs.livekit.io/deploy/admin/firewall/)
3. **Gemini.** The competition profile sets `AI_REMOTE_ENABLED=false` and builds with `NEXT_PUBLIC_AI_REMOTE_READY=false`. Leave provider credentials and consent secrets out of this runtime. [Gemini terms](https://aistudio.google.com/docs/terms)
4. **Application approval.** Confirm hosted Group Management scope, judge roster, exact hostname, host availability, and the final activation decision. Hosted Group Messaging stays off until the separate gates in the [release inventory](release-inventory.md) are complete. [Existing gate records](../DATA/docs/gate-records.md)

## Local configuration templates

Generate the safe core settings after the hostname is chosen. This command replaces `app.env`. Run it before adding private settings. Keep both files below in the gitignored directory and restrict their filesystem permissions to authorized local operators and the Docker runtime.

```powershell
powershell -File docker/cloudflare-prepare.ps1 -Origin https://secubuzz.example.com
```

Use `docker/secrets/cloudflare/tunnel-token` for the token alone, without a BOM. Enter it through a local editor or approved secret store. Keep it out of shell arguments, chat, screenshots and Git. The tunnel profile mounts it as a file secret. Avoid printing the resolved Compose environment.

The generated `docker/secrets/cloudflare/app.env` starts with the core gates. Verify these values in the ignored file. The Group Management record covers the stage. Confirm the intended hosted scope with the owner before activation.

```dotenv
AUTH_ALLOWED_ORIGINS=https://secubuzz.example.com
AUTH_TRUST_PROXY_IPS=127.0.0.1
AUTH_ALLOW_HTTP_LOCAL=false
DB_PATH=/data/sqlite/database.sqlite
ATTACHMENT_STORAGE_DIR=/data/attachments
GROUPS_API_ENABLED=true
GROUPS_API_GATE_RECORD=GR-GROUP-MANAGEMENT-2026-11-23
GROUP_MAX_MEMBERS=50
GROUP_MAX_PENDING_INVITATIONS_PER_GROUP=20
GROUP_MAX_PENDING_INVITATIONS_PER_INVITEE=10
ATTACHMENTS_API_ENABLED=false
LEGACY_VOICE_ROOMS_ENABLED=false
GROUP_MESSAGING_ENABLED=false
LIVEKIT_ENABLED=false
VOICE_ROOMS_ENABLED=false
AI_REMOTE_ENABLED=false
```

After the eligible project and both media features are approved, replace or add only these media values in the ignored file. The server accepts a 1–256 character printable API key and a 32–512 character printable API secret, both without spaces. Keep legacy rooms disabled. Catalog and room chat require the production room switch and active Group Management. Media token issuance additionally requires valid LiveKit configuration and the existing membership or call authorization. Scoped call and catalog admission remain bounded by both the session's remaining lifetime and the existing 30-second token lifetime.

```dotenv
LIVEKIT_ENABLED=true
LIVEKIT_URL=wss://your-project.livekit.cloud
LIVEKIT_API_KEY=<server-only-project-api-key>
LIVEKIT_API_SECRET=<server-only-project-api-secret>
VOICE_ROOMS_ENABLED=true
```

## Build and start the isolated competition app

Build once after the owner confirms the intended scope. For the core build use the empty URL and `false` below. For the approved media build, set `$mediaEnabled` to `'true'` and `$liveKitUrl` to the exact canonical `LIVEKIT_URL` configured in the ignored runtime file. The media build allows the SDK's project and production-regional HTTPS requests for discovery and reconnect. The following starts only the loopback app.

```powershell
$mediaEnabled = 'false'
$liveKitUrl = ''
docker compose -f compose.cloudflare.yaml build `
  --build-arg NEXT_PUBLIC_AUTH_MODE=api `
  --build-arg NEXT_PUBLIC_AUTH_API_READY=true `
  --build-arg NEXT_PUBLIC_AUTH_API_BASE_PATH=/api/auth `
  --build-arg NEXT_PUBLIC_SECURE_CONTEXT_REQUIRED=true `
  --build-arg "NEXT_PUBLIC_LIVEKIT_ENABLED=$mediaEnabled" `
  --build-arg "NEXT_PUBLIC_DIRECT_CALLS_ENABLED=$mediaEnabled" `
  --build-arg "NEXT_PUBLIC_VOICE_ROOMS_ENABLED=$mediaEnabled" `
  --build-arg NEXT_PUBLIC_LEGACY_VOICE_ROOMS_ENABLED=false `
  --build-arg "NEXT_PUBLIC_LIVEKIT_URL=$liveKitUrl" `
  --build-arg NEXT_PUBLIC_AI_REMOTE_READY=false app
if ($LASTEXITCODE -ne 0) { throw 'Competition image build failed.' }
docker compose -f compose.cloudflare.yaml up -d --wait app
if ($LASTEXITCODE -ne 0) { throw 'Competition app did not start.' }
Invoke-WebRequest http://127.0.0.1:8080/healthz -UseBasicParsing
```

The app-only start uses the existing competition volume, or creates a separate one on first launch. Compose publishes only the loopback port. The legacy realtime and attachment build settings retain their false defaults. The previous core image predates the production room-gate fix. Rebuild the approved configuration before activation.

## Offline AI Hub demonstration

The prepared examples are available in the client test harness. From the repository root run `npm --prefix client test -- --runInBand --runTestsByPath src/components/ai/__tests__/AIHub.test.tsx`. The harness drives **Try an example** and verifies the **Demo · offline** and **Prepared demo example** labels. These outputs are scripted and the normal hosted login has no offline demo session. The competition AI Hub shows the unavailable state.

## Synthetic provisioning and registration closure

1. Start only the competition app. Provision two synthetic judge or owner test accounts and one synthetic outsider, each with unique credentials and unused `example.test` addresses. Use synthetic group names, file content, audio and AI inputs. Keep judge identities for Cloudflare Access separate from the SecuBuzz demo identities.
2. The operator can provision locally through Caddy while the tunnel is off. With a local HTTP client, request `GET /api/auth/csrf` at `http://127.0.0.1:8080` with `Origin` set to the configured HTTPS hostname. For each account, obtain a fresh pre-auth cookie and CSRF token. Send its cookie and `X-CSRF-Token` with `POST /api/auth/register`, the same origin and a JSON body containing `username`, `email`, `password` and optional `displayName`. Keep both proofs and the password in memory and use HTTP 201 as the success signal. The local client must explicitly replay the secure cookie to localhost for this operator action. Never weaken Secure-cookie or origin settings. Stay within the shared registration quota. Enroll browser encryption keys only in dedicated competition profiles.
3. Before starting the connector, configure hostname-scoped WAF **Block** for the signup and registration paths. Use incoming URL normalization and confirm the zone's rule settings support it. Example expression for the reserved hostname:

```text
(http.host eq "secubuzz.example.com" and (
  lower(http.request.uri.path) eq "/signup" or
  starts_with(lower(http.request.uri.path), "/signup/") or
  lower(http.request.uri.path) eq "/api/auth/register" or
  starts_with(lower(http.request.uri.path), "/api/auth/register/")
))
```

4. Configure Access for the operator's exact email first. Require a valid Access JWT at the connector. Avoid alternate hostname routes to the origin. After owner approval, start only the connector with `docker compose -f compose.cloudflare.yaml --profile tunnel up -d cloudflared`. Verify HTTPS, Access denial, WAF closure and normal login before admitting the named judges. Confirm the registration block also applies to an Access-authorized request and the accepted path variants. Stop the connector if any verification fails. [URL normalization](https://developers.cloudflare.com/rules/normalization/settings/)
5. Deliver each account privately to its assigned judge. Keep registration closed throughout judging. Use the [external acceptance checklist](final-deployment-checklist.md) before distributing the URL. Use an encrypted backup destination outside the repository after provisioning and before judging.

## Recovery and checks

- Stop external ingress with `docker compose -f compose.cloudflare.yaml --profile tunnel stop cloudflared`. Keep the app and data. Revoke and replace a compromised token in the Cloudflare dashboard.
- Run `powershell -File docker/competition-backup.ps1 -Destination <private folder outside repo>` for SQLite and attachments. Quiesce writes during a release backup so the database and attachment copy correspond. Rehearse recovery on a separate empty competition volume with the connector stopped. Restore the database and attachments as a pair and verify ledger 27, SQLite integrity, foreign keys and test history before choosing the restored volume. Keep the original volume for rollback.
- A Cloudflare 502 calls for checking the app container and the `app:8080` target. Application 403s call for checking the exact HTTPS origin and valid session. Access and WAF decisions appear in Cloudflare's own event records. Keep the host awake and online for the agreed judging window.
- Prior local evidence covers the Compose profiles, production health, isolation, online backup and restore. CF-FINAL verified the local Caddy trust and shared quota behavior. Named tunnel, HTTPS, Access, WAF, provider and physical-device checks await owner activation.
