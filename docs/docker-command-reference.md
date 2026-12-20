# Docker command reference

Practical commands for the local SecuBuzz runtime. Every command uses the Compose project name `secubuzz-` and the overlay files of the full local runtime. For a basic runtime, replace the file list with `-f compose.yaml` only. Details of the Docker design are in [docker-development.md](docker-development.md).

> **Protect your data.** `compose.yaml` stores the SQLite database and the encrypted attachment files in two named volumes, `secubuzz-afterlife-sqlite-v20` and `secubuzz-afterlife-private-storage-v20`. The volume names are fixed in `compose.yaml`, so any checkout on the same Docker engine uses the same volumes, whatever the project name. Account records, encrypted history and attachments live there. Browser-held encryption keys are **not** in these volumes and cannot be recovered from a database backup. Never run `docker compose down -v`, `docker volume rm`, `docker system prune --volumes` or a Docker Desktop reset as routine maintenance.

## Set the project once per shell

PowerShell:

```powershell
$SB = @('-p','secubuzz-','-f','compose.yaml','-f','compose.calls.yaml','-f','compose.group-messaging.yaml','-f','compose.voice-rooms.yaml')
```

Bash (syntax is standard; verified on Windows PowerShell only):

```bash
SB=(-p secubuzz- -f compose.yaml -f compose.calls.yaml -f compose.group-messaging.yaml -f compose.voice-rooms.yaml)
```

The examples below show PowerShell. In Bash, replace `@SB` with `"${SB[@]}"`.

## Start

| Goal | Command |
| --- | --- |
| First start (build images, wait until healthy) | `docker compose @SB up -d --build --wait --wait-timeout 300` |
| Start without rebuilding | `docker compose @SB up -d --wait --wait-timeout 300` |
| Rebuild after dependency or Dockerfile changes | `docker compose @SB up -d --build --wait --wait-timeout 300` |
| Start containers that were stopped | `docker compose @SB start` |

First start needs `node docker/init-livekit.cjs` beforehand when `compose.calls.yaml` is in the list. See [Quick start](../README.md#quick-start).

The frontend bind-mounts `client/src`, `client/public` and `shared`, so source edits reload without a rebuild. Backend source is baked into the image, so backend changes need `docker compose @SB up -d --build backend` (or `docker compose @SB watch backend`, which syncs source into the container).

## Status, health and logs

```powershell
docker compose @SB ps
docker compose @SB ps -a                          # includes exited containers
docker compose @SB logs --tail 80 backend frontend
docker compose @SB logs -f --tail 40 backend      # follow live, Ctrl+C to stop following
docker compose @SB logs --tail 80 livekit
```

Health in the development stack:

- Backend and frontend have container healthchecks. `docker compose @SB ps` should show `(healthy)`.
- `/healthz` is **not** served on port 3001. It exists only in the production image behind Caddy.
- Browser check: open `http://localhost:3001`. Scripted check from PowerShell, using the IPv4 address because `localhost` can stall for about 20 seconds on Windows (see [Troubleshooting](../README.md#troubleshooting)):

```powershell
(Invoke-WebRequest http://127.0.0.1:3001/login -UseBasicParsing).StatusCode   # 200
```

```bash
curl -fsS -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3001/login        # 200
```

- LiveKit (only with `compose.calls.yaml`): `http://127.0.0.1:7880/` returns HTTP 200.

## Restart a single service

```powershell
docker compose @SB restart frontend
docker compose @SB restart backend frontend livekit
```

`frontend` and `livekit` run inside the network namespace of `backend` (`network_mode: service:backend`). After restarting or recreating `backend`, restart `frontend` and `livekit` too, otherwise published ports can stop routing. `docker compose @SB up -d --wait` re-establishes all three.

## Stop, down, rebuild and volume removal

| Command | Effect | Data |
| --- | --- | --- |
| `docker compose @SB stop` | Stops containers, keeps them and their network | Kept |
| `docker compose @SB start` | Starts stopped containers | Kept |
| `docker compose @SB down` | Removes containers and the project network | Named volumes **kept** |
| `docker compose @SB up -d --build` | Rebuilds images and recreates changed containers | Kept |
| `docker compose @SB down -v` | Removes containers **and the project's volumes** | **Deleted. Do not run.** |
| `docker volume rm <name>` | Deletes a volume | **Deleted. Do not run on the v20 volumes.** |

Safe shutdown: `docker compose @SB stop`. Safe full cleanup of containers: `docker compose @SB down`. Both keep the volumes.

Do not run two projects that publish port 3001 at the same time. Use the same project name on every start so the same containers and data are reused.

## Inspect persistent volumes

```powershell
docker volume ls --filter name=secubuzz
docker volume inspect secubuzz-afterlife-sqlite-v20 secubuzz-afterlife-private-storage-v20
docker system df -v
```

Inspecting does not change anything. Do not mount these volumes read-write into ad-hoc containers.

## Backup and recovery

Take a **cold** backup: stop the writers, archive both volumes completely, start again. Do not copy only the live `.sqlite` file.

```powershell
$SB = @('-p','secubuzz-','-f','compose.yaml','-f','compose.calls.yaml','-f','compose.group-messaging.yaml','-f','compose.voice-rooms.yaml')
$image  = 'secubuzz--backend:latest'                 # the image Compose built for the backend service
$backup = Join-Path $HOME ('secubuzz-backups\' + (Get-Date -Format 'yyyyMMdd-HHmmss'))   # outside the repository
New-Item -ItemType Directory -Force $backup | Out-Null
docker compose @SB stop --timeout 30
try {
  foreach ($volume in 'secubuzz-afterlife-sqlite-v20','secubuzz-afterlife-private-storage-v20') {
    docker run --rm --network none --user 0:0 --entrypoint tar `
      --mount "type=volume,source=$volume,target=/volume,readonly" `
      --mount "type=bind,source=$backup,target=/backup" `
      $image --numeric-owner -C /volume -cpf "/backup/$volume.tar" .
    if ($LASTEXITCODE -ne 0) { throw "Archive of $volume failed" }
  }
  Get-FileHash "$backup\*.tar" -Algorithm SHA256 | Format-List | Out-File "$backup\checksums.txt"
} finally {
  docker compose @SB start
}
```

The archive-and-restore round trip of this `tar` pattern was verified on disposable volumes. Run against your real volumes only when you have confirmed the image name with `docker compose @SB images`.

Backups contain account records, ciphertext and attachment metadata. Keep them private and out of Git. Restore into **new** volumes first, check them, then adopt them. The step-by-step restore and integrity check is in [docker-development.md](docker-development.md#data-and-future-migrations). Never extract over the live volumes.

## Troubleshooting a failed container

```powershell
docker compose @SB ps -a
docker compose @SB logs --tail 120 backend
docker inspect --format '{{json .State.Health}}' secubuzz--backend-1
docker info                                       # is the engine running?
```

| Symptom | Likely cause and action |
| --- | --- |
| `failed to connect to the docker API` | Docker Desktop is not running. Start it, then `docker compose @SB start` (containers have no automatic restart policy in the development stack) |
| Backend exits at start | Read its log. A migration failure stops startup by design. Do not edit the ledger or reset the volume. Preserve the volume and ask for help |
| Port already allocated | Another process or project owns 3001, 7880, 7881 or 7882. Identify it first (`docker ps --filter publish=3001`). Do not kill unrelated processes |
| `env file ... docker/secrets/livekit/backend.env not found` | Run `node docker/init-livekit.cjs` or drop `compose.calls.yaml` from the file list |
| Frontend shows old code | `docker compose @SB up -d --build frontend`, then hard-refresh the browser |

