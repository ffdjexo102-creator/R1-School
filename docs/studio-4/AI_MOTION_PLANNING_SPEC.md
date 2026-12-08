# R1 Presentation Studio 4.0 — AI Motion Planning Specification

## 1. Architecture & Separation of Concerns

Studio 4.0 separates **AI declarative intent** from **deterministic timeline execution**:

- **AI Role (`AiMotionPlan`)**: Declares **what** animates (`targetIds`, `preset`), **when** it runs (`startMs`, `delayMs`, `durationMs`, `staggerMs`, `mode`, `fragmentId`), **which fragments** step progressively (`FragmentCue`), and **which professional transition** links slides (`fade`, `dissolve`, `slide`, `reveal`, `wipe`, `zoom`, or `none`).
- **Deterministic Runtime Role**: [`ai-motion-planner.ts`](../../src/lib/presentations/v4/ai-motion-planner.ts) and [`agent-pipeline-v4.ts`](../../src/lib/presentations/v4/agent-pipeline-v4.ts) compile validated `AiMotionPlan` data into typed `PresentationIRv4` structures (`KeyframeTrack[]`, `FragmentCue[]`, `TransitionSpecV4`), then compile a unified `PresentationTimeline` via `compilePresentationTimeline()`.
- **Rendering & Execution**: Animated tracks execute through the WAAPI + CSS runtime and `HyperFramesSceneAdapter`, without requiring Remotion, Three.js, or external packages.

---

## 2. Animation Directives, Presets, and Track Compilation

[`ai-motion-planner.ts`](../../src/lib/presentations/v4/ai-motion-planner.ts) translates declarative `AiAnimationDirective` objects into IR v4 `KeyframeTrack[]` via `directiveToKeyframeTracks()`:

| Category | Supported Presets / Values |
| :--- | :--- |
| **Kinds** | `entrance`, `emphasis`, `exit` |
| **Entrance Presets** (`AI_ENTRANCE_PRESETS`) | `fade`, `slide-up`, `slide-left`, `slide-right`, `zoom`, `wipe`, `reveal` |
| **Emphasis Presets** (`AI_EMPHASIS_PRESETS`) | `pulse`, `highlight`, `subtle-lift` |
| **Exit Presets** (`AI_EXIT_PRESETS`) | `fade-out`, `slide-down`, `zoom-out`, `wipe-out` |
| **Timing Modes** (`AI_TIMING_MODES`) | `sequential`, `parallel`, `staggered` |

- `directiveToKeyframeTracks()` resolves default durations and easings from the active `CompiledThemeSystem` (`theme.motion.durationsMs`, `theme.motion.easings`), clamps iterations to `AI_MOTION_LIMITS.maxIterations` (`3`), maps preset stops (or validated custom stops), and flattens child tracks cleanly through `flattenNestedSequence()` from [`timeline-engine.ts`](../../src/lib/presentations/v4/timeline-engine.ts).
- Track fill modes default to `'none'` for `emphasis` and `'forwards'` for `entrance`/`exit`.
- Tracks inherit anchor timing from their linked `fragmentId` when present (`compileAiMotionPlanToIRv4()`).

---

## 3. Intelligent Fragment Planning (`planSlideFragmentsForAi`)

`planSlideFragmentsForAi()` plans progressive reveal sequences per slide:

1. **Static Reduced-Motion Policy**: Returns `{ mode: 'auto', fragments: [] }` immediately when `staticRequested` is true (e.g. intent matches `"static only"`, `"no motion"`, `"no animation"`, or `"disable motion"`) or `slide.animation?.reducedMotion === 'static'`.
2. **Existing Explicit Fragments**: Preserves pre-authored `slide.animation.fragments` cleanly without overwriting user/v4 cues.
3. **Legacy Manual Build Preservation**: When `slide.buildMode === 'manual'` with no explicit v4 fragments yet, delegates to Phase 3 `compileSlideFragments(slide, theme.motion)` so existing `onClick` / `withPrevious` / `afterPrevious` choreography remains backward-compatible.
4. **Auto Semantic Ordering**: When a slide has at least 2 visible elements, orders visible elements deterministically by narrative role before `layerIndex`:
   - `heading` / `slide-title` (priority `0`)
   - `subheading` / `label` / `header` (priority `1`)
   - `list` elements (priority `2`, `Bullet sequence`)
   - `text` elements (priority `3`, `Supporting copy`)
   - `chart` elements (priority `4`, `Chart evidence`)
   - `diagram` elements (priority `5`, `Diagram structure`)
   - `image` elements (priority `6`, `Visual anchor`, paired via `withPrevious` when index `>= 2`)
   - Grouped elements (`slide.groups`) stay bundled together into one cohesive `Grouped reveal` unit.
5. **Single-Unit Guard**: Returns `{ mode: 'auto', fragments: [] }` when `<= 1` reveal bucket exists.

---

## 4. Professional Transition Planning (`planSlideTransitionForAi`)

All planned transitions are constrained strictly to the 6 registered transitions (`PROFESSIONAL_TRANSITION_IDS`: `fade`, `dissolve`, `slide`, `reveal`, `wipe`, `zoom`) or `none`:

- **Reduced Motion**: Forces `none` (`durationMs: 0`) when `reducedMotion && theme.motion.reducedMotion === 'static'`.
- **Validated Explicit Override**: Accepts any valid transition in `PROFESSIONAL_TRANSITION_IDS` or `'none'`; rejects arbitrary unknown names (`usedFallback: true`) and maps safely to `safeFallback` (`theme.motion.transitions.fallbackTransitionKind`, defaulting to `'fade'`).
- **Role & Cadence Mapping** (when no override is given):
  - `slideIndex === 0` or `role === 'cover'` → theme `defaultKind` (non-`none`, fallback `'fade'`)
  - `slideIndex === 1` → theme `coverToContentKind` (fallback `'dissolve'`)
  - `role === 'section-divider'` or `transformationKind === 'chapter-divider'` → theme `chapterBreakKind` (fallback `'reveal'`)
  - `role === 'timeline' | 'process'` or `chronological-timeline` / `process-pipeline` → `'slide'` (respects `rtl` axis)
  - `role === 'comparison'` or `comparative-matrix` → `'wipe'`
  - `role === 'data-chart' | 'kpi-metrics' | 'infographic'` or `quantitative-chart` / `system-architecture` → `'zoom'` for `keynote-crisp` / `kinetic-bold`, `'dissolve'` otherwise
  - Last slide or `conclusion` / `quote-statement` → `'reveal'`
  - Body slides → theme `defaultKind`
- **Pacing**: Scales `theme.motion.durationsMs.transition` by `0.8` (`brisk`), `1.0` (`measured`), or `1.15` (`calm`), clamped to `150..900ms` for non-`none` transitions. Every result is compiled through `defaultTransitionRegistry.resolve()`.

---

## 5. Deterministic Fallback Synthesis & End-to-End Compilation

- **`buildDeterministicAiMotionPlan()`**: Synthesizes a valid `AiMotionPlan` (`planVersion: '4.0.0'`) completely offline when no LLM output is supplied or after recovery fallback. Under `staticRequested` or `static` reduced-motion policy, emits empty `fragments`, `animations`, and `tracks` with `transition.kind = 'none'`. Otherwise, builds coherent entrance groups (headline, bullets, staggered charts/diagrams + single restrained KPI `pulse`, media `reveal`, body copy `fade`) synced with fragment timestamps.
- **`planAndApplyStudio4Motion()`**:
  1. Synthesizes deterministic `fallbackPlan`.
  2. Validates supplied `aiPlan` via `validateAiMotionPlan()` (or invokes `recoverAiMotionPlan()` when `allowRecovery !== false`).
  3. Compiles the winning plan into IR v4 via `compileAiMotionPlanToIRv4()`.
  4. Validates the final document with `validatePresentationIRv4()`.
- **`enrichPipelineResultToStudio4()`** in [`agent-pipeline-v4.ts`](../../src/lib/presentations/v4/agent-pipeline-v4.ts) adapts v3 -> v4 (`adaptV3ToV4`), binds compiled `ThemeSpecV4`, executes `planAndApplyStudio4Motion()`, compiles a single unified `PresentationTimeline` via `compilePresentationTimeline()`, and computes explicit downgrade warnings via `projectV4ToV3Compat()`.

---

## 6. Backward Compatibility & Known Limitations

- **Backward Compatibility**: V3 legacy documents without v4 animation metadata synthesize deterministic plans seamlessly while honoring legacy `buildMode: 'manual'`, `theme`, and v3 element coordinates; legacy `projectV4ToV3Compat()` surfaces explicit downgrade notices rather than silently stripping v4 tracks/transitions.
- **Known Limitations**:
  - Offline/test runs do not call external LLMs unless configured; `buildDeterministicAiMotionPlan()` guarantees full offline functionality without authentication.
  - `@hyperframes/*` npm packages are not installed in the repository; HyperFrames integration emits timeline/scene metadata consumed by `HyperFramesSceneAdapter`.
  - Supabase persistence remains canonical v3 JSON until Phase 5 `.r1pt` storage evolution.
