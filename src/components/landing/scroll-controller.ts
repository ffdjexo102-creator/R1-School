'use client';

import { SECTION_COUNT } from './section-nav';
import { isMotionReduced } from './pointer-motion';

/**
 * One continuous virtual scroll position driving the entire landing page.
 *
 * The page never scrolls natively (document overflow is hidden while the
 * stage is mounted). Instead a single `position` (px) is the source of
 * truth: every frame an rAF loop chases `position` toward `target` with
 * an exponential ease (physical, continuous travel — never a jump), and
 * a render-hook registry lets the stage, the persistent logo and the
 * progress bar write their transforms straight to the DOM without React
 * state. The chase is fast and smooth (ACTIVE_LAMBDA while input is
 * arriving, a slower glide once idle) so the page feels quick.
 *
 * One scroll = one section: vertical input is quantized. While the page
 * is settled, accumulated input steps the target to the NEXT section
 * boundary only (input during a glide is ignored), so every wheel notch,
 * swipe or key press glides exactly one section and comes to rest.
 *
 * Snap: when input goes idle and the travel is nearly finished, the
 * target locks onto the nearest section boundary, so the page always
 * comes to rest exactly on a section. Settling fires `onSettle(index,
 * dir)`.
 *
 * Drag (scrollbar): while dragging, position/target are set directly to
 * the pointer's ratio (free intermediate positions, no snap); on release
 * the snap takes over.
 */

interface ScrollState {
  position: number;
  target: number;
  vh: number;
  max: number;
  count: number;
  settled: boolean;
  settledIndex: number;
  rounded: number;
  dragging: boolean;
  /** programmatic travel (nav click / deep link) overrides the snap */
  override: number | null;
  lastInputAt: number;
  lastFrameAt: number;
  /** accumulated input for the one-scroll-one-section quantizer */
  acc: number;
  /** a step already fired this frame (one step per gesture) */
  stepped: boolean;
}

const state: ScrollState = {
  position: 0,
  target: 0,
  vh: 0,
  max: 0,
  count: SECTION_COUNT,
  settled: false,
  settledIndex: 0,
  rounded: 0,
  dragging: false,
  override: null,
  lastInputAt: 0,
  lastFrameAt: 0,
  acc: 0,
  stepped: false,
};

type IndexListener = (i: number) => void;
type SettleListener = (i: number, dir: 1 | -1) => void;
type RenderHook = () => void;

let onIndex: IndexListener | null = null;
let onSettle: SettleListener | null = null;
const renderHooks = new Set<RenderHook>();

/**
 * Ease constant for the idle glide. While the user is actively scrolling
 * the chase tightens (see ACTIVE_LAMBDA) so input feels direct; once
 * input stops it eases back to this smooth glide toward the boundary.
 */
const CHASE_LAMBDA = 7;
/** Tight chase used while wheel/touch input is arriving (direct feel). */
const ACTIVE_LAMBDA = 14;
/** Idle time after which the snap may engage (ms). */
const SNAP_DELAY_MS = 110;
/** Max distance from the target before a snap may fire (px). */
const TRAVEL_EPS = 20;
/** Max distance from a boundary to consider the page settled (px). */
const LOCK_EPS = 0.5;
/** A gesture counts as "active" for this long after the last input (ms). */
const ACTIVE_WINDOW_MS = 90;
/** Accumulated input needed to trigger one section step (px). */
const STEP_THRESHOLD = 45;

let running = false;
let rafId = 0;

export function initScrollController(opts: {
  onIndex?: IndexListener;
  onSettle?: SettleListener;
}): void {
  if (running || typeof window === 'undefined') return;
  onIndex = opts.onIndex ?? null;
  onSettle = opts.onSettle ?? null;
  measure();
  window.addEventListener('resize', onResize);
  state.lastFrameAt = performance.now();
  running = true;
  rafId = requestAnimationFrame(frame);

  // Minimal debug handle used by the E2E landing probes to verify the
  // continuous scroll state (position, settle).
  (window as unknown as Record<string, unknown>).__r1Scroll = () => getScrollState();
}

export function destroyScrollController(): void {
  if (!running) return;
  running = false;
  cancelAnimationFrame(rafId);
  window.removeEventListener('resize', onResize);
  onIndex = null;
  onSettle = null;
  delete (window as unknown as Record<string, unknown>).__r1Scroll;
}

function measure() {
  state.vh = Math.max(1, window.innerHeight);
  state.count = SECTION_COUNT;
  state.max = (SECTION_COUNT - 1) * state.vh;
  state.position = Math.min(state.position, state.max);
  state.target = Math.min(state.target, state.max);
  if (state.override !== null) state.override = Math.min(state.override, state.max);
}

function onResize() {
  measure();
}

function frame(now: number) {
  if (!running) return;
  state.stepped = false;
  const dt = Math.min(0.05, Math.max(0.001, (now - state.lastFrameAt) / 1000));
  state.lastFrameAt = now;
  const reduced = isMotionReduced();
  const active = now - state.lastInputAt < ACTIVE_WINDOW_MS;
  const lambda = active ? ACTIVE_LAMBDA : CHASE_LAMBDA;

  if (!state.dragging) {
    if (state.override !== null) {
      if (Math.abs(state.position - state.override) < TRAVEL_EPS) {
        state.override = null;
        state.target = state.position;
      } else {
        state.target = state.override;
      }
    }
    if (reduced) {
      state.position = state.target;
    } else {
      const k = 1 - Math.exp(-lambda * dt);
      state.position += (state.target - state.position) * k;
      if (Math.abs(state.target - state.position) < 0.25) state.position = state.target;
    }
    if (state.override === null) {
      const idle = now - state.lastInputAt;
      if (idle > SNAP_DELAY_MS && Math.abs(state.target - state.position) < TRAVEL_EPS) {
        const boundary = Math.round(state.position / state.vh) * state.vh;
        if (Math.abs(boundary - state.target) > 0.5) state.target = boundary;
      }
    }
  }

  const rounded = Math.round(state.position / state.vh);
  if (rounded !== state.rounded) {
    state.rounded = rounded;
    onIndex?.(rounded);
  }

  const boundary = Math.round(state.position / state.vh) * state.vh;
  const settledNow =
    !state.dragging &&
    Math.abs(state.position - boundary) < LOCK_EPS &&
    Math.abs(state.position - state.target) < LOCK_EPS;
  if (settledNow && !state.settled) {
    const dir: 1 | -1 = state.rounded > state.settledIndex ? 1 : -1;
    state.settled = true;
    state.settledIndex = state.rounded;
    state.acc = 0;
    onSettle?.(state.rounded, dir);
  } else if (!settledNow && state.settled) {
    state.settled = false;
  }

  for (const h of renderHooks) h();

  rafId = requestAnimationFrame(frame);
}

/**
 * Route one vertical input gesture (px). The page is quantized: input
 * accumulates and, once a threshold is crossed while settled, the page
 * steps EXACTLY ONE section in that direction and glides to it. Input
 * arriving during the glide is ignored — one scroll gesture always
 * equals one section.
 */
export function routeVerticalInput(delta: number): void {
  if (state.dragging || typeof window === 'undefined') return;
  state.lastInputAt = performance.now();
  state.override = null;
  state.acc += delta;
  if (state.settled && !state.stepped && Math.abs(state.acc) >= STEP_THRESHOLD) {
    const dir = state.acc > 0 ? 1 : -1;
    state.acc = 0;
    state.stepped = true;
    state.target = Math.max(0, Math.min(state.max, state.settledIndex * state.vh + dir * state.vh));
  }
}

/** Programmatic smooth travel to a section (nav clicks, deep links). */
export function scrollToIndex(i: number): void {
  if (typeof window === 'undefined') return;
  const clamped = Math.max(0, Math.min(SECTION_COUNT - 1, i));
  state.override = clamped * state.vh;
  state.lastInputAt = performance.now();
  if (Math.abs(state.override - state.position) < TRAVEL_EPS) state.override = null;
}

/** Drag support: set the position directly to a 0..1 page ratio. */
export function setDragRatio(ratio: number): void {
  if (typeof window === 'undefined' || state.max <= 0) return;
  state.dragging = true;
  state.override = null;
  state.acc = 0;
  const px = Math.max(0, Math.min(state.max, ratio * state.max));
  state.position = px;
  state.target = px;
  state.lastInputAt = performance.now();
}

/** Release a drag: snap to the nearest section boundary. */
export function endDrag(): void {
  if (!state.dragging) return;
  state.dragging = false;
  state.acc = 0;
  state.lastInputAt = 0;
}

export function getScrollState() {
  return {
    position: state.position,
    target: state.target,
    vh: state.vh,
    max: state.max,
    count: state.count,
    settled: state.settled,
    settledIndex: state.settledIndex,
    rounded: state.rounded,
    dragging: state.dragging,
  };
}

export function registerRenderHook(fn: RenderHook): () => void {
  renderHooks.add(fn);
  return () => {
    renderHooks.delete(fn);
  };
}