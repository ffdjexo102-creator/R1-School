# R1 University — Android Verification & Test Report

This report records the exact verification results, APK artifact checks, Web regression analysis, blocked runtime checks, and known compatibility boundaries observed for **R1 University Android** (`com.r1university.mobile`, `mobile/`).

---

## 1. Passed Checks

### 1.1 Mobile Static Analysis, Unit Tests & Project Health (`mobile/`)
Executed after all code and build-script edits (`task-1131`):

| Check | Command | Result |
|---|---|---|
| **TypeScript strict check** | `npm run typecheck` (`tsc --noEmit`) | **Passed** — `0` errors |
| **ESLint check** | `npm run lint` (`expo lint`) | **Passed** — `0` errors, `0` warnings |
| **Jest unit suites** | `npm test` (`jest --passWithNoTests`) | **Passed** — `20/20` suites, `215/215` tests (`8.336 s`) |
| **Expo Doctor** | `npm run doctor` (`npx --yes expo-doctor`) | **Passed** — `20/20` checks, `No issues detected!` |
| **Client secret scan** | Grep over `mobile/src/**/*.{ts,tsx}` & `mobile/app.json` | **Passed** — `0` matches for service-role keys, provider keys, or unencrypted `AsyncStorage` session persistence |

Previously verified bundle compilation prior to Gradle assembly:
- **`npx expo export --platform android --output-dir dist`**: **Passed** — bundled `1,988` modules into `5.7 MB` Hermes `.hbc` bytecode cleanly (`dist/` cleaned afterward). Both Debug and Release APKs also executed Metro/Hermes JS bundling inside Gradle `:app:assembleDebug` and `:app:assembleRelease`.

### 1.2 Native Android Toolchain, Build & Signed APK Verification (`mobile/builds/`)
Executed cleanly via `powershell -ExecutionPolicy Bypass -File mobile\scripts\build-android.ps1` (exit code `0`):

| Artifact / Check | Result & Verified Details |
|---|---|
| **Toolchain** | Temurin OpenJDK `17.0.21.1+2`, Android SDK `platforms;android-37.0`, `build-tools;37.0.0`, `platform-tools` `37.0.3`, `ndk;27.1.12297006`, `cmake;3.31.6` (`ninja 1.12.1`), Gradle `9.4.1`, AGP `9.2.1` |
| **Debug APK Build** (`:app:assembleDebug`) | **Passed** (`BUILD SUCCESSFUL in 19m 14s`, `400` tasks: `113` executed, `287` up-to-date) → `mobile/builds/r1-university-debug.apk` (`117,504,689` bytes / `112.06 MB`) |
| **Release APK Build** (`:app:assembleRelease`) | **Passed** (`BUILD SUCCESSFUL in 31m 19s`, `655` tasks: `603` executed, `52` up-to-date, R8 minification & `lintVitalAnalyzeRelease` passed) → `mobile/builds/r1-university-release.apk` (`50,625,729` bytes / `48.28 MB`) |
| **`aapt2 dump badging` (Debug & Release)** | **Passed** — `package: name='com.r1university.mobile' versionCode='1' versionName='1.0.0' compileSdkVersion='37'`, `minSdkVersion:'24'`, `targetSdkVersion:'36'`, `application-label:'R1 University'`, `native-code: 'arm64-v8a' 'armeabi-v7a'` |
| **`apksigner verify` (Debug APK)** | **Passed** — `Verifies` (APK Signature Scheme v2), `CN=Android Debug`, SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c` |
| **`apksigner verify` (Release APK)** | **Passed** — `Verifies` (APK Signature Scheme v2), `CN=R1 University, OU=Mobile Engineering, O=R1 University, L=Casablanca, C=MA`, RSA `2048`-bit, SHA-256 `d2d884ee2967812d5cee3b7ae5ad38b69794e395a17e7a6f8c9036ae40b5ba70`, SHA-1 `1714299c3d378bc21a2001e6648510789071e7fb` |
| **APK permission audit (`aapt2 dump badging`)** | **Passed** — `RECORD_AUDIO`, location, contacts, and call logs are **absent**; `READ_EXTERNAL_STORAGE` and `WRITE_EXTERNAL_STORAGE` are capped at `maxSdkVersion='32'` |

### 1.3 Web Platform Preservation (`src/` & Root)
- **Root TypeScript (`npm run typecheck`)**: **Passed** (`0` errors).
- **Root Vitest passing suites**: `267/275` test files passed (`2,913/2,994` tests passed).
- **Web isolation**: Zero files modified by this Android work under `src/`, `desktop/`, `wrangler.jsonc`, `next.config.mjs`, `firebase.json`, or root `package.json` (`git status` contains pre-existing uncommitted changes in `src/` and `next.config.mjs` from prior repo work, untouched by this engineering effort).

---

## 2. Failed Checks (Pre-Existing Web Suite Only)

No failures occurred in the mobile codebase, Android native build, or APK verification.

### Root Vitest Run (`npx vitest run` — Exit Code 1, 100% Pre-Existing)
Ran at repository root (`Test Files 8 failed | 267 passed (275)`, `Tests 81 failed | 2913 passed (2994)`). Direct verification confirmed all 8 failing test files are pre-existing and unrelated to Android work:

1. **6 files failing under Node `v26.13.0` `--localstorage-file` behavior** (verified directly: all `6` files pass `86/86` tests when `NODE_OPTIONS="--localstorage-file=<tmp>"` is set):
   - `src/lib/phet/experiences.test.ts`
   - `src/context/auth-session-recovery.test.tsx`
   - `src/components/r1tube/R1TubeShell.test.tsx`
   - `src/components/quick-note/__tests__/quick-note.test.tsx`
   - `src/features/presentations/minimized-agent.test.tsx`
   - `src/features/settings/settings.test.tsx`
2. **1 DOM query ambiguity (`src/features/presentations/workspace.test.tsx`, 1/10 tests)**: pre-existing `TestingLibraryElementError: Found multiple elements with the text: Slide` (`<h3>Slide</h3>` and `<option value="slide">Slide</option>`).
3. **1 test timeout (`src/lib/plans/entitlements.test.ts`, 1/8 tests)**: pre-existing 30s timeout on `FREE when no subscription row`.

---

## 3. Blocked Checks (Not Executed on Live Device / Emulator)

`adb.exe devices -l` returned an empty device list (`List of devices attached` with zero devices/emulators online). Consequently, the following runtime verification items were **not executed on live Android hardware or an emulator** and remain **Blocked**:

- Fresh APK installation (`adb install -r`) and cold startup / splash transition on Debug & R8-minified Release builds
- Live email sign-in, Google OAuth (`r1university://` & `https://r1-univercity.vercel.app/auth-callback`) round-trip, token expiration/refresh recovery, and Keystore session persistence across app termination
- End-to-end navigation telemetry, Android system back / predictive back gesture, keyboard inset (`adjustResize`), portrait/landscape rotation, and multi-screen sizing
- Live end-to-end Web ↔ Android Realtime messaging, community publishing, notification tray delivery (`expo-notifications`), and tap deep-linking
- Runtime permission prompts, camera capture, document/image uploads to Supabase Storage, signed downloads, and offline → online NetInfo reconnect resynchronization
- Live AI requests (`/api/ai/chat`, `/api/lessons/*`, `/api/courses/*`, `/api/presentations/*`) and WebView rendering of interactive PhET sims on hardware WebView

---

## 4. Not Applicable

- **Desktop application work**: Excluded by mission constraints (`desktop/` untouched).
- **Apple iOS native `.ipa` build**: Out of scope on Windows host (`mobile/ios/` not built).
- **Production database migrations / server mutations**: Not applicable (all Android features reuse existing schema, RPCs, storage buckets, and `/api/*` endpoints).

---

## 5. Known Limitations & Follow-Ups

1. **`SYSTEM_ALERT_WINDOW` template permission**: Expo's base Android manifest template declares `android.permission.SYSTEM_ALERT_WINDOW` in both Debug and Release APKs (`aapt2 dump badging` confirmed). It is not used or requested at runtime; add `"android.permission.SYSTEM_ALERT_WINDOW"` to `expo.android.blockedPermissions` in `mobile/app.json` before Google Play production submission.
2. **Local self-signed release keystore**: Generated locally in gitignored `mobile/.signing/r1-release.keystore` (`CN=R1 University`). Before Play Store release, replace with your organization's managed Play App Signing / upload keystore.
3. **Specialized desktop WebGL/WASM workspaces**: Circuit Lab, 3D CAD Studio, and Physics Destruction WASM Lab open in Chrome Custom Tabs via `expo-web-browser`; multi-pane raw presentation IDE code editing and academic Paper metadata creation remain on the web client.
4. **Audio recording & remote background FCM push**: Voice notes play cleanly via signed URLs in Android chat, while live microphone recording hands off to the web client (`RECORD_AUDIO` removed). Android notifications use Realtime-backed local alerts (`enableRemoteNotifications: false`) because adding a server-side FCM token registry endpoint was outside existing backend contracts.
