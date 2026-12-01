# Generates docker/secrets/cloudflare/app.env for compose.cloudflare.yaml.
# Source of truth: docker/submission.env.example (approved gates). Placeholders, build-time
# NEXT_PUBLIC_* values and optional-provider origins are dropped, and AUTH_ALLOWED_ORIGINS is set.
# Usage: powershell -File docker/cloudflare-prepare.ps1 -Origin https://secubuzz.example.com
param([Parameter(Mandatory = $true)][string]$Origin)
$ErrorActionPreference = 'Stop'
if ($Origin -cnotmatch '^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?$') {
  throw 'Origin must be an exact https origin: lowercase host, no trailing slash, path, wildcard or credentials.'
}
$source = Join-Path $PSScriptRoot 'submission.env.example'
$lines = Get-Content $source | Where-Object {
  $_.Trim() -and $_ -notmatch '^\s*#' -and $_ -notmatch '<' -and $_ -notmatch '^NEXT_PUBLIC_' -and
  $_ -notmatch '^(LIVEKIT_URL|AI_ALLOWED_ORIGINS|PASSWORD_RESET_APP_ORIGIN|AUTH_ALLOWED_ORIGINS)='
}
$lines = @($lines) + "AUTH_ALLOWED_ORIGINS=$Origin"
$dir = Join-Path $PSScriptRoot 'secrets\cloudflare'
New-Item -ItemType Directory -Force $dir | Out-Null
$target = Join-Path $dir 'app.env'
[IO.File]::WriteAllText($target, (($lines -join "`n") + "`n"), [Text.UTF8Encoding]::new($false))
"wrote $target ($($lines.Count) settings, origin $Origin)"
