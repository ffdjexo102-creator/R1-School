# R1 University Desktop (v3.1.0 — Electron + Next.js Standalone)

R1 University Desktop packages the complete R1 University Next.js application into a standalone Windows application distributed as both:

- **NSIS Installer:** `.desktop-dist/R1-University-Setup-<version>.exe`
- **Portable Single-File Executable:** `.desktop-dist/R1-University-Portable-<version>.exe`

## Architecture

1. **Electron Main Process (`desktop/main.cjs`)**
   - Frameless `BaseWindow` with custom editorial title strip (`desktop/titlebar/`) and full-feature `WebContentsView`.
   - Exact Web UI parity: renders the real Next.js application (`/`, `/auth/login`, `/auth/signup`, `/welcome`, `/community`, AI Tutor, Presentation Studio, R1Tube, PhET simulations).
   - Intercepts Supabase Google OAuth navigations (`/auth/v1/authorize?provider=google`) so consent runs in the OS system browser and returns via `r1university://auth-callback` (PKCE S256 in `desktop/oauth.cjs`).
   - Enforces strict navigation allowlists, app-origin-scoped permissions (`media`, clipboard, fullscreen), native Save dialogs, and single-instance locking.

2. **Bundled Local Next.js Standalone Server (`desktop/standalone-entry.cjs` + `desktop/server-host.cjs`)**
   - Uses Electron's own bundled Node runtime (`ELECTRON_RUN_AS_NODE=1`) — **zero external Node.js installation required**.
   - Binds strictly to `127.0.0.1` on a dynamically selected available port (scans `47573..47592`, falling back to OS ephemeral port `0`).
   - Monitors parent `stdin` pipe EOF + `before-quit` so shutting down Electron cleanly terminates the local Next.js server with zero orphans.

3. **Security & Data Model (Zero Bundled Secrets)**
   - **Never bundles `SUPABASE_SERVICE_ROLE_KEY`** or any admin secret.
   - Single-user workflows execute locally using the caller's Supabase Auth JWT + RLS, owner-scoped `storage.objects` policies, and hardened `SECURITY DEFINER` RPCs (`submit_my_welcome_onboarding`, `select_my_free_plan` in `supabase/migrations/20261202000001_desktop_self_service_rls_and_onboarding.sql`).
   - Cross-user capability URLs and global secret/counter operations (`/api/shared/[token]*`, `/api/presentations/[id]/share`, `/api/promotions/redeem`, `/api/promotions/validate`, `/api/launch-access`, `/api/assets`) route selectively through `src/lib/desktop/cloud-proxy.ts` when `R1_DESKTOP=1` and `SUPABASE_SERVICE_ROLE_KEY` is absent.

## Build & Verification Commands

| Task | Command |
|---|---|
| Run Electron shell in dev mode | `npm run desktop` |
| Standard Web build (unchanged) | `npm run build` |
| Cloudflare Workers build (unchanged) | `npm run build:cloudflare` |
| Build Desktop NSIS Installer + Portable EXE | `npm run desktop:package` |
| Run CDP smoke test against running desktop EXE (`--remote-debugging-port=9333`) | `node scripts/r1-desktop-smoke.mjs 9333` |

## Packaging Pipeline (`npm run desktop:package`)

1. Builds Next.js with `R1_STANDALONE=1` via `scripts/r1-build.mjs`.
2. Stages `.next/standalone`, `.next/static`, `public/`, `desktop/standalone-entry.cjs`, and external native/dynamic packages into `.desktop-build/server-runtime` (`dereference: true`).
3. Strips sourcemaps, `.d.ts` files, `.next/cache`, and `.env*` files, and asserts zero symlinks, self-contained module resolution, and zero leaked secrets.
4. Builds both `.desktop-dist/R1-University-Setup-<version>.exe` (NSIS) and `.desktop-dist/R1-University-Portable-<version>.exe` (Portable).
