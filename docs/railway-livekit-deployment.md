# SecuBuzz judging deployment on Railway

Use one Railway Hobby service for the app and a dedicated LiveKit Cloud Build project for approved media. Railway serves the stable `*.up.railway.app` HTTPS origin. The approved production Dockerfile runs Next.js, DATA, Socket.IO and its internal Caddy on port 8080. SQLite and attachments share one mounted `/data` volume. Public sign-up is closed at the Auth API. SecuBuzz sign-in protects private features and the landing page is public.

## Cost and eligibility

- Railway Hobby has a $5 monthly minimum that includes the first $5 of usage. It requires a supported postpaid credit card. Hobby includes a default 5 GB volume. At $10/GB-month RAM, $20/vCPU-month, $0.15/GB-month volume and $0.05/GB egress, a planning range of 0.25–0.50 GB average RAM, 0.02–0.10 average vCPU, up to 5 GB of volume usage and 5–20 GB egress is about **$5–$9/month** before tax and incremental backups. The prior idle rehearsal measured roughly 140–165 MiB. The planning range includes headroom and actual judging traffic must be measured. [Pricing](https://docs.railway.com/pricing/plans) · [Billing](https://docs.railway.com/pricing/understanding-your-bill) · [Backups](https://docs.railway.com/volumes/backups) · [Payment methods](https://docs.railway.com/pricing/faqs)
- LiveKit Build is $0, with hard limits of **5,000 participant-minutes and 50 GB downstream per month**, and up to **100 concurrent connections**. A two-person 30-minute call uses 60 participant-minutes. Screen sharing can consume transfer faster than voice. Check the project's remaining quota before opening access. Ship is $50/month before overages, outside the $10–15 combined target. Reaching a Build limit can stop media while Railway core remains available. [LiveKit pricing](https://livekit.com/pricing) · [LiveKit quotas](https://docs.livekit.io/deploy/admin/quotas-and-limits/)
- The eligible authorized adult operator uses their own provider accounts and enters billing details and provider secrets directly in the dashboards. LiveKit requires a customer aged 18 or older with legal capacity. Railway's terms summarize a minimum age of 16 and specify legal capacity or parent/guardian agreement. [Railway terms](https://railway.com/legal/terms) · [LiveKit terms](https://livekit.com/legal/terms-of-service)

## Operator checklist

1. **Approve paid Railway provisioning and public activation separately.** Confirm the budget ceiling for this workspace, judging window, number of synthetic judge accounts, and whether calls and Community Voice Rooms are approved for hosted acceptance. Use a dedicated Railway project and leave Railway Agent unused. Set a compute alert at **$10**. Set a **$15** compute hard limit only if the owner prioritizes a firm usage ceiling over availability, because reaching it takes the app offline. [Railway cost control](https://docs.railway.com/pricing/cost-control)
2. **Create the private service.** In the authorized Hobby workspace, create an empty project and one empty service named `secubuzz` in the production environment. Use one replica in one region. Disable **Serverless** and leave **Public Networking** empty. Attach a fresh volume at **`/data`** before deployment. In service settings use the root `Dockerfile`, its default entrypoint, healthcheck path **`/healthz`**, timeout **300 seconds**, and restart policy **Always**. Apply settings in the Dashboard for the new service. Railway's legacy `railway.toml` holds the same health and restart values. The Railway probe is a deployment check. Use an external HTTPS monitor for continuous checks once approved. [Volume mount](https://docs.railway.com/volumes) · [Healthchecks](https://docs.railway.com/deployments/healthchecks) · [Restart](https://docs.railway.com/deployments/restart-policy)
3. **Set core variables.** Paste [the non-secret core template](../docker/railway-core.env.example) into **Variables → RAW Editor**. For approved Group Management, add `GROUPS_API_ENABLED=true` and `GROUPS_API_GATE_RECORD=GR-GROUP-MANAGEMENT-2026-11-23` from the [existing release template](../docker/submission.env.example). Community Voice Rooms require this gate as well. Leave the reserved `competition.invalid` origin while there is no public route. Use port 8080 and leave the existing loopback proxy trust in place. The image fails startup on Railway if the persistent volume is missing or the database and attachment paths point elsewhere. Deploy the separately extracted sanitized Railway archive, using the explicit project and environment IDs from the Dashboard. Keep this extracted directory free of credentials and generated data. [Railway CLI upload](https://docs.railway.com/cli/up)
4. **Provision privately.** After the deployment reaches Success, run the SSH commands below as the authorized operator. Create one synthetic account per judge and two for acceptance. Keep each JSON result in private storage and deliver credentials individually. Take a manual Railway volume backup before activation and enable daily backups. Keep a private off-provider copy of a verified paired database and attachment archive, with writes paused for the copy. Railway restores managed backups into the same project and environment. [Railway SSH](https://docs.railway.com/cli/ssh) · [Volume backup](https://docs.railway.com/volumes/backups)
5. **Prepare LiveKit.** After the operator confirms eligibility, project quota and media authorization, create a dedicated Build project and a server API key. Set the media variables below in Railway, using the exact project `wss://` URL in both fields. Seal both sensitive values in the service Variables tab. Dashboard variable changes trigger a new build so the public flags and URL are compiled into Next.js. Leave media off until this step is approved. [LiveKit API keys](https://docs.livekit.io/reference/api/projects/keys/) · [Railway Docker builds](https://docs.railway.com/builds/dockerfiles) · [Railway variables](https://docs.railway.com/variables)
6. **Activate public access after approval.** In **Settings → Networking → Public Networking**, generate the Railway domain for port **8080**. This starts public routing immediately. Update `AUTH_ALLOWED_ORIGINS` and `PASSWORD_RESET_APP_ORIGIN` to precisely `https://<generated-host>.up.railway.app` with no slash, then deploy the variables and wait for Success. Registration is closed before and after this change. Keep the URL private until external acceptance passes. If acceptance fails and exposure needs to stop, remove the public domain while preserving the service and volume. [Railway domains](https://docs.railway.com/networking/domains/working-with-domains)
7. **Verify and hand off.** Run the external acceptance checks below, restart the same service, and verify persistence. Share the URL and synthetic logins after acceptance. Keep the service and the LiveKit project active through the confirmed judging window.

### Private deployment and judge provisioning

From the extracted archive root, after approval and operator login:

```text
railway up --no-gitignore --project <PROJECT_ID> --environment <ENVIRONMENT_ID> --service secubuzz
railway ssh --project <PROJECT_ID> --environment <ENVIRONMENT_ID> --service secubuzz
```

Use `--no-gitignore` only in the freshly extracted archive so Railway includes the npm lockfiles that Git's ignore rules would otherwise omit from a checkout without Git metadata.

In the remote shell, run once per account with a distinct output filename. Run these as the image's root operator to let `gosu` use the app's unprivileged account. Copy the resulting credentials privately via SSH/SFTP or the operator's password manager. Keep credentials off the mounted volume and out of deployment logs.

```bash
umask 077
(set -o noclobber
 gosu node node /workspace/docker/competition-provision.cjs > /tmp/secubuzz-judge-01.json)
gosu node node /workspace/docker/competition-backup.cjs
```

The last command makes a checked SQLite snapshot on `/data` and reports integrity, foreign keys and migration count. Expect `ok`, zero foreign key violations and 27 migrations. Use the Railway volume backup for SQLite and attachments together. For an off-provider paired copy, pause judge activity and public ingress, make the checked SQLite snapshot, and use SSH to archive that snapshot with `/data/attachments`. Restore into an isolated environment or fresh mounted volume and verify login and attachment access before routing judges to it. [Portable backup and recovery](cloud-production-deployment.md#backup-and-recovery)

### Media settings after approval

```dotenv
LIVEKIT_ENABLED=true
LIVEKIT_URL=wss://YOUR-PROJECT.livekit.cloud
LIVEKIT_API_KEY=<sealed server key>
LIVEKIT_API_SECRET=<sealed server secret>
VOICE_ROOMS_ENABLED=true
NEXT_PUBLIC_LIVEKIT_ENABLED=true
NEXT_PUBLIC_DIRECT_CALLS_ENABLED=true
NEXT_PUBLIC_VOICE_ROOMS_ENABLED=true
NEXT_PUBLIC_LIVEKIT_URL=wss://YOUR-PROJECT.livekit.cloud
```

For private calls and their screen sharing before Community Voice Rooms are approved, keep both `VOICE_ROOMS_ENABLED` and `NEXT_PUBLIC_VOICE_ROOMS_ENABLED` false. Keep both legacy-room flags false and leave `LIVEKIT_ROOM_CONVERSATIONS` unset. Community Voice Rooms use the group catalog and approved Group Management gate. The existing media token path enforces call membership or room authorization. Secure text messages and attachments use the existing E2EE path, while call media uses LiveKit's WebRTC transport. [LiveKit firewall requirements](https://docs.livekit.io/deploy/admin/firewall/)

## External acceptance after activation

- From an external network, open the exact HTTPS domain in desktop Chrome and a mobile browser. Check certificate trust, redirect, `/healthz`, registration HTTP 403, a valid judge login, and incorrect credential rejection.
- In two fresh browser profiles, enroll devices, verify Socket.IO upgrades over WSS, exchange direct E2EE messages both ways, and upload and download the same encrypted attachment. Verify download bytes, File Center and approved group management.
- On separate networks with two physical devices, accept a private call, verify audio/video, then share and stop sharing a screen from a supported desktop browser. Verify remote receipt. Test Community Voice Rooms with member join, room isolation and denial of an uninvited account, and verify reconnect and TURN fallback. Test mobile login and supported media separately from desktop screen capture.
- Restart the Railway service outside active testing. Confirm that the URL, existing logins, messages and files survive on the same volume, using the same enrolled browsers. Open the URL from an external device with the owner's laptop offline. A single volume means redeploys and restarts can briefly interrupt service. Monitor logs and project usage during judging. Existing source limits are shared behind the proxy, so honor `Retry-After` during acceptance.

Hosted Group Messaging stays disabled pending OP-10, SR004 and an approved Gate_Record. Canonical DB-6 attachments, legacy Voice Rooms, public registration and remote Gemini stay disabled. Provider or media acceptance problems can limit the release to the core app. Oracle, DigitalOcean and Cloudflare remain documented fallbacks. [Linux cloud](cloud-production-deployment.md) · [Named Tunnel](cloudflare-tunnel-deployment.md) · [Protected Quick Tunnel](cloudflare-quick-deployment.md)
