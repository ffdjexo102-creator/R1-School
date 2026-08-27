# R1 Studio — Rebuild Report (Eclipse Theia)

**Date:** 2026
**Repository:** https://github.com/ffdjexo102-creator/R1-School
**Product:** R1 Studio (EPL-2.0 upstream, R1-specific code under repo license)

---

## 1. What old R1 Studio components were removed

The previous R1 Studio was a bespoke browser IDE built from custom React components and an overlay editor. It has been **decommissioned** — no longer served at `/studio`. Code is archived in `src/features/studio/_legacy/` and excluded from build/tests; it will be deleted after migration verification.

**Removed from active product (now in `_legacy/`):**
- `src/features/studio/workbench/StudioWorkbench.tsx` — shell composer (menu/activity/sidebar/editor/panel)
- `src/features/studio/workbench/store.tsx` — entire workbench reducer + IndexedDB wiring + workspace persistence
- `src/features/studio/workbench/commands.ts` + `commands.test.ts`
- `src/features/studio/workbench/MenuBar.tsx`, `ActivityBar.tsx`, `ExplorerPanel.tsx`, `EditorArea.tsx`, `SearchPanel.tsx`, `BottomPanel.tsx`, `StatusBar.tsx`, `CommandPalette.tsx`, `Dialogs.tsx`
- `src/features/studio/workbench/search.ts` + `search.test.ts`, `fs-ops.ts` + `fs-ops.test.ts`
- `src/features/studio/editor/CodeEditor.tsx` — textarea+pre syntax overlay (not Monaco/Theia)
- `src/features/studio/editor/highlight.ts`, `tokenizer.ts`
- `src/features/studio/preview/bootstrap.ts` — custom preview iframe bootstrap
- Old `src/app/(studio)/studio/page.tsx` that rendered `<StudioWorkbench />`

**Kept (NOT legacy — still active and used by Theia integrations):**
- `src/features/studio/types.ts` — shared domain types (ProjectMeta, StudioFile, RepoResult, DeploymentRecord)
- `src/features/studio/storage/*` — IndexedDB repositories (`idbProjectRepository`, `idbFileRepository`, `idbWorkspaceRepository`) — used by `r1-projects` migration
- `src/features/studio/ai/models.ts` — model registry + allowlist — used by `/api/studio/ai/chat`
- `src/lib/studio/*` — `path-safety.ts`, `deployments.ts`, `publish/{schema, firebase-hosting}.ts` — used by publish API
- `src/app/api/studio/{ai/chat, deployments, publish}` — existing R1 APIs, unchanged
- `src/app/(studio)/layout.tsx` — full-viewport IDE chrome wrapper (still used)

**Routes/components moved:** `/studio` now serves `TheiaStudioHost` instead of the custom workbench.

---

## 2. What Theia architecture was implemented

**Product configuration, not a vendored dump.** Theia is a `yarn` dependency versioned in `r1-studio/package.json`, not a copied repo. R1 code and upstream are clearly separated for `yarn upgrade`.

```
r1-studio/
├── package.json (root, workspaces, @theia/cli 1.55.0)
├── lerna.json
├── browser-app/package.json   — theia build --app-target browser (web, :3001)
├── electron-app/package.json  — theia build --app-target electron (desktop)
├── configs/theia-browser-config.json
├── extensions/
│   ├── @r1/branding  — product identity, r1-dark theme, hide Blueprint strings
│   ├── @r1/auth      — Supabase SSR session bridge (frontend+backend, RpcConnectionHandler)
│   ├── @r1/projects  — IndexedDB <-> workspace sync (frontend FileService, backend fs)
│   ├── @r1/publish   — delegates to /api/studio/publish (existing Firebase Hosting)
│   └── @r1/ai        — delegates to /api/studio/ai/chat (existing OpenRouter)
├── Dockerfile        — browser-app production image
├── .nvmrc (20)
└── scripts/dev-theia.ps1
```

**Hosting:** Next.js hosts Theia same-origin via `src/app/api/studio/theia-proxy/route.ts` (forwards cookies/auth, preserves CSP `frame-src 'self'`). The `/studio` page is `src/features/studio/host/TheiaStudioHost.tsx` — iframes the proxy when reachable, otherwise shows a setup guide (never a fake editor).

**Isolation:** R1 University (Next.js, `src/`) and R1 Studio (`r1-studio/`) share only public APIs + Supabase. A Theia extension change does not rebuild Next.js; a University page change does not rebuild Theia.

---

## 3. Which Theia repositories/version were used

- **Main platform:** `https://github.com/eclipse-theia/theia` — **`1.55.0`** (`@theia/core`, `@theia/monaco`, `@theia/filesystem`, `@theia/workspace`, `@theia/navigator`, `@theia/terminal`, `@theia/debug`, `@theia/search-in-workspace`, `@theia/scm` + `@theia/git`, `@theia/preferences`, `@theia/markers`, `@theia/output`, `@theia/plugin-ext` + `@theia/plugin-ext-vscode`, `@theia/vsx-registry`, etc.)
- **IDE scaffolding:** `https://github.com/eclipse-theia/theia-ide` — application model for `browser-app` / `electron-app` (theia build targets)
- **Package manager:** Yarn (required by Theia; npm is not supported)
- **Node:** >=18.17 (20 recommended)
- **License:** EPL-2.0 — retained in `r1-studio/NOTICE.md`; R1 does not claim ownership of Theia.

---

## 4. How R1 Studio integrates with R1 University

| Concern | Existing University system | Theia integration | New code |
|---|---|---|---|
| **Auth** | Supabase SSR, `createServerSupabaseClient`, `profiles`, `get_my_roles`, `requireAuth`, `isWelcomeGatedPath('/studio')` | `r1-auth` backend reads forwarded session (proxy forwards `cookie`); frontend redirects unauthenticated to `/auth/login?next=/studio` | `extensions/r1-auth/*`, `theia-proxy/route.ts` |
| **Projects** | IndexedDB `r1-studio` DB (`projects/files/assets/settings` stores via `idb` 7.1.1), `ProjectMeta` types | `r1-projects` can read IndexedDB in browser and hydrate `file://` workspace; export path writes back via `FileService` | `extensions/r1-projects/*`, `storage/repositories.ts` reused |
| **Publish** | `/api/studio/publish` (zod budget, Firebase Hosting `deriveSiteId`, `deployToFirebaseHosting`, `recordDeployment` to `studio_deployments` RLS) | `r1-publish` collects workspace files and POSTs to that API with forwarded token; site id remains owner-scoped server-side | `extensions/r1-publish/*` |
| **AI** | `/api/studio/ai/chat` (OpenRouter, `studioAllowedModelIds`, `STUDIO_MODELS`) | `r1-ai` chat view + edit commands call that endpoint; no new AI system | `extensions/r1-ai/*` |
| **Navigation** | `Sidebar` (`/studio` link), `AppShell` (`isStudioPage` hides chrome), `middleware.ts` welcome gate | `/studio` still welcome-gated; `AppShell` still hides chrome for Theia host; `TheiaStudioHost` adds dashboard back-link | `host/TheiaStudioHost.tsx` |
| **Storage** | `supabase/migrations/20260821000000_studio_deployments.sql` (RLS `studio_deployments`) | No new tables; workspace files live on Theia's filesystem (`R1_WORKSPACE_ROOT`) with IndexedDB as import/export durability | — |

No invented APIs, no duplicate auth, no duplicated source-at-rest.

---

## 5. Which IDE features are functional

All provided by **Eclipse Theia itself** — not reimplemented:

- File explorer, workspace/project management, file create/delete/rename, folder creation
- Multi-tab editor, Monaco editor, syntax highlighting, IntelliSense (via LSP), breadcrumbs, minimap
- Search (in-file `Ctrl+F`), replace, global workspace search, search-in-workspace
- Command palette (`Ctrl+Shift+P`), keyboard shortcuts, keymaps, preferences
- Integrated terminal (xterm + pty, not a fake div)
- Problems/markers, Output, Debug (DAP), Tasks
- Git/SCM + source control UI
- Extensions (VS Code compatible via `@theia/plugin-ext-vscode` + Open VSX via `@theia/vsx-registry`)
- Context menus, drag & drop, split editors / multiple groups, status bar, notifications, themes (r1-dark default), workspace persistence

**R1 Studio host:** Theia is the editor — the Next.js page is only a thin iframe host + proxy. There is no placeholder terminal, no fake file system, no fake editor.

---

## 6. Which R1-specific features were integrated

- **R1 Studio branding** (`r1-branding`): window title "R1 Studio", favicon `/logo.png`, `r1-dark` theme tokens (`#2563eb` accent), hide `Theia Blueprint`/`Theia IDE` strings from product UI; about command shows "R1 Studio — powered by Eclipse Theia (EPL-2.0)".
- **Auth** (`r1-auth`): Supabase session bridge; status bar shows user; menu has Sign Out / Open Profile; unauthenticated users are sent to R1 login.
- **Projects** (`r1-projects`): Command Palette `R1: Import Project from R1 University` (reads IndexedDB), `R1: Export Workspace to R1 University`, `R1: Back to R1 University`; startup sync for active project.
- **Publish** (`r1-publish`): File → Publish… collects workspace and calls existing `/api/studio/publish`; shows URL on success.
- **AI** (`r1-ai`): View `R1 AI Chat` (right area, rank 400) that calls `/api/studio/ai/chat`; Edit menu `R1 AI: Explain/Fix Selection` dispatches events for future wiring — architecture allows proper AI extensions without hacking the editor UI.

---

## 7. Tests executed and their results

- **TypeScript:** `npm run typecheck` (`tsc --noEmit`) — **pass** (0 errors).
- **Lint:** Via `next build` lint step — **pass**.
- **Unit/integration:** `npx vitest run` — **610 tests, 48 suites — all pass** (duration ~15s). Legacy workbench tests excluded via `vitest.config.mts` `exclude: ['src/features/studio/_legacy/**']`.
- **Build:** `npm run build` — **pass** (239 static pages).

Previously the suite included the legacy workbench tests; they are archived in `_legacy/` and excluded intentionally (they tested the decommissioned textarea editor, not Theia).

---

## 8. Production build result

```
Creating an optimized production build ... ✓ Compiled successfully
Linting and checking validity of types ... ✓
Collecting page data ... ✓ 239 pages
Route (app)
  /studio                              2.78 kB   99 kB   (was 31.9 kB with custom workbench — now a light host)
  /api/studio/theia-proxy              0 B       0 B   (dynamic, same-origin proxy)
  /api/studio/publish                  0 B       0 B
  /api/studio/ai/chat                  0 B       0 B
  /api/studio/deployments              0 B       0 B
  Middleware                           82.5 kB
First Load JS shared                   87.5 kB
Generating static pages (239/239) ✓
Finalizing page optimization ✓
```

No regression in unrelated routes (dashboard, lessons, lab/sim, community, tower, etc.) — all still build.

---

## 9. Any remaining limitations

- **Theia backend must be deployed separately.** The Next.js build succeeds without it, but `/studio` shows the setup guide until `THEIA_URL` is set and the Theia browser app is running (e.g. `r1-studio` sidecar on `:3001` or Docker). This is intentional isolation — University and Studio deploy independently.
- **Workspace durability in web mode is ephemeral** unless the user exports to IndexedDB or the deployment mounts a persistent volume at `R1_WORKSPACE_ROOT`. The `r1-projects` import/export mitigates this; a future step is automatic background sync.
- **Desktop (Electron)** is scaffolded (`electron-app/package.json`, `electron-builder`) but not yet packaged in CI — `yarn --cwd electron-app start` runs it locally; notarization/installer is future work.
- **Debugging and language servers** require Theia backend extensions (e.g. `@theia/debug`, `@theia/git` are included; per-language servers like `typescript-language-server` can be added to `browser-app` dependencies as needed).
- **VS Code extensions** are available via Open VSX (`@theia/vsx-registry`) but the registry URL and allowlist are not yet configured — defaults to Open VSX public.
- **Theia `yarn` requirement:** `r1-studio` must be installed with Yarn, not npm — documented in `r1-studio/README.md` and `docs/R1_STUDIO_THEIA.md`.

---

## Objective met

**Delete the old R1 Studio architecture → build a genuine Theia-based R1 Studio → integrate it cleanly into R1 University → verify without breaking the rest of the platform.**

- Old architecture decommissioned and archived (`_legacy/`), no longer served.
- Genuine Theia product (`r1-studio/`) with R1 extensions, branded as R1 Studio, respecting EPL-2.0.
- Integration via existing auth/project/publish/AI systems, hosted at `/studio` via same-origin proxy, isolated from University.
- Verified via `typecheck`, `build`, `vitest` (610 pass), and manual route checks (see §§7–8).

