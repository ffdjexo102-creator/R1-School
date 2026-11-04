# R1 Presentation Generator — Repair Recovery, Render Quality, and Console Findings

**Scope:** the four problems surfaced by the localhost test of the presentation generator.
**Status:** code complete, tested, validated. App left running on `http://localhost:3000`.
**Constraints honoured:** user edits preserved; no DB migrations; no production data or settings changed; nothing committed, pushed, or deployed; no error suppression without a root cause.

---

## 1. What was wrong, in one line each

| # | Report | Root cause | Action |
|---|--------|-----------|--------|
| 1 | AI visual repair fails on a stale-version conflict | The client never sends a version; the server's compare-and-swap correctly refuses the stale write (HTTP 409) and the old flow stopped with "the presentation changed while the AI was working" | Built a bounded, IO-injected recovery flow that discards stale output and re-reads/re-measures/retries safely |
| 2 | Repair quality (clipping / contrast / density) | The redraw prompt listed the raw findings but gave no remedy per defect class, so the model patched blindly | Added per-class repair guidance keyed off the exact measured finding |
| 3 | Root-`body` hydration mismatch | Not R1: a Brave "Custom Cursor" extension injects `data-cc-prev-cursor` + `body.style.cursor` | No app change (proven external) |
| 4 | Console noise | `"Feature is disabled"` is logged by a Brave extension; the `studio-mobile` CSS preload warning is a resource-hint artifact on the auth-gated editor route | No app change (classified; safe fix would risk mobile styling) |

---

## 2. Issue 1 — safe recovery from a concurrent change

### Root cause

Two writers can touch the same presentation: the AI repair request and anyone else (the user typing, autosave, another agent request). When they overlap, the server's compare-and-swap refuses the stale write — **correct** behaviour, surfaced as `409` with:

> "This presentation changed while the AI was working. Nothing was overwritten — retry against the latest version."

The old client flow surfaced that message and stopped. The user had to retry by hand and could not tell whether their own edits had survived.

### Fix

`src/features/presentations/vision-repair-recovery.ts` (new) — a pure module that owns the recovery loop. **Every step is injected** (`snapshotOf`, `currentDocument`, `readLatest`, `requestRepair`, `measure`, `maxAttempts`), so the whole flow is deterministic and testable without a browser or a server.

Flow per attempt:

```
snapshot before  →  request repair  →  did the document move?
                                         ├─ no  → measure the result
                                         │        ├─ clean → apply + report "repaired"
                                         │        └─ dirty → retry against the same doc
                                         └─ yes → DISCARD (never apply)
                                                   re-read latest
                                                   ├─ slide gone        → "slide-removed"
                                                   ├─ unsaved local edit → "invalidated"
                                                   ├─ defect already gone → "resolved-elsewhere"
                                                   └─ otherwise re-measure, retry against latest
```

Guarantees enforced by the module:

- The caller's document is **never mutated**; only `result.applied` may be committed, and only when a fresh repair was re-measured clean.
- A stale (`409`) **or** locally detected fingerprint change causes the result to be **discarded, never merged**.
- An **unsaved edit to the target slide is never overwritten** — the flow stops and says so (`invalidated`).
- An **unresolved defect is reported, never hidden**; retries are bounded (`maxAttempts` clamped to `[1, 5]`, default `2`).
- Never throws: an IO failure becomes an `error` result, so the caller always has something safe to show.

Terminal reasons: `repaired`, `resolved-elsewhere`, `slide-removed`, `invalidated`, `retry-limit`, `not-repairable`, `error`.

### Wiring — `src/features/presentations/AgentPanel.tsx`

`reviewRendered` now runs through `recoverVisionRepair` instead of a single fire-and-forget redraw:

- `snapshotOf: snapshotPresentation` — whole-document + target-slide fingerprints.
- `currentDocument: () => docRef.current` — a `useRef` kept in sync with the store, so the loop sees the user's live (possibly unsaved) document.
- `readLatest` → `loadPresentationRemote(presentationId)` (re-reads the authoritative latest).
- `requestRepair` maps the HTTP outcome to `applied` / `stale` (`409` or `status:'stale'`) / `failed`.
- `measure` mounts a candidate into the editor stage (`commitExternal` + select + `nextPaint` + settle), then re-inspects the settled slide. If it cannot be measured, it reports the defect **as still present** rather than claiming a false pass.
- Terminal handling: `applied` → commit + "Redraw applied"; `resolved-elsewhere` → informational; anything else → an honest failure line (which already includes the `invalidated` / `slide-removed` / `retry-limit` message).

`docRef` is committed to the authoritative latest server document before measurement, so what is measured is what the server holds (autosave keeps local ≈ server), and the module's target-slide divergence guard stops only on genuinely unsaved target edits.

### Tests — `vision-repair-recovery.test.ts` (new, 14 tests)

Covers every required scenario:

1. no concurrent change → applied + verified,
2. unrelated slide changed → still applies (document moved but the target is untouched),
3. target slide changed → discards, re-reads, retries against latest,
4. multiple concurrent changes → bounded retries,
5. defect already fixed before retry → `resolved-elsewhere`,
6. retry limit → `retry-limit`, never a false `repaired`,
7. user edits preserved → `invalidated`, `applied: null`,
8. plus: slide removed, server hard failure, IO exception, attempt-clamp (`0 → 1`, `99 → 5`).

---

## 3. Issue 2 — targeted repair quality

### Root cause

The redraw prompt carried the measured findings but no remedy per defect class. A uniform instruction makes the model "shrink everything", which relieves clipping on one element while wrecking the hierarchy on another.

### Fix — `src/lib/presentations/agent/design.ts`

Added `renderProblemGuidance(problems)`, appended to the `renderProblems` block of `buildDesignUserPrompt`. It reads the **exact** finding text and emits the remedy that fits:

- **CLIPPING / OVERFLOW** → give the named element room (box width/height, padding, auto-height, wider column) and let it wrap; if the copy is too long, cut it. *"Do NOT fix this by shrinking every text size."*
- **OVERLAP** → re-space the layout (grid, gaps, column widths) or move the colliding block; don't stack or hide.
- **CONTRAST** → change the **actual measured foreground/background** of the named element to a compliant pair inside the deck palette.
- **DENSITY** → keep the core message, cut the rest to headlines/fragments or **redistribute across the deck**; *"never collapse it into a plain title and paragraph."*
- **TYPE SCALE** → one dominant element plus a floor; fix the hierarchy, not just the number.
- **COMPOSITION (nothing drawn)** → add the drawing the concept calls for — the one case where the fix is *more* visual content.

Every case ends with: *"Preserve the deck's visual direction and THIS slide's composition. Repair the measured defect in place — do not discard the design wholesale, and do not answer with a generic title-plus-paragraph slide."*

### Tests — `design.test.ts` (4 new)

- a measured clip → CLIPPING guidance present, *no* blanket-shrink phrase, and **no** CONTRAST block;
- measured contrast → CONTRAST guidance with "foreground/background colours";
- excessive density → DENSITY guidance with "redistribute it across the deck" and "never collapse it into a plain title and paragraph";
- the direction/composition + "generic title-plus-paragraph" guardrails are always present.

The "R1 title not clipped" / "subtitle contrast" / "density reduced" regression cases from the brief are exactly the clip/contrast/density fixtures above.

### Re-render and verify

After repair, the flow **re-renders the candidate and re-measures the same slide**; the defect identity is a stable id (`classifyProblem` maps wording → id such as `clipped`, `contrast`, `too-dense`), so two measurements compare equal and the loop can tell whether the defect is actually gone. Unresolved defects are reported, not hidden.

---

## 4. Issue 3 — root-`body` hydration mismatch

### Evidence

`.next-dev/dev/logs/next-development.log` shows a **client-only** `data-cc-prev-cursor` attribute plus a `body.style.cursor` write. That attribute and style are injected by the Brave **Custom Cursor** extension:

```
…\BraveSoftware\Brave-Browser\User Data\Default\Extensions\
  ogdlpmhglpejoiomcodnpjnfgcpmgale\4.0.3_0\content.js
```

Checks:

- a **clean Playwright Chromium profile**: neither the attribute nor the style exists;
- **SSR HTML**: neither exists.

### Decision

Environment/extension, **not R1**. No `suppressHydrationWarning`, no markup change.

---

## 5. Issue 4 — console messages

### `"Feature is disabled"`

Logged by the Brave extension `iaaokenmfgahhlcfbdipjonlkeinadaa` v4.1.3_0, `content-scripts/content.js`, when its `onPageDownload` feature is off:

```
…\BraveSoftware\Brave-Browser\User Data\Default\Extensions\
  iaaokenmfgahhlcfbdipjonlkeinadaa\4.1.3_0\content-scripts\content.js
```

The only in-repo occurrences are historical incident notes under `_hermes_context_extraction/raw-excerpts/`; no app source or `node_modules` match. **Not R1.** Nothing enabled, nothing hidden.

### `studio-mobile` CSS preload warning

Exact message:

> The resource `…/src_features_presentations_studio-mobile_1-cf2n90b0r0_.css` was preloaded using link preload but not used within a few seconds from the window's load event.

Investigation:

- `src/features/presentations/studio-mobile.css` is imported exactly once, at `Studio.tsx:61`.
- It is a **real, built asset**: present in the dev output and in the production build (`.next/static/css/c157d5baee0e5153.css`, matched by its `r1-studio-workspace` selectors).
- On the **auth-gated** `/presentations/[id]` route the editor tree never mounts (unauthenticated → the client renders the sign-in surface), so Next emits a `<link rel="preload" as="style">` for the editor's CSS chunk but never links the stylesheet → the browser logs "preloaded but not used".
- **Production** behaves the same way on the gated view (`next start` links `5189…`/`87df…`/`535acc…` as stylesheets and preloads `c157d5…` only). The warning is a **browser-level resource-hint message**, not a compile error.
- The file itself is intact and correct: `@media (max-width: 767.98px)` grid collapse + bottom-sheet dock, `@media (pointer: coarse)` touch-handle sizing, `touch-action: none` on `[data-surface]`. Nothing is broken about the mobile rules.

### Decision

This is a **resource-hint artifact at the auth-gate boundary**, not a broken mobile rule. There is no R1-side change that removes the hint without either touching framework internals or restructuring when the stylesheet loads — both of which risk a styling/ordering regression on mobile. Per the brief ("fix only if safe and without regressing mobile"), **no change was made**; mobile styling ships intact and the warning is confined to the editor's unauthenticated view.

---

## 6. Files changed (this task)

**New**

- `src/features/presentations/vision-repair-recovery.ts` — the recovery module.
- `src/features/presentations/vision-repair-recovery.test.ts` — 14 concurrency tests.

**Modified**

- `src/features/presentations/AgentPanel.tsx` — `reviewRendered` runs `recoverVisionRepair`; `classifyProblem`, `collectRenderedDefects`, `docRef` + sync, `mountForMeasurement`, `requestRepair`, `measure`.
- `src/lib/presentations/agent/design.ts` — `renderProblemGuidance` + its block in `buildDesignUserPrompt`.
- `src/lib/presentations/agent/design.test.ts` — 4 guidance tests.

*Supporting (already present in the uncommitted changeset, not authored here):* the API route's compare-and-swap `409 staleResponse` and the `renderProblems` request field in `src/app/api/presentations/agent/route.ts`.

---

## 7. Validation

| Check | Result |
|-------|--------|
| `npx vitest run` (full) | **240 files / 2749 tests passed** |
| `npx vitest run` (recovery + design focused) | 2 files / **53 tests passed** |
| `npx tsc --noEmit` | clean |
| `npx eslint` on changed files | clean (repo-wide run shows only pre-existing warnings elsewhere) |
| `npm run build` | **production build ready and integrity-verified** |
| `node scripts/test-render-verification.mjs` | **all rendered-verification checks passed** at desktop / tablet / mobile |
| Dev server | running on `http://localhost:3000` (`/` and `/presentations` → 200) |

### Regression deck (`screenshots/render-verification/report.json`, regenerated)

Real 10-slide "R1 School fall-term readiness review" deck built through the shipping pipeline (`runPipeline`), measured in real Chromium at 1280×720:

- **initial:** 10/10 verified, quality pass, budget 10 + 5 = 15.
- **repair:** stale → flagged → repaired → verified in 1 attempt (2 re-inspections), targeted at a single slide.
- **unfixable:** 2 no-op repairs re-inspected, **still flagged** — never reported as repaired.
- **final:** 8 verified, 1 flagged, 1 `stale_modified`; no false pass, no inconsistency.
- **visual critic:** unavailable (no provider client) — no aesthetic verdict is claimed.

### Before / after — repair evidence

`slide-12zovi4` ("Where we are"):

- **before** — `screenshots/render-verification/realdeck-repair-before-context.png`: the body paragraph is pushed off the right edge and clipped (`element-outside-slide`).
- **after** — `screenshots/render-verification/realdeck-repair-after-context.png`: the same copy wraps at x=96, fully visible inside the frame.

Full set: `screenshots/render-verification/realdeck-01…10-*.png` (10 slides), plus `screenshots/app/{home,presentations}.png`.

### Console, classified

Clean-profile console contains only: React DevTools info, `[HMR] connected`, a Next `scroll-behavior: smooth` / `data-scroll-behavior` advisory, one autocomplete `[DOM]` verbose, an expected `401` (unauthenticated), and the two external items above. No R1-origin error was suppressed.

---

## 8. Honest limitations

- The user's original failing deck was **not available in this repo** (no stored artifact, no saved transcript), so the regression uses the representative "R1 School fall-term readiness" deck built by the real pipeline — not a replay of that exact failure.
- No local `.env*` → no Gemini key, so **live AI generation cannot run locally**; the recovery logic is proven by the deterministic tests + the injected-IO harness, and render quality by real-browser measurement.
- The preload warning's disappearance for an **authenticated** session is inferred from the asset being a normal built CSS chunk applied when `Studio` mounts; it could not be observed directly without a configured Supabase session locally.

## 9. Reproduce

```powershell
npm run dev:next                                   # http://localhost:3000
npx vitest run                                     # 2749 tests
npx tsc --noEmit
npx eslint src
npm run build
node scripts/test-render-verification.mjs          # writes screenshots/render-verification/
```
