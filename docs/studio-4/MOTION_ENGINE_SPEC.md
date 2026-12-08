# R1 Presentation Studio 4.0 — Phase 3: Motion Engine & HyperFrames Integration Specification

## 1. Architecture Overview

Phase 3 implements the deterministic presentation motion engine on top of Phase 1 (`PresentationIRv4`) and Phase 2 (`CompiledThemeSystem`):

| Layer | Responsibility | Source |
| :--- | :--- | :--- |
| **Transition Registry** | Six professional transitions (`fade`, `dissolve`, `slide`, `reveal`, `wipe`, `zoom`) + legacy fallback + reduced-motion policy | [`transition-registry.ts`](../../src/lib/presentations/v4/transition-registry.ts) |
| **Fragment System** | Progressive reveals for text, bullets/lists, charts/tables, images, diagrams + v3 `buildMode: 'manual'` parity | [`fragment-system.ts`](../../src/lib/presentations/v4/fragment-system.ts) |
| **Timeline Engine** | Stateless deterministic evaluation (`evaluateTrackAt`, `evaluateSlideAt`, `evaluateTimelineAt`), nested sequences, easing solver | [`timeline-engine.ts`](../../src/lib/presentations/v4/timeline-engine.ts) |
| **HyperFrames Adapter** | Seekable scene lifecycle, `.clip` timing, `hf-seek` events, `window.__timelines` hook, nonce-verified iframe IPC, `1920x1080 -> 1280x720` scaling | [`hyperframes-adapter.ts`](../../src/lib/presentations/v4/hyperframes-adapter.ts) |
| **Motion Runtime** | Primary WAAPI executor (`Element.prototype.animate`) + automatic deterministic CSS inline fallback | [`motion-runtime.ts`](../../src/lib/presentations/v4/motion-runtime.ts) |
| **Playback Controller** | Controls (`play`, `pause`, `resume`, `stop`, `nextSlide`, `prevSlide`, `nextFragment`, `prevFragment`, `seek`, `setPlaybackRate`, `reverse`), visibility auto-pause | [`playback-controller.ts`](../../src/lib/presentations/v4/playback-controller.ts) |
| **Offline Asset Loader** | Package-relative `AssetRegistry` font & media resolution with ADR-007 license enforcement | [`offline-assets.ts`](../../src/lib/presentations/v4/offline-assets.ts) |
| **React Stage** | `AnimatedSlideStage` + `useMotionPlayback` wrapping existing `ElementView` & `SlideSourceView` with zero v3 regressions | [`AnimatedSlideStage.tsx`](../../src/features/presentations/AnimatedSlideStage.tsx) |

No Remotion or Three.js packages are introduced. All existing v3 rendering pipelines (`SlideScene`, `ScaledSlide`, `PresentationStage`, `useDeckPlayback`, `PresentationMode`) remain untouched.

---

## 2. Deterministic Time Model

Every animation state is computed purely as a function of slide/global timestamp `t` (ms) without accumulated frame deltas:

1. **Nested Sequences** (`flattenNestedSequence`) resolve `parallel` and `sequential` groups with `delayMs` and `staggerMs` into flat `CompiledAnimationTrack` entries having immutable `effectiveStartMs` and `endMs`.
2. **Legacy Continuity** (`compileLegacyElementTracks`) maps v3 `ElementMotion` steps (`entrance`, `emphasis`, `exit`) into WAAPI-compatible `KeyframeStop[]` aligned to `CompiledThemeSystem.motion`.
3. **Stateless Seeking** (`evaluateTrackAt`, `evaluateSlideAt`, `evaluateTimelineAt`) uses Newton-Raphson / bisection cubic-bezier solving (`evaluateEasing`) and CSS value interpolation (`opacity`, `transform`, `clip-path`). Seeking forward to `t = 500`, backward to `t = 120`, and again to `t = 500` produces bit-identical output.

---

## 3. WAAPI Primary Runtime & Graceful CSS Fallback

`MotionRuntime` abstracts `Element.prototype.animate` behind `WaapiDriver`:
- **Browser / Chromium WebView / Desktop**: Drives hardware-friendly WAAPI animations with paused timeline scrub control, `playbackRate` (`0.1x..4x`, positive or negative), `reverse()`, and clean cancellation.
- **No-WAAPI Environments (e.g., jsdom or restricted engines)**: Automatically falls back to evaluating `evaluateTrackAt()` and writing deterministic inline CSS (`opacity`, `transform`, `clipPath`, `filter`, `visibility`) while tracking style snapshots so `unmount()` restores original styles cleanly.
- **Obsolete Animation Cancellation**: Remounting or re-targeting cancels previous handles first, tracking cumulative cancellations in `getStats()`.

### Reduced Motion Support
Driven by `CompiledThemeSystem.motion.reducedMotion` and OS `prefers-reduced-motion`:
- `'static'`: Duration `0ms`; targets settle immediately with zero transform/motion.
- `'instant'`: Duration `0ms`; discrete state changes apply instantly.
- `'fade-only'`: Opacity-only crossfades capped at `<= 160ms` (or `<= 150ms` transitions), stripping transforms, clip-path wipes, and blurs.

---

## 4. HyperFrames Adapter Contract & Environment Limitation

**Verified Repository Limitation**: Neither `@hyperframes/core` nor `@hyperframes/player` is installed in `package.json` or `node_modules`. Rather than inventing non-existent package APIs or adding unvetted third-party dependencies, Phase 3 implements `HyperFramesSceneAdapter` (`HYPERFRAMES_ENVIRONMENT_STATUS.packageInstalled === false`, `mode === 'native-adapter-contract'`):

- **Scene Registration & Boundaries**: Validates `startMs` / `endMs`, composition ID (`scene.compositionId ?? scene.sceneId`), FPS, and computes aspect-preserving scale via Phase 1 `computeSubCompositionScale()` (for example `1920x1080` scenes centered cleanly inside a `1280x720` primary stage).
- **Seekable Synchronization**:
  - Toggles `.clip[data-start][data-duration]` visibility via `data-hf-active="true|false"` and `visibility`.
  - Calls `window.__timelines[compositionId]?.seek(timeSec)` when a composition registers a timeline hook.
  - Dispatches `CustomEvent('hf-seek', { detail })` on the DOM container.
  - Emits nonce-verified `RuntimeBridgeMessage` (`host:seek` / `host:state`) and validates `scene:ready` / `scene:hotspot` / `scene:error` from sandboxed iframes (`SCENE_SANDBOX_FLAGS = 'allow-scripts'`, never `allow-same-origin`).
- **Safety Gate**: `isSafeHyperFramesSceneSource()` blocks `<script>`, `<iframe>`, inline `on*` handlers, `@import`, and external HTTP URLs before mounting HTML/CSS into the DOM.
- **Pluggable External Engine**: Accepts `ExternalHyperFramesEngine` (`mount`, `seek`, `setPlaying`, `dispose`) so future phases can attach a bundled HyperFrames player without altering `TimelineEngine` or `PresentationPlaybackController`.

---

## 5. Playback Controller, Performance & Zero-Re-Render Loop

- `PresentationPlaybackController` advances timeline time on `requestAnimationFrame` via `PlaybackClock` (swappable with `FakePlaybackClock` for deterministic tests).
- Continuous frame ticks update WAAPI handles, CSS fallback styles, and HyperFrames scenes **imperatively**.
- `subscribe(listener, { emitOnTick: false })` (used by `useMotionPlayback`) fires React state updates **only** on discrete state transitions (`status`, `slideIndex`, `fragmentStep`, `playbackRate`, `reducedMotion`, `pausedByVisibility`), avoiding 60fps React re-renders during continuous playback.
- `attachVisibilityHandler()` automatically pauses playback when `document.hidden === true` and resumes cleanly when visible again.

---

## 6. Offline Fonts & Assets

- `OFFLINE_FONT_INVENTORY` documents that `public/` and `src/` currently contain **0** general display/body `.woff2` font files (only MIT-licensed `KaTeX_*.woff2` math fonts exist in `node_modules/katex/dist/fonts/`).
- No external network fonts are downloaded or bundled in Phase 3.
- `PackageAssetLoader` resolves local `AssetRegistry` blobs/data URLs offline, validates SHA-256 integrity, enforces ADR-007 `FontLicenseMetadata` (`embeddable && redistributionAllowed`), injects `@font-face` rules, and revokes all object URLs on `dispose()`.
