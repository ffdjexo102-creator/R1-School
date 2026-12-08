# R1 Presentation Studio 4.0 — AI Output Validation & Safe Recovery Specification

## 1. Validation Boundary Purpose

[`ai-output-validator.ts`](../../src/lib/presentations/v4/ai-output-validator.ts) acts as the strict trust boundary between untrusted AI-generated motion output and Studio 4.0 IR v4 / timeline execution. AI output may describe transitions, fragment cues, animation directives, and explicit keyframe tracks, but **never** raw scripts, HTML tags, arbitrary CSS rules, or external network references.

---

## 2. Strict AI Output Schemas (`.strict()`)

All schemas use Zod `.strict()` so unexpected/injected keys fail immediately:

- **`AiMotionPlanSchema`**: `planVersion: '4.0.0'`, optional `themeId`, optional `motionProfile`, `reducedMotionRespect` (default `true`), `slides` (max `200`).
- **`AiSlideMotionPlanSchema`**: `slideId` (`stableId`), optional `reducedMotion` (`'instant' | 'fade-only' | 'static'`), optional `durationMs`, optional `transition`, `fragments`, `animations`, optional `tracks`.
- **`AiTransitionDirectiveSchema`**: `kind`, optional `durationMs`, optional `easing`, optional `direction` (`'forward' | 'backward'`), optional `rtl`, optional `fallbackKind` (one of `PROFESSIONAL_TRANSITION_IDS`), optional `rationale`.
- **`AiFragmentDirectiveSchema`**: `id`, `index`, optional `label`, `timeMs`, `trigger` (`ANIMATION_STARTS | 'auto'`), `targetElementIds` (1–30 `stableId`s), optional `groupId`.
- **`AiAnimationDirectiveSchema`**: `id`, `kind` (`entrance | emphasis | exit`), `targetIds` (1–30 `stableId`s), `preset`, `mode` (`sequential | parallel | staggered`), optional `startMs`, `delayMs`, `durationMs`, `staggerMs`, `easing`, `iterations`, `fillMode`, optional `fragmentId`, optional `stops` (`KeyframeStopSchema`), optional `rationale`.

---

## 3. Complexity & Editorial Hygiene Limits (`AI_MOTION_LIMITS`)

| Limit Constant | Value | Purpose |
| :--- | :--- | :--- |
| `maxTracksPerSlide` | `40` | Bound explicit keyframe tracks per slide |
| `maxTracksPerTarget` | `4` | Prevent over-animating a single target |
| `maxDirectivesPerSlide` | `30` | Cap directive fan-out per slide |
| `maxFragmentsPerSlide` | `24` | Keep reveal pacing concise |
| `maxSlideDurationMs` | `30_000` | Finite slide timeline cap (30s) |
| `maxTrackDurationMs` | `3_000` | Bounded against `min(3000, max(1200, theme.motion.durationsMs.slow * 2))` |
| `maxDelayMs` | `15_000` | Cap individual directive delay |
| `maxStaggerMs` | `600` | Cap stagger gap across grouped targets |
| `maxIterations` | `3` | Strictly prohibit infinite / high-repetition loops |
| `maxRotationDeg` | `15` | Clamp rotation within `+/-15deg` editorial envelope |
| `maxBlurPx` | `4` | Prevent heavy filter blurs (`<= 4px`) |
| `minScale` / `maxScale` | `0.7` / `1.25` | Keep scale transforms understated |

---

## 4. Security, Hygiene & Validation Rules (`validateAiMotionPlan`)

Validation runs cleanly across ordered defense layers, producing typed `AiValidationIssue` entries (`AiValidationErrorCode`):

1. **Zero-Script / Zero-Network Scan (`unsafe_script_or_network`)**: Executed recursively across all string values and keys **before** Zod schema coercion. Rejects `<script>`, `<iframe>`, `<object>`, `<embed>`, `<applet>`, `<svg>`, `<link>`, `<base>`, `<meta>`, `<form>`, inline `on*=`, `javascript:`/`vbscript:`, `data:text/html`, `eval(`, `new Function(`, `Function(`, `expression(`, `@import`, `http://`/`https://`, protocol-relative `//host`, `fetch(`, and `XMLHttpRequest`.
2. **Structural Integrity (`schema_invalid`)**: Enforces `.strict()` JSON structure and `planVersion: '4.0.0'`.
3. **Referential & ID Integrity (`duplicate_id`, `unknown_slide_ref`, `unknown_element_ref`)**: Ensures unique slide IDs, unique per-slide fragment/animation/track IDs, valid existing slides, and non-hidden visible elements/scenes.
4. **Approved Transitions (`invalid_transition`, `invalid_timing`)**: Accepts only `'fade' | 'dissolve' | 'slide' | 'reveal' | 'wipe' | 'zoom' | 'none'`, enforces transition `durationMs <= 2500ms`, and forbids non-zero transitions under `static` reduced-motion policy.
5. **Fragment Ordering (`invalid_fragment_order`)**: Enforces contiguous `0..n-1` indices, monotonically non-decreasing `timeMs`, non-duplicate targets per cue, and single `onClick` ownership per revealed element.
6. **Keyframe Property Hygiene (`invalid_keyframe_property`, `invalid_timing`, `theme_motion_violation`)**:
   - Allows only compositor-safe properties: `opacity`, `transform`, `clipPath`/`clip-path`, `filter`, `visibility`, `strokeDashoffset`/`stroke-dashoffset`.
   - Rejects gimmick filters/values (`drop-shadow`, `hue-rotate`, `invert`, `neon`, `rainbow`, `conic-gradient`).
   - Enforces ascending keyframe stop offsets `[0, 1]`, `+/-15deg` rotation limit (across `deg`, `rad`, `turn`), `[0.7, 1.25]` scale bounds, `<= 4px` blur, theme duration ceiling, `iterations <= 3`, and forbids animations/tracks under `static` reduced-motion policy.
   - Detects overlapping time intervals animating the **same CSS property** on the **same target**.
7. **Structured Retry Feedback (`formatAiValidationFeedback`)**: Formats up to 12 actionable numbered `[code] path: message -> Hint: ...` lines for LLM retry loops or diagnostics.

---

## 5. Safe Recovery Engine (`recoverAiMotionPlan`)

When `allowRecovery` is enabled (default), `recoverAiMotionPlan()` enforces safety first and repairs recoverable defects deterministically:

1. **Hard Security Reject (`rejectedUnsafePayload: true`)**: Any `unsafe_script_or_network` detection immediately discards the entire payload and substitutes a clean deterministic `fallbackPlan` — never partially patching executable or URL strings.
2. **Structural Failure Fallback**: Non-object inputs or missing `slides` arrays fall back cleanly to `fallbackPlan`.
3. **Per-Slide Deterministic Repairs** (each logged in `appliedRepairs`):
   - Drops duplicate or unknown `slideId` entries and strips invalid/hidden `targetIds`.
   - Maps unknown transition kinds via `resolveProfessionalTransitionId()` to the theme fallback (`'fade'`), caps duration at `2500ms`, or forces `'none'`/`0ms` when static reduced motion applies.
   - Normalizes duplicate IDs via `makeUniqueStableId()`, deduplicates `onClick` fragment ownership, clamps non-monotonic fragment timestamps forward, and renumbers indices `0..n-1`.
   - Maps unknown animation presets to `'fade'`, clamps iterations (`<= 3`), clamps track durations to `themeMaxTrackMs`, sanitizes/clamps keyframe stops (`clampStopsSafe()`), and sequentially shifts overlapping intervals targeting the same element + property (`startMs + delayMs >= prevEnd`).
   - Strips all animations/tracks cleanly when static reduced-motion policy is active.
4. **Final Strict Re-Validation**: Runs `validateAiMotionPlan()` on the repaired plan; if any defect still remains, replaces cleanly with the deterministic `fallbackPlan`.

---

## 6. Backward Compatibility & Known Limitations

- **Backward Compatibility**: Strict validation runs exclusively on `AiMotionPlan` / Studio 4.0 IR boundaries; existing v3 `AgentOpSchema` (`ops-schema.ts`), `enums.ts` legacy transition aliases, and v3 slide rendering are never altered.
- **Known Limitations**:
  - `recoverAiMotionPlan()` clamps scale and rotation transforms on `transform` strings using pattern matching; arbitrary custom CSS `matrix()` strings should be avoided in favor of standard `translate`/`scale`/`rotate` presets.
  - Overlap resolution sequences conflicting same-property intervals linearly; complex choreographic re-timing is left to AI retry prompts fed by `formatAiValidationFeedback()`.
