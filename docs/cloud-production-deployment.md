# SecuBuzz Linux cloud deployment

## Hosting decision

Use Oracle Cloud Infrastructure (OCI) Always Free in the account's home region if A1 capacity is available and the owner accepts the reclamation risk. Start with one `VM.Standard.A1.Flex` instance, Ubuntu 24.04 LTS ARM64, 2 OCPUs, 8 GB RAM, a 50 GB boot disk and one 50 GB attached block volume. This is estimated at **$0/month** within the free allowances, including a reserved public IPv4, one VCN and up to 10 TB/month of outbound transfer. Confirm eligibility, available quota and estimated cost in the tenancy before creating resources. OCI's Free Tier pages list 1,500 OCPU-hours and 9,000 GB-hours/month, while its Arm reference still lists twice those amounts. This sizing fits the lower figures even in a 31-day month. The 200 GB free storage and five free volume backups are shared by boot and data volumes. [Always Free resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) · [Free Tier offer](https://www.oracle.com/cloud/free/) · [Arm reference](https://docs.oracle.com/en-us/iaas/Content/Compute/References/arm.htm) · [OCI public IPv4 pricing](https://blogs.oracle.com/developers/setting-up-a-virtual-cloud-network-vcn-in-oracle-cloud-infrastructure)

OCI Free Tier has no SLA and can run out of A1 capacity in the home region. OCI may reclaim an idle A1 if, across seven days, CPU p95, network and memory utilization each fall below 20%. A small judging demo could meet that threshold. The A1 shape supplies up to 1 Gbps per OCPU. An eligible adult operator should use their authorized OCI tenancy. New Free Tier sign-ups generally require a valid phone and payment card for identity verification and may incur a temporary authorization hold. [OCI Free Tier FAQ](https://www.oracle.com/cloud/free/faq/) · [Compute shapes](https://docs.oracle.com/en-us/iaas/Content/Compute/References/computeshapes.htm) · [Reclamation policy](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm#compute)

If A1 capacity is unavailable by December 2, or the owner cannot accept the idle-reclamation risk, seek separate approval for a DigitalOcean Basic 2 GiB x86 Droplet with a prebuilt amd64 image. Budget $12/month for 1 vCPU, 50 GiB SSD and 2,000 GiB outbound transfer. Weekly provider backups add $2.40/month if approved. A reserved IPv4 is free while assigned. The provider's 99.99% VM SLA applies to infrastructure, and the app still runs on a single host. Use a private backup copy to recover to another host. [Pricing](https://www.digitalocean.com/pricing/droplets) · [Reserved IP pricing](https://docs.digitalocean.com/products/networking/reserved-ips/details/pricing/) · [VM SLA](https://www.digitalocean.com/sla/cpu-droplets)

Prefer an approved free DuckDNS hostname such as `secubuzz-competition.duckdns.org` if available. The operator assigns its A record to the reserved public IPv4 so the URL can survive a VM or provider change. For an accountless DNS option, `secubuzz.203-0-113-10.sslip.io` illustrates the IP-encoded format. Use the actual IPv4. Shared DNS and ACME issuance limits may affect that option, and the encoded hostname changes if the reserved IP changes. Caddy issues and renews a public certificate after DNS resolves and inbound TCP 80 and 443 reach the VM. Verify certificate issuance before sharing the URL. [DuckDNS](https://www.duckdns.org/faqs.jsp) · [sslip.io](https://github.com/cunnie/sslip.io) · [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https)

Local verification passed on AMD64 and on emulated ARM64. The ARM64 production build booted with fresh SQLite storage, applied 27 migrations and provisioned a synthetic account with Argon2. The pinned Caddy, cloudflared and LiveKit images run on ARM64. OCI capacity, public certificate issuance and external browser acceptance are still deployment checks.

## Provision the host and start the private app

1. Confirm the provider, exact judging window, hostname and judge-account count with the owner. In OCI, verify the home region's quotas under **Governance & Administration → Limits, Quotas and Usage**, then launch the instance and assign the reserved public IPv4. Use a public subnet with a route to an internet gateway. The operator uses their own SSH public key, restricts TCP 22 to their admin CIDR, and allows outbound DNS, HTTPS and package/registry access. Check the effective rules across OCI security lists and NSGs. Keep inbound TCP 80 and 443 closed there until public activation approval. Docker-published ports can bypass host UFW rules. Install [Docker Engine, Buildx and Compose on Ubuntu](https://docs.docker.com/engine/install/ubuntu/) and enable Docker at boot. Use the authorized operator's Docker access for the commands below.
2. Attach the separate volume in the instance's availability domain, verify its device identity before formatting a new blank disk, and mount it at `/srv/secubuzz-data`. Add the mount to `/etc/fstab` using its UUID and OCI's recommended mount options. On the dedicated VM, add `RequiresMountsFor=/srv/secubuzz-data` under `[Unit]` in a Docker systemd drop-in (`sudo systemctl edit docker.service`), then reload systemd. This orders Docker's restart policies after the data mount. Use a child directory so Compose fails if the expected mount is absent. On the paid fallback using the root SSD, create a persistent host directory and omit the separate mount and mount ordering. [OCI block volume attachment](https://docs.oracle.com/en-us/iaas/Content/Block/Tasks/attach-compute-volume-attachment.htm) · [OCI fstab options](https://docs.oracle.com/en-us/iaas/Content/Block/References/fstaboptionsconsistentdevicepaths.htm)
3. Transfer the reviewed source-only release archive over SSH and extract it on the VM. Work from the extracted directory. The app uses the existing Dockerfile and lockfiles, with the current registration closure and Socket.IO proxy fixes. ARM64 needs its own image. If the reviewed image for the VM architecture is already available, load and tag it `secubuzz-competition:cloud` and skip the build. Keep one app replica, one SQLite writer, and one persistent data path.

```bash
(
  set -e
  mountpoint -q /srv/secubuzz-data
  sudo install -d -m 0700 /srv/secubuzz-data/app
  bash docker/cloud-prepare.sh YOUR_APPROVED_HOSTNAME /srv/secubuzz-data/app
)

dc() { docker compose --env-file docker/secrets/cloud/app.env -f compose.cloud.yaml "$@"; }
dc config --quiet
dc build app                         # Skip when the reviewed image is already loaded.
dc up -d --no-build --wait app
dc ps
```

The app starts with no published ports, migrates the empty SQLite database, and writes attachments to the same mounted filesystem. The `public` profile brings up a separate Caddy edge using `app:8080`. Both services use restart policies, health checks and rotating Docker logs. A process exit triggers restart. An unhealthy check requires operator diagnosis.

For image transfer, run `docker save -o secubuzz-competition-cloud.tar secubuzz-competition:cloud` on the build host and `docker load -i secubuzz-competition-cloud.tar` on the VM. Use `docker image inspect secubuzz-competition:cloud --format '{{.Os}}/{{.Architecture}}'` to verify the prebuilt image matches the VM.

## Provision synthetic accounts

Run the following with the edge stopped. Use a distinct output filename for each judge. The app's existing auth service generates a normal account with a random password and an `example.invalid` email. The account needs no actual judge email. Provide test credentials to authorized judges through a private channel.

```bash
umask 077
mkdir -p "$HOME/secubuzz-judge-accounts"
(set -o noclobber
 dc exec -T --user node app node - < docker/competition-provision.cjs \
   > "$HOME/secubuzz-judge-accounts/judge-01.json")
```

Provision two extra synthetic accounts for functional checks. Keep the browser profiles used to seed any encrypted demo content. Device keys are origin-scoped and live in the browsers, outside the server backup.

## Activate and verify

After owner approval, confirm the chosen A record resolves to the reserved IPv4. Open TCP 80 and 443 in OCI and the host firewall, then run `dc --profile public up -d --no-build --wait`. The health probe checks the upstream over private HTTP. Check public HTTPS separately.

- From an external network, run `curl -fsS https://YOUR_APPROVED_HOSTNAME/healthz`, check the HTTP redirect and open the app in Chrome and a mobile browser. Verify the certificate and canonical hostname.
- Verify that `POST /api/auth/register` returns 403 `REGISTRATION_CLOSED`, that pre-provisioned logins work, and that an incorrect login is rejected. The landing page is public. SecuBuzz accounts gate private features.
- Use two fresh browser profiles to enroll devices, connect Socket.IO over `wss://`, exchange two-way direct E2EE messages, upload and download an encrypted attachment, and locate it in File Center. Exercise approved group management and mobile access. Avoid rapid repeated login attempts during acceptance because the existing proxy-sourced rate limit is shared.
- Recreate the containers off the judging path and verify the same HTTPS URL, logins and file persist. Monitor external HTTPS and disk space throughout judging. Keep boot and data volumes, IP reservation and hostname active through the end of the judging window.

Caddy passes same-origin WebSocket upgrades. The app uses one exact HTTPS origin for auth, CSRF and Socket.IO/CORS, with host-only Secure cookies. The restricted release includes branding, authentication, direct E2EE messaging, authorized attachments, File Center and approved group management. Hosted Group Messaging remains disabled pending OP-10, SR004 and Gate_Record approval. Canonical DB-6 attachments and remote Gemini are off. Media defaults off. The pinned LiveKit server has an ARM64 image, and OCI can host it after approval with separate media/TURN DNS and trusted TLS, advertised public IP, RTC TCP and UDP firewall rules, and external call and Voice Room acceptance. An eligible, approved LiveKit Cloud project can also supply the media endpoint while the VM exposes only the app's web ports. [Caddy reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy) · [LiveKit deployment](https://docs.livekit.io/transport/self-hosting/deployment/) · [LiveKit ports](https://docs.livekit.io/transport/self-hosting/ports-firewall/) · [Media flags](cloudflare-tunnel-deployment.md#local-configuration-templates)

## Backup and recovery

Before opening judging access, keep a verified off-VM encrypted backup of SQLite and attachments together. Take provider volume backups within the free quota. Schedule additional paired exports outside the judging window or a published maintenance window. This portable export stops the app for a consistent view, leaves the edge as-is, and restarts the app even if the archive fails.

```bash
(
  set -e
  umask 077
  mkdir -p "$HOME/secubuzz-backups"
  backup="$HOME/secubuzz-backups/secubuzz-$(date -u +%Y%m%dT%H%M%SZ).tar.gz"
  trap 'dc up -d --no-build --wait app' EXIT
  dc stop app
  dc run --no-deps --rm -T --user root --entrypoint tar app \
    -C /data -czf - sqlite attachments > "$backup.partial"
  tar -tzf "$backup.partial" > /dev/null
  mv "$backup.partial" "$backup"
  sha256sum "$backup" > "$backup.sha256"
  trap - EXIT
  dc up -d --no-build --wait app
)
```

Copy the archive and checksum into the operator's private encrypted backup destination. Keep a separate private copy of the deployment env and hostname metadata. For recovery, provision a replacement VM with the same architecture-appropriate app image. Reattach the original OCI data volume after the failed instance is offline, restore a provider snapshot to a new volume, or verify the archive checksum and extract it as root into a fresh mounted directory with numeric ownership preserved. Start only the app first and run the existing database check against the restored SQLite file. Reassign the same reserved IPv4, or update the DuckDNS record to the replacement IP. Enable the public edge once health, TLS, login and a file read pass. The same hostname lets returning browsers use their existing E2EE keys.

```bash
dc exec -T --user node app node - < docker/competition-backup.cjs
```

The check creates a verified SQLite copy on the data volume and reports integrity, foreign key violations and migration count. For the current release, expect `integrity: ok`, zero violations and 27 migrations.

Allow **1–2 hours after provider access and VM capacity are confirmed** for host setup, image transfer or native build, TLS issuance, provisioning and external acceptance. Account verification, free VM availability and DNS or ACME delays can extend that estimate. Aim to complete acceptance by December 3 ahead of the December 4 deadline. Keep the existing [Named Tunnel](cloudflare-tunnel-deployment.md) and [Protected Quick Tunnel](cloudflare-quick-deployment.md) configurations available as fallbacks.
