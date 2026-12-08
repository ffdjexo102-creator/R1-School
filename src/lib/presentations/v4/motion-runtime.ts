// ─── R1 Presentation Studio 4.0: Deterministic WAAPI + CSS Motion Runtime ────
// Executes presentation slide tracks & transitions cleanly on top of the
// unified Timeline Engine. Uses native WAAPI when available (injectable
// WaapiDriver for deterministic testing) and degrades gracefully to pure CSS
// inline evaluation when WAAPI is absent (e.g., jsdom or fallback WebViews).

import {
  evaluateTrackAt,
  type CompiledAnimationTrack,
  type CompiledSlideTimeline,
} from './timeline-engine';
import type { CompiledTransitionPlan } from './transition-registry';

// ─── WAAPI Abstraction Contracts ──────────────────────────────────────────────

export interface WaapiAnimationLike {
  currentTime: number | CSSNumericValue | null;
  playbackRate: number;
  readonly playState: AnimationPlayState;
  play(): void;
  pause(): void;
  cancel(): void;
  reverse?: () => void;
  finish?: () => void;
}

export interface WaapiDriver {
  isSupported(el: HTMLElement): boolean;
  animate(
    el: HTMLElement,
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions,
  ): WaapiAnimationLike;
}

export const browserWaapiDriver: WaapiDriver = {
  isSupported(el: HTMLElement): boolean {
    return typeof el !== 'undefined' && el !== null && typeof el.animate === 'function';
  },
  animate(el: HTMLElement, keyframes: Keyframe[], options: KeyframeAnimationOptions): WaapiAnimationLike {
    return el.animate(keyframes, options);
  },
};

// ─── Types & Style Snapshot Tracking ──────────────────────────────────────────

export type MotionPlayState = 'idle' | 'playing' | 'paused' | 'stopped';

export interface MotionRuntimeOptions {
  driver?: WaapiDriver;
  preferCssFallback?: boolean;
  reducedMotion?: boolean;
  reducedMotionStrategy?: 'instant' | 'fade-only' | 'static';
}

export interface MotionRuntimeStats {
  readonly mode: 'waapi' | 'css-fallback' | 'mixed' | 'idle';
  readonly activeTrackCount: number;
  readonly activeTransitionCount: number;
  readonly cancelledTotal: number;
  readonly playbackRate: number;
  readonly state: MotionPlayState;
  readonly currentTimeMs: number;
  readonly reducedMotion: boolean;
}

const MANAGED_STYLE_KEYS = ['opacity', 'transform', 'clipPath', 'filter', 'visibility'] as const;
type ManagedStyleKey = (typeof MANAGED_STYLE_KEYS)[number];
type SavedStyleSnapshot = Partial<Record<ManagedStyleKey, string>>;

interface ManagedTrackEntry {
  readonly track: CompiledAnimationTrack;
  readonly element: HTMLElement;
  readonly mode: 'waapi' | 'css-fallback';
  waapiHandle?: WaapiAnimationLike;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function snapshotElementStyles(
  el: HTMLElement,
  snapshots: Map<HTMLElement, SavedStyleSnapshot>,
): void {
  if (snapshots.has(el)) return;
  const saved: SavedStyleSnapshot = {};
  for (const key of MANAGED_STYLE_KEYS) {
    saved[key] = el.style[key];
  }
  snapshots.set(el, saved);
}

function restoreElementStyles(
  el: HTMLElement,
  saved: SavedStyleSnapshot | undefined,
): void {
  if (!saved) return;
  for (const key of MANAGED_STYLE_KEYS) {
    el.style[key] = saved[key] ?? '';
  }
}

function applyInlineStyleMap(
  el: HTMLElement,
  styles: Readonly<Record<string, string | number>>,
  saved: SavedStyleSnapshot | undefined,
): void {
  if ('opacity' in styles) {
    el.style.opacity = String(styles.opacity);
  } else if (saved) {
    el.style.opacity = saved.opacity ?? '';
  }

  if ('transform' in styles) {
    el.style.transform = String(styles.transform);
  } else if (saved) {
    el.style.transform = saved.transform ?? '';
  }

  const clipVal = styles.clipPath ?? styles['clip-path'];
  if (clipVal !== undefined) {
    el.style.clipPath = String(clipVal);
  } else if (saved) {
    el.style.clipPath = saved.clipPath ?? '';
  }

  if ('filter' in styles) {
    el.style.filter = String(styles.filter);
  } else if (saved) {
    el.style.filter = saved.filter ?? '';
  }

  if ('visibility' in styles) {
    el.style.visibility = String(styles.visibility);
  } else if (saved) {
    el.style.visibility = saved.visibility ?? '';
  }
}

function trackStopsToWaapiKeyframes(
  track: CompiledAnimationTrack,
  reducedFadeOnly: boolean,
): Keyframe[] {
  const frames: Keyframe[] = [];
  for (const stop of track.stops) {
    const kf: Keyframe = { offset: stop.offset };
    if (stop.easing) kf.easing = stop.easing;
    for (const p of stop.properties) {
      if (
        reducedFadeOnly &&
        (p.prop === 'transform' || p.prop === 'clipPath' || p.prop === 'clip-path' || p.prop === 'filter')
      ) {
        continue;
      }
      const key = p.prop === 'clip-path' ? 'clipPath' : p.prop;
      kf[key] = p.value;
    }
    if (reducedFadeOnly && kf.opacity === undefined) {
      kf.opacity = stop.offset >= 1 ? 1 : 0;
    }
    frames.push(kf);
  }
  if (frames.length === 1) {
    frames.push({ ...frames[0], offset: 1 });
  }
  return frames;
}

function safeCancelHandle(handle: WaapiAnimationLike | undefined): boolean {
  if (!handle) return false;
  try {
    handle.cancel();
    return true;
  } catch {
    return false;
  }
}

// ─── MotionRuntime Implementation ─────────────────────────────────────────────

export class MotionRuntime {
  private readonly driver: WaapiDriver;
  private readonly preferCssFallback: boolean;
  private reducedMotion: boolean;
  private reducedMotionStrategy: 'instant' | 'fade-only' | 'static';

  private mountedSlide: CompiledSlideTimeline | null = null;
  private readonly entries = new Map<string, ManagedTrackEntry>();
  private readonly savedStyles = new Map<HTMLElement, SavedStyleSnapshot>();
  private readonly elementHandles = new Map<string, HTMLElement>();
  private visibleTargets: ReadonlySet<string> | null = null;
  private transitionHandles: WaapiAnimationLike[] = [];

  private state: MotionPlayState = 'idle';
  private playbackRate = 1;
  private currentTimeMs = 0;
  private cancelledTotal = 0;

  constructor(options: MotionRuntimeOptions = {}) {
    this.driver = options.driver ?? browserWaapiDriver;
    this.preferCssFallback = options.preferCssFallback ?? false;
    this.reducedMotion = options.reducedMotion ?? false;
    this.reducedMotionStrategy = options.reducedMotionStrategy ?? 'fade-only';
  }

  mountSlide(
    slideTimeline: CompiledSlideTimeline,
    resolveTarget: (targetId: string) => HTMLElement | null,
    options: {
      initialTimeMs?: number;
      autoPlay?: boolean;
      reducedMotion?: boolean;
      visibleTargets?: ReadonlySet<string> | null;
    } = {},
  ): void {
    this.unmount();

    this.mountedSlide = slideTimeline;
    this.reducedMotionStrategy = slideTimeline.reducedMotionStrategy;
    if (options.reducedMotion !== undefined) {
      this.reducedMotion = options.reducedMotion;
    }
    this.visibleTargets = options.visibleTargets ?? null;

    const strategy = this.reducedMotionStrategy;
    const reducedInstant = this.reducedMotion && (strategy === 'static' || strategy === 'instant');
    const reducedFadeOnly = this.reducedMotion && strategy === 'fade-only';

    for (const track of slideTimeline.tracks) {
      const el = resolveTarget(track.targetId);
      if (!el) continue;

      this.elementHandles.set(track.targetId, el);
      snapshotElementStyles(el, this.savedStyles);

      // Cancel any prior track with same id just in case
      if (this.entries.has(track.id)) {
        const prev = this.entries.get(track.id)!;
        if (safeCancelHandle(prev.waapiHandle)) this.cancelledTotal += 1;
        this.entries.delete(track.id);
      }

      const canUseWaapi =
        !this.preferCssFallback &&
        !reducedInstant &&
        track.runtime === 'waapi' &&
        track.durationMs > 0 &&
        this.driver.isSupported(el);

      if (canUseWaapi) {
        const keyframes = trackStopsToWaapiKeyframes(track, reducedFadeOnly);
        const effDur = reducedFadeOnly ? Math.min(track.durationMs, 160) : track.durationMs;
        const handle = this.driver.animate(el, keyframes, {
          duration: effDur,
          delay: 0,
          iterations: track.iterations,
          fill: track.fillMode,
          easing: reducedFadeOnly ? 'ease-out' : track.easing,
        });
        handle.pause();
        handle.playbackRate = this.playbackRate;
        this.entries.set(track.id, {
          track,
          element: el,
          mode: 'waapi',
          waapiHandle: handle,
        });
      } else {
        this.entries.set(track.id, {
          track,
          element: el,
          mode: 'css-fallback',
        });
      }
    }

    // Ensure fragment-gated targets without explicit tracks are also tracked cleanly
    for (const gatedId of slideTimeline.fragments.gatedElementIds) {
      if (!this.elementHandles.has(gatedId)) {
        const el = resolveTarget(gatedId);
        if (el) {
          this.elementHandles.set(gatedId, el);
          snapshotElementStyles(el, this.savedStyles);
        }
      }
    }

    const startMs = Math.max(0, options.initialTimeMs ?? 0);
    this.state = options.autoPlay ? 'playing' : 'paused';
    this.seek(startMs);
    if (options.autoPlay) {
      this.play();
    }
  }

  setVisibleTargets(visibleTargets: ReadonlySet<string> | null): void {
    this.visibleTargets = visibleTargets;
    this.applyCurrentFrameToTargets();
  }

  play(): void {
    if (!this.mountedSlide) return;
    this.state = 'playing';
    for (const entry of this.entries.values()) {
      if (entry.mode !== 'waapi' || !entry.waapiHandle) continue;
      if (this.visibleTargets && !this.visibleTargets.has(entry.track.targetId)) {
        entry.waapiHandle.pause();
        continue;
      }
      if (this.currentTimeMs >= entry.track.effectiveStartMs && this.currentTimeMs < entry.track.endMs) {
        entry.waapiHandle.playbackRate = this.playbackRate;
        entry.waapiHandle.play();
      } else {
        entry.waapiHandle.pause();
      }
    }
  }

  pause(): void {
    if (!this.mountedSlide) return;
    this.state = 'paused';
    for (const entry of this.entries.values()) {
      if (entry.mode === 'waapi' && entry.waapiHandle) {
        entry.waapiHandle.pause();
      }
    }
  }

  resume(): void {
    if (this.state === 'paused' || this.state === 'stopped' || this.state === 'idle') {
      this.play();
    }
  }

  stop(): void {
    if (!this.mountedSlide) return;
    this.state = 'stopped';
    this.seek(0);
    for (const entry of this.entries.values()) {
      if (entry.mode === 'waapi' && entry.waapiHandle) {
        entry.waapiHandle.pause();
      }
    }
  }

  setPlaybackRate(rate: number): void {
    if (!Number.isFinite(rate) || rate === 0) {
      throw new Error('Playback rate must be a finite non-zero number.');
    }
    const sign = rate < 0 ? -1 : 1;
    const magnitude = clamp(Math.abs(rate), 0.1, 4);
    this.playbackRate = sign * magnitude;

    for (const entry of this.entries.values()) {
      if (entry.mode === 'waapi' && entry.waapiHandle) {
        entry.waapiHandle.playbackRate = this.playbackRate;
      }
    }
  }

  reverse(): number {
    const nextRate = -this.playbackRate;
    this.playbackRate = nextRate;

    for (const entry of this.entries.values()) {
      if (entry.mode === 'waapi' && entry.waapiHandle) {
        const current =
          typeof entry.waapiHandle.currentTime === 'number' &&
          Number.isFinite(entry.waapiHandle.currentTime)
            ? entry.waapiHandle.currentTime
            : Math.max(0, this.currentTimeMs - entry.track.effectiveStartMs);
        entry.waapiHandle.currentTime = current;
        if (typeof entry.waapiHandle.reverse === 'function') {
          try {
            entry.waapiHandle.reverse();
            if (this.state !== 'playing') entry.waapiHandle.pause();
            continue;
          } catch {
            // Fall back to updating playbackRate directly
          }
        }
        entry.waapiHandle.playbackRate = nextRate;
      }
    }
    return this.playbackRate;
  }

  seek(slideTimeMs: number): void {
    const maxDur = this.mountedSlide?.durationMs ?? Math.max(0, slideTimeMs);
    this.currentTimeMs = Number.isFinite(slideTimeMs) ? clamp(slideTimeMs, 0, maxDur) : 0;
    this.applyCurrentFrameToTargets();
  }

  private applyCurrentFrameToTargets(): void {
    if (!this.mountedSlide) return;
    const t = this.currentTimeMs;
    const strategy = this.reducedMotionStrategy;

    // Collect merged CSS styles per targetId across CSS-fallback & gated elements
    const aggregatedCss = new Map<HTMLElement, Record<string, string | number>>();

    for (const entry of this.entries.values()) {
      const { track, element, mode, waapiHandle } = entry;
      const hiddenByFragment =
        this.visibleTargets !== null && !this.visibleTargets.has(track.targetId);

      if (hiddenByFragment) {
        if (mode === 'waapi' && waapiHandle) {
          waapiHandle.pause();
          waapiHandle.currentTime = 0;
        }
        element.style.opacity = '0';
        element.style.visibility = 'hidden';
        continue;
      }

      if (mode === 'waapi' && waapiHandle) {
        const effDur =
          this.reducedMotion && strategy === 'fade-only'
            ? Math.min(track.durationMs, 160)
            : track.durationMs;
        const totalDur = effDur * track.iterations;
        const localTrackTime = clamp(t - track.effectiveStartMs, 0, totalDur);
        waapiHandle.currentTime = localTrackTime;

        if (t < track.effectiveStartMs && track.phase === 'entrance') {
          element.style.opacity = '0';
          element.style.visibility = 'hidden';
        } else {
          const saved = this.savedStyles.get(element);
          element.style.visibility =
            saved?.visibility && saved.visibility !== 'hidden' ? saved.visibility : '';
          element.style.opacity =
            saved?.opacity && saved?.visibility !== 'hidden' ? saved.opacity : '';
        }

        if (this.state === 'playing' && t >= track.effectiveStartMs && t < track.effectiveStartMs + totalDur) {
          waapiHandle.play();
        } else {
          waapiHandle.pause();
        }
        continue;
      }

      // Deterministic CSS fallback path
      const evalState = evaluateTrackAt(track, t, {
        reducedMotion: this.reducedMotion,
        strategy,
      });
      const existing = aggregatedCss.get(element) ?? {};
      Object.assign(existing, evalState.styles);
      if (t >= track.effectiveStartMs && !('visibility' in existing)) {
        existing.visibility = 'visible';
      } else if (t < track.effectiveStartMs && track.phase === 'entrance') {
        existing.opacity = 0;
        existing.visibility = 'hidden';
      }
      aggregatedCss.set(element, existing);
    }

    for (const [el, styles] of aggregatedCss.entries()) {
      applyInlineStyleMap(el, styles, this.savedStyles.get(el));
    }

    // Handle elements registered via elementHandles without tracks when fragment visibility changes
    if (this.visibleTargets) {
      const trackedIds = new Set(Array.from(this.entries.values(), (e) => e.track.targetId));
      for (const [id, el] of this.elementHandles.entries()) {
        if (!this.visibleTargets.has(id)) {
          el.style.opacity = '0';
          el.style.visibility = 'hidden';
        } else if (!trackedIds.has(id)) {
          const saved = this.savedStyles.get(el);
          el.style.opacity =
            saved?.opacity && saved?.visibility !== 'hidden' ? saved.opacity : '';
          el.style.visibility =
            saved?.visibility && saved.visibility !== 'hidden' ? saved.visibility : 'visible';
        }
      }
    }
  }

  runTransition(
    plan: CompiledTransitionPlan,
    incomingEl: HTMLElement | null,
    outgoingEl?: HTMLElement | null,
    options: { reducedMotion?: boolean; playbackRate?: number } = {},
  ): void {
    this.cancelTransitions();
    const rate = Math.abs(options.playbackRate ?? this.playbackRate);
    const reduced = options.reducedMotion ?? this.reducedMotion;

    if (plan.durationMs <= 0 || plan.id === 'none' || (reduced && this.reducedMotionStrategy === 'static')) {
      if (incomingEl) {
        snapshotElementStyles(incomingEl, this.savedStyles);
        applyInlineStyleMap(incomingEl, { opacity: 1 }, this.savedStyles.get(incomingEl));
      }
      return;
    }

    const dur = Math.max(1, Math.round(plan.durationMs / clamp(rate, 0.25, 4)));
    const animOptions: KeyframeAnimationOptions = {
      ...plan.options,
      duration: dur,
    };

    if (incomingEl) {
      snapshotElementStyles(incomingEl, this.savedStyles);
      if (!this.preferCssFallback && this.driver.isSupported(incomingEl)) {
        const handle = this.driver.animate(incomingEl, plan.incomingKeyframes, animOptions);
        this.transitionHandles.push(handle);
      } else {
        const settled = plan.evaluateAt(1).incoming;
        applyInlineStyleMap(
          incomingEl,
          settled as unknown as Record<string, string | number>,
          this.savedStyles.get(incomingEl),
        );
      }
    }

    if (outgoingEl) {
      snapshotElementStyles(outgoingEl, this.savedStyles);
      if (!this.preferCssFallback && this.driver.isSupported(outgoingEl)) {
        const handle = this.driver.animate(outgoingEl, plan.outgoingKeyframes, animOptions);
        this.transitionHandles.push(handle);
      } else {
        const settled = plan.evaluateAt(1).outgoing;
        applyInlineStyleMap(
          outgoingEl,
          settled as unknown as Record<string, string | number>,
          this.savedStyles.get(outgoingEl),
        );
      }
    }
  }

  cancelTransitions(): void {
    for (const h of this.transitionHandles) {
      if (safeCancelHandle(h)) this.cancelledTotal += 1;
    }
    this.transitionHandles = [];
  }

  cancelTarget(targetId: string): number {
    let cancelled = 0;
    for (const [trackId, entry] of Array.from(this.entries.entries())) {
      if (entry.track.targetId === targetId) {
        if (safeCancelHandle(entry.waapiHandle)) {
          cancelled += 1;
          this.cancelledTotal += 1;
        }
        restoreElementStyles(entry.element, this.savedStyles.get(entry.element));
        this.entries.delete(trackId);
      }
    }
    this.elementHandles.delete(targetId);
    return cancelled;
  }

  cancelAll(): void {
    for (const entry of this.entries.values()) {
      if (safeCancelHandle(entry.waapiHandle)) {
        this.cancelledTotal += 1;
      }
    }
    this.cancelTransitions();
    for (const [el, snapshot] of this.savedStyles.entries()) {
      restoreElementStyles(el, snapshot);
    }
    this.entries.clear();
    this.savedStyles.clear();
    this.elementHandles.clear();
  }

  unmount(): void {
    this.cancelAll();
    this.mountedSlide = null;
    this.visibleTargets = null;
    this.currentTimeMs = 0;
    this.state = 'idle';
  }

  setReducedMotion(
    enabled: boolean,
    strategy?: 'instant' | 'fade-only' | 'static',
  ): void {
    this.reducedMotion = enabled;
    if (strategy) this.reducedMotionStrategy = strategy;
    if (!this.mountedSlide) return;

    // Remount current slide to switch cleanly between WAAPI and reduced fallback handles
    const slide = this.mountedSlide;
    const savedTime = this.currentTimeMs;
    const wasPlaying = this.state === 'playing';
    const savedVisible = this.visibleTargets;
    const elementsCopy = new Map(this.elementHandles);

    this.mountSlide(slide, (id) => elementsCopy.get(id) ?? null, {
      initialTimeMs: savedTime,
      autoPlay: wasPlaying,
      reducedMotion: enabled,
      visibleTargets: savedVisible,
    });
  }

  getStats(): MotionRuntimeStats {
    let waapiCount = 0;
    let cssCount = 0;
    for (const e of this.entries.values()) {
      if (e.mode === 'waapi') waapiCount += 1;
      else cssCount += 1;
    }
    const mode =
      waapiCount > 0 && cssCount > 0
        ? 'mixed'
        : waapiCount > 0
          ? 'waapi'
          : cssCount > 0
            ? 'css-fallback'
            : 'idle';

    return {
      mode,
      activeTrackCount: this.entries.size,
      activeTransitionCount: this.transitionHandles.length,
      cancelledTotal: this.cancelledTotal,
      playbackRate: this.playbackRate,
      state: this.state,
      currentTimeMs: this.currentTimeMs,
      reducedMotion: this.reducedMotion,
    };
  }
}
