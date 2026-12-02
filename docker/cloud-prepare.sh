#!/usr/bin/env bash
set -euo pipefail
umask 077

host=${1:-}
data_dir=${2:-}
host_pattern='^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$'
if [[ $# != 2 || ${#host} -gt 253 || ! $host =~ $host_pattern || ! $data_dir =~ ^/[a-zA-Z0-9_/-]+$ || ! -d $data_dir ]]; then
  printf 'Usage: bash docker/cloud-prepare.sh <public-dns-hostname> <existing-absolute-data-directory>\n' >&2
  exit 1
fi

repo_root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
env_file="$repo_root/docker/secrets/cloud/app.env"
mkdir -p -- "$(dirname -- "$env_file")"
set -o noclobber
{
  awk '{ sub(/\r$/, "") } /^[A-Z][A-Z0-9_]*=/ && !/</ && !/^(NEXT_PUBLIC_|AUTH_ALLOWED_ORIGINS=|PASSWORD_RESET_APP_ORIGIN=|AI_ALLOWED_ORIGINS=|LIVEKIT_URL=)/' \
    "$repo_root/docker/submission.env.example"
  printf 'SECUBUZZ_PUBLIC_HOST=%s\nSECUBUZZ_DATA_DIR=%s\n' "$host" "$data_dir"
} > "$env_file"
