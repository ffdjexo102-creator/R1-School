<#
.SYNOPSIS
  Reset a throwaway PostgreSQL container, apply the Supabase-compatible shim,
  apply migrations M1-M5, and run the P0 test suite.

.DESCRIPTION
  Local validation only. Nothing here touches production: the target is a
  disposable pgvector container listening on 127.0.0.1:$Port.

.EXAMPLE
  pwsh scripts/context-validate.ps1
  pwsh scripts/context-validate.ps1 -Keep   # do not remove the container afterwards
#>
[CmdletBinding()]
param(
    [string]$Container = "r1-ctx-test",
    [int]$Port = 55432,
    [string]$Image = "pgvector/pgvector:pg16",
    [switch]$Keep
)

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$migs = @(
    "20261031000001_context_foundation.sql",
    "20261031000002_asset_provenance.sql",
    "20261031000003_capability_layers.sql",
    "20261031000004_ai_memory_scope.sql",
    "20261031000005_registry_admin_and_jobs.sql",
    "20261031000006_asset_verification_boundary.sql"
)

function Invoke-Sql {
    param([string]$Text, [string]$Database = "postgres")
    $Text | docker exec -i $Container psql -U postgres -d $Database -v ON_ERROR_STOP=1 -q -f -
    if ($LASTEXITCODE -ne 0) { throw "psql failed for database $Database" }
}

Write-Host "== docker: (re)creating $Container" -ForegroundColor Cyan
docker rm -f $Container 2>$null | Out-Null
docker run -d --name $Container -e POSTGRES_PASSWORD=test -e POSTGRES_DB=postgres -p "${Port}:5432" $Image | Out-Null
if ($LASTEXITCODE -ne 0) { throw "docker run failed" }

# The entrypoint starts a temporary server to run its init scripts, shuts it
# down, then starts the real one. Probing with psql alone is not enough: the
# temporary server answers too, and the shim then races its shutdown. Wait for
# the SECOND "ready to accept connections" line, which only the real server emits.
$ready = $false
for ($i = 0; $i -lt 120; $i++) {
    $logs = docker logs $Container 2>&1 | Out-String
    $readyCount = ([regex]::Matches($logs, "database system is ready to accept connections")).Count
    if ($readyCount -ge 2) {
        $probe = docker exec $Container psql -U postgres -tAc "SELECT 1" 2>&1
        if ($LASTEXITCODE -eq 0 -and (($probe -join "`n").Trim() -eq "1")) { $ready = $true; break }
    }
    Start-Sleep -Milliseconds 700
}
if (-not $ready) { throw "database never became ready" }

Write-Host "== applying Supabase-compatible shim" -ForegroundColor Cyan
Invoke-Sql (Get-Content -Raw (Join-Path $repo "scripts/context-test-shim.sql"))

foreach ($m in $migs) {
    Write-Host "== applying $m" -ForegroundColor Cyan
    Invoke-Sql (Get-Content -Raw (Join-Path $repo "supabase/migrations/$m"))
}

Write-Host "== running P0 tests" -ForegroundColor Cyan
$tests = Get-Content -Raw (Join-Path $repo "scripts/context-p0-tests.sql")
$tests | docker exec -i $Container psql -U postgres -v ON_ERROR_STOP=1 -f -
$testExit = $LASTEXITCODE

if (-not $Keep) {
    Write-Host "== removing $Container" -ForegroundColor Cyan
    docker rm -f $Container | Out-Null
} else {
    Write-Host "== container kept: docker exec -it $Container psql -U postgres" -ForegroundColor Yellow
}

if ($testExit -ne 0) { throw "P0 tests failed" }
Write-Host "== OK" -ForegroundColor Green
