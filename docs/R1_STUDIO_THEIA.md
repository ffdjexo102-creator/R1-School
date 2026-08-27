# R1 Studio — Theia Rebuild

This document is the authoritative record of the R1 Studio rebuild from a custom editor shell to a genuine Eclipse Theia IDE.

## Decision

Use **Eclipse Theia** as the IDE foundation. Do NOT build a Monaco-only fake IDE, do NOT vendor Theia, do NOT duplicate R1 University infrastructure.

- Theia provides: file explorer, Monaco editor, workspaces, terminals, search/replace, SCN/Git, debugging, problems/output, preferences, themes, keymaps, extension host, VS Code extension compatibility.
- R1 only configures and extends Theia; upstream is a versioned dependency.

## Architecture

```
R1 University (Next.js 14)
├── src/app/(studio)/studio/page.tsx       → TheiaStudioHost (iframe)
├── src/app/api/studio/theia-proxy/route.ts → same-origin proxy to Theia backend
├── src/lib/studio/theia-config.ts        → THEIA_URL config
├── src/features/studio/storage/          → IndexedDB project store (shared, NOT legacy)
├── src/features/studio/ai/models.ts      → model registry (shared)
├── src/lib/studio/publish/               → Firebase Hosting deploy (shared)
└── r1-studio/                            → Theia product (isolated)
    ├── browser-app/                      → web IDE (theia build --app-target browser)
    ├── electron-app/                     → desktop IDE (theia build --app-target electron)
    └── extensions/
        ├── @r1/branding                  → R1 Studio identity, hides Blueprint, r1-dark theme
        ├── @r1/auth                      → Supabase SSR session bridge (no duplicate auth)
        ├── @r1/projects                  → IndexedDB <-> workspace sync
        ├── @r1/publish                   → delegates to /api/studio/publish
        └── @r1/ai                        → delegates to /api/studio/ai/chat
```

Separation: `r1-studio/` has its own `package.json`, `yarn` lockfile, and build. A change to Theia extensions does not rebuild Next.js and vice versa. Upstream upgrades are `yarn upgrade @theia/*` — R1 code stays in `extensions/@r1/*`.

## Theia Version

- `eclipse-theia/theia` **1.55.0** (`@theia/cli` 1.55.0)
- `eclipse-theia/theia-ide` application model (browser + electron targets)
- Node >= 18.17, Yarn >=1.7 (Theia does not support npm)

## Integration with R1 University

| System | Existing source | Theia wiring |
|---|---|---|
| Auth | `src/lib/supabase/*`, `profiles`, `get_my_roles`, middleware welcome gate | `r1-auth` backend verifies Supabase token forwarded via proxy; frontend redirects unauthenticated to `/auth/login?next=/studio` |
| Projects | `src/features/studio/storage/repositories.ts` (IndexedDB `r1-studio` DB) | `r1-projects` reads IndexedDB in browser and hydrates `file://` workspace; export writes back |
| Publish | `src/lib/studio/publish/schema.ts` + `firebase-hosting.ts` + `/api/studio/publish` | `r1-publish` collects workspace files and POSTs to that API (owner-scoped site id) |
| AI | `/api/studio/ai/chat` + `src/features/studio/ai/models.ts` | `r1-ai` view/commands call that endpoint; no new model invented |
| Storage | IndexedDB `files/assets/settings` + `WorkspaceRepository` | Theia `FileService` for workspace; IndexedDB as import/export durability layer |

No invented APIs. No duplicate tables.

## Branding

- Product name: **R1 Studio** (window title, theme `r1-dark`, about dialog, status bar).
- Remove from UI: "Theia Blueprint", "Theia IDE".
- Retain EPL-2.0 LICENSE/NOTICE and upstream attribution — no false ownership claim.

## Hosting

- `/studio` is welcome-gated (`WELCOME_GATED_PREFIXES` includes `/studio`) — same as before.
- When `THEIA_URL` (e.g. `http://localhost:3001` dev, `http://theia:3001` prod) is set, Next.js proxies to it at `/api/studio/theia-proxy` and iframes same-origin (`frame-src 'self'` suffices).
- When not set/running, `/studio` renders a setup guide (never a fake editor).
- CSP in `next.config.mjs` adds `worker-src 'self' blob:` for Monaco workers and `ws://localhost:3001` for dev.

## Desktop + Web

Single extension codebase serves both targets (`browser-app` and `electron-app` share `extensions/@r1/*`). No duplication.

## What was removed

See `src/features/studio/_legacy/README.md`. Active code removed from the served product:

- `src/features/studio/workbench/*` (StudioWorkbench, store, commands, search, fs-ops, panels)
- `src/features/studio/editor/*` (CodeEditor textarea+pre overlay, highlight, tokenizer)
- `src/features/studio/preview/bootstrap.ts`
- Old `src/app/(studio)/studio/page.tsx` (direct StudioWorkbench render)

These are archived in `src/features/studio/_legacy/` and excluded from `vitest` and the build. Storage (`src/features/studio/storage`), types, AI model registry, and publish schema remain active.

## Building & Running

```bash
# Theia (requires Node 20 + Yarn)
cd r1-studio
yarn
yarn build:extensions
yarn build:browser
yarn --cwd browser-app start   # :3001

# University (another terminal, root)
THEIA_URL=http://localhost:3001 npm run dev
# open http://localhost:3000/studio
```

Docker: `docker build -t r1-studio:theia -f r1-studio/Dockerfile .`

## Verification

- `npm run typecheck` — pass
- `npm run build` — pass (static 239 pages, `/studio` 2.78 kB host, `/api/studio/theia-proxy` dynamic)
- `npx vitest run` — 610 tests, 48 suites pass (legacy excluded)
- Middleware still gates `/studio`; unrelated routes (dashboard, lessons, lab, community, tower) untouched.

## License

- R1-specific code: same as R1 University repo.
- Eclipse Theia: EPL-2.0. See `r1-studio/README.md` and upstream LICENSE.

