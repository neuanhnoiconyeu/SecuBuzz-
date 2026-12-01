# Backs up the competition runtime: consistent SQLite copy plus encrypted attachment files.
# Usage (from the repo root, with the app running):
#   powershell -File docker/competition-backup.ps1 [-Destination D:\backups] [-Container secubuzz-competition-app-1]
# The destination must be outside the repository. Nothing is deleted from the volume.
param(
  [string]$Destination = (Join-Path $env:USERPROFILE 'secubuzz-backups'),
  [string]$Container = 'secubuzz-competition-app-1'
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
if ((Resolve-Path -LiteralPath (New-Item -ItemType Directory -Force $Destination)).Path.StartsWith($repo, [StringComparison]::OrdinalIgnoreCase)) { throw 'Destination must be outside the repository.' }
$result = Get-Content -Raw (Join-Path $PSScriptRoot 'competition-backup.cjs') | docker exec -i -u node $Container node -
if ($LASTEXITCODE -ne 0) { throw "In-container backup failed: $result" }
$info = $result | ConvertFrom-Json
$out = Join-Path $Destination $info.stamp
New-Item -ItemType Directory -Force $out | Out-Null
docker cp "${Container}:$($info.dir)/database.sqlite" (Join-Path $out 'database.sqlite')
if ($LASTEXITCODE -ne 0) { throw 'docker cp of database failed' }
docker cp "${Container}:/data/attachments" (Join-Path $out 'attachments')
if ($LASTEXITCODE -ne 0) { throw 'docker cp of attachments failed' }
docker exec -u node $Container rm -rf $info.dir | Out-Null
$hash = (Get-FileHash (Join-Path $out 'database.sqlite') -Algorithm SHA256).Hash
"backup: $out"; "ledger=$($info.ledger) integrity=$($info.integrity) fkViolations=$($info.fkViolations) sqliteSha256=$hash"
