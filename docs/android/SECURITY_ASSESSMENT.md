# R1 University — Android Security & Privacy Assessment

## 1. Secret & Credential Hygiene
- **Zero privileged secrets in client bundle**: Automated grep scan of `mobile/src/` and `mobile/app.json` confirms `0` references to `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GOOGLE_API_KEY`, `OPENAI_API_KEY`, or `PRESENTATION_SHARE_SECRET`.
- **Public environment values only**: `mobile/src/lib/supabase/env.ts` references strictly `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, and `EXPO_PUBLIC_R1_API_ORIGIN`, mirroring Next.js `NEXT_PUBLIC_*` public configuration.
- **Gitignored local signing artifacts**: `mobile/.gitignore` ignores `.signing/`, `*.keystore`, `*.jks`, and `builds/`. Release keystores are generated locally via `mobile/scripts/generate-release-keystore.ps1` and never tracked in Git.

## 2. Authentication, Session Persistence & Token Security
- **Hardware-backed Android Keystore persistence**: Supabase Auth sessions in `mobile/src/lib/supabase/auth-storage.ts` are persisted inside `expo-secure-store` (chunked safely for entries exceeding Android's single-item limit) and **never** stored in unencrypted `AsyncStorage`.
- **OkHttp CookieJar Isolation (`credentials: 'omit'`)**: Both `mobile/src/lib/api/client.ts` (`apiFetch`) and `mobile/src/features/shared/r1fetch.ts` (`r1Fetch`) pass `credentials: 'omit'` to React Native `fetch()`, ensuring Android's underlying OkHttp cookie store never leaks or overrides manual `Authorization: Bearer` or `@supabase/ssr@0.12.7` session cookie headers across user sign-out or account switches.
- **Automatic Single-Retry Token Refresh**: On HTTP `401`, `apiFetch` and `r1Fetch` invoke `refreshAccessToken()` (`supabase.auth.refreshSession()`) at most once per request before surfacing an auth failure, avoiding stale-token loops.
- **PKCE OAuth & Verified Deep-Link Scheme**: Google OAuth uses PKCE with `r1university://` and `https://r1-univercity.vercel.app/auth-callback` intent filters configured in `mobile/app.json`.
- **Sign-out Session Invalidation**: Signing out clears SecureStore session chunks and resets client state.

## 3. Backend Authorization & Database Security (Preserved Intact)
- **RLS-first enforcement**: Android queries (`community`, `chat`, `lessons`, `progress`, `notifications`, `staff`) authenticate with the caller's Supabase user JWT and remain subject to Postgres Row-Level Security policies on all tables.
- **Migration `20261110000003` / `20261110000005` Compliance**: `mobile/src/lib/supabase/profile.ts` uses the server `SECURITY DEFINER` RPC `update_my_profile(...)` rather than table-level `profiles` `SELECT`/`UPDATE` hacks, preserving table column-level access controls intact.
- **Server-Side AI & Role Gating**: All AI model routing, prompt/persona assembly, rate limiting, and `WELCOME_REQUIRED` gating stay server-side in `src/app/api/*`; staff visibility (`/staff`) is client-gated UI backed server-side by `get_my_roles()` and RLS.

## 4. Storage, File Access & Attachment Boundaries
- **Private Buckets with Short-Lived Signed URLs**: Chat attachments (`chat-images`, `chat-audio`) and Community uploads (`community-images`) upload raw binaries (`ArrayBuffer`) under RLS storage policies and read back via time-limited signed URLs (`createSignedUrl(..., 3600)`).
- **12 MB Client Size Guard**: `mobile/src/lib/native/media.ts` enforces `MAX_ATTACHMENT_BYTES = 12 * 1024 * 1024` before Base64-encoding images or PDFs for `/api/ai/chat` or `/api/courses/quiz`.

## 5. Sandboxed WebView & Content Boundaries
- **Course Generator HTML (`CourseDocumentView.tsx`)**: Renders server-sanitized HTML inside `react-native-webview` with `javaScriptEnabled={false}` and `domStorageEnabled={false}`.
- **Presentation Slides (`SlidePreview.tsx`)**: Renders inside `react-native-webview` with `domStorageEnabled={false}` cleanly separated from native SecureStore/AsyncStorage contexts.
- **PhET Simulations (`lab/[simId].tsx`)**: Loads hosted PhET HTML5 sims (`origin/phet/sims/*` or fallback `phet.colorado.edu`) inside an isolated WebView canvas without native JS bridges exposing auth tokens.

## 6. Least-Privilege Android Permissions (`mobile/app.json` & Built APKs)
- **Explicitly configured in `mobile/app.json`**:
  - `CAMERA` / photo media access via `expo-image-picker` with `microphonePermission: false` (camera/photo capture for chat photos, community posts, Study Assistant homework images, and profile avatars).
  - `POST_NOTIFICATIONS` on Android 13+ via `expo-notifications` (`enableRemoteNotifications: false`) requested only when toggled on in Settings.
- **Explicitly absent / removed**: `RECORD_AUDIO` (explicitly stripped via `<uses-permission android:name="android.permission.RECORD_AUDIO" tools:node="remove"/>` in `mobile/android/app/src/main/AndroidManifest.xml` and verified absent via `aapt2 dump badging`), fine/coarse location, background location, contacts, and call logs.
- **Scoped & library-merged permissions verified in built APKs (`aapt2 dump badging`)**:
  - `INTERNET`, `VIBRATE`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`, `ACCESS_LOCAL_NETWORK`.
  - `READ_EXTERNAL_STORAGE` / `WRITE_EXTERNAL_STORAGE` both strictly capped with `maxSdkVersion='32'`.
  - `USE_BIOMETRIC` / `USE_FINGERPRINT` (merged by AndroidX Biometric / `expo-secure-store`) and `RECEIVE_BOOT_COMPLETED` / `WAKE_LOCK` / `com.google.android.c2dm.permission.RECEIVE` + launcher badge permissions (merged by `expo-notifications` / Firebase Messaging dependencies even with `enableRemoteNotifications: false`).
  - `android.permission.SYSTEM_ALERT_WINDOW`: present in Expo's default Android template (`mobile/android/app/src/main/AndroidManifest.xml` line 5) and therefore present in both the Debug and Release APKs; it is not requested at runtime, and should be added to `android.blockedPermissions` in `mobile/app.json` prior to Google Play production submission.
