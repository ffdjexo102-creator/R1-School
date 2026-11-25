<#
.SYNOPSIS
  Reproducible local Android build and verification script for R1 University.
.DESCRIPTION
  Pins Temurin JDK 17 and Android SDK, runs Expo prebuild if needed, wires the
  gitignored PKCS12 release keystore (`mobile/.signing/keystore.properties`),
  builds Debug and/or signed Release APKs, copies outputs into `mobile/builds/`,
  and verifies badging + APK signatures using `aapt2` and `apksigner`.
#>

param(
  [switch]$Clean,
  [switch]$DebugOnly,
  [switch]$ReleaseOnly,
  [string]$Architectures = 'arm64-v8a,armeabi-v7a',
  [string]$HostsFile
)

$ErrorActionPreference = 'Stop'

if ($DebugOnly -and $ReleaseOnly) {
  throw 'Pass either -DebugOnly or -ReleaseOnly, not both.'
}

$MobileRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$AndroidDir = Join-Path $MobileRoot 'android'
$BuildsDir = Join-Path $MobileRoot 'builds'
$SigningProps = Join-Path $MobileRoot '.signing\keystore.properties'

# Pin JDK 17 (Expo SDK 58 / KSP kotlin.jvmToolchain(17) requires JDK 17).
$ScoopJdk17 = Join-Path $env:USERPROFILE 'scoop\apps\temurin17-jdk\current'
if (Test-Path (Join-Path $ScoopJdk17 'bin\java.exe')) {
  $env:JAVA_HOME = $ScoopJdk17
} elseif (-not ($env:JAVA_HOME -and (Test-Path (Join-Path $env:JAVA_HOME 'bin\java.exe')))) {
  throw 'JDK 17 not found. Install temurin17-jdk or set JAVA_HOME.'
}
$env:PATH = "$(Join-Path $env:JAVA_HOME 'bin');$env:PATH"

$ErrorActionPreference = 'Continue'

$JavaVerOut = (cmd /c "java -version 2>&1") | Out-String
if ($JavaVerOut -notmatch '"17\.') {
  Write-Warning "Active java -version is not 17.x:`n$JavaVerOut"
}
$ErrorActionPreference = 'Stop'

# Pin Android SDK.
if (-not $env:ANDROID_HOME -or -not (Test-Path $env:ANDROID_HOME)) {
  $DefaultSdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
  if (Test-Path $DefaultSdk) {
    $env:ANDROID_HOME = $DefaultSdk
  } else {
    throw "Android SDK not found at $DefaultSdk. Install cmdline-tools, platform-tools, compileSdk and NDK first."
  }
}
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME

$ExtraJavaNet = '-Djava.net.preferIPv4Stack=true'
if ($HostsFile -and (Test-Path $HostsFile)) {
  $ExtraJavaNet = "$ExtraJavaNet -Djdk.net.hosts.file=$HostsFile"
}
$env:GRADLE_OPTS = "$ExtraJavaNet -Xmx4g -XX:MaxMetaspaceSize=1g"
$env:JAVA_OPTS = $ExtraJavaNet

Push-Location $MobileRoot
try {
  if ($Clean -or -not (Test-Path (Join-Path $AndroidDir 'app\build.gradle'))) {
    Write-Host 'Running Expo Android prebuild...'
    $env:CI = '1'
    if ($Clean) {
      npx expo prebuild --platform android --clean
    } else {
      npx expo prebuild --platform android
    }
    if ($LASTEXITCODE -ne 0) {
      throw "expo prebuild failed with exit code $LASTEXITCODE"
    }
  }

  # Ensure local.properties points Gradle to ANDROID_HOME with escaped colons/slashes.
  $EscapedSdk = ($env:ANDROID_HOME -replace '\\', '/') -replace '^([A-Za-z]):', '$1\:'
  "sdk.dir=$EscapedSdk" | Set-Content -Path (Join-Path $AndroidDir 'local.properties') -Encoding ASCII

  # Idempotently wire release signing config into generated app/build.gradle.
  $AppGradlePath = Join-Path $AndroidDir 'app\build.gradle'
  $AppGradle = Get-Content -Raw -Path $AppGradlePath
  if ($AppGradle -notmatch 'R1_RELEASE_SIGNING_WIRED') {
    $SigningPrelude = @'
// R1_RELEASE_SIGNING_WIRED
def r1KeystoreProps = new Properties()
def r1KeystorePropsFile = file('../../.signing/keystore.properties')
if (r1KeystorePropsFile.exists()) {
    r1KeystorePropsFile.withInputStream { r1KeystoreProps.load(it) }
}
'@
    $ReleaseSigningConfig = @'
        release {
            if (r1KeystorePropsFile.exists()) {
                storeFile file(r1KeystoreProps.getProperty('storeFile'))
                storePassword r1KeystoreProps.getProperty('storePassword')
                keyAlias r1KeystoreProps.getProperty('keyAlias')
                keyPassword r1KeystoreProps.getProperty('keyPassword')
            }
        }
'@
    $AppGradle = $AppGradle -replace '(\r?\n)([ \t]*signingConfigs\s*\{)', "`$1$SigningPrelude`$1`$2"
    $AppGradle = $AppGradle -replace "(keyPassword 'android'\r?\n[ \t]*\})", "`$1`n$ReleaseSigningConfig"
    $AppGradle = $AppGradle -replace '(buildTypes\s*\{[\s\S]*?\brelease\s*\{[\s\S]*?)signingConfig signingConfigs\.debug', '${1}signingConfig r1KeystorePropsFile.exists() ? signingConfigs.release : signingConfigs.debug'
    if ($AppGradle -notmatch 'signingConfigs\.release' -or $AppGradle -notmatch 'r1KeystorePropsFile\.exists') {
      throw "Failed to wire release signingConfig into $AppGradlePath"
    }
    [System.IO.File]::WriteAllText($AppGradlePath, $AppGradle, [System.Text.UTF8Encoding]::new($false))
    Write-Host 'Wired release signingConfig into android/app/build.gradle.'
  }

  if (-not $DebugOnly) {
    if (-not (Test-Path $SigningProps)) {
      throw "Missing $SigningProps. Run mobile/scripts/generate-release-keystore.ps1 before building a Release APK."
    }
  }

  $GradleArgs = @('--no-daemon')
  if ($Architectures -and $Architectures -ne 'all') {
    $GradleArgs += "-PreactNativeArchitectures=$Architectures"
  }

  # Use SDK CMake 3.3x when installed (bundled Ninja supports Windows long paths)
  # plus CMAKE_OBJECT_PATH_MAX=180 via ExpoRootProjectPlugin Gradle properties.
  $CmakeRoot = Join-Path $env:ANDROID_HOME 'cmake'
  $DetectedCmake = $null
  if (Test-Path $CmakeRoot) {
    $DetectedCmake = Get-ChildItem $CmakeRoot -Directory |
      Where-Object { $_.Name -match '^3\.3' -and (Test-Path (Join-Path $_.FullName 'bin\cmake.exe')) } |
      Sort-Object { [version]$_.Name } -Descending |
      Select-Object -First 1 -ExpandProperty Name
  }
  if ($DetectedCmake) {
    Write-Host "Using Android SDK CMake $DetectedCmake with -Pexpo.android.cmakeObjectPathMax=180"
    $GradleArgs += "-Pandroid.cmakeVersion=$DetectedCmake"
  }
  $GradleArgs += '-Pexpo.android.cmakeObjectPathMax=180'

  # Clean stale .cxx caches only if they reference a different CMake version.
  $StaleCxx = @(
    (Get-Item (Join-Path $AndroidDir 'app\.cxx') -ErrorAction SilentlyContinue),
    (Get-ChildItem (Join-Path $MobileRoot 'node_modules\*\android\.cxx') -Directory -ErrorAction SilentlyContinue),
    (Get-ChildItem (Join-Path $MobileRoot 'node_modules\@*\*\android\.cxx') -Directory -ErrorAction SilentlyContinue)
  ) | Where-Object { $_ }
  foreach ($dir in $StaleCxx) {
    $isMismatch = Get-ChildItem $dir.FullName -Filter 'CMakeCache.txt' -Recurse -File -ErrorAction SilentlyContinue |
      Where-Object {
        $raw = Get-Content -Raw $_.FullName
        ($DetectedCmake -and ($raw -notmatch ([regex]::Escape("cmake/$DetectedCmake")) -and $raw -notmatch ([regex]::Escape("cmake\$DetectedCmake")))) -or
        ($raw -match 'CMAKE_OBJECT_PATH_MAX[^=]*=1024')
      }
    if ($isMismatch) {
      Write-Host "Cleaning stale CMake cache: $($dir.FullName)"
      Remove-Item -Recurse -Force $dir.FullName
    }
  }

  Push-Location $AndroidDir
  try {
    if (-not $ReleaseOnly) {
      Write-Host 'Building Debug APK (:app:assembleDebug)...'
      $ErrorActionPreference = 'Continue'
      & .\gradlew.bat ':app:assembleDebug' @GradleArgs
      $gradleCode = $LASTEXITCODE
      $ErrorActionPreference = 'Stop'
      if ($gradleCode -ne 0) {
        throw "Gradle :app:assembleDebug failed with exit code $gradleCode"
      }
    }

    if (-not $DebugOnly) {
      Write-Host 'Building Signed Release APK (:app:assembleRelease)...'
      $ErrorActionPreference = 'Continue'
      & .\gradlew.bat ':app:assembleRelease' @GradleArgs
      $gradleCode = $LASTEXITCODE
      $ErrorActionPreference = 'Stop'
      if ($gradleCode -ne 0) {
        throw "Gradle :app:assembleRelease failed with exit code $gradleCode"
      }
    }
  } finally {
    Pop-Location
  }

  New-Item -ItemType Directory -Force -Path $BuildsDir | Out-Null

  # Resolve newest build-tools directory containing aapt2 and apksigner.
  $BuildToolsRoot = Join-Path $env:ANDROID_HOME 'build-tools'
  $LatestBuildTools = Get-ChildItem $BuildToolsRoot -Directory | Sort-Object Name -Descending | Select-Object -First 1
  if (-not $LatestBuildTools) {
    throw "No build-tools directory found under $BuildToolsRoot"
  }
  $Aapt2 = Join-Path $LatestBuildTools.FullName 'aapt2.exe'
  $ApkSigner = Join-Path $LatestBuildTools.FullName 'apksigner.bat'

  function Verify-Apk([string]$ApkPath, [bool]$ExpectReleaseCert) {
    if (-not (Test-Path $ApkPath)) {
      throw "Missing expected APK at $ApkPath"
    }
    $SizeMB = [Math]::Round((Get-Item $ApkPath).Length / 1MB, 2)
    Write-Host "`n=== APK Verification: $ApkPath ($SizeMB MB) ==="
    if (Test-Path $Aapt2) {
      $ErrorActionPreference = 'Continue'
      $Badging = & $Aapt2 dump badging $ApkPath
      $aaptCode = $LASTEXITCODE
      $ErrorActionPreference = 'Stop'
      if ($aaptCode -ne 0) { throw "aapt2 failed for $ApkPath" }
      $Badging | Where-Object { $_ -match '^(package:|sdkVersion:|minSdkVersion:|targetSdkVersion:|application-label:|native-code:)' } | ForEach-Object { Write-Host $_ }
    }
    if (Test-Path $ApkSigner) {
      $ErrorActionPreference = 'Continue'
      $SigOut = (cmd /c "`"$ApkSigner`" verify --verbose --print-certs `"$ApkPath`" 2>&1") | Out-String
      $sigCode = $LASTEXITCODE
      $ErrorActionPreference = 'Stop'
      if ($sigCode -ne 0) { throw "apksigner verify failed for $ApkPath`n$SigOut" }
      Write-Host ($SigOut.Trim())
      if ($ExpectReleaseCert -and ($SigOut -match 'CN=Android Debug')) {
        throw "SECURITY ERROR: Release APK $ApkPath was signed with Android Debug key instead of release keystore!"
      }
    }
  }

  if (-not $ReleaseOnly) {
    $SrcDebug = Join-Path $AndroidDir 'app\build\outputs\apk\debug\app-debug.apk'
    $DstDebug = Join-Path $BuildsDir 'r1-university-debug.apk'
    Copy-Item -Force $SrcDebug $DstDebug
    Verify-Apk $DstDebug $false
  }

  if (-not $DebugOnly) {
    $SrcRelease = Join-Path $AndroidDir 'app\build\outputs\apk\release\app-release.apk'
    $DstRelease = Join-Path $BuildsDir 'r1-university-release.apk'
    Copy-Item -Force $SrcRelease $DstRelease
    Verify-Apk $DstRelease $true
  }

  Write-Host "`nBuild and verification complete!"
} finally {
  Pop-Location
}
