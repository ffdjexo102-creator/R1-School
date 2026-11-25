# R1 University — Android Architecture & Phase 0/1 Technical Assessment

## 1. Phase 0 — Repository Intelligence Summary

### 1.1 Existing Web Platform (Repository Root)
- **Framework & Runtime**: Next.js `16.4.2`, React `19.3.1`, TypeScript `5.4.3`, Tailwind CSS `3.4.1`, Vitest `4.1.10` (`274` test files under `src/`), Playwright `1.62.1`.
- **Canonical Production Origin**: `https://r1-univercity.vercel.app` (verified in `src/lib/site-config.ts` and `mobile/src/lib/supabase/env.ts`).
- **Backend & Identity**:
  - **Supabase (`pdioqpxvgiotuhkvbchj.supabase.co`)**: Primary database, authentication (`@supabase/supabase-js@2.118.0`, `@supabase/ssr@0.12.7`), Row-Level Security (RLS), `SECURITY DEFINER` RPCs (`get_my_roles`, `update_my_profile`, `get_my_welcome_profile`, `toggle_like_post`, `toggle_like_comment`, `get_or_create_direct_room`, `create_group_room`, `respond_to_friend_request`, `evaluate_project`, `resolve_report`, etc.), Realtime (`postgres_changes` on `messages`, `community_posts`, `comments`, `likes`, `notifications`, `chat_participants`, `friend_requests`), and Storage buckets (`avatars`, `chat-images`, `chat-audio`, `community-images`, plus assets/work buckets).
  - **Next.js `/api/*` Surface**: Server-side endpoints keeping provider keys (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `PRESENTATION_SHARE_SECRET`) strictly on the server:
    - Auth/CSRF: `originGuard()` (`src/lib/auth/origin.ts`) allows native clients omitting `Origin`; most `/api/*` routes use cookie session via `createServerSupabaseClient()`, while `/api/plans/me` and `/api/plans/select` also accept `Authorization: Bearer <jwt>`.
    - AI & Curriculum: `/api/ai/chat`, `/api/lessons/*`, `/api/courses/{dialogue,quiz,script,script/question}`, `/api/presentations/**`, `/api/r1/{assessment,assessments,progression,welcome/*,me,domains,review}`, `/api/r1tube/**`, `/api/files/**`, `/api/work/**`, `/api/admin/**`.
- **Browser-Specific Modules**:
  - `src/app/(lab)/lab/{cad,circuits,destruction}` and `src/components/phet/SimulationWorkspace.tsx`: 109+ PhET HTML5 simulations served from `/phet/sims/*` (`public/`), plus WebGL/Rapier WASM/CodeMirror labs.
  - Presentation Studio IDE (`src/features/presentations/ide/*`): multi-pane desktop code editor & WebGL/HTML slide stage.
  - Course Generator (`src/features/courses/*`): sanitized HTML output rendered inside a document frame.

### 1.2 Existing Mobile Foundation (`mobile/`)
- **Stack**: Expo SDK `~58.0.26` + React Native `0.88.1` + Expo Router `~58.0.32` + TypeScript (`strict`).
- **Android Manifest/Identity (`mobile/app.json`)**: `name: "R1 University"`, `package: "com.r1university.mobile"`, `scheme: "r1university"`, `version: "1.0.0"`, `versionCode: 1`, `orientation: "default"`, `predictiveBackGestureEnabled: true`.
- **Verified Baseline**: `npm run typecheck` clean (`0` errors), `npm run lint` clean (`0` problems), `npm test` passing (`15` suites / `196` tests).
- **Verified Defects & Parity Gaps Found During Phase 0 Inspection**:
  1. **Profile DB Write Regression (`mobile/src/lib/supabase/profile.ts`)**: `syncProfileToDb()` used `.from('profiles').update(..., { count: 'exact' })`, which migration `20261110000003` broke (table-level `SELECT` revoked on `profiles` → PostgREST returns `403 permission denied for table profiles`). Must migrate to `client.rpc('update_my_profile', ...)`.
  2. **Android OkHttp CookieJar Contamination & Missing 401 Refresh (`r1fetch.ts` / `client.ts`)**: `fetch()` calls lacked `credentials: 'omit'`, allowing OkHttp's internal cookie store to interfere with explicit `Cookie`/`Authorization` headers across account switches, and lacked an automatic `refreshSession()` retry on HTTP `401`.
  3. **Android Keyboard Avoidance & RTL Gaps**: `Screen.tsx` passed `behavior={undefined}` on Android inside `KeyboardAvoidingView` and omitted `softwareKeyboardLayoutMode: "resize"` in `app.json`; several screens hardcoded `flexDirection: 'row'` instead of `useI18n().direction.row`.
  4. **Dashboard Standing Placeholder**: `dashboard.tsx` rendered hardcoded `xp: 0` in `dashboard.xpToNext` and lacked Welcome gate status checks (`/api/r1/welcome/status`).
  5. **Feature Parity Gaps**:
     - `/courses` and `/lab` were honest placeholders (`FeaturePlaceholder`).
     - Notifications center & Android local notification alerts + deep links were missing.
     - Chat lacked new DM/group creation, friend discovery/requests, image attachment upload/rendering, audio message playback link, and message deletion.
     - Community lacked search, saved bookmarks, image attachment upload/rendering, post/comment deletion, and reporting.
     - Profile lacked editing display name / username / bio, native avatar camera/gallery upload, and role-gated Faculty/Admin hub (`/staff`).
     - Study Assistant lacked persona selector, image/PDF attachments, and reply copy.
     - Presentation Studio lacked native HTML export via Android Share Sheet and share-link creation.
  6. **Local Android Build Toolchain Missing**: Host had JDK 25 (`temurin25-jdk`, incompatible with Expo SDK 58 `jvmToolchain(17)`) and no Android SDK/Gradle build scripts; `mobile/package.json` `"doctor"` script failed without `npx`.

---

## 2. Phase 1 — Android Architecture Evaluation & Decision

| Criterion | Wrapped WebView Shell | Capacitor Web App | Pure Native Android (Kotlin/Compose) | **Selected: Expo SDK 58 + RN 0.88 + Sandboxed WebView Canvases** |
|---|---|---|---|---|
| **Existing Code Reuse** | 100% web UI, poor mobile UX | High web UI reuse, brittle Next SSR/RSC fit | 0% mobile UI reuse; throws away working `mobile/` app | **Maximum reuse**: builds directly on verified `mobile/` Expo Router, design system, auth, i18n, tests |
| **Feature Compatibility** | High for web pages, weak offline/native UX | Next.js SSR APIs cannot bundle statically cleanly | Full, but huge duplication of schemas/i18n/contracts | **Full parity** via direct Supabase + Bearer/Cookie bridge + WebView only for HTML slides, sanitized courses, PhET sims |
| **Native Capabilities** | Clumsy JS bridges | Good plugin ecosystem | First-class | **First-class Expo modules**: Keystore, ImagePicker, DocumentPicker, FileSystem, Sharing, Clipboard, Notifications |
| **Authentication Compatibility** | Cookie/OAuth WebView pitfalls | In-app browser + cookies | PKCE + Keystore | **PKCE + Google OAuth + Android Keystore (`expo-secure-store`)** + verified `@supabase/ssr@0.12.7` cookie bridge |
| **File Handling & Camera/Media** | Limited `<input type="file">` | Good via plugins | Full | **Native Android picker/camera** (`expo-image-picker`, `expo-document-picker`, `expo-file-system`, `expo-sharing`) |
| **Notifications & Deep Links** | Push requires TWA/FCM wrapper | Good | Full | **Native `expo-notifications`** + Android intent filters (`r1university://`) + Realtime notification triggers |
| **Background / Offline Sync** | Poor (tab kills) | Moderate | Full | **NetInfo + AppState foreground refresh + Keystore persistence + reconnect auto-resync** |
| **Performance & Maintainability** | Heavy DOM/Next chunks on mobile | Heavy web runtime | Two separate codebases | **Hermes AOT bytecode**, native `FlatList`/navigation, single shared backend contract |
| **Long-Term Scalability** | Coupled to desktop layout | Coupled to DOM | High dual-team cost | **Best ROI**: first-class mobile-native UX + 1 shared backend (`One identity, one backend, two first-class clients`) |

### Justification
Evolving `mobile/` (Expo SDK 58 + React Native 0.88.1) is the clear evidence-backed decision:
1. The repository already contains a disciplined, well-tested Expo SDK 58 Android-first client (`196` unit tests, `com.r1university.mobile`, complete EN/FR/AR RTL system, Android Keystore auth storage, and verified Supabase + Next.js `/api/*` bridges).
2. Rewriting in Kotlin or wrapping the desktop Next.js app in Capacitor/WebView would discard verified native screens and violate the non-negotiable goal of genuine mobile UX without rewriting working infrastructure.
3. Selective `react-native-webview` canvases give 100% fidelity for Presentation HTML slides, Course Generator HTML documents, and PhET HTML5 simulations without forcing desktop navigation chrome onto Android users.

---

## 3. Shared Platform & Cross-Device Synchronization Architecture

```
┌───────────────────────────┐        ┌───────────────────────────┐
│   R1 University Web       │        │   R1 University Android   │
│   (Next.js 16 / src/)     │        │   (Expo 58 RN / mobile/)  │
└─────────────┬─────────────┘        └──────┬─────────────┬──────┘
              │                             │             │
              │ HTTPS + SSR Cookies         │ JWT / RLS   │ HTTPS + Cookie Bridge / Bearer
              ▼                             ▼             ▼
┌────────────────────────────────────────────────────────────────┐
│                  Shared R1 Platform Backend                    │
│  ┌──────────────────────────┐  ┌────────────────────────────┐  │
│  │ Supabase Platform        │  │ Next.js Server API (/api/*)│  │
│  │ • GoTrue Auth (PKCE)     │  │ • AI Chat / Lessons / Quiz │  │
│  │ • Postgres + RLS + RPCs  │  │ • Presentations / Agent    │  │
│  │ • Realtime WebSockets    │  │ • Plans / R1 Engine        │  │
│  │ • Storage Buckets        │  │ • Provider Secrets (Server)│  │
│  └──────────────────────────┘  └────────────────────────────┘  │
└────────────────────────────────────────────────────────────────┘
```

- **Zero device-to-device connections**: all sync goes through Supabase Postgres/Realtime/Storage and Next.js `/api/*`.
- **Single source of truth**: server holds all roles (`get_my_roles()`), entitlement (`getUserEntitlement`), progression/assessment grading, AI provider keys, and RLS authorization.
