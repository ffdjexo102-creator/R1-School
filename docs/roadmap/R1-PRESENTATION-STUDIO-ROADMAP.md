# R1 Presentation Studio — Master Implementation Roadmap

> **Project:** R1 University — R1 Presentation Generator → R1 Presentation Studio  
> **Repository:** `ffdjexo102-creator/R1-School`  
> **Local project:** `Workspace/01-Work/Software-Development/R1-School`  
> **Status:** Living roadmap. Updated by the implementation tracker as phases land.  
> **Companion documents:**
> - Architectural audit (actual codebase, Phase 0): `docs/roadmap/R1-PRESENTATION-STUDIO-AUDIT.md`
> - Implementation tracker (status per phase): `docs/roadmap/R1-PRESENTATION-STUDIO-TRACKER.md`
> - This document (`R1-PRESENTATION-STUDIO-ROADMAP.md`): complete vision, architecture, data models, API contracts, testing, phases, acceptance criteria, risks.

---

## 1. Project objectives

Transform the existing R1 Presentation Generator into a comprehensive professional presentation creation, editing, asset management, and presentation runtime environment — **without replacing its AI agent**.

Target capabilities:

1. **R1 File System** — one cross-app file layer owned by R1 University (Presentation Generator, Study Assistance, Documents, Video Editor, AI Tutor, future apps).
2. **Reference files + multi-file context** — attach many files to a generation task; extract partial, cited context for the existing agent.
3. **Image assets + brand assets** — reusable libraries, no duplicate physical storage, brand profiles the agent and user share.
4. **Document → Presentation** — PDF/DOCX → reviewed deck through the existing generation workflow (no replacement pipeline).
5. **Presentation import** — PPTX + existing R1 formats → editable R1 representation, with honest native/approximated/unsupported classification.
6. **Data visualisation** — Excel/CSV → reusable chart elements backed by live data references.
7. **Video & audio assets** — insert, position, configure playback in browser + desktop.
8. **Visual editing layer** — click-to-select editing of generated HTML/CSS/JS decks via an independent Element Registry + safe Code Patching Engine. Works offline, no AI API required.
9. **Advanced transitions engine (48 effects + morph)** — one shared engine for human editor and AI agent.
10. **Zoom navigation** — Summary / Section / Slide zooms as navigation features.
11. **AI agent integration** — expose the above as tools through the agent's existing tool architecture. The agent's planning/design/code-generation pipeline is untouched.

**Definition of done per phase:** implementation + tests + integration + documentation + verification. UI-only does not count.

---

## 2. Architectural principles (non-negotiable)

### 2.1 Preserve the existing AI agent

The current agent (`src/lib/presentations/agent/*`) performs: planning → design → code generation (HTML/CSS/JS) → rendering → visual inspection → refinement, with provider integrations and fallbacks. **Preserved exactly.**

- DO NOT rebuild the agent.
- DO NOT replace code generation with structured slide generation.
- DO NOT change planning/design architecture, generation pipeline, model/provider system, or existing tools.
- DO NOT force the agent onto a new generation architecture.

New capabilities are **independent systems** integrated through well-defined interfaces. The agent gains access to them as additional tools; its operating principles do not change.

### 2.2 Preserve existing features

- No removal of existing functionality; no silent replacements; no regressions; no overwriting unrelated work (see §14 on the in-flight uncommitted work).
- No production data modification; no destructive migrations; no removal of proven-necessary dependencies.
- Backward compatibility wherever possible (schema versioning, additive migrations, tolerant validators).

### 2.3 Shared engines, dual consumers

```
Human Editor  ──►  Shared APIs / Engines  ◄──  AI Agent
                (File System, Chart Engine,
                 Transition Engine, Patch Engine)
```

Never implement separate transition/editing engines for agent vs human. One implementation, two callers.

### 2.4 Canonical state stays authoritative

Existing architecture (verified in audit): `Presentation` document (Zod schema v3) is authoritative; HTML is a deterministic derived representation (`html-mapping.ts`); the agent operates via validated ops → commands → pure `applyCommand` on a clone (`ops.ts`, `pipeline.ts`), validated before commit (`validator.ts`).

New systems extend this:
- Files/assets reference document elements; elements reference `fileId`/`assetId` where appropriate (additive optional fields, tolerant readers).
- Visual editing patches go through the same op/command/store/history path — never direct DOM writes to committed state.
- Transitions live on `Slide.transition*` (already present) extended by the transition engine registry.

### 2.5 Security and privacy by default

- Owner-only RLS mirroring `presentations` (`creator_id = auth.uid()`); service-role storage access only server-side; signed URLs only; no unrestricted public objects.
- File-type allowlists, size limits, safe processing (never execute extracted content; treat extracted text as untrusted data).
- All uploads pass `originGuard` + `requireAuth` + `rateLimit`, consistent with existing API routes.

### 2.6 Incremental, verifiable phases

Each phase: inspect → implement → test → integrate → document → verify. A phase moves to VERIFIED only when acceptance criteria pass with evidence.

---

## 3. Existing system summary (verified, see audit for detail)

| Area | Actual implementation |
|---|---|
| Document model | Zod schema, `PRESENTATION_SCHEMA_VERSION = 3`, stable IDs, geometry, rich text, 37 component kinds via closed registry (`registry.ts`) |
| Agent | `src/lib/presentations/agent/*`: context (scoped digest), pipeline (translate ops → commands on clone, all-or-nothing), prompts generated from registry, vision/render/repair loops |
| Rendering | Deterministic `html-mapping.ts`; `ScaledSlide`/`ElementView`; store (`store.tsx`) with history, autosave, version checkpoints |
| Persistence | Supabase: `presentations`, `presentation_versions`; private bucket `presentation-images`; owner-only RLS; API routes under `src/app/api/presentations/*` |
| Media today | Images only: client canvas downscale (`image-upload.ts`, ≤2560px, ≤6 MB), per-presentation upload route, signed URLs (1 y) |
| Motion today | CSS-only `motion.ts`: element entrance/emphasis/exit + ~15 slide transitions; DeckCraft parity layer (`deckcraft.ts`, `AnimationsPanel.tsx`) — **in-flight uncommitted work, do not overwrite** |
| Editor today | `Studio.tsx`, `Inspector.tsx`, `SourceEditor.tsx`, `SlideCanvas.tsx`, `Toolbar.tsx` — property editing via ops, no DOM-patch engine, no element registry from rendered DOM |
| Charts today | Registry kinds (`bar/line/pie/donut/area-chart`) with `chart-data` capability, but no spreadsheet ingestion, no range/column pickers, no data-refresh binding |
| Tests | Vitest (`src/**/*.test.{ts,tsx}`), e2e audit script, security/adversarial suites (`tests/security/*`) |

Missing capabilities (the gaps this roadmap fills): cross-app file layer, reference-file context pipeline, brand profiles, document extraction, PPTX import, spreadsheet ingestion, video/audio, rendered-DOM element registry + patch engine, 48-effect transition engine + morph, zoom navigation, agent tools for all of the above.

---

## 4. R1 File System (Phase 1)

### 4.1 Ownership and purpose

A centralized file management system **owned by R1 University**, not by Presentation Generator. It is the single identity/metadata layer; applications hold *references*, never ownership copies.

Target consumers: Presentation Generator, Study Assistance, Documents, Video Editor, AI Tutor, future apps.

### 4.2 Responsibilities

Uploads, downloads, stable file IDs, metadata, organization (folders/tags), listing, search, deletion, restoration (soft delete), versioning, ownership, access permissions, processing status, duplicate detection, shared asset references.

### 4.3 Supported formats (initial)

| Format | Kind | Purpose |
|---|---|---|
| PDF | document | documents, references |
| DOCX | document | Word documents |
| PPTX | presentation | presentations |
| XLSX | spreadsheet | spreadsheets |
| CSV | spreadsheet | structured data |
| PNG | image | images |
| JPG/JPEG | image | images |
| SVG | image | vector graphics |
| MP4 | video | video |
| WebM | video | video |
| MP3 | audio | audio |
| WAV | audio | audio |

Design for extension (`SUPPORTED_FORMATS` registry; new formats = registry entry + optional processor).

### 4.4 Processing pipeline

Per-format **independent processors** (registry keyed by extension/kind). Each is responsible for: validation, MIME detection, safe processing, text extraction, image extraction, table extraction, metadata extraction, thumbnails where applicable, status, error handling, resource limits.

Different formats have different requirements — never assume one pipeline fits all.
Extracted content is **untrusted data**: bounded size, sanitized, never executed.

### 4.5 Metadata and permissions

Each file: file ID (UUID), owner ID, original filename, sanitized filename, MIME type, extension, size, storage bucket + object key, created/modified timestamps, current version, processing status, access permissions, application references.

Access control reuses existing auth (`requireAuth`, Supabase RLS owner-only). Private objects are never exposed via unrestricted public URLs — signed URLs only, short-lived for documents/media.

### 4.6 Storage architecture

- One private bucket `r1-files` (object key: `{ownerId}/{fileId}/v{version}/{filename}`), owner-scoped.
- **Reference, don't duplicate:** many applications/presentations reference one `fileId`; physical bytes stored once.
- Separate ownership (`r1_files`) from application references (`r1_file_references`).
- Large-file strategy: resumable/parallel upload path on the roadmap (signed-URL + chunked session), with per-format size caps until then. Respect quotas; preserve identity across apps.
- Existing `presentation-images` bucket remains untouched; image assets (Phase 3) may migrate onto `r1-files` progressively without breaking signed-URL consumers.

### 4.7 Indexing and search (Phase 1 foundation)

Filename search (Postgres `ILIKE` + `pg_trgm` optional), extracted-content search (extracted chunks table with bounded text), metadata filters, page/slide citation fields, partial retrieval API (offset/limit over chunks). Semantic search is explicitly **out of scope** until necessity is demonstrated — no embedding infrastructure in Phases 1–2.

---

## 5. Reference files and multi-file context (Phase 2)

- Attach references from `r1_files` (upload new, pick existing, multi-select). Removing a reference never deletes the original file.
- Reference entity: `{ id, fileId, presentationId|generationJobId, purpose, createdBy, createdAt }`.
- Per-file processing status shown in UI (pending → processing → ready | failed).
- **Context preparation layer** (independent of the agent): extracts + chunks content, ranks chunks per generation task, retrieves relevant windows and specific pages/sections, preserves source citations (`fileId`, page/section, chunk id).
- The agent receives prepared context through its existing integration points (e.g. extended `AgentContext` / generation request payload). Its planning/codegen pipeline is unchanged.
- Large documents: partial retrieval only — the agent never receives unbounded dumps.

---

## 6. Image assets and brand assets (Phase 3)

### 6.1 Image assets

Reusable asset library backed by `r1_files` (kind = image) + `r1_assets` rows (metadata: dimensions, thumbnail key, alt text, tags).
Upload, browse, search, filter, preview, reuse, insert into slides (element `src` becomes a signed URL resolved from `fileId`), replace, crop, fit control, originals preserved, reference without duplicating storage (same `fileId` reused).

### 6.2 Brand assets

`r1_brand_profiles`: user-owned, multiple per user. Fields: name, logos (file references), primary/secondary colors, custom palettes, font families, typography rules, background styles, guidelines (bounded text), theme mapping (→ presentation theme tokens).

- Manually applicable (UI) and agent-accessible (shared tool: `get_brand_profile`, `apply_brand_profile`).
- Agent uses brand assets only through the shared interface; no direct file manipulation.

---

## 7. Document to Presentation (Phase 4)

Pipeline (no replacement generation pipeline):

1. Retrieve document from R1 File System.
2. Extract text, headings, tables, images (per-format processor from §4.4).
3. Identify structure + sections.
4. Prepare presentation content (ordered blocks with source citations).
5. Supply prepared content to the **existing** generation workflow (agent request extended with prepared content).
6. Generate via the existing AI agent.
7. User reviews/edits in Studio.

Source references preserved in slide metadata/notes so edits can trace back to document locations.

---

## 8. Presentation import (Phase 5)

Formats: PPTX, existing R1 formats (document JSON, exported HTML).
Parse structure → slides → text/images/shapes/backgrounds/typography/supported animations+transitions; preserve element relationships where possible; convert into editable R1 representation; allow save + reopen (round-trip test required).

**Compatibility system:** every imported feature classified:
- **Native** — directly supported.
- **Approximated** — represented with documented limitations.
- **Unsupported** — cannot be reliably preserved (listed in import report; never silently dropped).

Original source file retained in `r1_files`.

---

## 9. Data visualization (Phase 6)

Excel/CSV ingestion → reusable chart elements:
Read workbooks; list worksheets; read tables; identify columns; detect types; handle missing values; range + column selection; numeric validation; create/update charts; preserve data-source references (`{ fileId, sheet, range, updatedAt }`).

Initial chart types: bar, line, pie, scatter, area, stacked. Titles, labels, legends, axes, colors, data formatting, resize/position, data refresh.

Charts are first-class elements (existing `chart-data` capability extended); the agent creates charts via shared APIs (`create_chart`, `update_chart_data`).

---

## 10. Video and audio assets (Phase 7)

Video: upload/select from R1 File System, insert, resize, position, playback config (autoplay where supported, loop, mute, start/end points).
Audio: upload/select, insert, playback config (autoplay where supported, volume, loop, start/end points), narration + background audio.
Test browser + Electron desktop compatibility; large-file loading performance (streaming ranges, lazy load) is part of acceptance.

---

## 11. Visual editing layer (Phase 8)

Independent layer over the existing HTML/CSS/JS rendering. The agent is untouched; humans gain direct manipulation.

### 11.1 Element discovery

Inspect the rendered presentation; identify editable elements (text, images, shapes, containers, buttons, SVG where supported, other identifiable DOM nodes). **Element Registry**: stable element identity, type, DOM reference (session-scoped), parent relationship, editable properties, original/current values, property sources.

### 11.2 Selection

Click-to-select, outlines, resize handles, highlighting, nested selection, multi-select where feasible, selection state, right-click contextual menu scoped to the editing surface (never hijacks browser menus elsewhere): Edit, Copy, Duplicate, Delete, Lock/Unlock, Bring Forward/Send Backward, Properties.

### 11.3 Properties panel

Text (content, font family/size/weight, color, alignment, line height, letter spacing, decoration, direction); images (source, crop, fit, position, opacity, radius, shadow); shapes (fill, stroke, width, radius, opacity, shadow); layout (x/y/w/h, rotation, scale, z-index, alignment, distribution); appearance (colors, borders, shadows, opacity, filters, backgrounds). Only reliably editable properties are exposed.

### 11.4 Code Patching Engine

Translate visual edits into safe changes to generated presentation — never regenerate a whole slide for a simple edit. Independent engine using DOM APIs + CSSOM + HTML/CSS parsing + stable IDs + property provenance (HTML attrs, inline styles, stylesheets, CSS variables, generated DOM properties). Controlled patch operations (change text/color/font size/position/size, replace image, opacity, radius…). No unsafe global string replacement.

### 11.5 Property compatibility

Per-property classification: Editable / Conditionally Editable / Read Only / Unsupported — with special handling for canvas, WebGL, JS-generated DOM, SVG, pseudo-elements, third-party components. Complex decks must not break to expose more controls.

### 11.6 Editing history

Undo/redo, autosave, Restore Original, change history, safe state restoration — integrated with existing store/history and version checkpoints.

### 11.7 Offline editing

Selection, text/style/position/size editing, and save work without an AI API call; local assets remain accessible; sync on reconnect where compatible with existing architecture.

### 11.8 Footgun rule

Visual editing edits the **canonical document** through ops/commands (same path as the inspector), so AI, persistence, export, and undo all see one truth. Rendered-DOM state is never committed directly.

---

## 12. Advanced transitions engine (Phase 9)

Independent of the agent; one engine for user and agent; user- and agent-configurable; fully previewable.

### 12.1 Architecture

Transition Registry (stable ID, name, category, options, defaults, renderer, compatibility) · Transition Renderer · Effect Adapters · Timeline Controller · Preview Controller · Compatibility Engine · Presentation Runtime (present mode + HTML export + canvas).

### 12.2 Catalog — 48 requested effects

**Subtle (1–12):** Morph, Fade, Push, Wipe, Split, Reveal, Cut, Random Bars, Shape, Uncover, Cover, Flash.  
**Exciting (13–41):** Fall Over, Drape, Curtains, Wind, Prestige, Fracture, Crush, Peel Off, Page Curl, Airplane, Origami, Dissolve, Checkerboard, Blinds, Clock, Ripple, Honeycomb, Glitter, Vortex, Shred, Switch, Flip, Gallery, Cube, Doors, Box, Comb, Zoom, Random.  
**Dynamic content (42–48):** Pan, Ferris Wheel, Conveyor, Rotate, Window, Orbit, Fly Through.

Each effect is an **implemented renderer** (CSS/JS runtime), not a registered name. Where exact PowerPoint behavior cannot be reproduced, a documented approximation ships.

### 12.3 Configuration

Duration, direction, effect options, sound, advance-on-click, automatic advance, apply-to-all, preview, reverse. Each transition declares supported options.

### 12.4 Compatibility

Native / Approximated / Unavailable per effect. No claim without implemented + tested renderer.

### 12.5 Morph engine

Previous/next element discovery → matching (stable IDs first) → position/size/color/transform comparison → interpolation → cleanup. Safe fallback (crossfade) when matching is unreliable.

### 12.6 Preview

Preview/replay/duration/direction/option adjustment/comparison without permanently mutating the presentation.

---

## 13. Zoom navigation (Phase 10)

Navigation features, not transitions:
- **Summary Zoom** — overview of selected sections, interactive thumbnails, navigate in/out.
- **Section Zoom** — visual link to a section; references update on section change.
- **Slide Zoom** — interactive slide thumbnail; zoom-style entry/exit.

Handle reordering, deletion, section changes, broken references, missing thumbnails gracefully.

Data model: zoom links stored on the slide/document (target type + target id + thumbnail policy); runtime resolves targets dynamically so reordering never breaks them.

---

## 14. Phase 0 audit — what was found (summary; full detail in companion doc)

- **Branch:** `master`, up to date with `origin/master`. **9 modified files** (all presentation-studio: `schema.ts`, `ops.ts`, `commands.ts`, `build.ts`, `motion.ts`, `store.tsx`, `Studio.tsx`, `SlideCanvas.tsx`, `PresentationMode.tsx`) + **untracked in-flight work**: `AnimationsPanel.tsx`, `deckcraft.ts`, `transition-sound.ts`, `MECHANICS.md`, `mechanics.json`, `craft.json`, `feed.json`, `usage.json`, `docs/presentation-upgrade/deckcraft-commands-raw.json`.
- These uncommitted changes are another session's active repair/content work. **Do not overwrite them.** Phase 1 implementation in this mission deliberately touches **new paths only** (`src/lib/files/*`, `src/app/api/files/*`, `supabase/migrations/*r1_files*`, `docs/roadmap/*`) to avoid conflicts.
- Canonical document + ops + agent pipeline verified as described in §3. `presentation-images` bucket and per-presentation upload route verified. Tests: vitest node env, `src/**/*.test.*`.
- No `src/lib/files/*` exists yet → greenfield file layer, no conflicts.

---

## 15. AI agent integration (Phase 11)

### 15.1 Shared architecture

Human Editor → Shared APIs ← AI Agent. Same engines, no duplicates.

### 15.2 Tool catalog (proposed names; adapted to existing conventions at implementation)

**Files:** `list_files`, `search_files`, `get_file_info`, `read_file`, `retrieve_file_content`, `extract_file_content`, `list_file_references`, `attach_reference_file`, `remove_reference_file`, `list_image_assets`, `insert_image_asset`, `get_brand_profile`, `apply_brand_profile`.  
**Visual editing:** `inspect_slide_elements`, `inspect_element`, `get_element_properties`, `update_element_text`, `update_element_style`, `update_element_position`, `update_element_size`, `replace_element_image`, `validate_element_edit`.  
**Transitions:** discovery (`list_transitions`, `get_transition_info`, `get_slide_transition`, `inspect_transition_compatibility`), configuration (`set_slide_transition`, `update_transition_options`, `remove_slide_transition`, `set_transition_duration`, `set_transition_direction`, `set_transition_sound`), bulk (`apply_transition_to_all`, `apply_transition_to_range`, `set_transition_sequence`), preview/validation (`preview_transition`, `validate_transition`, `inspect_transition_result`), zoom (`create_summary_zoom`, `create_section_zoom`, `create_slide_zoom`, `update_zoom_navigation`).  
**Documents/data:** `inspect_document`, `extract_document_content`, `prepare_document_for_presentation`, `inspect_spreadsheet`, `read_worksheet`, `retrieve_data_range`, `create_chart`, `update_chart_data`, `insert_video_asset`, `insert_audio_asset`.

### 15.3 Agent behavior contract

The agent discovers tools and uses them when appropriate. Example task — "Create a professional presentation about company performance using my Excel file and company logo. Create a chart from the sales data and use cinematic transitions." — must: access authorized files → read spreadsheet → retrieve brand profile → generate via existing workflow → insert chart via shared Chart Engine → apply transitions via shared Transition Engine → validate → save. Existing generation pipeline intact.

---

## 16. Data models and persistence (Phase 15 reference)

Inspect existing schemas before adding tables. Additive migrations only; tested first against an isolated environment; production DB untouched without explicit approval.

| Entity | Key fields |
|---|---|
| Files | `id`, `owner_id`, `original_name`, `sanitized_name`, `mime_type`, `extension`, `kind`, `size_bytes`, `bucket`, `object_key`, `current_version`, `processing_status`, `created_at`, `updated_at`, `deleted_at` (soft delete) |
| File versions | `id`, `file_id`, `version`, `object_key`, `size_bytes`, `sha256`, `created_at`, `created_by` |
| File permissions | extends owner-only RLS with optional share grants (future) |
| File references | `id`, `file_id`, `application`, `application_ref_id`, `purpose`, `created_by`, `created_at` |
| Assets | `id`, `file_id`, `kind` (image/brand/video/audio), metadata JSONB (dimensions, tags) |
| Brand profiles | `id`, `owner_id`, `name`, `payload` JSONB (colors, fonts, logos, rules), timestamps |
| Processing jobs | `id`, `file_id`, `processor`, `status`, `error`, timestamps |
| Extracted content | `id`, `file_id`, `version`, `chunk_index`, `page`, `section`, `text`, `token_estimate`, `citation` |
| Presentation asset refs | `presentation_id`, `asset_id`/`file_id`, `element_id`, purpose |
| Data sources / charts | `chart_id`, `file_id`, `sheet`, `range`, `updated_at` |
| Element registry / editing history | session + document side: registry rows are ephemeral (DOM) + persisted `elementId → provenance`; history via existing version checkpoints + op log |
| Transition settings | on `Slide` (`transition`, `transitionDuration`, `transitionOption`, `transitionSound`, … extended additively) |
| Zoom navigation | `id`, `presentation_id`, `slide_id` (source), `type` (summary/section/slide), `target_id`, `thumbnail_policy` |

Stable identifiers everywhere; referential integrity; deletion/restoration policies documented per entity; backward compatibility; Supabase RLS respected; no unnecessary duplicate data.

---

## 17. API contracts (Phase 15 reference)

All routes: `originGuard` → `requireAuth` → `rateLimit` → ownership check → Zod validation → service-role storage only server-side.

| Method + path | Purpose |
|---|---|
| `POST /api/files` (multipart) | Upload → creates `r1_files` row + object, triggers processor |
| `GET /api/files?kind=&q=&page=&limit=` | List owned files (paginated, searchable) |
| `GET /api/files/[id]` | File metadata + versions + references |
| `GET /api/files/[id]/download` | Signed download URL |
| `DELETE /api/files/[id]` | Soft delete (restore within window) |
| `POST /api/files/[id]/restore` | Restore soft-deleted file |
| `GET /api/files/[id]/content?offset=&limit=&page=&section=` | Partial extracted content (chunks, citations) |
| `GET /api/files/[id]/search?q=` | Content search within one file |
| `POST /api/files/[id]/references` | Attach reference to an application |
| `GET /api/files/[id]/references` | List references |
| `DELETE /api/files/[id]/references/[refId]` | Remove reference (never deletes file) |

Future (later phases): `/api/assets/*`, `/api/brand/*`, `/api/import/*`, `/api/charts/*`, `/api/transitions/*` (registry + per-slide config + preview), `/api/zooms/*`.

Error shape (consistent with existing routes): `{ error: string }` with 400/401/404/413/415/429/500 as appropriate.

---

## 18. Testing and acceptance criteria (Phase 16 reference)

Every phase ships tests for its own acceptance list (§21) plus regression runs of existing presentation tests. No failing tests hidden; failures block VERIFIED status.

---

## 19. Implementation phases and sequence (Phase 17)

| Phase | Task | Status |
|---|---|---|
| 0 | Repository Audit and Baseline | Complete — see audit doc |
| 1 | R1 File System | In progress — foundation increment (core lib + migration + API + tests) |
| 2 | Reference Files & Multi-file Context | Not started |
| 3 | Image Assets & Brand Assets | Not started |
| 4 | Document to Presentation | Not started |
| 5 | Presentation Import | Not started |
| 6 | Data Visualization | Not started |
| 7 | Video & Audio Assets | Not started |
| 8 | Visual Editing Layer | Not started |
| 9 | Advanced Transitions Engine (48 + morph) | Not started (existing partial CSS transitions preserved; engine builds on top) |
| 10 | Zoom Navigation | Not started |
| 11 | AI Agent Integration | Not started |
| 12 | Final QA and Release | Not started |

Independent tasks may parallelize only after dependencies and API contracts are stable; otherwise sequence to avoid conflicts.

---

## 20. Execution instructions (Phase 18, as followed)

1. **Inspect** — repo, branch, git status, ongoing changes, architecture. (Not assumed.)
2. **Save** — this roadmap + audit + tracker in the repository. No auto-commit unless workflow requires it.
3. **Plan** — smallest safe, useful increment; concrete checklist of files, APIs, tests, dependencies.
4. **Code** — start with highest-priority unfinished phase, respecting in-flight work. If repo stable → R1 File System Foundation; if repairs in progress → non-conflicting paths only.
5. **Verify** — typecheck, lint, unit + integration tests, build, regression tests. Fix problems; do not hide failures.
6. **Track** — tracker per phase: status, features, files, migrations, tests, verification, limitations, remaining tasks, next action.
7. **Continue** — verify → track → next safe increment → repeat. No repeated permission requests for ordinary reversible work. Explicit approval required before: destructive changes, production DB modifications, production data deletion, irreversible migrations, removing functionality, or anything violating §2.

---

## 21. Acceptance criteria per phase (Phase 16 detail)

**File System:** upload, download, permissions, ownership, versioning, duplicate handling, large files, processing failures.  
**Reference files:** multiple files, extraction, partial retrieval, source references, permission enforcement.  
**Brand/images:** upload, preview, reuse, replacement, brand application.  
**Documents:** PDF/DOCX extraction, tables, images, content ordering.  
**Import:** PPTX parsing, slide extraction, image extraction, compatibility, save+reopen.  
**Data viz:** Excel/CSV, missing values, data types, chart correctness, refresh.  
**Visual editing:** selection, text/style/position/size changes, image replacement, undo/redo, save/restore, offline operation.  
**Transitions:** all 48 effects, morph matching, duration/direction/reverse/sound/auto-advance/apply-to-all/preview/compatibility.  
**Zoom:** summary/section/slide zoom, reordering, deletion, broken-reference handling.  
**Agent:** tool discovery/invocation/args/errors/validation, shared engine usage, no generation regression.

---

## 22. Dependencies and risks

| Risk / dependency | Mitigation |
|---|---|
| In-flight uncommitted presentation work overwritten | New-paths-only implementation; never `git checkout --` others' files; verify diff after every change |
| Existing 6 MB upload cap vs large files (video, XLSX) | Per-format caps now; resumable/chunked upload path specified before AV phases |
| PDF/DOCX/XLSX parsing weight | Use lightweight parsers (or API-side processing); extractors bounded + async with job status, never blocking the route |
| Supabase quotas / storage costs | Reference-not-duplicate design; quota checks; retention/soft-delete policy |
| Transition fidelity vs PowerPoint | Honest Native/Approximated/Unavailable classification; documented per-effect |
| Agent regressions | Agent code untouched until Phase 11; regression tests run every phase |
| Production DB safety | Additive migrations only; no prod application without explicit approval; idempotent DDL (`IF NOT EXISTS`) |

---

## 23. Final delivery reporting

Every progress report provides: roadmap path, audit path, current phase, implemented features (actual), files created/modified, DB changes, tests + results, build status, known limitations, remaining work, next increment. Planned ≠ implemented. Code ≠ working until verified. The mission is not complete while phases remain unfinished.

**Final directive:** save the plan → inspect the system → implement actual code. Preserve the AI agent. Build incrementally with production-quality code, tests, documentation, and backward compatibility.
