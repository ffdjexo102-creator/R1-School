# R1 Presentation Generator — Creative Direction, Visual Enforcement & Editor/Present Parity

**Scope:** turn the Presentation Generator from a *document formatter* into a *creative-direction system*.
**Date:** 2026-11-03 · **Branch:** `master` · **Base commit:** `d2fc8db` (all work below is **uncommitted**)
**Status:** implemented, tested, built, running on `http://localhost:3000`.

> No commits, pushes, deployments, DB migrations or production settings were made. The app was run locally only.

---

## 1. Root causes of weak visual output

| # | Root cause | Where it lived |
|---|---|---|
| 1 | **The composition gate measured the wrong object.** `analyzeVisualQuality` counted only native elements (`slide.elements`). Design-mode decks keep *everything* in `slide.source` (authored HTML/CSS/JS), so every composition number for those slides was `0` — the very slides the gate exists to judge were invisible to it. | `src/lib/presentations/agent/visual-quality.ts` |
| 2 | **No deck-level decision.** Each slide was planned on its own. Nothing owned the narrative arc, palette, type pairing, shape vocabulary or how one slide differs from the next, so the model defaulted to "heading + bullets" and repeated one layout. | `design.ts` / `enhance.ts` / route |
| 3 | **"Visually empty but technically valid" was not a defect.** A slide that fit, did not overflow and was readable passed even if it was 500 characters of prose on a blank field, or an authored scene with no type scale. Findings stayed advisory and never reached the repair loop as a real defect. | `rendered-quality.ts`, `render-review.ts` |
| 4 | **Every surface invented its own base styles.** The HTML export defined inherited ink (`body { color:#111 }`) and the display font (`h1,h2,h3 { font-family: var(--r1-font-display) }`). The editor canvas and the filmstrip applied neither, and Present forced `text-black`. So the same slide rendered with different ink and different fonts in Editor, thumbnails, Present and export — and an authored scene relying on inherited colour looked *blank* in the editor. | `SlideCanvas`, `SlideNavigator`, `ScaledSlide`, `SourceEditor`, `PresentationMode`, `export-html` |
| 5 | **Animation was ad hoc.** Motion was per-element and not part of any deck plan; there was no check that essential content is visible when animation is disabled or before it starts. | `enhance.ts`, `render-inspection.ts` |

A latent bug was also exposed by adding a model leg: a request cancelled before the leg started was reported as a **timeout (504)** instead of **cancelled (499)**.

---

## 2. The Creative Director stage

New module: **`src/lib/presentations/agent/creative-direction.ts`** (~600 lines, 18 tests).

It runs **once per deck, before generation**, and produces an internal, deck-level direction:

```
structured path:  enhance → CREATIVE DIRECTION → operations
design path:      CREATIVE DIRECTION → per-slide brief (+ neighbour compositions) → HTML/CSS
```

**What it decides**
- `audience`, `purpose`, `language`
- `narrative` (the argument and its order) and `tone`
- `designLanguage` (the shared visual concept)
- `palette` (2–6 colours, each with a job) and `typePairing` (display + body)
- `shapeVocabulary` (a vocabulary, not a fixed set) and `imageStrategy`
- `motionStrategy` + `transitionStrategy` (animation is planned, not incidental)
- `layoutVariety` (how the deck avoids one template)
- `slides[]` — per-slide **visualConcept** (what the audience *sees*, i.e. the device), `composition`, `layoutClass`
- `enrichment[]` — angle / emphasis / audience expectation / where evidence belongs

**Two hard rules**
1. **It enriches the brief but never invents facts.** It may infer angle, emphasis, structure, tone and visual concept; it may **not** add statistics, dates, names, quotes, citations or claims not in the request. If evidence is missing it says *where evidence belongs* instead of manufacturing one.
2. **It decides variety up front** and the result is checked after generation (`checkDeckVariety`), so variety is enforced rather than hoped for.

**Shape of the implementation**
- `CreativeDirectionSchema` / `CreativeDirectionSlideSchema` — strict zod schemas, deliberately **separate** from `DesignPlanSchema` (strict, per-slide) and `EnhancedSpecSchema` (must stay independent of a model leg that can fail).
- `buildCreativeDirectionSystemPrompt()` / `buildCreativeDirectionUserPrompt()`.
- `planCreativeDirection()` — one model leg through the existing broker (no new transport).
- `buildCreativeDirectionFallback()` — deterministic direction from the brief when the leg fails or the budget is gone. Generation never depends on the director succeeding.
- `resolveCreativeDirection()` — model → fallback, with the same budget/abort rules as every other leg.
- `renderCreativeDirection()` — renders the direction into the text both generation paths consume.
- Helpers: `sceneLayoutSignature()`, `compositionForLayout()`, `checkDeckVariety()` (reports only **maximal** repeat runs, one finding per run).

**Route wiring** (`src/app/api/presentations/agent/route.ts`)
- `resolveDeckDirection()` — one budget-gated model leg with deterministic fallback.
- Structured path: resolved after `enhancePrompt`, passed to `renderExecutionSpec(spec, direction)`.
- Design path: resolved **before** `planDesign`; neighbours are turned into `neighbourCompositions` via `sceneLayoutSignature` + `compositionForLayout` so the slide being redrawn knows which compositions **not** to reuse; both the brief and the generator receive the direction.
- Deck-level variety findings are added in `collectSceneFindings` (authored vs advisory).
- Cancellation: `budget.timedOut() ? timeoutResponse() : cancelledResponse()` at every `canStartLeg()` gate → disconnect is now **499**, not 504.

---

## 3. How visual composition is enforced — without repetition

Three layers, each independently testable.

**Layer 1 — per-slide intent.** Every slide carries a `visualConcept` (the device, e.g. "big-number field", "split-screen", "timeline", "comparison", "image-led", "typographic statement", "layered cards") and a `layoutClass`. These are *possibilities the director invents*, not a fixed template library.

**Layer 2 — source-aware measurement.** `visual-quality.ts` now parses authored scenes:

`readScene(html, css) → SceneSignals { elementCount, textBlocks, paragraphs, mediaBlocks, dataBlocks, shapeBlocks, drawnBlocks, maxFontPx, minBodyPx, colors, hasHeading, hasStructuralDevice, fontDeclarations, signature }`

Scene counts are merged into the composition numbers, and two new findings fire:
- **`text-only-slide`** — `drawnBlocks === 0 && characters >= 300 && textBlocks >= 3`, *unless* the slide is a deliberate typographic statement (few blocks + oversized type + a quote/statement/section marker).
- **`unstyled-scene`** — an authored scene with `fontDeclarations === 0` (inherits defaults → no hierarchy).

**Layer 3 — rendered composition gate.** `render-review.ts` §8 measures the **live 1280×720 stage after paint**, not markup: if `chars >= 320 && texts.length >= 3` and there is **zero** media and **zero** painted element (background-image, SVG, border, shadow, clip-path, field — excluding the stage's own canvas), the slide is flagged:

> "…characters of type across … blocks with nothing drawn on the slide — compose the content as a visual, not a page of prose"

**Turning findings into repairs.** `rendered-quality.ts` `defectsBySlide()` promotes only `text-only-slide`, `unstyled-scene`, `empty-slide` to real `visually-empty` defects — and **only when rendered evidence agrees** (slide available, laid out, `mediaBlocks === 0 && paintedShapes === 0`). Analysis now runs **before** `buildRenderVerification`, so the evidence the repair loop consumes already carries the defect. The repair message is explicit: *"visually empty — the composition was flagged and needs redesigning, not recolouring."* "We could not look" never becomes "it failed".

**Variety.**
- `checkDeckVariety` turns a run of ≥2 consecutive identical layout classes into a finding naming the run.
- `sceneLayoutSignature` gives each authored scene a structural signature.
- `neighbourCompositions` is injected into the design prompt, and `buildDesignSystemPrompt` gained a **DECK CONSISTENCY AND VARIETY** block.

**Animation.**
- Deck-level `motionStrategy` / `transitionStrategy`; per-slide motion stays authored HTML/CSS/JS (full creative freedom).
- `render-inspection` requires essential content to be **visible when animation is disabled or not started** — an early frame is rejected as `animation-incomplete`, and opacity-driven content is not counted as settled.
- Present mode respects `prefers-reduced-motion` (`revealCss(el.animation, position, reduced)`, transitions disabled).
- Static screenshots and exports capture the settled state.

---

## 4. Editor / Present parity — root fix

New module **`src/lib/presentations/stage-baseline.ts`** is now the *single* definition of what a slide stage inherits:

```ts
STAGE_BASELINE_CLASS = 'r1-stage'
STAGE_BASELINE_CSS   // box-sizing, inherited ink, body font, h1–h4 display font,
                     // p/ul/ol/blockquote margins, figure, img, table
stageCssVars(theme)  // diagram vars + --r1-font-body / --r1-font-display / --r1-stage-ink
```

Applied to **every** surface:

| Surface | Change |
|---|---|
| `SlideCanvas.tsx` (editor canvas) | stage class + baseline CSS + `stageCssVars(doc.theme)` |
| `ScaledSlide.tsx` (preview / Present stage / phone / harness) | same |
| `SourceEditor.tsx` (coding-mode preview) | same |
| `SlideNavigator.tsx` (filmstrip) | thumbnails now use the real `ElementView` + `SlideSourceView` on a baseline stage (removed the ad-hoc `tone()` recolouring) |
| `PresentationMode.tsx` (Present) | `stageCssVars(doc.theme)`; removed the forced `text-black` |
| `export-html.ts` (standalone export) | now emits the shared baseline instead of a hand-written copy |

Parity is therefore **structural**: one string, one class, one theme-vars function — scale and editing-control differences remain (allowed), design differences cannot.

**Before/after (same slide, left = HEAD, right = working tree)** — `screenshots/render-verification/before-after/`:

- `desktop-hero.png` — authored scene heading now renders in the theme display face (Charter/Georgia) instead of the browser default sans.
- `desktop-structured.png` — native heading now matches the export's display face.
- `realdeck-01-title.png`, `-04-metrics`, `-05-chart`, `-09-risks`, … — the 10-slide real deck is pixel-stable (only the comparison gutter differs), confirming no regression.

The harness mounts the **same** `ScaledSlide → SlideSourceView/ElementView` path that Present mode uses, at a real 1280×720 stage, so the verified render *is* the Present render.

---

## 5. Files changed

| File | What changed |
|---|---|
| `src/lib/presentations/agent/creative-direction.ts` | **new** — Creative Director schema, prompts, planner, deterministic fallback, variety checker |
| `src/lib/presentations/agent/creative-direction.test.ts` | **new** — 18 tests |
| `src/lib/presentations/stage-baseline.ts` | **new** — shared stage baseline + theme CSS vars |
| `src/lib/presentations/agent/visual-quality.ts` | `readScene()` scene signals, `text-only-slide`, `unstyled-scene`, scene-aware counts |
| `src/lib/presentations/agent/rendered-quality.ts` | `defectsBySlide()` → `visually-empty`; analysis moved before verification |
| `src/features/presentations/render-review.ts` | §8 rendered composition gate |
| `src/lib/presentations/render-inspection.ts` | `'visually-empty'` `RenderDefectKind` (module stays dependency-free) |
| `src/app/api/presentations/agent/route.ts` | `resolveDeckDirection()`, direction threading, variety findings, 499 fix |
| `src/lib/presentations/agent/design.ts` | `direction` + `neighbourCompositions` in prompt/planner; DECK CONSISTENCY block |
| `src/lib/presentations/agent/enhance.ts` | `renderExecutionSpec(spec, creativeDirection?)` |
| `src/features/presentations/{SlideCanvas,ScaledSlide,SourceEditor,SlideNavigator,PresentationMode}.tsx` | parity baseline |
| `src/lib/presentations/export-html.ts` | emits the shared baseline |
| `src/lib/presentations/agent/{visual-quality,rendered-quality}.test.ts` | new coverage |
| `src/features/presentations/workspace.test.tsx` | thumbnail assertion updated |

---

## 6. Verification

| Check | Result |
|---|---|
| `npx vitest run` | **239 files / 2731 tests passed** |
| `npx tsc --noEmit` | **clean** (exit 0) |
| `npx eslint src` | **0 errors** (201 pre-existing warnings, none introduced) |
| `npm run build` | **✓ Compiled successfully in 19.3s**, exit 0 |
| `node scripts/test-render-verification.mjs` (real Chromium, desktop/tablet/mobile) | **all checks passed** |

Highlights from the real-browser harness (`screenshots/render-verification/report.json`):

```
✓ desktop/tablet/mobile hero early frame rejected (blank, animation-incomplete)
✓ desktop/tablet/mobile deck report flags exactly the four broken slides, passes none of them
✓ desktop clean subset: 6/6 verified, pass, no invented score
✓ realdeck initial: 10/10 verified, pass, budget 10+5 = 15, adapter agrees
✓ realdeck visual composition: 0 deterministic findings, no score, 6 aspects declared not assessable
✓ realdeck repair: stale → flagged → repaired → verified (1 attempt, 2 reinspections, defect targeted at one slide)
✓ realdeck unfixable: 2 no-op repairs re-inspected, still flagged, never reported as repaired
✓ realdeck final: 8 verified, 1 flagged, 1 stale_modified — no pass, no inconsistency
✓ desktop/tablet/mobile no page or console errors
```

The `realdeck visual composition: 0 deterministic findings` line is the important regression guard: the new source-aware `text-only-slide` / `unstyled-scene` checks and the §8 composition gate do **not** false-positive on a clean, deliberately composed 10-slide deck — while the unit tests prove they do fire on a wall of type / an unstyled scene / an empty slide.

The app was then started with `next dev` and left running:

```
▲ Next.js 16.4.2 (Turbopack) — Local: http://localhost:3000
/  → 200 · /presentations → 200 · /presentations/demo → 200 · no console errors
```

Screenshots of the running app: `screenshots/app/home.png`, `screenshots/app/presentations.png`.

---

## 7. Before / after

All side-by-side images are in **`screenshots/render-verification/before-after/`** (left = `HEAD` `d2fc8db`, right = working tree, same deterministic deck built by the real pipeline):

| Image | What to look at |
|---|---|
| `desktop-hero.png` | Authored slide: heading font now matches the export (display face), not the browser default |
| `desktop-structured.png` | Native slide: same — type now matches Present/export |
| `realdeck-01-title.png` … `realdeck-10-closing.png` | The 10-slide deck is pixel-stable → the parity/quality changes did not disturb correct decks |
| `realdeck-repair-before-metrics.png` / `realdeck-repair-after-metrics.png` | Targeted repair of one slide, others untouched |

The gate's *new* capability is demonstrated by the harness assertions and tests rather than a screenshot pair, because a live AI generation requires a Gemini key that is not available in this environment (see limitations).

---

## 8. Remaining limitations

1. **No live AI generation was run locally.** There is no `GEMINI_API_KEY` in this environment (no `.env*` locally; the key lives in the deployed environment / per-user BYO key). Validation therefore uses a representative 10-slide deck built by the **real** pipeline (`runPipeline` → validate → translate → apply) and measured by the **real** inspection/verification modules in a real Chromium browser — the same code the app ships — plus 2731 unit/integration tests. It does not prove a specific model's taste.
2. **No aesthetic score is claimed.** The visual critic is unavailable in the harness (no provider client), so six aspects are explicitly declared *not assessable* rather than invented.
3. **Direction is enforced structurally, not judged.** The Creative Director guarantees a per-slide device, a palette/type pairing, motion strategy and layout variety; whether a given model executes them *beautifully* still depends on the model. The repair loop catches empty/unstyled/repetitive output, but "good taste" is not machine-verifiable.
4. **Animation parity is proven by inspection evidence**, not frame-by-frame video capture (settled frame verified, early/opacity-driven frame rejected, reduced-motion honoured).
5. `screenshots/` is tracked, so the regenerated PNGs appear as uncommitted modifications. They were intentionally **not** committed.