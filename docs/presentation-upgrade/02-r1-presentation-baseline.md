# R1 Presentation Generator Baseline (Preservation Contract)

Date: 2026-11-07 (workspace audit)  
Scope: existing React/Next.js/Electron R1 University app — **upgrade in place only**.

## Architecture (observed)
- **UI/editor**: `src/features/presentations/` — `Studio.tsx` (grid shell, filmstrip/canvas/properties/agent, presentation mode overlay, history, share/comments/context panels), `store.tsx` (normalized command/history/selection/clipboard, read-only mode), `SlideCanvas.tsx`, `SlideNavigator.tsx`, `Inspector.tsx`/tool panels, `Toolbar.tsx`, `AnimationsPanel.tsx`, `PresentationMode.tsx`, `AgentPanel.tsx`, `SourceEditor.tsx`, `VersionHistory.tsx`, IDE/coding workspace, mobile adaptations.
- **Core model/ops**: `src/lib/presentations/schema.ts` (v3, strict parsing/migration, no raw markup except sanctioned `code`/`source`), `commands.ts`, `ops.ts` (pure command application incl. `set_slide_transition`, slide source/narrative, build mode, custom code), `validator.ts`, `registry.ts`.
- **Motion/build**: `motion.ts` (CSS keyframes, DeckCraft/R1 transition+animation mappings, RTL variants, option-aware transitions), `build.ts` (manual/auto build steps, entrance triggers `onClick/withPrevious/afterPrevious`, delay offsets, reveal/exit maps), `deckcraft.ts` (subset galleries/defs), `transition-sound.ts`.
- **Rendering/export/persistence**: `ElementView`/`SlideSourceView`/`ScaledSlide`, HTML export/mapping, portable import/export, autosave (`useAutosave`), sharing/versioning/client APIs, render verification/review utilities.
- **AI/workflows**: agent panel + server-side presentation agent routes/ops (must remain functional), themes/layout/compose/quality tooling.
- **Desktop**: Electron shell in `desktop/` (separate from web presentation runtime); R1 already packages desktop.

## Existing Capabilities to Preserve (non-exhaustive baseline)
- AI presentation generation and agent-assisted editing workflows.
- Slide CRUD/reorder/duplicate/hide, selection, canvas editing, filmstrip navigation.
- Normalized history/undo/redo and external commits.
- Theme application, backgrounds, element styling, text/media/custom HTML blocks and slide source layers (sanctioned).
- Transitions and animations/build steps/presentation mode (reduced motion aware), transition sound plumbing.
- Notes, sharing/access roles (read-only enforcement), comments model support, autosave/save/version history.
- Import/export/portable/HTML pathways and existing tests under `src/lib/presentations/*.test.ts` and feature tests.
- Existing keyboard shortcuts, mobile layout adaptations, accessibility-oriented behaviors present in codebase.

## Regression-Sensitive Areas
- `schema.ts` parsing/migration (versioned, fail-closed for future versions) and forbidden-key/markup guards.
- `ops.ts` command semantics (used by editor, agent, transactions).
- Store reducer invariants (selection repair, read-only gating, external commit validation).
- Presentation rendering/motion CSS class/keyframe names used by export/runtime.
- Public/shared data formats and storage APIs.

## Baseline Test Surface (pre-change awareness)
Presentation tests exist across `src/lib/presentations/*.test.ts`, `src/features/presentations/*.test.ts(x)` (store, studio/mobile, animations/builder-related, export/workspace, sharing, source/custom-code, diagnostics, etc.). Full run required before/after integration; targeted suites first.
