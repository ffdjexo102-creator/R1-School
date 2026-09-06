# R1 Studio — Eclipse Theia Product

> **Genuine IDE, not a fake UI.** R1 Studio is built on [Eclipse Theia](https://github.com/eclipse-theia/theia) (EPL-2.0) and [Theia IDE](https://github.com/eclipse-theia/theia-ide) for application scaffolding. It is **not** a Monaco-only editor nor a custom from-scratch UI.

## Foundation

- **Upstream:** `eclipse-theia/theia` @ `1.55.0`, `eclipse-theia/theia-ide` application model
- **Targets:** browser (web, `browser-app`) and desktop (Electron, `electron-app`)
- **No upstream dump:** this is a product configuration — Theia is a `yarn` dependency, not a vendored copy. R1 code lives in `extensions/@r1/*` and is clearly separated for future `yarn upgrade`.

## Structure

```
r1-studio/
├── browser-app/          # Web IDE — `theia build --app-target browser`
├── electron-app/         # Desktop IDE — `theia build --app-target electron`
├── extensions/
│   ├── r1-branding/      # Product identity: R1 Studio title/theme, hides Theia Blueprint branding
│   ├── r1-auth/          # Auth: bridges Supabase SSR session (no duplicate auth)
│   ├── r1-projects/      # Projects: IndexedDB <-> Theia workspace sync + filesystem
│   ├── r1-publish/       # Publish: delegates to R1 University /api/studio/publish (Firebase Hosting)
│   └── r1-ai/            # AI: delegates to /api/studio/ai/chat (OpenRouter) — no new AI system
├── configs/
└── scripts/
```

## Isolation

R1 University (`/src`, Next.js 14) and R1 Studio (`/r1-studio`, Theia) are isolated:

- University changes do not rebuild Studio and vice versa.
- Studio talks to University only through existing public APIs + Supabase auth.
- Next.js hosts Studio at `/studio` via a same-origin proxy/iframe; CSP allows `frame-src 'self'`.

## Branding

- Visible product name is **R1 Studio** throughout the workbench (window title, theme, about dialog).
- Strings `Theia Blueprint` / `Theia IDE` do not appear in product UI.
- EPL-2.0 `LICENSE`/`NOTICE` and upstream attribution are retained (legal requirement — not removed).

## R1 Integration

| Concern | Existing University system | Studio integration |
|---|---|---|
| Auth | Supabase SSR (`@supabase/ssr`), `profiles`, `get_my_roles` | `r1-auth` reads forwarded session (proxy), no new login |
| Projects | IndexedDB `r1-studio` DB (`idbProjectRepository` etc.) + `ProjectMeta` | `r1-projects` syncs IndexedDB <-> `file://` workspace |
| Publish | `/api/studio/publish` + `firebase-hosting.ts` | `r1-publish` calls that API server-side; site id is owner-scoped |
| AI | `/api/studio/ai/chat` + `@r1/ai` model registry | `r1-ai` view calls that endpoint |
| Storage | IndexedDB (`files`, `assets`, `settings`) | Workspace `FileService`; export path writes back to IndexedDB |

No invented APIs. No duplicate auth. No duplicated storage at rest.

## IDE Features (from Theia, not reimplemented)

File explorer, workspace/project management, file create/delete/rename, folder creation, multi-tab editor, Monaco editor, syntax highlighting, IntelliSense, search/replace, global search, command palette (`Ctrl+Shift+P`), integrated terminal, problems/output panels, debugging infrastructure, Git/SCM, extensions (VS Code compatible via `@theia/plugin-ext-vscode` + Open VSX), keyboard shortcuts, preferences, themes, context menus, drag & drop, split editors, breadcrumbs, status bar, notifications, workspace persistence.

Do not reimplement these — configure Theia.

## Development

```bash
# Normal R1 University workflow — Theia starts automatically (no second terminal)
npm run dev          # orchestrator spawns internal Theia on :3001 then `next dev`
# Open http://localhost:3000/studio  (same-origin via /api/studio/theia-proxy)

npm run start        # same for production build (`next build` then `next start` + Theia)
# Also automatic — `npm run build` does not need Theia; `npm run start` brings it.

# Low-level / debugging (optional)
npm run dev:next     # Next.js only, Theia must be running separately
node r1-studio/scripts/r1-theia-dev-server.mjs  # standalone Theia on :3001
# Inside r1-studio/ for full Theia build (requires yarn):
yarn && yarn build:extensions && yarn build:browser && yarn --cwd browser-app start
```

### Docker

```bash
docker build -t r1-studio:theia -f r1-studio/Dockerfile .
docker run -p 3001:3001 -e R1_UNIVERSITY_URL=http://host.docker.internal:3000 r1-studio:theia
```

## Hosting inside R1 University

`/studio` (`src/app/(studio)/studio/page.tsx`) is the **Theia host**:

- When `THEIA_URL` is configured and reachable, it iframes the Theia browser app same-origin via `/api/studio/theia-proxy` (so cookies/auth flow).
- When not configured (e.g. local dev without Theia running), it renders a setup guide and a link back to the dashboard — never a fake editor.
- Local dev/prod via `scripts/r1-orchestrator.mjs` (wired to `npm run dev`/`npm run start`) spawns the internal dev Theia automatically and waits for `/health` — no second terminal. For external sidecars (Docker, `THEIA_URL=https://theia.internal`), the orchestrator detects the non-local host and does not spawn.

See `src/app/api/studio/theia-proxy/route.ts`, `src/lib/studio/theia-config.ts`, `scripts/r1-orchestrator.mjs`.

## License

- This product's R1-specific code: same license as R1 University repository.
- Eclipse Theia: [EPL-2.0](https://github.com/eclipse-theia/theia/blob/master/LICENSE).
- R1 Studio does not claim ownership of Eclipse Theia.
