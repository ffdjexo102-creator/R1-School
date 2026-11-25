# R1 University — mobile app

The native client for R1 University: **Expo SDK 58 + React Native 0.88 + TypeScript (strict) + Expo Router**, talking to the **same Supabase project and the same Next.js API** the web product uses. It is an **Android-first** build: the primary target is a signed APK/AAB, with iOS configured from the same codebase.

## What is actually here

| Area | Status | Notes |
|---|---|---|
| Expo Router navigation, protected routes | **implemented** | Typed routes + predictive back gesture + RTL-aware layout |
| Email + Google auth against Supabase | **implemented** | PKCE OAuth (`r1university://` & `auth-callback`) + auto 401 refresh |
| Persistent session (Android Keystore) | **implemented** | Chunked `expo-secure-store`, `credentials: 'omit'` cookie isolation |
| Design system (tokens, light/dark, components) | **implemented** | Shared R1 visual tokens, system/light/dark modes, responsive spacing |
| Dashboard, Profile, Settings | **implemented** | Real Supabase data, `update_my_profile` RPC, camera/gallery avatar upload |
| Plans & entitlement (`/api/plans/*`) | **integrated** | Bearer token auth + checkout/management Custom Tabs handoff |
| Localisation `en` / `fr` / `ar` incl. RTL | **implemented** | Dynamic RTL layout direction and locale switcher |
| Course Generator (`/courses`) | **implemented** | 4 modes (Course → `/lessons/new`, Dialogue, Exam/Quiz + PDF, 5-step Script) |
| Lessons (`/lessons/*`) | **implemented** | Search, creation, idempotent blueprint + part generation, delete, Welcome gate |
| Assessments (`/assessments`) | **implemented** | Start/resume, question-by-question flow, server scoring & verdict |
| Study Assistant (`/assistant`) | **implemented** | 5 personas, image & PDF multimodal attachments (12 MB limit), copy reply |
| Community (`/community/*`) | **implemented** | Search, Saved bookmarks, up to 4 photos, likes, share, delete, reporting, Realtime |
| Chat & Friends (`/chat/*`) | **implemented** | DM/group creation, friends/requests, photos, signed audio handoff, delete, Realtime + NetInfo resync |
| Progress (`/progress`) | **implemented** | Level, XP total, leaderboard, XP ledger |
| Presentation Studio (`/presentations`, `/presentation/[id]`) | **integrated** | Deck CRUD, AI agent, checkpoints, sandboxed WebView slides, share link, HTML export |
| Simulation Library (`/lab`, `/lab/[simId]`) | **integrated** | 109 offline-searchable PhET simulations in WebView + browser handoff for CAD/Circuits/Destruction |
| R1Tube (`/r1tube/*`) | **integrated** | Discovery, watch page, comments, reactions, subscriptions, history, liked, Watch Later |
| Notifications (`/notifications`) | **implemented** | Live `notifications` center + Android local alerts with tap deep linking |
| Faculty & Admin (`/staff`) | **integrated** | Role-gated (`teacher`, `admin`, `super_admin`) evaluation queue & report count + Web console links |

The authoritative runtime map is `src/features/registry.ts`, and dashboard tiles read directly from that registry.

### Documented mobile vs web boundaries

- **Lessons & Community** — Structured Web Paper metadata editing (abstract/citations) stays on the web.
- **Chat** — Voice-note playback uses signed URLs; live microphone audio recording uses the external web audio handler (`RECORD_AUDIO` is explicitly stripped from Android).
- **Presentation Studio** — Library CRUD, quick slide edits, version restore, AI agent (`discuss`/`design`/`apply`), viewer share links, and HTML export work natively; the multi-pane raw IDE code editor (`src/features/presentations/ide/*`) stays on the web.
- **Simulation Library** — All 109 PhET HTML5 simulations run offline-indexed via `react-native-webview` (with `phet.colorado.edu` fallback); desktop WebGL/WASM CAD, Circuit Lab, and Physics Destruction studios open via Chrome Custom Tabs.
- **R1Tube & Staff** — Viewing/engagement and faculty evaluation queues work in-app; teacher video upload/transcoding and destructive admin actions hand off to the web console.
- **Notifications** — Uses live Supabase Realtime channels plus native local notifications (`enableRemoteNotifications: false`) without introducing an unbacked FCM push-token server endpoint.

## Requirements

- Node 20+
- The Expo toolchain (`npx expo ...`); no global install needed
- For Android: either an emulator/device with a development build, or an Expo account for a cloud EAS build
- A device/simulator (Expo Go is **not** enough — `expo-secure-store` is an SDK 58 module and needs a development build), or run `npx expo start --web` for a quick smoke test

## Setup

```bash
cd mobile
npm install
```

Copy `.env.example` to `.env.local` and fill it in. Every variable is **public** (`EXPO_PUBLIC_*` is inlined into the bundle by design, exactly like the web `NEXT_PUBLIC_*` values):

```bash
# Supabase project URL (defaults to the R1 project if omitted)
EXPO_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
# Publishable / anon key — RLS is the security boundary
EXPO_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_...
# Origin of the deployed Next.js app — plans, lessons, presentations, assistant
EXPO_PUBLIC_R1_API_ORIGIN=https://r1-univercity.vercel.app
```

`EXPO_PUBLIC_R1_API_ORIGIN` defaults to `https://r1-univercity.vercel.app` when unset, so a fresh clone talks to production without configuration. Point it at a preview deployment or `http://10.0.2.2:3000` (the Android emulator's alias for your host machine) to develop against a local Next.js server.

**Never** put `SUPABASE_SERVICE_ROLE_KEY` (or any provider secret) in `.env.local` or anywhere under `mobile/`. Only the publishable key belongs in a client bundle.

### How authenticated API calls work

Supabase-native screens (community, progress, chat, lessons reads) call Supabase directly with the user's JWT and are protected by RLS.

LLM-backed routes (`/api/lessons/*`, `/api/ai/chat`, presentations) are cookie-authenticated on the web. `src/features/shared/r1fetch.ts` bridges that: it reconstructs the session cookie from the current Supabase session and sends it to the Next.js route. Provider keys therefore never reach the phone.

## Run

```bash
npx expo start              # dev server (scan QR for a dev build)
npx expo start --android    # Android emulator
npx expo start --ios        # iOS simulator
npx expo start --web        # browser (fastest smoke test)
```

A native dev build is required for SecureStore:

```bash
npx expo run:android        # local build (needs Android Studio)
npx expo run:ios            # local build (needs Xcode)
# or in the cloud:
npx eas-cli@latest build --profile development --platform android
```

## Build the Android app

`app.json` already declares `com.r1university.mobile`, version code 1 and the Android adaptive icon. `eas.json` defines two profiles:

| Profile | Output | Use |
|---|---|---|
| `preview` | APK (`buildType: apk`), internal distribution | Sideload onto a phone to test |
| `production` | AAB (`buildType: app-bundle`), auto-incremented version | Upload to Google Play |

```bash
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile preview    # → APK link
npx eas-cli@latest build --platform android --profile production # → AAB for Play
```

No Android Studio or SDK is needed for the EAS path — the build runs in the cloud. The first run will ask you to link a project / create the signing keystore; let EAS generate and store it.

### Local Android APK build (Debug + Signed Release)

For reproducible local Debug & R8-minified signed Release APK builds (Temurin JDK `17` + Android SDK `platforms;android-37.0`, `build-tools;37.0.0`, `ndk;27.1.12297006`, `cmake;3.31.6`):

```powershell
# 1. Generate local gitignored PKCS12 release keystore under mobile/.signing/
powershell -ExecutionPolicy Bypass -File scripts\generate-release-keystore.ps1

# 2. Prebuild (if needed), build Debug + Release APKs, and verify via aapt2 + apksigner
powershell -ExecutionPolicy Bypass -File scripts\build-android.ps1
```

Outputs are written to gitignored `mobile/builds/r1-university-debug.apk` and `mobile/builds/r1-university-release.apk`. See [`../docs/android/BUILD_AND_INSTALL.md`](../docs/android/BUILD_AND_INSTALL.md) for toolchain prerequisites, script flags (`-DebugOnly`, `-ReleaseOnly`, `-Clean`, `-Architectures`), Windows CMake `3.31.6` handling, and ADB installation steps.

`android/`, `ios/`, `.signing/`, and `builds/` are **not** committed: `android/` is generated by Continuous Native Generation from `app.json` and config plugins. Never hand-edit generated native directories or commit keystores.

## Verify

All four commands are expected to pass on a clean checkout:

```bash
npm run typecheck   # tsc --noEmit          → 0 errors
npm run lint        # expo lint             → 0 problems
npm test            # jest                  → unit suites
npm run doctor      # expo-doctor           → dependency/config checks
```

A full Metro bundle is the strongest check that the route graph and imports are sound:

```bash
npx expo export --platform android --output-dir dist   # → Hermes bytecode
```

## Project layout

```
mobile/
  src/
    app/                     # Expo Router — every file here is a route
      _layout.tsx            # providers, splash gate, Stack.Protected
      index.tsx              # redirects to /dashboard or /sign-in
      +not-found.tsx
      (auth)/                # public: sign-in, sign-up, reset-password
    (app)/                 # authenticated shell
      (tabs)/              # dashboard, lessons, assistant, community, profile
      lessons/new.tsx      # + lessons/[id].tsx
      community/new.tsx    # + community/[postId].tsx
      chat.tsx             # + chat/new.tsx, chat/[roomId].tsx
      courses.tsx presentations.tsx presentation/[id].tsx
      lab.tsx lab/[simId].tsx assessments.tsx
      r1tube/              # index, [id], channel/[id], library, history, liked, later, subscriptions
      progress.tsx plans.tsx notifications.tsx staff.tsx
      settings.tsx update-password.tsx
  design/                  # tokens, theme provider, components (the design system)
  features/                # feature registry + feature-scoped components and API wrappers
    courses/               # course-api.ts, CourseDocumentView.tsx
    lab/                   # simulations.ts (109 PhET sims), catalog.ts
    lessons/               # lesson-api.ts (cookie-bridge wrappers)
    presentations/         # deck-api.ts, DeckEditor.tsx, SlidePreview.tsx
    community/             # ChipRow, PostCard
    shared/                # r1fetch.ts (session-cookie bridge)
  lib/
    api/                   # Next.js API client (bearer token) + AppError + plans contract
    auth/                  # AuthProvider, profile helpers, error mapping, deep links
    i18n/                  # en/fr/ar catalogues, provider, direction
    native/                # media pickers (image/PDF/camera), binary helpers
    net/                   # connectivity provider + offline banner
    notifications/         # local notification channel & tap deep linking
    routing/               # route constants, pure route policy, typed navigation helpers
    storage/               # non-secret preferences (theme, locale)
    supabase/              # client, env, keystore session storage, social + lessons data layers
    hooks/                 # useAsyncData (loading/error/refresh/offline state machine)
    config/                # app-wide constants
  components/              # app-level composites (AuthShell, FeaturePlaceholder)
```

Rules that keep the structure honest:

- **Only route files live in `src/app/`.** Components, hooks and data live outside it.
- **No hard-coded colours, sizes or gaps** — read `useTheme()` and the scales in `src/design/tokens.ts`.
- **No invented tables, RPCs or API routes.** See the contract doc for what is verified.
- **No automatic AI spend.** Opening a lesson never calls the model; planning and part generation are explicit actions.

## Documentation

- [`../docs/android/ARCHITECTURE.md`](../docs/android/ARCHITECTURE.md) — Phase 0/1 assessment, architecture selection, and shared platform sync model.
- [`../docs/android/FEATURE_COMPATIBILITY_MATRIX.md`](../docs/android/FEATURE_COMPATIBILITY_MATRIX.md) — module-by-module Web vs Android feature parity and documented limitations.
- [`../docs/android/SECURITY_ASSESSMENT.md`](../docs/android/SECURITY_ASSESSMENT.md) — secret hygiene, Keystore persistence, OkHttp isolation, RLS, and APK permission audit.
- [`../docs/android/BUILD_AND_INSTALL.md`](../docs/android/BUILD_AND_INSTALL.md) — local JDK 17 / Android SDK setup, keystore generation, Debug & Release APK builds, and installation.
- [`../docs/android/TEST_REPORT.md`](../docs/android/TEST_REPORT.md) — verified tests, APK `aapt2`/`apksigner` checks, Web Vitest Exit Code 1 investigation, and blocked live-device tests.
- [`../docs/expo-mobile-agent-contract.md`](../docs/expo-mobile-agent-contract.md) — conventions, file ownership, run/validate steps, anti-overlap rules.
- `src/features/registry.ts` — what exists, and what each surface supports.
- `../_parallel-scaffold-archive/mobile-parallel-scaffold/README.md` — a second, incompatible scaffold archived outside `mobile/`.
