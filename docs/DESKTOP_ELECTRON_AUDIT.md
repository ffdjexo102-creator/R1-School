# R1 University Desktop (Electron) — Audit & Architecture

Date: 2026-10-26 · Base: v1.76.8 (master, clean tree)

## 1. Current architecture (verified)

- **Framework**: Next.js 16.4.2 (webpack build path, `--webpack`), React 19.3.1, TypeScript, Tailwind 3.
- **Serving**: custom Node server (`server.mjs`) for both `npm run dev` and `npm run start`;
  `scripts/r1-orchestrator.mjs` wraps it, auto-builds production output and verifies `.next`
  integrity (`scripts/r1-build-lock.mjs`). Build dir isolation: dev → `.next-dev`, prod → `.next`
  (`R1_DIST_DIR` overrides).
- **Deployment**: Cloudflare via `@opennextjs/cloudflare` (wrangler), plus a Vercel-era origin
  fallback (`https://r1-univercity.vercel.app`, `src/lib/site-config.ts`).
- **Auth**: Supabase (`@supabase/ssr`) cookie sessions. Email+password, phone OTP, Google OAuth
  (PKCE via `redirectTo = window.location.origin + /auth/callback`). Email confirmation enforced in
  `src/middleware.ts`; role gates (`/admin`, `/teacher`, beta paths) resolved from DB via
  `get_my_roles` RPC; welcome/onboarding and AI-connection gates in middleware. Session-recovery
  sweeps orphaned cookies.
- **CSRF**: `src/lib/auth/origin.ts` — allows absent Origin, same-host Origin, or an allowlist
  (localhost:3000/3001, `NEXT_PUBLIC_APP_URL`). **Same-host rule means any `http://localhost:<port>`
  origin serving the app can call its own API with zero changes.**
- **Backend calls**: all AI runs through server routes (`/api/ai/*` Gemini with per-user BYOK +
  admin-registered providers; `/api/work/*` Zen agent for R1 Work; `/api/lessons/*`,
  `/api/presentations/*`, `/api/r1tube/*`, …). The legacy local OpenCode agent route was removed
  (tombstone at `/api/faat/agent`) — nothing spawns local daemons.
- **Client stack**: CodeMirror 6, three.js, Rapier3D WASM (Destruction Lab, needs
  `wasm-unsafe-eval` — already in CSP), webm-muxer (R1Tube/editor), PhET sims served same-origin
  from `/phet` + `/r1sims` (≈330 MB in `public/`), Firebase storage client (hardcoded fallback
  config), i18n en/ar/fr with RTL (`src/lib/i18n/`).
- **No service worker** (no PWA conflicts with Electron). No Electron code exists yet.

## 2. Desktop architecture (chosen)

**Electron main process spawns the existing Next.js server as a child Node process and loads it
from a locked-down BrowserWindow.**

- Reuses `server.mjs` + `.next` production build **unmodified** — the web app is the source of
  truth; no static export (impossible: middleware + ~90 API route files + auth redirects).
- Child spawn: `process.execPath` + `ELECTRON_RUN_AS_NODE=1` → runs `server.mjs` with
  `NODE_ENV=production`, `PORT=<fixed port>`, `R1_BIND_HOST=127.0.0.1` (loopback-only: the server
  never exposes the app to the LAN, stricter than the web default `0.0.0.0`).
- Dev mode: same server in dev mode against the repo (`.next-dev`), Electron attaches to it.
- Renderer security: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`,
  `webSecurity: true`, no `webview` tags. Preload exposes a **tiny** `r1Desktop` bridge
  (app info + event channel only). All IPC handlers validate arguments.
- Navigation control: `will-navigate` + `setWindowOpenHandler` allowlist the app origin; external
  http(s) links open in the system browser; downloads go through `will-download` with a save
  dialog; permission requests denied by default.
- Packaging: electron-builder (NSIS x64). The asar contains only the desktop main/preload; the
  Next runtime (`.next`, `public/`, pruned `node_modules`, `server.mjs`, helper scripts) ships as
  `resources/r1-server` **outside the asar** (avoids ASAR `fs` edge cases in Next and keeps the
  main-process asar minimal). A prep step runs `npm ci --omit=dev` into `.desktop-build/` so the
  packaged tree is production-only. The runtime is copied by an `afterPack` hook
  (`scripts/r1-desktop-afterpack.cjs`), NOT `extraResources` — electron-builder's copier
  silently drops `node_modules` from copied directories, which produced a packaged server that
  only booted on the build machine (it fell back to the repo's `node_modules` up the tree).
  Caught in the packaged-app test; the shipped installer is self-contained.

### Why not the alternatives

- **Static export**: breaks middleware (auth gates, RBAC, session recovery) and every API route —
  the app is a server application by design.
- **In-process Next inside the Electron main**: couples a crashy server to the window process and
  makes NODE_ENV awkward (Electron main wants `production`, Next dev wants `development`); the
  child-process split keeps the proven `server.mjs` lifecycle untouched.
- **Loading the production website in a window**: rejected by the mission (not a real desktop app)
  and breaks offline-ish resilience and per-origin cookies.

## 3. Auth origins (Phase 2: deep-link OAuth)

The desktop app binds a fixed preferred port (`47573`, scanning upward if taken) so that:

- `originGuard` passes (renderer origin === request host) — no code change.
- The site's own email-verification and password-reset flows keep using the web origin
  (`NEXT_PUBLIC_APP_URL` / the deployed site) and need no Supabase change.
- **Google OAuth no longer depends on a loopback redirect.** Phase 2 moved OAuth into the
  main process: PKCE pair minted in main, the flow opens in the **system browser**, and the
  return happens through the `r1://auth/callback` deep link (Supabase's documented
  native-app pattern). The loopback callback was unusable for OAuth anyway: the PKCE
  verifier cookie lives in the Electron cookie jar, not in the system browser's.
- **One production-auth setting is required**: add `r1://auth/callback` to Supabase → Auth →
  URL Configuration → Redirect URLs (added by the owner). Until then Google sign-in ends on
  a Supabase error page instead of returning to the app; email/password and phone OTP work
  regardless.

## 4. Feature parity checklist

Status: ✅ verified in desktop · 🔶 works, with documented caveat · ⏳ not re-verified on desktop
(inherits web path) · ⛔ blocked.

| Area | Feature | Status |
|---|---|---|
| Landing | `/` marketing page, redirects (`/studio→/ai-tutor`, `/progress→/gamification`) | ✅ |
| Auth | Email+password sign-in / sign-up | ✅ (verified: middleware + prod cookies on localhost) |
| Auth | Email verification pages + callback (PKCE) | ✅ (redirect target needs Supabase allowlist entry) |
| Auth | Google OAuth (desktop) | 🔶 (implemented: main-owned PKCE + system browser + r1:// return; offline selftest green; live round trip pending the r1:// allowlist entry) |
| Auth | Phone OTP sign-in, password reset/update | ⏳ |
| Auth | Session persistence across restarts (cookie jar in userData) | ✅ |
| Gates | Welcome flow, Connect-AI, RBAC (`/admin`, `/teacher`, beta), forbidden page | ✅ (middleware runs server-side in the desktop child) |
| App shell | Desktop sidebar, masthead, theme (dark/light), i18n (en/ar/fr RTL) | ✅ |
| Community | Feed, posts, comments, friends/messages | ⏳ |
| Lessons | Lessons list, lesson detail, blueprint/visuals generation | ⏳ |
| AI | AI Tutor (Study Assistance), chat streaming, document upload, model/provider selection | ⏳ |
| AI | Connect-AI key validation, preferences, combos | ⏳ |
| Studio | Presentation Studio editor, generation agent, versions, comments, share (`/s/[token]`), export/download | ⏳ (download → native save dialog) |
| R1Tube | Watch, channels, history/liked/later/subscriptions, comments, upload, studio (teacher), purchase | ⏳ |
| Courses | Courses, dialogue/quiz/script APIs | ⏳ |
| Labs | PhET sims (same-origin iframes), CAD, Circuits, Destruction Lab (WASM) | ⏳ (WASM allowed by CSP; sims bundled) |
| Work | R1 Work projects (Zen agent), files, todos | ⏳ |
| Dashboard/Gamification | `/dashboard`, `/gamification`, assessments, quizzes, plans | ⏳ |
| Admin | Users, roles, AI providers, promotions, R1Tube admin | ⏳ |
| Teacher | Progression, R1Tube studio CRUD/analytics/earnings | ⏳ |
| Desktop | Native menu, keyboard shortcuts, zoom, back/forward, fullscreen | ✅ |
| Desktop | Editorial title strip (drag, min/max/close, theme-synced) | ✅ (verified live incl. dark relay) |
| Desktop | System tray: close-to-tray, restore, quit (preference persists) | ✅ |
| Desktop | `r1://` deep links (cold start + second instance, path-validated) | ✅ |
| Desktop | External links → system browser, downloads → save dialog, file inputs (uploads) | ✅ |
| Desktop | Loading / server-recovery / offline error screens | ✅ (restart cycle verified) |
| Desktop | Single-instance, window state persistence, HiDPI-safe minimum size | ✅ |
| Desktop | Desktop-first entry: authed users open the workspace directly; `/` bounced pre-navigation; marketing page never the entry | ✅ (dev + packaged) |
| Desktop | Native auth screen (Google via system browser, email/password, phone OTP, signup, forgot-password) | ✅ (email/password observed live end-to-end; screen verified in packaged build) |
| Desktop | OAuth hardening: state binding + timingSafeEqual, one-shot flow, 10-min TTL, replay rejection, stale-callback ignore for signed-in users | ✅ (offline selftest; stale rejection verified live on the packaged build) |
| Desktop | Theme relay covers the auth screen (charcoal default, app-driven light) | ✅ (packaged visual) |

⏳ items share the exact code path with the verified web app (same-origin server); they are listed
individually so each can be spot-checked on the packaged build.

### Verification log (2026-10-26)

- **Repo checks**: typecheck, lint (0 errors), production build, 2484/2484 vitest tests — all pass;
  `src/` untouched.
- **Dev-mode desktop smoke** (`npx electron .`): 11/11.
- **Forced-prod desktop smoke** (`R1_DESKTOP_FORCE_PROD=1`): 11/11.
- **Packaged-app smoke** (`.desktop-dist/win-unpacked/R1 University.exe`): 11/11 — app renders on
  the app origin, preload bridge exposed, no Node globals in the renderer, IPC round-trip reports
  `mode=production, serverPort=47573`, `openExternal` validation enforced, auth gate redirects.
- **REA — independent binary analysis of the final asar** (`tools.rea.analyze_javascript_application`,
  sha256 1cdb350b…): 2 context-bridge APIs with 11 exposed members total (app bridge + title-strip
  bridge), 8 literal IPC channels — all paired with main-process handlers, 0 unpaired/ambiguous
  transmissions, 0 native addon bindings, 0 parse failures. Matches the source-level review.
- **Packaging defect found and fixed**: electron-builder's `extraResources` copier silently drops
  `node_modules` from copied trees, so the first installer shipped a server runtime that only
  booted on the build machine (it silently resolved the repo's `node_modules` up the directory
  tree — `Cannot find module …` on any other machine). The runtime is now copied by the
  `afterPack` hook (`scripts/r1-desktop-afterpack.cjs`); the packaged app was re-verified end-to-end
  after the fix.
- **Crash recovery**: killing the server child renders `desktop/splash/error.html`; the recovery
  button restarts the server and reloads (~2 s). Stale-orphan cleanup (pid file + command-line-
  verified kill) was added for the case where the Electron main dies without quit handlers.
- **Not performed**: silent install/uninstall of the NSIS installer on this workstation (the
  unpacked payload it wraps was tested directly; installing would add machine state — left to the
  owner). SmartScreen will warn until the binary is code-signed.

### Verification log (2026-10-27/28) — Phase 2

- **Offline OAuth self-test** (`.desktop-build/selftest-oauth.cjs`): authorize URL shape;
  state-mismatch rejection; verifier-bound token exchange (`POST /auth/v1/token?grant_type=pkce`);
  real `GET /auth/v1/user` during `setSession`; ssr-format cookies written to a fake jar;
  replay → `no-pending-flow`; `hasSessionCookie`; sign-out → real
  `POST /auth/v1/logout?scope=global` + cookies cleared. All assertions pass.
- **Smoke suite extended** (`scripts/r1-desktop-smoke.mjs`): app-view selection now excludes
  both shell surfaces (title strip AND auth screen); new checks — entry never `/`, entry is
  workspace-or-auth, `r1Auth` bridge + all three methods present, no Node globals on the
  auth screen. Green in dev (16/17; the one FAIL is the documented dev-only WelcomeGate quirk,
  reproduces in plain Chrome; production redirects correctly).
- **Packaged build** (production mode): anonymous entry lands on `/auth/login`, never `/`;
  `mode=production`, version `1.76.8`; auth screen bridge verified.
- **Stale deep-link rejection (live, packaged)**: a tampered `r1://auth/callback?code=…&state=…`
  delivered via a genuine second launch (single-instance handoff) is rejected with the error
  banner "No sign-in is in progress." — screen intact, no crash.
- **Live end-to-end email/password sign-in observed** in the real app window: cookie write →
  auth screen success state → workspace swap to `/community`.
- **Two auth-screen defects found via packaged screenshot and fixed**: (1) the Google-waiting
  panel stacked under the methods form (`#view-methods` is not a `.panel`, so `show()` never
  hid it — explicit `.hidden` toggle added, rule verified via computed style); (2) the screen
  followed `prefers-color-scheme` instead of the app theme — now driven by the shell theme
  relay (`r1-auth:theme`, `html.light`, charcoal default), pushed on load, on show and on change.
- **Regression proof**: `npx eslint .` 0 errors; `npx vitest run` 2484/2484; `src/` untouched;
  installer rebuilt (398.1 MB) with all Phase-2 changes.

## 5. Security notes

- Service-role keys / provider secrets are **never** referenced from client code today (verified:
  `src/lib/*` reads them only inside `src/app/api/*` route modules). The desktop build ships the
  same server code; any secret the operator sets must be provided as server env by the operator —
  none are bundled.
- The packaged app keeps `sandbox: true` for the renderer and uses an allowlisted, validated IPC
  surface (see `desktop/preload.cjs`).
- OAuth tokens never enter a renderer: the PKCE exchange, session validation and cookie
  writes run in the main process; the `r1Auth` bridge exposes actions and state only, with
  sender-validated handlers (`event.sender.id === authView.webContents.id`).
- Supabase anon (publishable) keys are already public by design; no privileged credentials exist
  in the bundle.
- PhET/WASM/CSP posture is unchanged (Next's own CSP headers still apply inside Electron).
