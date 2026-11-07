# DeckCraft → R1 University Presentation Generator Integration

## Scope and safety
- **In-place upgrade** of the existing R1 Presentation Generator (`src/features/presentations/*`, `src/lib/presentations/*`, presentation routes, Electron shell). No second/disconnected editor, no from-scratch rebuild.
- **Preserved**: existing AI presentation generation, existing routes/APIs/storage formats, slide rendering/editing/present/export/import/share/comment/version/autosave workflows, `apply_transaction`, and existing presentation tests (all targeted tests pass).
- **No production/DB changes**, no deploy/push/reset. **No new runtime dependencies** added (transition sounds are synthesized with Web Audio; motion is CSS). Git tree left intact; pre-existing untracked Craft Anything files were not modified.

## Phase 1 — DeckCraft reverse engineering (evidence)
**Target**: `C:\Program Files\DeckCraft\deckcraft.exe` (DeckCraft 0.15.1, PE x86_64, Rust + egui, 119 MB). Evidence sources (verified): install `NOTICE`/OFL fonts; PE resource inspection; full ASCII string scan (`%LOCALAPPDATA%\Temp\opencode\deckcraft-strings.txt`); and the **live headless DeckCraft engine** via `artcraft-deckcraft` MCP (`list_commands` ~430 commands, `transition.list` 64 kinds, `animation.list` 131 effects incl. path/mediacall, `animation.get` schema, `design.themes`, probe deck). Artifacts: `MECHANICS.md`, `mechanics.json`.

**Limitation (honest)**: no decompiler provider configured (Ghidra/IDA/Hopper/Kuna unavailable in this environment), so function bodies/addresses/pseudocode were not extracted. Values are marked by source (live engine / strings / estimated); no addresses invented. `rea` binary overview/strings were blocked by `provider_unavailable`.

### DeckCraft feature inventory (verified)
| Area | Verified capabilities (source) |
|---|---|
| Identity/format | 0.15.1, MIT/Apache-2.0, Rust+egui, default slide 960×540pt, `.deckcraft` ZIP (`application/vnd.storyteller.deckcraft+zip`), `.pptx/.potx/.thmx/.pdf/.rtf/.outline/.gif/PNG/JPEG` interop; AutoRecover/revert (live/strings). |
| Slide/layout/theme | 11 layouts, sections, 13 color schemes/6 effect schemes/9 font schemes/13+ themes, theme import (live). |
| Transitions | 64 kinds in 3 categories (Subtle/Exciting/Dynamic Content) with effect options and default durations (ms); `transition.set/options/timing/sound/applyAll/list`; sounds `chime/click/camera/whoosh/drumRoll/laser` (or file/data), loop/stopPrevious; sound plays as slide comes in (live). |
| Animations | 131 effects (24 entrance, 18 emphasis, 23 exit, 66 path, 3 mediacall). Per-animation: class/effect/option/presetId/start(`onClick|withPrevious|afterPrevious`)/durationMs/delayMs/repeat/rewind/textBuild/paragraph/path/trigger/amount/smooth/bounce/autoReverse/after/color/sound/shape. Commands: add/set/remove/move/timing/options/clear/painter+painterApply/preview/list/get (live). |
| Show/presenter | `show.setup` (speaker/browsed/kiosk, loop, noNarration/noAnimation, useTimings, media controls, from/to/custom), `fromStart/fromCurrent`, custom shows, laser/pen/media controls, rehearse timings, screen recording (live/strings). Browser build draws presenter in-window (strings). |
| Editing/media/review | Rich insert (picture/album/table/chart/icons/SmartArt/WordArt/text/hyperlink+action settings/symbol/datetime/slide#/audio/video/zoom/action buttons), shape merge/fill/line/effects/align/distribute/group/alt text/eyedropper, text formatting/find/replace/AutoCorrect/spell+thesaurus/accessibility/track-changes review, selection pane, masters (slide/handout/notes), outline/reading/sorter/ruler/guides/zoom, undo history command-based (live `list_commands`). |

## Phase 2 — R1 baseline (preserved)
Existing R1 architecture audited: `src/features/presentations/{Studio,SlideCanvas,Inspector,Toolbar,SlideNavigator,PresentationMode,store,shortcuts,SourceEditor,SharePanels,VersionHistory,AgentPanel,...}`, `src/lib/presentations/{schema,motion,build,presenter,ops,commands,export-html,html-mapping,registry,themes,...}`, app routes `src/app/(studio)/presentations/[id]` + APIs, Electron `desktop/main.cjs`/preload, presentation tests under `src/lib/presentations/**/*.test.ts` and `src/features/presentations/**/*.test.tsx`. R1 already had motion schema/ops/build sequencing/presenter/inspector controls/export mapping; these were extended, not replaced.

## Phase 3–5 — Mapping and integration (implemented in existing editor)

| DeckCraft capability | R1 status | Notes (web-native) |
|---|---|---|
| Transition gallery (Subtle subset + key Exciting) with effect options, duration/easing, **Apply to all** | **Implemented (web-native)** | `DECKCRAFT_TRANSITIONS` defs; schema `Slide.transition` widened + `transitionOption`; `set_slide_transition` supports `option/duration/easing/applyToAll` (unknown legacy values still ignored). Inspector + Animations panel expose gallery/options/apply-all. |
| Transition **sound** (chime/click/camera/whoosh/drumRoll/laser) + loop, plays on slide entry | **Implemented (best-effort)** | Synthesized via Web Audio (`transition-sound.ts`, no shipped assets). `PresentationMode` plays on slide entry (including first). Browser autoplay policies may require prior user gesture; playback is non-fatal. File/data/custom sounds not implemented. |
| Animation triggers `onClick/withPrevious/afterPrevious`, repeat, rewind flag, textBuild field, explicit order | **Implemented (core sequencing)** | `MotionStep.start/repeat/rewind/order/textBuild`; `build.ts` groups by `start` and computes `afterPrevious` offsets; presenter reveal applies offsets. `rewind`/`textBuild` stored/validated and UI-exposed where safe; full DeckCraft rewind-direction/text-splitting rendering is **partial** (textBuild is metadata; no by-word/letter DOM splitting). |
| Animation **sequence/pane** (reorder, start/duration/delay/repeat, add entrance/emphasis/exit, clear) | **Implemented** | New `AnimationsPanel` dock tab in existing Studio (alongside Inspector/agent/version panels) — not a second editor. |
| Animation **Painter** (copy/apply) | **Implemented** | `store.animationPainter` + `ops.apply_animation_painter` (one undo step, locked targets skipped). Arm/apply from Animations panel; canvas click applies when armed and disarms (single-shot); Escape/empty-canvas disarms. |
| Expanded entrance/emphasis/exit effect ids (DeckCraft-compatible names) | **Implemented (CSS approximations)** | `motion.ts` maps DeckCraft ids to deterministic CSS keyframes; unknowns fall back to fade. Not pixel-identical to DeckCraft/Office rendering. |
| Presenter laser pointer toggle (`L`) | **Implemented (web equivalent)** | Stage-relative cursor dot overlay in `PresentationMode` (cursor hidden while on); `L` hint added. No pen color palette / ink annotation persistence (partial/not implemented). |
| DeckCraft-only visual fidelity: true object morph, shader dissolves/3D curls, 66 motion paths, 3 mediacall, full text-by-word/letter build splitting, per-paragraph animation targeting | **Not implemented / approximated** | `morph` is an honest crossfade/scale approximation (documented); many Exciting/Dynamic 3D transitions are not reproduced; motion paths/mediacall/text splitting require deeper timeline/DOM/media integration than this pass safely adds. Existing animation model remains intact. |
| Presenter multi-window (separate notes window), kiosk/browsed show setup UI, rehearse timings UI, screen recording | **Not implemented** | Browser build draws presenter in-window (consistent with DeckCraft browser note); advanced show-setup parity deferred. |
| Insert/media/review breadth (SmartArt engine, picture album, full chart editor parity, spell/thesaurus/accessibility checker, track-changes review UI, masters/outline/sorter full parity) | **Partial / mostly existing-R1 / not expanded in this pass** | R1 keeps its existing insert/editing features; this pass focused on verified motion/presenter/transition/animation sequencing integration with highest confidence. |

## Files changed (integration)
- `MECHANICS.md`, `mechanics.json` — DeckCraft mechanics (sourced, honest).
- `src/lib/presentations/schema.ts` — additive transition/animation fields & enums (backward compatible).
- `src/lib/presentations/motion.ts` — option-aware transitions, expanded keyframes, repeat/extraDelay, `MOTION_KEYFRAMES_CSS` preserved/extended.
- `src/lib/presentations/build.ts` — `start`/order grouping, `afterPrevious` offsets, `groups` in `BuildPlan` (compat-preserving fallbacks fixed).
- `src/lib/presentations/ops.ts` — extended `set_slide_transition` (option/sound/loop/applyToAll; legacy unknown transition still ignored) + `apply_animation_painter` (schema-validated).
- `src/lib/presentations/commands.ts` — `apply_animation_painter` command type.
- `src/lib/presentations/deckcraft.ts` — DeckCraft-derived galleries/defs (data only).
- `src/lib/presentations/transition-sound.ts` — Web Audio synthesis (best-effort).
- `src/lib/presentations/presenter.ts` — `BuildPlan` groups compatibility.
- `src/features/presentations/store.tsx` — animation painter state/actions (additive).
- `src/features/presentations/AnimationsPanel.tsx` — new Animations dock panel (sequence/painter/effects/transition).
- `src/features/presentations/Studio.tsx` — `animations` dock tab + Escape disarms painter.
- `src/features/presentations/SlideCanvas.tsx` — painter apply-on-click (single-shot) + disarm on empty canvas.
- `src/features/presentations/PresentationMode.tsx` — transition sound on entry, `afterPrevious` offsets, laser overlay/hint.
- `src/features/presentations/Inspector.tsx` — full DeckCraft transition gallery/options/sound/loop/apply-all.
- `desktop/main.cjs` — `--screenshot <file.png>` (capture app view after settle, `backgroundThrottling:false` in screenshot mode, exit). Normal flow unchanged.
- `docs/deckcraft-integration.md` — this report.

## Verification
- **Targeted tests (passed, 9 files / 86 tests)**: `src/lib/presentations/{motion,ops,schema,build,html-mapping,migrate,compatibility}.test.ts`, `src/features/presentations/{presentation-mode,store}.test.tsx` via `npx vitest run ...`.
- **TypeScript**: `npx tsc --noEmit` exited **0**.
- **Production build**: `npm run build` completed with `[r1-build] Production build ready and integrity-verified.` (Next.js routes generated; `/presentations/[id]` present).
- **Screenshot / rebuild_check**: `desktop/main.cjs` now supports `--screenshot <file.png>` (implemented). Automated Electron capture in this environment was **not executed to completion** here (requires starting the local server/Electron runtime and an auth/session state); the flag is wired and safe for normal runs. `rebuild_check` craft-anything tool was **not available** in this environment (no matching Code Mode tool found); manual diff discipline applied (additive changes, targeted + type/build verification).

## Remaining work / recommended next passes
- True morph (object matching), motion-path authoring/playback, mediacall actions, text-by-word/letter splitting, and per-paragraph triggers — require a deeper timeline/DOM model.
- Full Exciting/Dynamic 3D transition parity (GPU/shader/scene) — only honest CSS approximations shipped.
- Presenter ink/pen colors, multi-window presenter notes, kiosk/browsed setup UI, rehearse-timings recorder UX.
- Broaden automated regression around Animations panel UI and transition-sound (mocked AudioContext) if CI stabilizes JSDOM audio APIs.
- If a decompiler (Ghidra/IDA/Kuna/Hopper) becomes available, run a function-level pass and replace estimated values in `MECHANICS.md`/`mechanics.json` with cited addresses/constants.

## Exclusions (by design)
- No DeckCraft EXE embedding, no DeckCraft asset/font binary copying into the repo, no replacement of R1 data/APIs, no unrelated R1 refactors.
