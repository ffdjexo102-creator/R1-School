# R1 Presentation Generator — Baseline (preserved functionality)

Audited on branch `feat/deckcraft-parity-upgrade` (HEAD 3124c8e) before DeckCraft-parity edits. This is the regression baseline: every item below must remain functional.

## Architecture (authoritative)
- **Model/schema:** `src/lib/presentations/schema.ts` — canonical `Presentation` (schema v3, `PRESENTATION_SCHEMA_VERSION=3`), closed `COMPONENT_KINDS`, slides/elements/groups, rich text, themes, `TRANSITION_KINDS`/`TRANSITION_SOUNDS`, `ElementMotion` (entrance/emphasis/exit, triggers, text build), HTML-first `slide.source` (sanitized), deck story/narrative, migrations, validation (`validator.ts`, `parsePresentation`/`validatedDoc`).
- **Commands/history/ops:** `src/lib/presentations/commands.ts` (history, undo/redo, pushHistory, create_slide selects new slide), `ops.ts` (pure, cloning, validated ops incl. create/duplicate/delete/reorder/rename slide, elements, groups, transforms, styles, transitions, animations, notes, background, build mode, slide source, deck story), `geometry.ts`, `layout.ts`, `registry.ts`, `themes.ts`.
- **Rendering & motion:** `src/lib/presentations/motion.ts` (deterministic CSS keyframes for entrance/emphasis/exit + slide transitions, RTL mirroring, option-aware push/wipe/uncover/cover/reveal/split/blinds; `MOTION_KEYFRAMES_CSS`), `deckcraft.ts` (DeckCraft-derived transition/animation galleries R1 reproduces), `stage-baseline.ts`, `html-mapping.ts`, `export-html.ts`, `portable.ts`.
- **Editor UI (React, `src/features/presentations/`):** `Studio.tsx` (3-region workspace: filmstrip │ canvas │ dock with Properties/Agent tabs; autosave, snapshot/version history, `.r1presentation` portability; no user-facing Export/print in shell per workspace test), `store.tsx` (normalized store, readOnly, undo/redo, selection repair, `commitExternal` = single undo step, animation painter, flash/guides), `SlideCanvas.tsx` (fit/zoom, marquee, move/resize/rotate, group isolate/resize/rotate, text/cell edit, guides, animation painter apply), `SlideNavigator.tsx`, `Inspector.tsx`/`tool-panels.tsx`/`Toolbar.tsx`, `AnimationsPanel.tsx`, `ElementView.tsx`/`ScaledSlide.tsx`, `PresentationMode.tsx` (fullscreen present), `AgentPanel.tsx` + IDE panels, `SharePanels.tsx`, `VersionHistory.tsx`, `SourceEditor.tsx`, `useAutosave.ts`, shortcuts.
- **AI/agent:** `src/lib/presentations/agent/*` (pipeline, ops schema/translate/execution, composition/creative-direction/design/quality, visual critic/vision repair, context/model/prompts/requirements, intent spec, hygiene/budget). API routes under `src/app/api/presentations/` (`route.ts`, `[id]` CRUD/comments/export/images/share/versions(+restore), `agent`).
- **Pages:** `(app)/presentations` list, `(studio)/presentations/[id]` editor, mobile generator.
- **Persistence/integrations:** server routes + autosave/version snapshots/portable import-export; auth/share roles enforced server-side (store readOnly mirrors roles).
- **Tests (baseline behavior, must keep passing):** `store.test.tsx` (create/add/move/undo/redo, repeated add chains in order, invalid command rejected, AI `commitExternal` single undo, selection repaired on delete), `workspace-export.test.ts` (no Export/print in shell, autosave/snapshot/version/portable kept, 3-region geometry, mobile reflow, present affordances hidden while presenting), `motion.test.ts`, `compatibility.test.ts` (format open/migrate/parse/portable/html across schema versions; future fails closed), plus extensive `src/lib/presentations/*.test.ts` and agent/feature tests.

## Capabilities present (non-exhaustive, from audit)
- Slide CRUD, reorder, duplicate, rename, background, notes, hidden, build mode, slide source (HTML-first, sanitized, versioned).
- Elements: text/shape/media/data kinds, grouping, transforms, constraints, rich text editing, table cell editing, image slots.
- Animations & transitions: entrance/emphasis/exit with triggers/timing/text-build; slide transitions with options/sound; DeckCraft-derived subset already mapped to CSS; animation painter.
- Presentation mode (fullscreen), guides, snap/zoom/fit, keyboard shortcuts, undo/redo history.
- AI-assisted generation & editing via agent pipeline (commitExternal), composition/quality/vision repair.
- Version history/snapshots, autosave, portable `.r1presentation`, sharing/comments routes, export route.
- Accessibility/quality/diagnostics/render-verification subsystems in lib.

## Known invariants (do not break)
- Preserve schema compatibility; migrations forward-only, future versions fail closed.
- `commitExternal` = one undo step, re-validated. Invalid commands must not corrupt state.
- Slide selection repairs to a live slide on delete; new slide becomes selection.
- No destructive production/data changes; no EXE dependency; browser-native only.