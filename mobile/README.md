# R1 University — mobile app

The native client for R1 University: **Expo SDK 58 + React Native 0.88 + TypeScript (strict) + Expo Router**, talking to the **same Supabase project and the same Next.js API** the web product uses. It is a foundation — the shared architecture, auth, navigation, design system and backend conventions are real and verified; individual product features are wired by a second agent (see `docs/expo-mobile-agent-contract.md`).

## What is actually here

| Area | Status |
|---|---|
| Expo Router navigation, protected routes | **implemented** |
| Email + Google auth against Supabase | **implemented** |
| Persistent session (platform keystore) | **implemented** |
| Design system (tokens, light/dark, components) | **implemented** |
| Dashboard, Profile, Settings | **implemented** (real Supabase data) |
| Plans & entitlement (`/api/plans/*`) | **integrated** (bearer token) |
| Localisation en / fr / ar incl. RTL | **implemented** |
| Lessons, Course Generator, Presentation Studio, Study Assistant, R1Tube, Community, Simulation Library, Progress | **planned** — honest placeholders, no fake data |

The authoritative list is `src/features/registry.ts`, and every screen reads its status from there rather than hard-coding claims.

## Requirements

- Node 20+
- The Expo toolchain (`npx expo ...`); no global install needed
- A device/simulator (Expo Go is **not** enough — `expo-secure-store` is an SDK 58 module and needs a development build), or run `npx expo start --web` for a quick smoke test

## Setup

```bash
cd mobile
npm install
```

Copy `.env.example` to `.env.local` and fill it in. Both variables are **public** (`EXPO_PUBLIC_*` is inlined into the bundle by design, exactly like the web `NEXT_PUBLIC_*` values):

```bash
# Supabase project URL (defaults to the R1 project if omitted)
EXPO_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
# Publishable / anon key — RLS is the security boundary
EXPO_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_...
# Origin of the deployed Next.js app, used ONLY for /api/plans/*
EXPO_PUBLIC_R1_API_ORIGIN=https://your-r1-deployment.example
```

> `EXPO_PUBLIC_R1_API_ORIGIN` has **no safe default**. Leave it unset and the app still runs; the Plans screen will say the API is not configured instead of showing invented data.

**Never** put `SUPABASE_SERVICE_ROLE_KEY` (or any provider secret) in `.env.local` or anywhere under `mobile/`. Only the publishable key belongs in a client bundle.

## Run

```bash
npx expo start              # dev server (scan QR for a dev build)
npx expo start --ios        # iOS simulator
npx expo start --android    # Android emulator
npx expo start --web        # browser (fastest smoke test)
```

A native dev build is required for SecureStore:

```bash
npx expo run:ios            # local build (needs Xcode)
npx expo run:android        # local build (needs Android Studio)
# or in the cloud:
npx eas-cli@latest build --profile development
```

## Verify

All four commands are expected to pass on a clean checkout:

```bash
npm run typecheck   # tsc --noEmit          → 0 errors
npm run lint        # expo lint             → 0 problems
npm test            # jest                  → 10 suites / 115 tests
npm run doctor      # expo-doctor           → 20/20 checks
```

A full Metro bundle is the strongest check that the route graph and imports are sound:

```bash
npx expo export --platform ios --output-dir dist   # → Hermes bytecode, ~1830 modules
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
        courses.tsx chat.tsx presentations.tsx lab.tsx
        progress.tsx plans.tsx settings.tsx update-password.tsx
    design/                  # tokens, theme provider, components (the design system)
    features/                # feature registry (status + route) — the Agent 1/2 contract
    lib/
      api/                   # Next.js API client (bearer token) + AppError + plans contract
      auth/                  # AuthProvider, profile helpers, error mapping, deep links
      i18n/                  # en/fr/ar catalogues, provider, direction
      net/                   # connectivity provider + offline banner
      routing/               # route constants, pure route policy, typed navigation helpers
      storage/               # non-secret preferences (theme, locale)
      supabase/              # client, env, keystore session storage, profile data layer
      hooks/                 # useAsyncData (loading/error/refresh/offline state machine)
      config/                # app-wide constants
    components/              # app-level composites (AuthShell, FeaturePlaceholder)
```

Rules that keep the structure honest:

- **Only route files live in `src/app/`.** Components, hooks and data live outside it.
- **No hard-coded colours, sizes or gaps** — read `useTheme()` and the scales in `src/design/tokens.ts`.
- **No invented tables, RPCs or API routes.** See the contract doc for what is verified.

## Documentation

- `docs/expo-mobile-agent-contract.md` — architecture, conventions, file ownership, run/validate steps, anti-overlap rules (read this before adding a feature).
- `src/features/registry.ts` — what exists, and what each unbuilt surface should honestly show.
- `_parallel-scaffold-archive/mobile-parallel-scaffold/README.md` — a second, incompatible scaffold that was found in this directory and quarantined (outside `mobile/`) rather than deleted.