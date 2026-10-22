# Bounded diagnostic: run wrangler asset upload with WRANGLER_LOG=debug,
# kill it at the first upload-failure debug dump (before any worker deploy step),
# print a redacted excerpt (account id / JWTs stripped).
$ErrorActionPreference = "Continue"
$out = "$env:TEMP\r1-debug-upload.out.txt"
$errF = "$env:TEMP\r1-debug-upload.err.txt"
Remove-Item $out, $errF -Force -ErrorAction SilentlyContinue

$env:WRANGLER_LOG = "debug"
$env:NODE_OPTIONS = '--require "C:/Users/youssouf/Downloads/Documents/Projects/School/nonamerightnow/R1 School/scripts/r1-slow-network-patch.cjs"'

$proc = Start-Process -FilePath "node" `
  -ArgumentList 'node_modules\@opennextjs\cloudflare\dist\cli\index.js', 'deploy', '--config', 'wrangler.jsonc' `
  -WorkingDirectory (Get-Location) `
  -RedirectStandardOutput $out -RedirectStandardError $errF `
  -PassThru -WindowStyle Hidden

$deadline = (Get-Date).AddMinutes(24)
$killed = $false
while ((Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 3
  $text = ""
  foreach ($f in @($out, $errF)) {
    if (Test-Path $f) { $text += [System.IO.File]::ReadAllText($f) }
  }
  if ($text -match "Asset upload failed\. Retrying") { $killed = $true; break }
  if ($text -match "Uploaded \d+ of \d+ asset") { if ($text -notmatch "Asset upload failed") { $killed = $true; break } }
  if ($proc.HasExited) { break }
}
Start-Sleep -Seconds 4   # let logger.debug(e11) flush after the retry line
if (-not $proc.HasExited) {
  & taskkill /PID $proc.Id /T /F 2>$null | Out-Null
}
Write-Output "=== capture done (killed=$killed, exited=$($proc.HasExited)) ==="

# Redact and print the diagnostic excerpt
$blob = ""
foreach ($f in @($out, $errF)) { if (Test-Path $f) { $blob += [System.IO.File]::ReadAllText($f) } }
$blob = $blob -replace "fc43319016661a62df508844fc1d9eca", "<acct>"
$blob = $blob -replace "eyJ[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+", "<jwt>"
$blob = $blob -replace "Bearer\s+\S+", "Bearer <redacted>"
$lines = $blob -split "\r?\n"
$idx = 0
for ($i = 0; $i -lt $lines.Length; $i++) { if ($lines[$i] -match "Asset upload failed\. Retrying") { $idx = $i; break } }
if ($idx -eq 0) { $idx = [Math]::Max(0, $lines.Length - 120) }
$start = [Math]::Max(0, $idx - 6)
$end = [Math]::Min($lines.Length - 1, $idx + 90)
for ($i = $start; $i -le $end; $i++) { Write-Output $lines[$i] }