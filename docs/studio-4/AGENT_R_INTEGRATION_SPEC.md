# R1 Presentation Studio 4.0 — Agent R Integration Specification

## 1. Existing Agent R Architecture Discovered

Agent R in this repository operates as an atomic, schema-validated, v3-persistent pipeline:

| Stage | Module | Role |
| :--- | :--- | :--- |
| **HTTP Orchestration** | [`route.ts`](../../src/app/api/presentations/agent/route.ts) | `discuss`, `plan`, `design`, and `apply` actions; compare-and-swap persistence; NDJSON streaming |
| **Scoped Context** | [`context.ts`](../../src/lib/presentations/agent/context.ts) | Bounded slide/element/selection digest (`buildAgentContext`) |
| **Prompt Construction** | [`prompts.ts`](../../src/lib/presentations/agent/prompts.ts) | `buildAgentSystemPrompt`, `buildShardSystemPrompt`, `buildAgentUserPrompt`, `buildRefinementUserPrompt` |
| **Architecture & Art Direction** | [`architect.ts`](../../src/lib/presentations/agent/architect.ts), [`design-system.ts`](../../src/lib/presentations/agent/design-system.ts) | Intent profiling, layout diversity, `PresentationBlueprint`, domain palettes & font stacks |
| **Parallel Deck Shards** | [`parallel-deck.ts`](../../src/lib/presentations/agent/parallel-deck.ts) | 3-slide concurrent worker shards with deterministic fallback recovery |
| **Legacy Motion Choreography** | [`motion-choreographer.ts`](../../src/lib/presentations/agent/motion-choreographer.ts) | Slide-level layout motion profiles and DeckCraft transition selection |
| **Transaction & Validation** | [`ops-schema.ts`](../../src/lib/presentations/agent/ops-schema.ts), [`enums.ts`](../../src/lib/presentations/agent/enums.ts), [`translate.ts`](../../src/lib/presentations/agent/translate.ts), [`pipeline.ts`](../../src/lib/presentations/agent/pipeline.ts) | Strict discriminated-union ops, alias folding, atomic `runPipeline()` |

Phase 4 integrates Studio 4.0 **additively** without rewriting Agent R or modifying Supabase schemas or v3 renderers.

---

## 2. Theme & Design Context Injection

[`agent-theme-bridge.ts`](../../src/lib/presentations/v4/agent-theme-bridge.ts) reuses Phase 2 `compileThemeV4()`, `buildAgentThemeContext()`, and `generateThemeFrameMarkdown()` as the single source of truth (zero duplicated token tables):

- **`resolveAndCompileAgentTheme()`** resolves the active theme deterministically with clear precedence:
  1. Explicit `requestedThemeName` (matched cleanly against built-in themes; custom unknown names preserve the label and emit a structured warning).
  2. Existing `PresentationIRv4` inline `ThemeSpecV4`.
  3. Existing customized v3 `doc.theme` (non-default built-in or explicit custom tokens/fonts).
  4. `PresentationBlueprint` Art Direction tokens & font stacks (`blueprint.designSystem`).
  5. Safe fallback to `'R1 Editorial'` when no theme is provided.
- **`Studio4AgentContext`** exposes:
  - Active theme identity (`themeId`, `themeName`, `variant`, `colorMode`, `stage`)
  - Design philosophy & explicit anti-patterns parsed directly from `frameMarkdown`
  - Semantic `--r1-color-*` restrictions and `chartPalette`
  - Compiled typography hierarchy (`fontPair` + `sizesPx` scaled for `1280x720` or `1920x1080`)
  - Layout & density rules (`columns`, `gutterPx`, `safeAreaPx`, `maxWordsPerSlide`)
  - Motion profile, duration/stagger/easing bounds, `reducedMotion` strategy, and allowed transitions
  - WCAG 2.2 AA contrast audit summary, failures, and suggestions
- **`renderStudio4PromptContext()`** emits full or shard-compact (`compact: true`) prompt blocks injected optionally via:
  - `buildAgentUserPrompt(..., studio4ThemeSection)`
  - `buildShardUserPrompt({ ..., studio4ThemeSection })`
  - `planPresentationBlueprint({ ..., studio4ThemePrompt })`

---

## 3. Pipeline Integration & Backward Compatibility

[`agent-pipeline-v4.ts`](../../src/lib/presentations/v4/agent-pipeline-v4.ts) wraps the generation flow cleanly:

1. Build `buildStudio4AgentPromptAugmentation()` before LLM generation.
2. Execute existing `runPipeline()` (v3 `Presentation` validation and command safety preserved intact).
3. Adapt v3 `Presentation` to `PresentationIRv4` via `adaptV3ToV4()` while binding the compiled `ThemeSpecV4`.
4. Plan, validate, (recover if enabled), and compile AI motion tracks, fragment cues, and professional transitions via `planAndApplyStudio4Motion()`.
5. Validate the resulting `PresentationIRv4` via `validatePresentationIRv4()`.
6. Compile the unified `PresentationTimeline` **once** via `compilePresentationTimeline()`.
7. Compute explicit downgrade warnings via `projectV4ToV3Compat()` so v4 tracks/features are never silently dropped when stored/projected to v3.
8. Expose additive `studio4` metadata (and optional `presentationV4` when `includeStudio4: true`) in [`route.ts`](../../src/app/api/presentations/agent/route.ts), leaving v3 Supabase document persistence untouched.

---

## 4. Known Limitations

1. **V3 Storage Column Coupling**: `presentations` rows in Supabase currently persist canonical v3 `Presentation` documents without a schema migration (Phase 5 handles `.r1pt` export and storage evolution). Therefore `route.ts` persists the validated v3 document and attaches Studio 4.0 summaries/IR additively in the API response.
2. **Offline AI Unit Determinism**: Server-side LLM calls are optional; in offline test mode or outage recovery, `buildDeterministicAiMotionPlan()` generates deterministic WAAPI/CSS motion, fragments, and transitions without external API keys.
3. **HyperFrames Runtime**: Per Phase 3 findings, `@hyperframes/*` npm packages are not installed; HyperFrames scene synchronization targets `HyperFramesSceneAdapter`.
