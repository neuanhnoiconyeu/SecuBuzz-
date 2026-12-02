#!/usr/bin/env bash
set -euo pipefail

: "${AUTH_ALLOWED_ORIGINS:?AUTH_ALLOWED_ORIGINS must be the exact public HTTPS origin}"

# Railway reserves PORT for the public listener; internal processes use fixed loopback ports.
export PORT="${PORT:-8080}"
export DB_PATH="${DB_PATH:-/data/sqlite/database.sqlite}"
export ATTACHMENT_STORAGE_DIR="${ATTACHMENT_STORAGE_DIR:-/data/attachments}"
# The only loopback peer is this container's Caddy, which overwrites X-Forwarded-Proto.
export AUTH_TRUST_PROXY_IPS="${AUTH_TRUST_PROXY_IPS:-127.0.0.1}"

if [[ -n ${RAILWAY_PROJECT_ID:-} ]]; then
  if [[ ${RAILWAY_VOLUME_MOUNT_PATH:-} != /data ]] || ! mountpoint -q /data; then
    printf 'Attach the Railway persistent volume at /data before starting SecuBuzz.\n' >&2
    exit 1
  fi
  if [[ $DB_PATH != /data/sqlite/database.sqlite || $ATTACHMENT_STORAGE_DIR != /data/attachments ]]; then
    printf 'SecuBuzz SQLite and attachments must use their /data paths on Railway.\n' >&2
    exit 1
  fi
fi

mkdir -p /data/sqlite /data/attachments
chown node:node /data /data/sqlite /data/attachments

pids=()
cleanup() {
  for pid in "${pids[@]}"; do kill -TERM "$pid" 2>/dev/null || true; done
  wait || true
}
trap cleanup INT TERM

# DATA REST + authenticated Socket.IO on one loopback port.
gosu node:node env \
  NODE_ENV=production HOST=127.0.0.1 PORT=5000 DATA_ROOT=/workspace/DATA \
  node /workspace/server/src/data/main.ts &
pids+=("$!")

# Next.js production server.
( cd /workspace/client && exec gosu node:node env NODE_ENV=production \
    node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3001 ) &
pids+=("$!")

# Same-origin public front door (TLS is terminated by the platform edge). Runs unprivileged: the
# public listener is an unprivileged port and Caddy only needs /tmp for its runtime state.
HOME=/tmp XDG_DATA_HOME=/tmp/caddy-data XDG_CONFIG_HOME=/tmp/caddy-config \
  gosu node:node caddy run --config /etc/caddy/Caddyfile --adapter caddyfile &
pids+=("$!")

wait -n
cleanup
exit 1
