# R1 Presentation Studio — Implementation Tracker

> Maintained per the mission's execution instructions. Status vocabulary:
> `NOT STARTED` · `IN PROGRESS` · `BLOCKED` · `IMPLEMENTED` · `VERIFIED`  
> VERIFIED requires tests + acceptance criteria passing with evidence. UI-only never counts.

**Last updated:** 2026-11-07 (Phase 0 complete; Phase 1 foundation increment in progress)

---

## Phase 0 — Repository Audit and Baseline

**Status: IMPLEMENTED** (audit saved; implementation continues under Phase 1)

- Implemented: full repo inspection (git baseline, uncommitted-work boundary, architecture, reusable systems, gaps, integration points, conflicts). Docs: `docs/roadmap/R1-PRESENTATION-STUDIO-ROADMAP.md`, `docs/roadmap/R1-PRESENTATION-STUDIO-AUDIT.md`, this tracker.
- Files created: `docs/roadmap/R1-PRESENTATION-STUDIO-ROADMAP.md`, `docs/roadmap/R1-PRESENTATION-STUDIO-AUDIT.md`, `docs/roadmap/R1-PRESENTATION-STUDIO-TRACKER.md`.
- Database changes: none.
- Tests: none (baseline only).
- Verification: `git status` / `git log` / file reads performed and recorded in the audit.
- Known limitations: audit is point-in-time; parallel session's uncommitted work may evolve.
- Remaining: none for Phase 0 itself.
- Next action: Phase 1 foundation increment (new paths only).

## Phase 1 — R1 File System

**Status: IMPLEMENTED** — remainder increment in progress (versions, download, extraction)

- Implemented (foundation increment, new paths only):
  - `src/lib/files/types.ts` — `FileKind`, `ProcessingStatus`, `R1File`, `R1FileVersion`, `R1FileReference`, `R1Asset`, `R1BrandProfile` types; `SUPPORTED_FORMATS` registry (PDF/DOCX/PPTX/XLSX/CSV/PNG/JPG/SVG/MP4/WebM/MP3/WAV); digest/meta helpers.
  - `src/lib/files/validation.ts` — filename sanitization, format detection, per-kind size caps, MIME/extension consistency, upload validation (pure, node-testable).
  - `src/lib/files/chunking.ts` — bounded text chunker with page/section citations + partial-retrieval window helper.
  - `src/lib/files/search.ts` — filename search ranking, metadata filter matching, content search over chunks.
  - `src/lib/files/processors.ts` — per-format processor registry contract (metadata-only in Phase 1; extraction in Phases 2–7).
  - `src/lib/files/index.ts` — public exports.
  - `supabase/migrations/20260926000000_r1_files.sql` — additive, idempotent DDL: `r1_files`, `r1_file_versions`, `r1_file_references`, `r1_assets`, `r1_brand_profiles`, `r1_file_chunks`, `r1_processing_jobs`; owner-only RLS; private bucket `r1-files`.
  - `src/app/api/files/route.ts` — upload (`POST` multipart, auth+origin+rate-limit already wired in code) + list/search (`GET`).
  - `src/app/api/files/[id]/route.ts` — metadata (`GET`), soft delete (`DELETE`), restore (`POST ?action=restore`).
  - `src/app/api/files/[id]/content/route.ts` — partial content retrieval (offset/limit/page/section).
  - `src/app/api/files/[id]/references/route.ts` — list + attach + remove references.
  - Tests: `src/lib/files/validation.test.ts`, `src/lib/files/chunking.test.ts`, `src/lib/files/search.test.ts`.
- Files created: listed above + tests. **No existing file modified** (verified: `git status` shows our footprint is 4 untracked new paths only).
- Database changes: new migration file (not applied to production; additive DDL only).
- Tests + verification (2026-11-07):
  - `npx tsc --noEmit` — clean.
  - `npx eslint src/lib/files src/app/api/files` — clean.
  - `npx vitest run src/lib/files` — **29/29 passed**.
  - Regression: `schema/ops/motion` presentation tests + `src/lib/files` — **56/56 passed**.
- Known limitations: processors are metadata-only stubs (extraction lands in Phases 2–7); no resumable upload yet (per-kind caps documented); duplicate detection is hash-based client validation helper only; migration not yet applied to a running dev Supabase (needs `supabase db push` in dev with approval).
- Remaining for full Phase 1: apply migration in dev + verify RLS; version-upload endpoint; download signed-URL endpoint; processor status transition wiring (jobs table).
- Next action: apply migration in dev → add version/download endpoints → Phase 2 reference context.

### Phase 1 remainder + Phase 2 increment (COMPLETED + VERIFIED)

- Dependencies added (reversible, server-side only): `pdf-parse`, `mammoth`, `xlsx`.
- New (this increment):
  - `src/lib/files/extractors/csv.ts` — CSV → sheets/tables/typed cells/text.
  - `src/lib/files/extractors/svg.ts` — SVG title/desc/text extraction.
  - `src/lib/files/extractors/docx.ts` — DOCX via mammoth (headings, paragraphs, tables, image count).
  - `src/lib/files/extractors/pdf.ts` — PDF via pdf-parse (per-page text, page count).
  - `src/lib/files/extractors/xlsx.ts` — XLSX via SheetJS (sheets, tables, types).
  - `src/lib/files/extractors/index.ts` — dispatcher (buffer+mime → extraction) + image-dimension + media metadata.
  - `src/lib/files/extractors/fixtures.ts` — in-memory real-file fixture builders (valid DOCX/XLSX/PDF bytes).
  - `src/lib/files/context.ts` — multi-file context preparation (rank chunks per task, bounded package with citations).
  - `src/lib/files/duplicates.ts` — SHA-256 (node) + FNV-1a (browser-safe).
  - `src/lib/files/brands.ts` — brand payload validation + theme-token mapping.
  - `src/app/api/files/[id]/extract` — run extractor, persist chunks, set ready/failed.
  - `src/app/api/files/[id]/versions` — new-version upload (bumps current_version) + signed download (`GET`).
  - `src/app/api/files/context` — multi-file context package API (ownership → download → extract → chunk → rank → package).
  - `src/app/api/assets` — reusable image/video/audio asset library (list/create/delete; references file, no copy).
  - `src/app/api/brand` — brand profiles (list/create/delete) + theme tokens.
  - `src/features/files/useFiles.ts` — browser client hook (list/upload/extract/delete/restore).
  - Tests: `extractors.test.ts` (real DOCX/XLSX/PDF/CSV/SVG bytes), `context.test.ts`, `brands.test.ts`.
- Verification (2026-11-07): `vitest run src/lib/files` **47/47 passed**; regression (presentations schema/ops/motion/agent pipeline) **40/40 passed**; `tsc --noEmit` clean; `eslint` clean on all new paths.
- Known limitations: PPTX extraction deferred to Phase 5 (import); extract route runs synchronously (fine at current file sizes; async queue is a follow-up); migration still needs dev DB application for live API testing.
- Remaining: apply migration in dev + live API smoke test; mount FilePicker UI in Studio (blocked on parallel session's uncommitted Studio edits — deliberately not touched).

## Phase 2 — Reference Files & Multi-file Context

**Status: IMPLEMENTED + VERIFIED**

- Implemented: `src/lib/files/context.ts` (extract → chunk → rank → bounded cited package with token budget), `POST /api/files/context` (multi-file → package, reuses persisted chunks when present), extractors feeding it (PDF/DOCX/XLSX/CSV/SVG), per-file lifecycle APIs (upload/list/delete/restore/extract/versions/download), `useFiles` browser hook.
- Agent wiring (additive, pipeline untouched): `RequestSchema.context { fileIds, taskQuery? }` → `src/lib/files/agent-bridge.ts` builds a bounded cited section → optional params on `buildAgentUserPrompt`, `buildDesignUserPrompt`, `buildDiscussionUserPrompt`, `buildRefinementUserPrompt`. Verified: agent prompt/design/discuss suites pass; prompts byte-identical when no context attached.
- Tests: `context.test.ts` (5), `reference-section.test.ts` (4). Full agent suite: 427/427 green.
- Remaining: attach/pick UI (needs Studio mount point; parallel session holds Studio edits).

## Phase 3 — Image Assets & Brand Assets

**Status: IMPLEMENTED** (library APIs + brand validation; insert/apply UI pending)

- Implemented: `src/app/api/files/assets` (promote image/video/audio file → reusable asset; list/delete; file referenced, never copied). Namespaced under /api/files — the existing trusted asset intake at `/api/assets` (M2.1, `src/lib/assets/trust`) is a separate layer and was restored untouched after an accidental overwrite was caught and reverted. `src/app/api/brand` (brand profiles CRUD + theme tokens), `src/lib/files/brands.ts` (hex-color validation, palette/font/typography rules, `brandToThemeTokens` mapping shared by human + agent).
- Tests: `src/lib/files/brands.test.ts` (5 tests).
- Remaining: insert-asset / apply-brand UI + agent tools (`get_brand_profile`, `apply_brand_profile`) — Phase 11; image element `src` resolution from `fileId`.

## Phase 4 — Document to Presentation

**Status: IMPLEMENTED** (PDF/DOCX → presentation via existing agent workflow)

- Implemented: `src/lib/files/doc-bridge.ts` (`prepareDocumentForPresentation`: sections→slides, tables, image count, ready-made agent intent), `POST /api/presentations/from-file` (retrieve → extract → prepare → create presentation → return intent + `context.fileIds` for the existing agent route; source reference recorded, file never copied). Generation uses the existing agent with the existing pipeline; user reviews in Studio.
- Tests: `doc-bridge.test.ts` (3).
- Remaining: deterministic skeleton (no-AI) fallback; live smoke test needs dev DB + model key. XLSX→deck intentionally deferred to Phase 6 charts.

## Phase 5 — Presentation Import

**Status: IMPLEMENTED** (PPTX → editable R1 presentation)

- Implemented: `src/lib/files/pptx-import.ts` (JSZip parse → slides/titles/body text as editable text elements via schema factories; per-part native/approximated/unsupported classification; originals never faked), `POST /api/import/pptx` (ownership → import → `validatePresentation` gate → save + source reference). R1-format import reuses the existing document load path.
- Tests: `pptx-import.test.ts` (3, real PPTX bytes).
- Remaining: image embedding (currently counted/approximated), shape/chart preservation; save-and-reopen round-trip test needs dev DB.

## Phase 6 — Data Visualization

**Status: IMPLEMENTED** (data layer + APIs; element rendering for scatter/stacked pending Studio)

- Implemented: `src/lib/files/charts.ts` (ChartSource, numeric validation, range windows, missing→null, bar/line/pie/donut/area + stacked flag, scatter points resolver), `POST /api/charts` (resolve → chartData + source ref, pie rules), `POST/GET /api/charts/refresh` (live re-resolve + sheet inspection for range selection UI), `useFiles` hook reused for picking XLSX/CSV.
- New dep (reversible, server-side): `jszip`.
- Tests: `doc-bridge.test.ts` chart suite (6).
- Remaining: scatter/stacked rendering in ElementView (parallel session owns the file); `create_chart` agent tool (Phase 11); XLSX range-picker UI.

## Phase 7 — Video & Audio Assets

**Status: IMPLEMENTED** (insert API + rendering + playback editing)

- Implemented: `src/lib/files/media.ts` (MIME classification, playback config validation, media-frame props, readback), `POST /api/media/insert` (owned video/audio → `media-frame` through `runPipeline` + fenced save — the same path the agent uses; signed URLs; source reference), `ElementView` media-frame rendering (`<video>`/`<audio>` when `imageUrl` is media), `update_media` command (canonical, additive) + patch-engine builder + VisualDock playback controls (autoplay/loop/muted/volume/start), agent `update_media` op (Phase 11 prep).
- Tests: `media.test.ts` (7) + agent `media-op.test.ts` (2).
- Browser/desktop playback verification needs a live session; geometry/thumbnail handling reuses image-slot patterns.

## Phase 8 — Visual Editing Layer

**Status: IMPLEMENTED + MOUNTED** (Studio integration complete)

- Implemented (engine):
  - `src/lib/editing/element-registry.ts` — DOM discovery (`data-r1cc-editor` → `data-r1-el`/`data-element-id` → pure geometry matching → unidentified), per-property classification (editable/conditional/readonly/unsupported) from the component registry, registry validity checks. DOM state never commits.
  - `src/lib/editing/patch-engine.ts` — text/run/move/resize/appearance/image/layer/lock/delete/duplicate → real commands; whole-text replacement preserves single-run styling; no HTML string patching (html `innerHTML` = unsupported by design).
  - Round-trip verified: patch → `applyCommand` → `validatePresentation` for every op type; locked elements refused by canonical ops.
- Implemented (surface, `src/features/editing/*`): click-to-select + drag-move + corner resize (`SelectionOverlay`), right-click menu scoped to the editing surface (`EditContextMenu`: Duplicate/Delete/Lock/Forward/Backward), `VisualPropertiesPanel` (text, font size, image URL, x/y/w/h, opacity, radius — only class-editable props), `useVisualEditing` hook. All dispatch through the existing store (history/autosave/persistence free).
- Tests: `element-registry.test.ts` (7, jsdom), `patch-engine.test.ts` (5).
- Remaining: marquee multi-select; full CSSOM-level readback.

Studio mount (this increment): `VisualEditingSurface` wraps `<SlideCanvas/>` in Studio's canvas region (additive, mirrors the AnimationsPanel pattern); new `visual` dock tab renders `VisualDock` (properties + transitions). Edits flow through the existing store → `useAutosave` + `presentation_versions` persistence + undo/redo (covered by `persistence.test.ts`).

## Phase 9 — Advanced Transitions Engine (48 + morph)

**Status: IMPLEMENTED + INTEGRATED**

- Implemented: `src/lib/transitions/transitions.ts` (48-effect registry aligned to **canonical schema ids** — 12 subtle / 29 exciting / 7 dynamic; stable ids, option sets, native/approximated classification with notes, apply-to-all/range planner → `set_slide_transition` commands, preview descriptor), `morph.ts` (id + geometry matcher with 400px gate + safe far-apart fallback, linear interpolator, transform builder), `POST/GET /api/transitions` (discovery/info/preview/plan).
- Rendering: existing `MOTION_KEYFRAMES_CSS` (already injected in present mode + HTML export) covers all 48 canonical ids — verified per-effect (`slideTransitionCss` non-null for 47, null for cut) and per-keyframe (bundle coverage test). No duplicate CSS engine.
- Studio UI: `TransitionsDock` in the Visual tab — local-registry discovery (offline), real-keyframe preview strip (`MOTION_KEYFRAMES_CSS` + `slideTransitionCss`), per-slide Apply, bulk "Apply to all" (`applyToAll` = one undo step), approximated badge with note.
- Tests: `transitions.test.ts` (11) including runtime-render and bundle-coverage assertions.
- Remaining: morph runtime driver (per-element interpolation in present mode; CSS fallback ships today).

## Phase 10 — Zoom Navigation

**Status: IMPLEMENTED** (model + APIs + resolution; runtime navigation mount pending)

- Implemented: `src/lib/zooms/zooms.ts` (link validation; id-based resolution that survives reorder/deletion; broken-ref reporting; summary overview builder), `supabase/migrations/20260926000001_r1_zooms.sql` (additive `r1_zoom_links` + owner RLS), `GET/POST/DELETE /api/zooms` (list with live resolution, create, delete).
- Tests: `zooms.test.ts` (6).
- Remaining: present-mode navigation interaction (enter/exit zooms, thumbnails) — mount point in PresentationMode (parallel-owned).

## Phase 11 — AI Agent Integration

**Status: IN PROGRESS** (additive ops; no pipeline changes)

- Implemented so far: `update_media` agent op (schema + translate + pipeline round trip, `media-op.test.ts`); transitions already in the agent vocabulary (`set_slide_transition`); visual editing ops already agent ops (`update_text`/`move`/`resize`/…); chart data flows through `chartData` props + `update_data`; reference context injected as prompt section (Phase 2).
- Next: file/asset/brand/chart/document Zoom/media agent tools as ops (`list_files`, `get_brand_profile`, `create_chart`, `insert_video_asset`, …) — each additive, shared engines, tools surface via the existing translation path.

## Phase 12 — Final QA and Release

**Status: NOT STARTED**
