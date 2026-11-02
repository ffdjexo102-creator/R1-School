# R1 University Desktop (Electron)

R1 University ships as a Windows desktop application. The desktop shell wraps the
**unmodified** Next.js web application: the same UI, the same API routes, the same
Supabase authentication and AI backends. Nothing in `src/` is desktop-specific.

## Architecture

```
┌──────────────────────────── Electron main process (desktop/main.cjs)
│  • frameless window with a shell-owned editorial title strip
│        (drag region, min/max/close, theme-synced with the app)
│  • system tray presence (close-to-tray, restore, quit)
│  • native auth screen (shell-owned WebContentsView, desktop/auth/)
│        Google OAuth via the SYSTEM BROWSER (PKCE in main — never
│        an embedded webview), email/password, phone OTP, signup
│  • desktop/oauth.cjs → main-process Supabase auth client bound
│        to the Electron cookie jar (@supabase/ssr server client)
│  • r1:// deep links (taskbar/shortcuts → in-app navigation;
│        r1://auth/callback → OAuth returns from the system browser)
│  • native menu, keyboard shortcuts
│  • navigation allowlist, permission denial, download handling
│  • desktop/server-host.cjs → spawns the Next.js server child
│        process.execPath + ELECTRON_RUN_AS_NODE=1 → server.mjs
│        NODE_ENV=production · PORT=47573+ · R1_BIND_HOST=127.0.0.1
│  • desktop/preload.cjs → contextBridge "r1Desktop" (versions,
│        openExternal, restartApp, diagnostics — nothing else)
│
├──────────────────────────── Next.js server (child, loopback only)
│  the real application: middleware (auth/RBAC/gates), ~90 API routes,
│  Supabase, AI providers, PhET assets — byte-identical to the web app
│
└──────────────────────────── App view (sandboxed renderer, inset below the strip)
   loads http://localhost:<port> — contextIsolation on, nodeIntegration off
   the app's own layouts compute against the view, so the web UI is untouched
```

Key decisions (rationale in `docs/DESKTOP_ELECTRON_AUDIT.md`):

- **No static export.** Middleware + API routes + auth redirects require a live
  Next server; the app keeps its existing custom server (`server.mjs`).
- **Server as child process, not in-process.** Reuses the proven production
  lifecycle untouched and keeps NODE_ENV semantics clean.
- **Loopback-only binding** (`R1_BIND_HOST=127.0.0.1`) — stricter than the web
  deployment (0.0.0.0): the desktop app is unreachable from the network.
- **Fixed preferred port 47573** (scans upward if taken) so the origin is stable
  for the CSRF guard (same-host rule) and for Supabase redirect allowlisting.
- **The Next runtime ships outside the asar** (`resources/r1-server`, copied
  by `scripts/r1-desktop-afterpack.cjs` after electron-builder assembles the
  app directory): Next.js reads many files from disk and the main-process
  asar stays minimal. The afterPack hook is required because electron-
  builder's own `extraResources` copier silently drops `node_modules`
  folders from copied trees — the hook does a plain recursive copy instead.
- **OAuth is main-process-owned and returns through a deep link.** The PKCE
  verifier lives in the Electron cookie jar, not in the system browser's,
  so a loopback callback could never complete the exchange; `r1://auth/callback`
  (Supabase's documented native-app pattern) hands the code straight back to
  the app, and the token exchange happens in the main process — the renderer
  never sees tokens.

## Commands

| Task | Command |
|---|---|
| Develop (web + desktop shell, dev server) | `npm run desktop` |
| Run web only (unchanged) | `npm run dev` / `npm run start` |
| Package Windows installer (NSIS x64) | `npm run desktop:package` |
| Repackage without rebuilding Next | `R1_SKIP_BUILD=1 npm run desktop:package` |
| Regenerate the app icon from `public/logo.png` | `npm run desktop:icon` |
| Renderer smoke test (needs app running with `--remote-debugging-port=9333`) | `node scripts/r1-desktop-smoke.mjs` |
| Validate packaged config without packaging | `R1_DESKTOP_FORCE_PROD=1 npm run desktop` |

`npm run desktop:package` = locked production build → stage server runtime
(`npm ci --omit=dev` + `.next` + `public/` + `server.mjs` + helper scripts into
`.desktop-build/server-runtime`) → icon → electron-builder (+ afterPack copy
of the runtime). Output: `.desktop-dist/R1-University-Setup-<version>.exe`.
Skip the Next build with `R1_SKIP_BUILD=1`; skip re-staging with
`R1_SKIP_STAGE=1` (both default off).

`R1_DESKTOP_EXCLUDE_SIMS=1` omits `public/phet` + `public/r1sims` (~330 MB) for a
thin build — PhET simulations will not work in that variant.

## Security posture

- Renderer: `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`,
  `webSecurity: true`; `<webview>` blocked; no `experimentalFeatures`.
- Preload surface (`window.r1Desktop`): `getVersions`, `getDiagnostics`,
  `openExternal` (http/https only, app origin refused — validated in main),
  `restartApp`, `onServerState`. That is the entire IPC surface; all handlers
  validate arguments.
- Auth screen bridge (`window.r1Auth` on `desktop/auth/auth.html`):
  `beginGoogle`, `signInPassword`, `signUp`, `sendOtp`, `verifyOtp`,
  `forgotPassword`, `cancel`, `getInfo`, `onState`, `onTheme` — every
  handler validates that the sender is the auth view. OAuth tokens never
  cross IPC: the main process exchanges the PKCE code and writes session
  cookies itself.
- Google OAuth hardening: the PKCE pair is minted in the main process; the
  `state` is bound inside the deep-link `redirect_to` and compared with
  `timingSafeEqual`; the pending flow is one-shot with a 10-minute TTL
  (replay → clean rejection); callback URLs must use the `r1://auth/callback`
  scheme; a stale callback for an already-signed-in user is ignored.
- Top-level navigation is allowlisted to: the app origin, the Supabase project
  (OAuth/email flows), Google sign-in hosts, PhET hosts. Everything else —
  including `target=_blank` links — opens in the system browser. Same-origin
  popups (share previews) open as managed child windows with identical
  restrictions.
- Permission requests (camera, mic, geolocation, notifications, …) are denied;
  the app uses none of them.
- Downloads (presentation exports, R1Tube media) go through a native save
  dialog (`will-download`).
- No privileged credentials ship: server-only env vars (e.g.
  `SUPABASE_SERVICE_ROLE_KEY`) are read from the environment at runtime and are
  **never** bundled. Operators who need them can set them in the server child's
  environment; by default the app uses the public anon key + per-user BYOK.

## Keyboard shortcuts

| Action | Shortcut |
|---|---|
| Reload / force reload | `Ctrl+R` / `Ctrl+Shift+R` |
| Zoom in / out / reset | `Ctrl+=` / `Ctrl+-` / `Ctrl+0` |
| Back / forward (incl. client-side routes) | `Alt+Left` / `Alt+Right` |
| Go to Workspace (never the marketing page) | `Alt+Home` / `Ctrl+Shift+H` |
| Fullscreen | `F11` |
| Quit | `Ctrl+Q` |

## Native shell

- **Title strip.** The window is frameless; the shell draws a 40 px editorial
  strip (ivory/emerald in light, slate-900 in dark) with a serif wordmark and
  min/max/close. It is a drag region; the strip's theme follows the app's own
  theme toggle live (observed, never set). Double-click toggles maximize.
- **System tray.** With "Close to System Tray" enabled (Window menu), closing
  the window hides it to the tray instead of quitting; the tray icon restores
  it. The preference persists in `userData/preferences.json`.
- **Deep links.** `r1://dashboard`, `r1://ai-tutor`, … are registered to the
  app: shortcuts, other tools or web pages can open in-app paths. The target
  must be a plain in-app path (no external hosts) — validated before use.

## Desktop-first entry & authentication

**Entry logic (shell-enforced).** The marketing landing page is never the
app's entry surface. On any navigation to the app root (`/`), the shell
bounces the view to the workspace (`/community`) *before* the page loads
(`will-navigate`) and again on commit (`did-navigate`). A signed-in user
opens the workspace directly; a signed-out user lands on `/auth/*`, at which
point the shell swaps in its own native auth screen — not the website's
login page — while capturing the `?next=` target.

**Native auth screen** (`desktop/auth/auth.html` + `auth-preload.cjs`,
eager-loaded, shown only when needed):

- Google sign-in → main mints a PKCE flow and opens the **system browser**;
  the screen shows a cancellable "Continue in your browser" state with a
  10-minute watchdog.
- Email + password sign-in, phone OTP (send/verify) and account signup —
  all executed in the main process with the publishable key only.
- Forgot password → opens the web app's reset page in the system browser.
- States: methods / google-waiting / success / expired / error, with an
  alert banner; Escape cancels a pending browser round trip.
- Theme follows the app's own light/dark choice via the shell relay
  (charcoal dark is the default) — the same design system as the strip.

**Google OAuth flow (main-owned, `desktop/oauth.cjs`):**

1. `beginGoogleSignIn()` mints `code_verifier` + `state`, persists the
   verifier inside the Electron cookie jar (ssr-format) and builds the
   Supabase authorize URL with `redirect_to=r1://auth/callback?state=…`.
2. The system browser completes Google and Supabase redirects to the deep
   link; the OS hands it to the running instance (or cold-starts one).
3. Main validates the scheme, one-shot state and TTL, then exchanges
   `auth_code` + `code_verifier` at `POST /auth/v1/token?grant_type=pkce`
   (publishable key header only).
4. `@supabase/ssr` `createServerClient`, bound to the Electron cookie jar,
   runs `setSession` — a real `GET /auth/v1/user` validation — and writes
   the ssr-format session cookies the Next.js server and renderer expect.
   Tokens never cross the IPC boundary; the renderer hydrates the session
   exactly like the web app.
5. Success → the screen paints a brief success state, hides and the app
   view loads the workspace (`/community` or the captured `next`).

**Sign out** (native menu → Account → Sign Out) runs a main-process
`signOut()` — `POST /auth/v1/logout?scope=global` revokes the session
server-side — clears every auth cookie from the jar and returns the window
to the auth screen.

## Known limitations & requirements

1. **Google OAuth needs one Supabase config entry.** The desktop app signs
   in via the system browser with main-process PKCE and returns through the
   `r1://auth/callback` deep link. Add `r1://auth/callback` to **Supabase →
   Auth → URL Configuration → Redirect URLs** (a production-auth setting —
   added by the owner). Without it, Google sign-in ends on a Supabase error
   page instead of returning to the app. Email + password sign-in, phone OTP
   and signup work regardless; email-verification and password-reset links
   keep using the web origin and need no change.
2. **Unsigned installer.** The NSIS artifact is not code-signed; Windows
   SmartScreen will warn on first run. Sign with an EV/OV certificate
   (`win.certificateFile` / Azure Trusted Signing) when available.
3. **Installer size.** The full package includes the PhET/R1Sim asset library
   (~330 MB) and the production dependency tree; the installer is large by
   design (offline-capable simulations). Use `R1_DESKTOP_EXCLUDE_SIMS=1` for a
   thin build.
4. **Port 47573.** If another program occupies it, the app scans upward
   automatically; a different base port can be forced with `R1_DESKTOP_PORT`.
5. **Next 16 deprecation notice.** `next dev` reports that the `middleware`
   file convention is deprecated in favor of `proxy`. This is pre-existing web
   app surface, untouched by the desktop work (migrating it is a web-side
   change on its own).
6. **Dev-mode gate quirk (observation, not desktop-related).** Against a
   `next dev` server, the client-side WelcomeGate can stay on its
   "Preparing…" spinner for anonymous `/community` in some sessions — this
   reproduces in a plain Chrome window too (verified), so it is a web-side
   dev-mode behavior, not a desktop defect. Against the production build —
   what the desktop app actually ships — the gate redirects correctly.
7. **Auto-update is not wired yet.** Electron-updater needs a release feed
   and, in practice, code signing; revisit when a certificate exists.

## Verification performed (2026-10-26/27)

- `npm run typecheck` — clean; `npx eslint` on desktop files — clean.
- `npm run build` — production build ready and integrity-verified.
- `npx vitest run` — 223 files, **2484/2484 tests pass** (web app unchanged).
- Desktop runtime (dev mode AND `R1_DESKTOP_FORCE_PROD=1` production mode):
  renderer smoke suite — app loads on the app origin, preload bridge exposed,
  **no Node globals leak**, IPC round-trip works, `openExternal` rejects
  non-http(s), anonymous `/community` redirects to `/auth/login`.
- Native shell verified live: strip max/restore + close buttons, theme relay
  (strip follows the app's dark toggle both directions), tray close-to-tray +
  restore, `r1://` deep links from a cold second launch (`r1://dashboard`,
  `r1://ai-tutor` → navigated in-app).
- Crash recovery: killing the server child shows the recovery page
  (`desktop/splash/error.html`); restarting brings the app back (~2 s).
- Screenshots: `screenshots/desktop-smoke-*.png`, `desktop-titlebar.png`,
  `desktop-dark-relay.png`.

### Phase 2 verification (2026-10-27/28)

- Offline OAuth self-test (`.desktop-build/selftest-oauth.cjs`, all green):
  authorize URL shape, state-mismatch rejection, verifier-bound exchange,
  real `GET /auth/v1/user` during `setSession`, ssr cookies in a fake jar,
  replay → `no-pending-flow`, `hasSessionCookie`, sign-out → real
  `POST /auth/v1/logout?scope=global` + cookies cleared.
- Renderer smoke suite extended and green (dev): desktop-first entry — the
  app view NEVER lands on the marketing page (workspace or auth flow only);
  native auth screen present with the `r1Auth` bridge, all three methods,
  no Node globals; shell surfaces excluded from app-view selection.
- Packaged-build checks (production mode): anonymous entry lands on
  `/auth/login` (never `/`), mode `production`, version `1.76.8`.
- Stale deep-link test (packaged, real second launch): a tampered
  `r1://auth/callback?code=…&state=…` delivered to a running signed-out
  instance is rejected with the error banner ("No sign-in is in progress.")
  and the screen stays intact.
- Live end-to-end email/password sign-in observed in the real app window
  (cookie write → workspace swap on `/community`).
- Auth screen visuals verified in the packaged build: charcoal/graphite
  dark default with the light relay variant, single-panel states, styled
  error banner (`desktop-auth-stale-error.png`, `desktop-auth-screen-v2.png`).
- `npx eslint .` 0 errors; `npx vitest run` 2484/2484; `src/` byte-identical
  (`git status` clean for `src/`); installer rebuilt: 398.1 MB.
