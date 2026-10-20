# Mobile workspace adaptation — Presentation Studio, CAD, CircuitLab, Construction Lab

Phone-sized touch workspaces for four editors, built on top of Agent 1's shared
mobile navigation rather than beside it. No second global navigation was added,
no rendering/simulation/editor engine was rewritten, and desktop layout is
byte-identical above the phone breakpoint.

## Shared foundations

| File | Purpose |
| --- | --- |
| `src/lib/hooks/useMediaQuery.ts` | SSR-safe `useMediaQuery`, `useIsPhoneLayout`, `useIsCompactLayout`, `useIsCoarsePointer`. Server render and first paint resolve to `false`, so hydration never mismatches. |
| `src/lib/labs/shared/gestures.ts` | Pure two-pointer geometry shared by the lab canvases: `pinchFrame`, `pinchRatio`, `pinchCameraDelta`, `hitRadius`. No DOM, no React. |
| `src/components/labs/shared/mobile-workspace.css` | One phone layer for CAD / Circuit / Construction, keyed off the `.rlab-mws` marker. |
| `src/features/presentations/studio-mobile.css` | Phone geometry for Presentation Studio (drawer, dock sheet, touch handles, zoom strip). |

Breakpoints: phone/shared shell `<768px`, lab compact `<1024px`, desktop from
`1024px`. Both CSS files are scoped so nothing above the phone breakpoint moves.

## Changed files

### Shared
- `src/app/(lab)/layout.tsx` — dropped the `5.5rem` bottom-nav reservation that
  the retired `MobileBottomNav` used to require. It reserved space for a
  component that no longer renders and cost the lab canvases ~14% of phone
  height. Now `env(safe-area-inset-bottom)` only.

### CAD Studio
- `src/components/labs/cad/CadView.tsx` — `.rlab-mws` marker; title and
  Undo/Redo/Fit/New/Open/Examples/Export/Help restored on all three phone tabs.
- `src/components/labs/cad/Canvas.tsx` — two-finger pan/pinch, touch hit radius,
  and edit cancellation when a second finger lands mid-edit.
- `src/components/labs/cad/cad-lab.css` — mobile-wrapper exclusion fix.

### CircuitLab
- `src/components/labs/circuits/CircuitLabView.tsx` — `.rlab-mws` marker; title
  and Undo/Redo/Guide/New/Import/Examples/Export restored on all four phone tabs.
- `src/components/labs/circuits/Canvas.tsx` — two-finger pan/pinch; pin, junction
  and bend hit radii scaled by the camera zoom.
- `src/components/labs/circuits/circuit-lab.css` — mobile-wrapper and runbar
  fixes; widened wire hit stroke.

### Construction Lab
- `src/components/labs/destruction/DestructionView.jsx` — phone tabs
  (Scene / Build / Inspector / **Take**) with the timeline in Take; a single
  mounted WebGL stage is kept and the phone panel becomes its sibling, so
  switching tabs never tears down the GL context.
- `src/components/labs/destruction/destruction-lab.css` — keeps the mobile main
  workspace visible (a `.rlab-ws` / `.rlab-mws` same-element compound selector
  had been hiding the whole stage on phones).

### Presentation Studio
- `Studio.tsx` — phone slide drawer (scrim + `aria-expanded`/`aria-controls`,
  closes on selection and Escape), bottom-sheet Properties/Agent dock, bounded
  grid geometry, floating affordances gated off during presenting.
- `SlideCanvas.tsx` — touch handle sizing, `touch-action: none` on the stage,
  phone-height zoom strip, and radial-trigger clearance.
- `SlideNavigator.tsx` — `onNavigate` callback; action row visible on phones.
- `Toolbar.tsx` — 44px phone row, 36px desktop row unchanged.
- `MinimizedAgent.tsx` — anchor moved from JS to CSS (see below).
- `studio-mobile.css` — new phone layer.

## Bugs found and fixed during this work

1. **Phantom grid row collapsed the canvas to 96px.** A text node
   (`// ── header ── */` left behind where `{/* … */}` belonged) sat between the
   shell's attributes and its first child. CSS Grid wraps a contiguous text run
   in an *anonymous grid item*, which consumed a 72px row and pushed the canvas
   into an implicit 4th track. Canvas went **96px → 470px** once fixed. Pinned by
   a test that asserts only comments and whitespace may appear between the
   shell's opening tag and its first child — verified to fail when the `//`
   comment is reintroduced.

2. **The minimized-agent pill could not be moved by a media query.** Its anchor
   was computed in JS, written into `pos`, persisted to `localStorage`, and
   applied as an inline `left`/`top`. An inline style outranks the stylesheet, so
   `pos` never became `null` and the phone anchor could never win — the pill sat
   on the shared app header. The anchor now lives only in
   `studio-mobile.css`; `pos` stays `null` until an actual drag. Because both
   dragging and arrow-key nudging previously read `pos`, they were no-ops on a
   fresh pill, so both now resolve the live box via `resolvePos()`.

3. **Zoom strip controls were unreachable on a phone.** The strip is ~400px of
   controls in a ~335px canvas and was `overflow-hidden` at fit zoom, hiding
   "Fit selection" and "Snap guides" with no way to scroll to them. Phone now
   always scrolls the strip; desktop keeps the old clipping.

4. **The radial trigger covered the first zoom control.** The trigger is pinned
   bottom-start with no layout reservation, landing exactly on "Zoom out". The
   strip's start padding is now inset on phones.

5. **Icon-only zoom buttons were 24×44 slivers.** Now `min-width: 2.75rem` on
   phones; all five measure 44×44.

6. **The agent pill overlapped the presenter's "Snap guides".** Both floating
   affordances now render only when `!presenting`.

## Verification

```
npx tsc --noEmit          clean
npx vitest run            202 files, 2135 tests passed
npx next lint --dir src   0 errors, 23 warnings
```

All 23 lint warnings are pre-existing and outside the added line ranges of every
file touched (verified by intersecting `git diff -U0` hunk ranges against the
reported line numbers).

### Browser-verified at 375×667 (touch emulation)

| Check | Result |
| --- | --- |
| Shell rows | `44px 45px 470px` — 3 children, no phantom row |
| Header / toolbar height | 44px / 44px |
| Canvas | 335×188 stage inside a 470px canvas |
| Handle size / `touch-action` | 26px / `none` |
| Page horizontal overflow | none (`scrollWidth === 375`) |
| Zoom strip | scrolls; all 5 controls 44×44; first control clear of the trigger |
| Agent pill | bottom-end anchor, **no inline style**, nothing persisted |
| Slide drawer | opens 264px + scrim; selecting a slide closes it |
| Dock sheet | full-width bottom sheet; collapse restores the affordance |
| Element drag | heading tracked the pointer exactly (dx 48 / dy 41) |
| Undo | enabled by the drag, restored the original position |
| Present mode | full-screen, letterboxed; affordances gone |

New tests:
- `src/lib/labs/shared/gestures.test.ts` — 19 tests. Pinch midpoint/symmetry,
  single-finger-is-not-a-pinch, degenerate zero-distance frames, incremental
  compounding, anchor-pinning through pure zoom and pure pan, NaN-safe scale
  guard, and exact mouse hit-radius parity.
- `src/features/presentations/minimized-agent.test.tsx` — 4 added: no inline
  position before a drag, nothing persisted before a drag, dragging still works
  from the CSS anchor, a stored position releases the CSS anchor.
- `src/features/presentations/workspace-export.test.ts` — 2 added: presenting
  gate, and the stray-text-node guard.

## Limitations and not-done

1. **Icon-only toolbar buttons are still 24×44 on phones** (roughly 20 of them in
   the two Studio toolbars and the filmstrip action row). Agent 1's
   `src/lib/touch-targets.ts` documents this exact gap and provides
   `iconTapTarget()` as the agreed per-button spelling. It was deliberately *not*
   applied here: `ToolButton` is a shared primitive outside this task's scope,
   and a blanket width floor would push each toolbar row to roughly 880px of
   horizontal scrolling — a large layout change that could not be browser-verified
   (the browser tooling disconnected before it was attempted). **Next pass:**
   either pass `iconTapTarget(...)` at the 15 `iconOnly` sites in `Toolbar.tsx`,
   or verify a `:has(> svg:only-child)` rule against the real layout.
2. **The `!presenting` gate is type-checked but not browser-verified.** The fix
   is two conditions and `tsc` is clean; the browser tooling disconnected before
   the presenter overlay could be re-checked. Everything it protects was
   verified *before* the gate, with the pill visibly overlapping the control.
3. **Desktop regression screenshots were not captured** for this pass. Desktop
   parity is argued structurally (every rule is inside a `max-width: 767.98px`
   block; `hitRadius` returns the desktop radius bit-for-bit when not coarse)
   but not re-photographed.
4. **Not functionally exercised on a phone:** circuit simulation run, CAD
   simulation/export, Construction export/launch. Panels, tabs and canvas sizing
   were verified; the compute paths were not.
5. **QA account side effects.** `qa-mobile-agent3@r1university.test`
   (user `7f135520-6f35-4e20-863e-0b6485b36b6d`) was onboarded and given a
   placeholder `gemini_api_key` to bypass the AI-gate on first load. Delete the
   user and key row if that account exists only for this QA.
6. **Dev-server instability.** `next dev` intermittently serves stale `.next-dev`
   chunks after a file edit (404s on `/lab/*` and on `/_next/static/chunks/...`).
   Workaround: stop the process, delete `.next-dev`, restart, warm the routes.
   First compile of each heavy route takes ~30s.
7. **Touch emulation caveat.** With `375x667x3,mobile,touch` applied,
   `window.innerWidth` intermittently reported 412 for a few frames after a
   reload before settling to 375. Layout checks were taken after it settled;
   `document.documentElement.scrollWidth` was compared against the visual
   viewport, not `innerWidth`.