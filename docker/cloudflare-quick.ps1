# Start only after the eligible operator has approved the exact judge roster and activation.
param([Parameter(Mandatory = $true)][string]$EmailFile)
$ErrorActionPreference = 'Stop'

$emails = @(Get-Content -LiteralPath $EmailFile | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$emailPattern = '^[A-Za-z0-9.!#$%&''+/=?^_\x60{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$'
if ($emails.Count -eq 0 -or @($emails | Where-Object { $_.Length -gt 254 -or $_ -cnotmatch $emailPattern }).Count) {
    throw 'Supply one exact email address per line. An empty roster, lists on one line, and domain wildcards are refused.'
}
$emails = @($emails | ForEach-Object { $_.ToLowerInvariant() } | Sort-Object -Unique)

$compose = @('compose', '-f', 'compose.cloudflare.yaml', '-f', 'compose.cloudflare-quick.yaml', '--profile', 'quick')
$connector = 'secubuzz-competition-quick'
$secretDir = Join-Path $PSScriptRoot 'secrets/cloudflare'
$quickEnv = Join-Path $secretDir 'quick-app.env'
$encoding = [Text.UTF8Encoding]::new($false)
$originPattern = 'https://[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.trycloudflare\.com'

function Set-QuickOrigin([string]$Origin) {
    $contents = "AUTH_ALLOWED_ORIGINS=$Origin`nPASSWORD_RESET_APP_ORIGIN=$Origin`n"
    [IO.File]::WriteAllText($quickEnv, $contents, $encoding)
}

function Confirm-RegistrationClosed([string]$Origin) {
    $probe = @'
fetch('http://127.0.0.1:8080/api/auth/register', {
  method: 'POST', headers: { Origin: process.argv[2] }, signal: AbortSignal.timeout(5000),
}).then(async response => {
  process.exitCode = response.status === 403 && (await response.json()).code === 'REGISTRATION_CLOSED' ? 0 : 1;
}).catch(() => { process.exitCode = 1; });
'@
    $probe | docker @compose exec -T app node - $Origin
    if ($LASTEXITCODE -ne 0) { throw 'The competition app did not confirm registration closure for its configured origin.' }
}

Push-Location (Split-Path -Parent $PSScriptRoot)
$promotionStarted = $false
$connectorStarted = $false
$lock = $null
try {
    if (-not (Test-Path -LiteralPath (Join-Path $secretDir 'app.env') -PathType Leaf)) {
        throw 'Prepare the existing competition app.env and provision the synthetic SecuBuzz accounts first.'
    }
    $lock = [IO.File]::Open((Join-Path $secretDir 'quick-launch.lock'), 'OpenOrCreate', 'Write', 'None')
    $existing = @(docker ps -a --filter "name=^/$connector$" --format '{{.Names}}')
    if ($LASTEXITCODE -ne 0) { throw 'Docker container state is unavailable.' }
    if ($existing.Count) { throw 'Stop the existing competition Quick Tunnel before starting another.' }
    $named = @(docker ps --filter 'label=com.docker.compose.project=secubuzz-competition' --filter 'label=com.docker.compose.service=cloudflared' --format '{{.Names}}')
    if ($LASTEXITCODE -ne 0) { throw 'Docker connector state is unavailable.' }
    if ($named.Count) { throw 'Stop the competition Named Tunnel before switching profiles.' }

    # The initial origin accepts only a reserved hostname while the protected URL is allocated.
    $pendingOrigin = 'https://secubuzz-quick-pending.invalid'
    Set-QuickOrigin $pendingOrigin
    $resolved = docker @compose config --format json
    if ($LASTEXITCODE -ne 0) { throw 'Could not resolve the competition Compose configuration.' }
    $plan = ($resolved -join "`n") | ConvertFrom-Json
    if ($plan.name -ne 'secubuzz-competition' -or $plan.volumes.'competition-data'.name -ne 'secubuzz-competition-data' -or
        @($plan.services.app.ports | Where-Object { $_.host_ip -ne '127.0.0.1' }).Count) {
        throw 'Quick Tunnel must use the existing isolated competition project and volume.'
    }
    $promotionStarted = $true
    docker @compose up -d --no-build --wait app
    if ($LASTEXITCODE -ne 0) { throw 'The competition app did not become healthy.' }
    Confirm-RegistrationClosed $pendingOrigin

    $flags = @('tunnel', '--no-autoupdate', '--output', 'json', '--url', 'http://app:8080')
    foreach ($email in $emails) { $flags += @('--allowed-mail', $email) }
    $connectorStarted = $true
    docker @compose run --detach --no-deps --rm --name $connector quick-tunnel @flags | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Protected Quick Tunnel startup failed.' }

    $origin = $null
    for ($attempt = 0; $attempt -lt 45; $attempt++) {
        $ErrorActionPreference = 'Continue'
        try { $logs = (docker logs $connector 2>&1 | Out-String) }
        finally { $ErrorActionPreference = 'Stop' }
        if ($LASTEXITCODE -ne 0) { throw 'The Quick Tunnel connector stopped before confirming protection.' }
        if ($logs -match 'Your protected quick Tunnel has been created!' -and
            $logs -match "Allowed recipients: $($emails.Count) address(?:es)?\s*\|" -and
            $logs -match 'Local origin: http://app:8080/?\s*\|') {
            $urls = @([regex]::Matches($logs, "\|\s*($originPattern)\s*\|") | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique)
            if ($urls.Count -eq 1) { $origin = $urls[0]; break }
        }
        Start-Sleep -Seconds 1
    }
    if (-not $origin) { throw 'The connector did not report one protected HTTPS hostname and the expected roster count.' }

    Set-QuickOrigin $origin
    docker @compose up -d --no-build --wait app
    if ($LASTEXITCODE -ne 0) { throw 'The app did not accept the generated HTTPS origin.' }
    Confirm-RegistrationClosed $origin
    "Protected Quick Tunnel: $origin"
    'Run the operator browser acceptance before sharing the URL.'
} catch {
    if ($connectorStarted) {
        $running = @(docker ps --filter "name=^/$connector$" --filter 'label=com.docker.compose.project=secubuzz-competition' --filter 'label=com.docker.compose.service=quick-tunnel' --format '{{.Names}}')
        if ($LASTEXITCODE -ne 0) { throw 'Quick Tunnel preparation failed and connector state could not be verified. Keep the URL private.' }
        if ($running -contains $connector) {
            docker stop $connector | Out-Null
            if ($LASTEXITCODE -ne 0) { throw 'Quick Tunnel preparation failed and the connector could not be stopped. Do not share its URL.' }
        }
    }
    if ($promotionStarted) {
        docker compose -f compose.cloudflare.yaml up -d --no-build --wait app
        if ($LASTEXITCODE -ne 0) { Write-Warning 'The competition app did not return to its rehearsal configuration.' }
    }
    throw
} finally {
    if ($lock) { $lock.Dispose() }
    Pop-Location
}
