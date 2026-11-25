# R1 University — Android Build, Signing & Installation Guide

This guide documents the reproducible local Android toolchain, release signing workflow, APK build pipeline, verification checks, and installation procedures for **R1 University Android** (`mobile/`, package `com.r1university.mobile`).

---

## 1. Verified Local Toolchain & Build Environment

| Component | Verified Version / Location | Notes |
|---|---|---|
| **JDK** | Eclipse Temurin OpenJDK `17.0.21.1+2` (`%USERPROFILE%\scoop\apps\temurin17-jdk\current`) | Required: Expo SDK 58 / KSP (`kotlin.jvmToolchain(17)`) fails under JDK 25+ |
| **Android SDK Root** | `%LOCALAPPDATA%\Android\Sdk` | `ANDROID_HOME` and `ANDROID_SDK_ROOT` pinned automatically by `mobile/scripts/build-android.ps1` |
| **Command-Line Tools & Platform Tools** | `cmdline-tools;latest`, `platform-tools` `37.0.3` (`adb.exe`) | SDK licenses accepted |
| **Build Tools** | `build-tools;37.0.0` (`aapt2.exe`, `apksigner.bat`) & `build-tools;36.0.0` | Latest installed `build-tools` is used for APK verification |
| **SDK Platform** | `platforms;android-37.0` (`compileSdk = 37`, `targetSdk = 36`, `minSdk = 24`) | Matches Expo SDK 58 / RN `0.88.1` `libs.versions.toml` |
| **NDK** | `ndk;27.1.12297006` | Used to build Fabric / TurboModules / Reanimated / Worklets / Screens |
| **CMake & Ninja** | `cmake;3.31.6` (`ninja 1.12.1`) & `cmake;3.22.1` | CMake `3.31.6` is selected via `-Pandroid.cmakeVersion=3.31.6` on Windows |
| **Gradle & AGP** | Gradle `9.4.1`, AGP `9.2.1`, Kotlin `2.2.10`, KSP `2.2.10-2.0.2` | Configured via `mobile/android/gradle/wrapper/gradle-wrapper.properties` |
| **Mobile Framework** | Expo `~58.0.26`, React Native `0.88.1` (New Architecture + Hermes + R8 release minification) | React `19.3.0`, TypeScript `~6.0.3` |

### Windows Long-Path & Network Prerequisites
1. **Windows Long Paths**: Registry `HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem\LongPathsEnabled` is enabled (`1`). AGP's default CMake `3.22.1` ships a `ninja.exe` without long-path support, which fails on deeply nested C++ paths under `mobile/node_modules/*/android/.cxx`. Installing SDK `cmake;3.31.6` (bundled with `ninja 1.12.1`) and passing Expo's built-in Gradle properties:
   - `-Pandroid.cmakeVersion=3.31.6`
   - `-Pexpo.android.cmakeObjectPathMax=180`
   resolves native C++ compilation cleanly without custom `node_modules` patches or fragile `subst` drive hacks.
2. **Dual-Stack IPv4 Gradle Flag**: `mobile/scripts/build-android.ps1` sets `-Djava.net.preferIPv4Stack=true` on `GRADLE_OPTS` and `JAVA_OPTS` so Gradle plugin/Maven resolution avoids IPv6 socket stalls.
3. **BOM-Free UTF-8**: All generated `.properties` and `.gradle` files on Windows must be written without a UTF-8 BOM (`[System.Text.UTF8Encoding]::new($false)`), because Groovy and Java `Properties` fail on leading BOM bytes.

---

## 2. Environment Configuration (`mobile/.env.local`)

Every mobile build variable is **public** (`EXPO_PUBLIC_*` — equivalent to web `NEXT_PUBLIC_*`):

```ini
EXPO_PUBLIC_SUPABASE_URL=https://pdioqpxvgiotuhkvbchj.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<supabase-publishable-or-anon-key>
EXPO_PUBLIC_R1_API_ORIGIN=https://r1-univercity.vercel.app
```

When testing against a local Next.js server from the Android Emulator, set `EXPO_PUBLIC_R1_API_ORIGIN=http://10.0.2.2:3000`. Never place `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, or server secrets in `mobile/`.

---

## 3. Generate the Local Release Signing Keystore

From `mobile/` (or the repo root):

```powershell
powershell -ExecutionPolicy Bypass -File mobile\scripts\generate-release-keystore.ps1
```

This creates two **gitignored** files under `mobile/.signing/`:
- `mobile/.signing/r1-release.keystore` — PKCS12 RSA-2048 keystore (valid `10,000` days, alias `r1-university-release`, DN `CN=R1 University, OU=Mobile Engineering, O=R1 University, L=Casablanca, C=MA`)
- `mobile/.signing/keystore.properties` — BOM-free properties file read during `:app:assembleRelease`

Optional environment overrides (all optional; defaults generate cryptographically random 24-char secrets):
- `R1_KEYSTORE_PASSWORD`
- `R1_KEY_PASSWORD`
- `R1_KEY_ALIAS`
- Pass `-Force` to overwrite an existing keystore.

> **Security notice**: `mobile/.signing/`, `*.keystore`, `*.jks`, `mobile/android/`, and `mobile/builds/` are excluded in `mobile/.gitignore` and must never be committed. Back up your production keystore securely before publishing to Google Play.

---

## 4. Build Debug & Signed Release APKs Locally

Run the automated build & verification script from the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File mobile\scripts\build-android.ps1
```

### Supported Script Flags
- `-DebugOnly` — build and verify only `mobile/builds/r1-university-debug.apk`
- `-ReleaseOnly` — build and verify only `mobile/builds/r1-university-release.apk`
- `-Clean` — regenerate `mobile/android/` via `npx expo prebuild --platform android --clean` before building
- `-Architectures <list>` — comma-separated ABIs (default `arm64-v8a,armeabi-v7a`; pass `-Architectures all` for `armeabi-v7a,arm64-v8a,x86,x86_64`)
- `-HostsFile <path>` — optional Java hosts file override passed via `-Djdk.net.hosts.file`

### Verified Build Artifacts
The script outputs and verifies:
1. `mobile/builds/r1-university-debug.apk` — Debug build signed with Android debug certificate (`CN=Android Debug`)
2. `mobile/builds/r1-university-release.apk` — R8-minified release build (`android.enableMinifyInReleaseBuilds=true`) signed with the PKCS12 release keystore (`CN=R1 University`)

Both APKs include `arm64-v8a` and `armeabi-v7a` native libraries and Hermes AOT JS bytecode.

### Manual APK Verification Commands
`build-android.ps1` runs these automatically on every output APK:

```powershell
$BuildTools = "$env:LOCALAPPDATA\Android\Sdk\build-tools\37.0.0"

& "$BuildTools\aapt2.exe" dump badging mobile\builds\r1-university-release.apk
& "$BuildTools\apksigner.bat" verify --verbose --print-certs mobile\builds\r1-university-release.apk
```

Expected key properties:
- `package: name='com.r1university.mobile' versionCode='1' versionName='1.0.0'`
- `minSdkVersion:'24'` / `targetSdkVersion:'36'`
- `native-code: 'arm64-v8a' 'armeabi-v7a'`
- `apksigner verify` outputs `Verifies` and shows `CN=R1 University, ...` (never `CN=Android Debug`) for the Release APK.

---

## 5. Install on an Emulator or Physical Android Device

### Via ADB (USB Debugging or Emulator)
```powershell
$Adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $Adb devices -l
& $Adb install -r mobile\builds\r1-university-release.apk
& $Adb shell am start -n com.r1university.mobile/.MainActivity
```

### Direct Sideloading onto a Phone
1. Copy `mobile/builds/r1-university-release.apk` to the Android device.
2. Open the `.apk` file in the device file manager and allow "Install unknown apps" if prompted.
3. Launch **R1 University** (`com.r1university.mobile`).

---

## 6. Cloud Builds via EAS (Play Store AAB / Preview APK)

`mobile/eas.json` retains cloud build profiles using local app versioning (`appVersionSource: "local"`):
- `npx eas-cli@latest build --platform android --profile preview` → internal APK
- `npx eas-cli@latest build --platform android --profile production` → Google Play AAB (`autoIncrement: true`)

---

## 7. Versioning Workflow

To release a new Android version:
1. Update `expo.version` (semver string) and `expo.android.versionCode` (monotonically increasing integer) in `mobile/app.json`.
2. Regenerate native project files cleanly (`powershell -ExecutionPolicy Bypass -File mobile\scripts\build-android.ps1 -Clean`).
3. Verify the updated `versionCode` and `versionName` via `aapt2 dump badging`.
