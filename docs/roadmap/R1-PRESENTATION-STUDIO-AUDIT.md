# R1 Presentation Studio — Phase 0 Architectural Audit and Baseline

> **Date:** 2026-11-07  
> **Branch:** `master` (up to date with `origin/master`)  
> **Auditor note:** describes the *actual* codebase as inspected — not the architecture the mission describes.  
> **Companion:** `docs/roadmap/R1-PRESENTATION-STUDIO-ROADMAP.md` · tracker: `docs/roadmap/R1-PRESENTATION-STUDIO-TRACKER.md`

---

## 1. Git baseline and in-flight work (critical boundary)

```
git status (2026-11-07):
  M src/features/presentations/PresentationMode.tsx   | 20 +-
  M src/features/presentations/SlideCanvas.tsx        | 21 +-
  M src/features/presentations/Studio.tsx             | 11 +-
  M src/features/presentations/store.tsx              | 26 +-
  M src/lib/presentations/build.ts                    | 90 +-
  M src/lib/presentations/commands.ts                 |  2 +-
  M src/lib/presentations/motion.ts                   | 204 +-
  M src/lib/presentations/ops.ts                      | 69 +-
  M src/lib/presentations/schema.ts                   | 32 +-
  Untracked: MECHANICS.md, mechanics.json, craft.json, feed.json, usage.json,
             capture/, inbox/, investigation.cany/, graphify-out/,
             docs/presentation-upgrade/deckcraft-commands-raw.json,
             src/features/presentations/AnimationsPanel.tsx,
             src/lib/presentations/deckcraft.ts,
             src/lib/presentations/transition-sound.ts
```

- 9 modified files, all inside the presentation studio; total diff `417 insertions / 58 deletions`.
- Untracked files include new studio features (`AnimationsPanel`, `deckcraft`, `transition-sound`) — clearly an **active parallel session**.
- `HEAD` = `3124c8e fix(presentations): let slide ops target batch-created slides via slideRef`.
- **Rule for this mission:** never touch, revert, or rebase those paths. Phase 1 implementation uses **new paths only**: `src/lib/files/*`, `src/app/api/files/*`, `supabase/migrations/*r1_files*`, `docs/roadmap/*`. Verified by `git diff --stat` after implementation (only new files + roadmap docs).

---

## 2. Existing architecture (verified)

### 2.1 Presentation Generator architecture

- **Canonical state (authoritative):** Zod schema, `PRESENTATION_SCHEMA_VERSION = 3` (`src/lib/presentations/schema.ts`). Stable IDs (`stableId`), geometry (x/y/w/h/rotation), constraints/anchors, rich text (runs/paragraphs), 37+ component kinds.
- **Derived representation:** HTML is deterministic output of `html-mapping.ts` (+ `build.ts` composition). Export via `export-html.ts`; portable JSON via `portable.ts`.
- **Ops/commands:** pure `applyCommand(doc, cmd)` on deep clone (`ops.ts`); finite command vocabulary (`commands.ts`); store wraps with history + validation + autosave (`store.tsx`, `useAutosave.ts`); version checkpoints in `presentation_versions`.
- **Registry:** closed 37-literal component registry (`registry.ts`) — renderers, inspector, validator, and agent prompts all consume it; agent prompt is *generated* from it (`buildCapabilityPrompt`), never hand-duplicated.
- **Themes/geometry/layout:** `themes.ts`, `geometry.ts`, `layout.ts`.

### 2.2 AI agent architecture (must preserve)

```
src/lib/presentations/agent/
  context.ts      scoped digest (meta + per-slide inventory + current slide full)
  pipeline.ts     all-or-nothing transaction: translate ops → commands on clone
  translate.ts    agent op → command, ref scopes
  ops-schema.ts   agent op schemas
  prompts.ts + design.ts + creative-direction.ts   prompt generation from registry
  vision-repair / visual-critic / rendered-quality / quality.ts   render-verify loop
  execution / execution-budget / model / model-choice   provider plumbing + fallbacks
  multi-slide-workflow / vision-ledger   generation orchestration
```

Agent operates on **validated ops**, never raw HTML. Generation pipeline: planning → design → code generation (HTML/CSS/JS per slide, sanitized via `custom-code.ts`: block-scoped CSS, sandboxed JS) → render → visual inspection → refinement. `src/app/api/presentations/agent/route.ts` is the server entry.

**Implication for Phases 2/11:** reference context must enter as *prepared data* via `AgentContext` / generation request — the pipeline itself must not be rewritten.

### 2.3 Rendering / editor / persistence

- Rendering: `ScaledSlide.tsx`, `ElementView.tsx`, `SlideCanvas.tsx`, `SlideNavigator.tsx`, `PresentationMode.tsx` (present runtime), `render-review.ts`, `render-inspection.ts`, `render-verification.ts`.
- Editor: `Studio.tsx`, `Inspector.tsx`, `SourceEditor.tsx`, `Toolbar.tsx`, `tool-panels.tsx`, `editor-ui.tsx`. Editing today = inspector forms → ops → store. **No rendered-DOM element registry, no patch engine** (Phase 8 gap confirmed).
- Persistence: Supabase `presentations` + `presentation_versions` (owner-only RLS, `creator_id = auth.uid()`); private bucket `presentation-images`; API routes under `src/app/api/presentations/*` with `originGuard` + `requireAuth` + `rateLimit`.
- Media today: images only. Client downscale (`image-upload.ts`: canvas re-encode, ≤2560px edge, 6 MB budget), upload route `POST /api/presentations/[id]/images` (PNG/JPEG/WebP/GIF ≤ 6 MB, key `presentations/{id}/{ts}-{rand}.{ext}`, signed URL 1 y). **No file system, no brand profiles, no video/audio.**

### 2.4 Motion / transitions today

- `motion.ts`: CSS-only deterministic mapping — element entrance/emphasis/exit keyframes + ~15 slide transitions (`fade/slide/push/zoom/wipe/cut/morph/split/reveal/dissolve/blinds/uncover/cover/randomBar/shape/flash` + RTL mirrors). No JS runtime; reduced-motion respected by callers.
- In-flight (uncommitted): `deckcraft.ts` + `AnimationsPanel.tsx` + `transition-sound.ts` extend galleries toward DeckCraft 0.15.1 parity (48-ish ids, synthesized sounds) — **this is the parallel session's work; Phase 9 builds on it, never replaces it silently.**
- Schema already carries per-slide transition fields: `transition`, `transitionDuration`, `transitionEasing`, `transitionOption`, `transitionSound`, `transitionSoundLoop`.

### 2.5 Charts today

Registry kinds `bar/line/pie/donut/area-chart` with `chart-data` capability and `update_data` agent op. Data lives inline on elements. **No spreadsheet ingestion, no range/column picker, no refresh binding** (Phase 6 gap confirmed).

### 2.6 DB schema + storage (verified)

- `20260923000000_presentations.sql`: `presentations`, `presentation_versions`, owner-only RLS, private bucket `presentation-images` (`storage.buckets` insert, `public = false`).
- `20260925000000_presentations_checkpoint_management.sql`: checkpoint management.
- No `r1_files` tables/bucket yet → Phase 1 greenfield. Auth: Supabase SSR (`createServerSupabaseClient` / service client server-side), `requireAuth` from `lib/auth/rbac`, `originGuard`, `rateLimit` from `lib/rate-limit` — all reusable.

### 2.7 Testing infrastructure

- Vitest 4.1.10, node environment, `src/**/*.test.{ts,tsx}` (alias `@` → `src`). Full presentation suites checked in (`schema`, `ops`, `build`, `motion`, `pipeline`, etc.).
- `npm test` = `scripts/run-e2e-audit.js`; `test:adversarial` / `test:red-team` under `tests/security/`. Typecheck `npm run typecheck`, lint `npm run lint`.

---

## 3. Reusable systems (build on these, don't duplicate)

| Reusable | Location | Use in later phases |
|---|---|---|
| Auth + RBAC + origin guard + rate limit | `lib/auth/*`, `lib/rate-limit.ts` | All new API routes |
| Supabase server/service clients | `lib/supabase/server.ts` | File storage, RLS |
| Zod schemas, stable IDs, `newId` | `presentations/schema.ts`, `registry.ts` | File/asset/brand schemas |
| Ops → commands → store → versions | `ops.ts`, `commands.ts`, `store.tsx` | Patch engine, chart updates, transition config must flow here |
| Registry + capability prompt generation | `registry.ts` | New element kinds (media, charts) |
| Image pre-processing | `features/presentations/image-upload.ts` | Image assets (Phase 3) |
| Image upload route + bucket | `api/presentations/[id]/images`, `presentation-images` | Pattern for `/api/files` (but cross-app) |
| CSS motion mapping | `motion.ts`, `deckcraft.ts` (in-flight) | Transition engine renderers (Phase 9) |
| Share/export/portable | `share-server.ts`, `sharing.ts`, `portable.ts`, `export-html.ts` | Import/export compatibility (Phase 5) |
| Custom-code sanitization | `custom-code.ts` | Reference content + import safety |

---

## 4. Missing capabilities (the roadmap gaps)

1. No file system (`src/lib/files/*` absent; no `r1_files` tables/bucket).
2. No reference-file attach/context pipeline (agent context has no file references).
3. No image/brand asset libraries (only per-presentation image URLs).
4. No document extraction (no PDF/DOCX processors).
5. No PPTX import (`deckcraft.ts` is new/untracked, but no PPTX parser exists).
6. No spreadsheet ingestion (XLSX/CSV → chart binding absent).
7. No video/audio support (upload route allow-list is images only).
8. No rendered-DOM element registry or patch engine (editor is inspector-only).
9. No complete 48-effect transition engine + morph matching (partial CSS list only; in-flight DeckCraft work extends it).
10. No zoom navigation data model or runtime.
11. No agent tools for any of the above.

---

## 5. Integration points (defined, not yet implemented)

| New system | Touches (existing, untouched until its phase) |
|---|---|
| R1 File System (P1) | Supabase (new tables/bucket), auth libs; **no** presentation code touched |
| References (P2) | `agent/context.ts` (+ request payload), new reference tables, file content API |
| Assets/brand (P3) | `registry.ts` (new capabilities), `themes.ts` (brand → theme mapping), image element `src` resolution |
| Doc→Deck (P4) | Processors → prepared-content struct → agent generation request (payload only) |
| Import (P5) | PPTX parser → ops/commands; `portable.ts` for round-trip |
| Charts (P6) | `chart-data` elements + `update_data` op; spreadsheet processors → chart datasource |
| Media (P7) | New media element kinds; upload route patterns; present runtime + export |
| Visual editing (P8) | `ElementView`/`SlideCanvas` (read-only DOM observation first); **patch → ops/commands** (never direct DOM commit) |
| Transitions (P9) | `motion.ts`/`deckcraft.ts` + slide transition fields + present/export renderers |
| Zoom (P10) | Slide model (additive `zooms`), present runtime navigation |
| Agent tools (P11) | `agent/ops-schema.ts` + `translate.ts` + `pipeline.ts` — additive ops only, existing ops unchanged |

---

## 6. Potential conflicts

| Conflict | Mitigation |
|---|---|
| Parallel session's uncommitted presentation edits | New-paths-only implementation; `git diff --stat` gate in tracker |
| `presentation-images` vs new `r1-files` bucket | Keep both; migrate consumers incrementally (Phase 3); signed URLs keep working |
| Extraction weight (PDF/DOCX/XLSX) | Async job model + resource limits; route never blocks on parsing |
| Transition fidelity | Native/Approximated/Unavailable per effect; no false claims |
| Agent regression | Zero agent changes until Phase 11; full presentation test suite per phase |

---

## 7. Recommended implementation boundaries

- **Phase 1 (this increment):** `src/lib/files/{types,validation,chunking,search,processors}.ts` (pure, node-testable) · `supabase/migrations/20260926000000_r1_files.sql` (additive, idempotent) · `src/app/api/files/{route.ts,[id]/route.ts,[id]/content/route.ts,[id]/references/route.ts}` · `r1-files` private bucket DDL · tests beside code. **No changes** to `src/lib/presentations/*`, `src/features/presentations/*`, or agent code.
- **Subsequent increments:** one phase (or one sub-slice) at a time, each with tests + tracker update before the next begins.
- **Never:** modify prod data, destructive migrations, remove functionality, or rewrite the agent pipeline.

---

## 8. Baseline verification performed

- `git status`, `git branch`, `git log` inspected (master, `3124c8e`).
- Read: `schema.ts` (v3, transitions), `registry.ts`, `ops.ts`, `motion.ts`, `agent/pipeline.ts`, `agent/context.ts`, `image-upload.ts`, `api/presentations/[id]/images/route.ts`, `supabase/migrations/*presentations*.sql`, `package.json`, `vitest.config.mts`.
- Confirmed: no `src/lib/files/` exists; no PPTX/PDF/DOCX/XLSX parsers in dependencies (would need adding per phase — nothing removed).

---

*Phase 0 status: IMPLEMENTED (audit + baseline recorded). Next: Phase 1 foundation increment.*
