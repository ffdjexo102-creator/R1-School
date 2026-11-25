# Generates a local PKCS12 Android release signing keystore under mobile/.signing/.
# Both mobile/.signing/ and *.keystore / *.jks are gitignored and must NEVER be committed.

param(
  [switch]$Force
)

$ErrorActionPreference = 'Stop'

$MobileRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
$SigningDir = Join-Path $MobileRoot '.signing'
$KeystorePath = Join-Path $SigningDir 'r1-release.keystore'
$PropsPath = Join-Path $SigningDir 'keystore.properties'

$Java17 = Join-Path $env:USERPROFILE 'scoop\apps\temurin17-jdk\current'
if (-not (Test-Path (Join-Path $Java17 'bin\keytool.exe'))) {
  if ($env:JAVA_HOME -and (Test-Path (Join-Path $env:JAVA_HOME 'bin\keytool.exe'))) {
    $Java17 = $env:JAVA_HOME
  } else {
    throw "JDK keytool not found. Install temurin17-jdk (scoop install temurin17-jdk) or set JAVA_HOME."
  }
}
$Keytool = Join-Path $Java17 'bin\keytool.exe'

if ((Test-Path $KeystorePath) -and (Test-Path $PropsPath) -and -not $Force) {
  Write-Host "Release keystore already exists at $KeystorePath (pass -Force to regenerate)."
  exit 0
}

New-Item -ItemType Directory -Force -Path $SigningDir | Out-Null
if ($Force) {
  if (Test-Path $KeystorePath) { Remove-Item -Force $KeystorePath }
  if (Test-Path $PropsPath) { Remove-Item -Force $PropsPath }
}

function New-RandomSecret([int]$Length = 24) {
  $chars = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  $bytes = New-Object byte[] $Length
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $rng.GetBytes($bytes)
  } finally {
    $rng.Dispose()
  }
  $out = -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
  return $out
}

$StorePass = if ($env:R1_KEYSTORE_PASSWORD) { $env:R1_KEYSTORE_PASSWORD } else { New-RandomSecret 24 }
$KeyPass = if ($env:R1_KEY_PASSWORD) { $env:R1_KEY_PASSWORD } else { $StorePass }
$Alias = if ($env:R1_KEY_ALIAS) { $env:R1_KEY_ALIAS } else { 'r1-university-release' }

& $Keytool `
  -genkeypair `
  -noprompt `
  -storetype PKCS12 `
  -keystore $KeystorePath `
  -alias $Alias `
  -keyalg RSA `
  -keysize 2048 `
  -validity 10000 `
  -storepass $StorePass `
  -keypass $KeyPass `
  -dname "CN=R1 University, OU=Mobile Engineering, O=R1 University, L=Casablanca, C=MA"

if ($LASTEXITCODE -ne 0) {
  throw "keytool failed with exit code $LASTEXITCODE"
}

$EscapedPath = ($KeystorePath -replace '\\', '/')
$PropsContent = @"
storeFile=$EscapedPath
storePassword=$StorePass
keyAlias=$Alias
keyPassword=$KeyPass
"@
[System.IO.File]::WriteAllText($PropsPath, $PropsContent, [System.Text.UTF8Encoding]::new($false))

Write-Host "Generated PKCS12 release keystore at $KeystorePath"
Write-Host "Wrote local gitignored signing config at $PropsPath"
