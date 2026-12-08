// ─── R1 Presentation Studio 4.0: Reusable Playback Controller ────────────────
// Framework-neutral playback controller synchronizing:
//   - Unified PresentationTimeline (arbitrary seek, slides, fragments, rates)
//   - MotionRuntime (WAAPI + CSS fallback lifecycle & transitions)
//   - HyperFramesSceneAdapter (scene clock sync & boundaries)
//   - ClockDriver (browser rAF or deterministic FakePlaybackClock in tests)
//   - Page Visibility auto-pause / auto-resume
// Designed so continuous tick advances update DOM/WAAPI/Scenes imperatively
// without causing unnecessary 60fps React re-renders.

import {
  evaluateFragmentsAtTime,
  evaluateFragmentStep,
  getFragmentSeekTimeMs,
  nextFragmentStep,
  prevFragmentStep,
} from './fragment-system';
import { HyperFramesSceneAdapter } from './hyperframes-adapter';
import { MotionRuntime } from './motion-runtime';
import {
  globalTimeToSlidePosition,
  resolveSlideGlobalStartMs,
  type CompiledSlideTimeline,
  type PresentationTimeline,
} from './timeline-engine';

// ─── Clock Abstraction & Test Fake Clock ──────────────────────────────────────

export interface PlaybackClock {
  now(): number;
  requestFrame(cb: (nowMs: number) => void): number;
  cancelFrame(handle: number): void;
}

export function createBrowserPlaybackClock(): PlaybackClock {
  let nextFallbackId = 1;
  const fallbackTimers = new Map<number, ReturnType<typeof setTimeout>>();

  return {
    now(): number {
      return typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
    },
    requestFrame(cb: (nowMs: number) => void): number {
      if (typeof requestAnimationFrame === 'function') {
        return requestAnimationFrame(cb);
      }
      const id = nextFallbackId++;
      const timer = setTimeout(() => {
        fallbackTimers.delete(id);
        cb(Date.now());
      }, 16);
      fallbackTimers.set(id, timer);
      return id;
    },
    cancelFrame(handle: number): void {
      if (typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(handle);
        return;
      }
      const timer = fallbackTimers.get(handle);
      if (timer) {
        clearTimeout(timer);
        fallbackTimers.delete(handle);
      }
    },
  };
}

/** Deterministic monotonic clock for fake-time unit & integration tests. */
export class FakePlaybackClock implements PlaybackClock {
  private currentMs: number;
  private nextId = 1;
  private queue = new Map<number, (nowMs: number) => void>();

  constructor(initialMs = 1000) {
    this.currentMs = initialMs;
  }

  now(): number {
    return this.currentMs;
  }

  requestFrame(cb: (nowMs: number) => void): number {
    const id = this.nextId++;
    this.queue.set(id, cb);
    return id;
  }

  cancelFrame(handle: number): void {
    this.queue.delete(handle);
  }

  get pendingFrameCount(): number {
    return this.queue.size;
  }

  tick(deltaMs: number): void {
    this.currentMs += Math.max(0, deltaMs);
    const pending = Array.from(this.queue.entries());
    this.queue.clear();
    for (const [, cb] of pending) {
      cb(this.currentMs);
    }
  }

  advanceBy(totalDeltaMs: number, stepMs = 16): void {
    if (totalDeltaMs <= 0) return;
    const step = Math.max(1, stepMs);
    let remaining = totalDeltaMs;
    while (remaining > 0) {
      const slice = Math.min(step, remaining);
      remaining -= slice;
      this.tick(slice);
    }
  }
}

// ─── Snapshot & Options ───────────────────────────────────────────────────────

export type PlaybackStatus = 'idle' | 'playing' | 'paused' | 'stopped' | 'ended';

export interface PlaybackSnapshot {
  readonly status: PlaybackStatus;
  readonly slideIndex: number;
  readonly slideId: string | null;
  readonly slideCount: number;
  readonly fragmentStep: number;
  readonly totalFragments: number;
  readonly globalTimeMs: number;
  readonly slideTimeMs: number;
  readonly slideDurationMs: number;
  readonly totalDurationMs: number;
  readonly playbackRate: number;
  readonly reducedMotion: boolean;
  readonly pausedByVisibility: boolean;
}

export interface TargetBindingOptions {
  resolveElement: (targetId: string) => HTMLElement | null;
  incomingStageEl?: HTMLElement | null;
  outgoingStageEl?: HTMLElement | null;
  runEntranceTransition?: boolean;
}

export interface PlaybackControllerOptions {
  timeline: PresentationTimeline;
  motionRuntime?: MotionRuntime;
  sceneAdapter?: HyperFramesSceneAdapter;
  clock?: PlaybackClock;
  reducedMotion?: boolean;
  autoAdvanceSlides?: boolean;
  loop?: boolean;
  initialSlideIndex?: number;
}

export interface SubscribeOptions {
  /** When false (default), suppresses notifications during rAF ticks unless slide/fragment/status changes. */
  emitOnTick?: boolean;
}

interface SubscriberEntry {
  listener: (snapshot: PlaybackSnapshot) => void;
  emitOnTick: boolean;
}

// ─── PresentationPlaybackController ───────────────────────────────────────────

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function discreteChanged(a: PlaybackSnapshot, b: PlaybackSnapshot): boolean {
  return (
    a.status !== b.status ||
    a.slideIndex !== b.slideIndex ||
    a.slideId !== b.slideId ||
    a.fragmentStep !== b.fragmentStep ||
    a.totalFragments !== b.totalFragments ||
    a.playbackRate !== b.playbackRate ||
    a.reducedMotion !== b.reducedMotion ||
    a.pausedByVisibility !== b.pausedByVisibility
  );
}

export class PresentationPlaybackController {
  private readonly timeline: PresentationTimeline;
  readonly motionRuntime: MotionRuntime;
  readonly sceneAdapter: HyperFramesSceneAdapter;
  private readonly clock: PlaybackClock;
  private readonly autoAdvanceSlides: boolean;
  private readonly loop: boolean;

  private status: PlaybackStatus = 'idle';
  private slideIndex = 0;
  private fragmentStep = 0;
  private globalTimeMs = 0;
  private slideTimeMs = 0;
  private playbackRate = 1;
  private reducedMotion: boolean;
  private pausedByVisibility = false;

  private rafHandle: number | null = null;
  private lastTickNowMs: number | null = null;
  private disposed = false;

  private targetBinding: TargetBindingOptions | null = null;
  private subscribers = new Set<SubscriberEntry>();
  private currentSnapshot: PlaybackSnapshot;
  private lastEmittedSnapshot: PlaybackSnapshot;
  private detachVisibility: (() => void) | null = null;

  constructor(options: PlaybackControllerOptions) {
    this.timeline = options.timeline;
    this.reducedMotion = options.reducedMotion ?? false;
    this.motionRuntime =
      options.motionRuntime ??
      new MotionRuntime({
        reducedMotion: this.reducedMotion,
        reducedMotionStrategy: options.timeline.motion.reducedMotion,
      });
    this.sceneAdapter = options.sceneAdapter ?? new HyperFramesSceneAdapter();
    this.clock = options.clock ?? createBrowserPlaybackClock();
    this.autoAdvanceSlides = options.autoAdvanceSlides ?? true;
    this.loop = options.loop ?? false;

    const initialIdx =
      this.timeline.slides.length > 0
        ? clamp(Math.floor(options.initialSlideIndex ?? 0), 0, this.timeline.slides.length - 1)
        : 0;
    this.slideIndex = initialIdx;
    this.globalTimeMs = resolveSlideGlobalStartMs(this.timeline, initialIdx);
    this.slideTimeMs = 0;
    this.currentSnapshot = this.buildSnapshot();
    this.lastEmittedSnapshot = this.currentSnapshot;
  }

  private getCurrentSlideTimeline(): CompiledSlideTimeline | null {
    return this.timeline.slides[this.slideIndex] ?? null;
  }

  private buildSnapshot(): PlaybackSnapshot {
    const slide = this.getCurrentSlideTimeline();
    return {
      status: this.status,
      slideIndex: this.slideIndex,
      slideId: slide?.slideId ?? null,
      slideCount: this.timeline.slides.length,
      fragmentStep: this.fragmentStep,
      totalFragments: slide?.fragments.totalSteps ?? 0,
      globalTimeMs: Math.round(this.globalTimeMs * 1000) / 1000,
      slideTimeMs: Math.round(this.slideTimeMs * 1000) / 1000,
      slideDurationMs: slide?.durationMs ?? 0,
      totalDurationMs: this.timeline.totalDurationMs,
      playbackRate: this.playbackRate,
      reducedMotion: this.reducedMotion,
      pausedByVisibility: this.pausedByVisibility,
    };
  }

  getSnapshot(): PlaybackSnapshot {
    return this.currentSnapshot;
  }

  subscribe(
    listener: (snapshot: PlaybackSnapshot) => void,
    options: SubscribeOptions = {},
  ): () => void {
    const entry: SubscriberEntry = {
      listener,
      emitOnTick: options.emitOnTick ?? false,
    };
    this.subscribers.add(entry);
    return () => {
      this.subscribers.delete(entry);
    };
  }

  private notify(isTick: boolean): void {
    const snap = this.buildSnapshot();
    this.currentSnapshot = snap;
    const discreteDiff = discreteChanged(this.lastEmittedSnapshot, snap);
    if (!discreteDiff && isTick) {
      // Only notify explicit tick observers
      for (const sub of this.subscribers) {
        if (sub.emitOnTick) sub.listener(snap);
      }
      return;
    }
    this.lastEmittedSnapshot = snap;
    for (const sub of this.subscribers) {
      if (!isTick || sub.emitOnTick || discreteDiff) {
        sub.listener(snap);
      }
    }
  }

  private currentVisibleTargetSet(): ReadonlySet<string> | null {
    const slide = this.getCurrentSlideTimeline();
    if (!slide || slide.fragments.totalSteps === 0) return null;
    return evaluateFragmentStep(slide.fragments, this.fragmentStep).visibleElementIds;
  }

  private mountCurrentSlideTargets(runTransition: boolean): void {
    const slide = this.getCurrentSlideTimeline();
    if (!slide) {
      this.motionRuntime.unmount();
      return;
    }
    if (this.targetBinding) {
      this.motionRuntime.mountSlide(slide, this.targetBinding.resolveElement, {
        initialTimeMs: this.slideTimeMs,
        autoPlay: this.status === 'playing',
        reducedMotion: this.reducedMotion,
        visibleTargets: this.currentVisibleTargetSet(),
      });
      if (runTransition && this.targetBinding.runEntranceTransition !== false) {
        this.motionRuntime.runTransition(
          slide.transition,
          this.targetBinding.incomingStageEl ?? null,
          this.targetBinding.outgoingStageEl ?? null,
          { reducedMotion: this.reducedMotion, playbackRate: this.playbackRate },
        );
      }
    }
    if (slide.scene) {
      this.sceneAdapter.syncSlideFrame(
        slide.scene.sceneId,
        this.slideTimeMs,
        this.status === 'playing',
        this.reducedMotion,
      );
    }
  }

  private syncRuntimeToCurrentTime(): void {
    const slide = this.getCurrentSlideTimeline();
    if (!slide) return;
    this.motionRuntime.setVisibleTargets(this.currentVisibleTargetSet());
    this.motionRuntime.seek(this.slideTimeMs);
    if (slide.scene) {
      this.sceneAdapter.syncSlideFrame(
        slide.scene.sceneId,
        this.slideTimeMs,
        this.status === 'playing',
        this.reducedMotion,
      );
    }
  }

  bindSlideTargets(binding: TargetBindingOptions): void {
    if (this.disposed) return;
    this.targetBinding = binding;
    this.mountCurrentSlideTargets(false);
  }

  unbindSlideTargets(): void {
    this.targetBinding = null;
    this.motionRuntime.unmount();
  }

  // ─── Playback Controls ──────────────────────────────────────────────────────

  play(): void {
    if (this.disposed || this.timeline.slides.length === 0) return;
    if (this.status === 'ended') {
      this.goToSlide(0, 0);
    }
    this.pausedByVisibility = false;
    this.status = 'playing';
    this.motionRuntime.play();
    const slide = this.getCurrentSlideTimeline();
    if (slide?.scene) {
      this.sceneAdapter.setScenePlaying(slide.scene.sceneId, true, this.reducedMotion);
    }
    this.startLoop();
    this.notify(false);
  }

  pause(): void {
    if (this.disposed) return;
    this.pausedByVisibility = false;
    if (this.status === 'playing') {
      this.status = 'paused';
    }
    this.stopLoop();
    this.motionRuntime.pause();
    const slide = this.getCurrentSlideTimeline();
    if (slide?.scene) {
      this.sceneAdapter.setScenePlaying(slide.scene.sceneId, false, this.reducedMotion);
    }
    this.notify(false);
  }

  resume(): void {
    if (this.disposed) return;
    if (this.status === 'paused' || this.status === 'stopped' || this.status === 'idle') {
      this.play();
    }
  }

  stop(): void {
    if (this.disposed) return;
    this.pausedByVisibility = false;
    this.stopLoop();
    this.status = 'stopped';
    this.slideIndex = 0;
    this.fragmentStep = 0;
    this.slideTimeMs = 0;
    this.globalTimeMs = resolveSlideGlobalStartMs(this.timeline, 0);
    this.motionRuntime.stop();
    this.mountCurrentSlideTargets(false);
    this.notify(false);
  }

  setPlaybackRate(rate: number): void {
    if (this.disposed) return;
    this.motionRuntime.setPlaybackRate(rate);
    this.playbackRate = this.motionRuntime.getStats().playbackRate;
    this.notify(false);
  }

  reverse(): number {
    if (this.disposed) return this.playbackRate;
    this.playbackRate = this.motionRuntime.reverse();
    this.notify(false);
    return this.playbackRate;
  }

  setReducedMotion(reduced: boolean): void {
    if (this.disposed) return;
    this.reducedMotion = reduced;
    this.motionRuntime.setReducedMotion(reduced);
    const slide = this.getCurrentSlideTimeline();
    if (slide?.scene) {
      this.sceneAdapter.syncSlideFrame(
        slide.scene.sceneId,
        this.slideTimeMs,
        this.status === 'playing',
        this.reducedMotion,
      );
    }
    this.notify(false);
  }

  // ─── Slide & Fragment Navigation ────────────────────────────────────────────

  goToSlide(targetIndex: number, targetFragmentStep = 0): void {
    if (this.disposed || this.timeline.slides.length === 0) return;
    const clampedIdx = clamp(Math.floor(targetIndex), 0, this.timeline.slides.length - 1);
    const nextSlide = this.timeline.slides[clampedIdx];
    const changedSlide = clampedIdx !== this.slideIndex;

    this.slideIndex = clampedIdx;
    this.fragmentStep =
      nextSlide.fragments.totalSteps > 0
        ? clamp(Math.floor(targetFragmentStep), 0, nextSlide.fragments.totalSteps)
        : 0;
    this.slideTimeMs = getFragmentSeekTimeMs(nextSlide.fragments, this.fragmentStep, {
      settled: this.fragmentStep > 0 && this.status !== 'playing',
    });
    this.globalTimeMs = nextSlide.globalStartMs + this.slideTimeMs;

    if (changedSlide) {
      this.mountCurrentSlideTargets(true);
    } else {
      this.syncRuntimeToCurrentTime();
    }
    this.notify(false);
  }

  nextSlide(): boolean {
    if (this.disposed || this.timeline.slides.length === 0) return false;
    if (this.slideIndex < this.timeline.slides.length - 1) {
      this.goToSlide(this.slideIndex + 1, 0);
      return true;
    }
    if (this.loop) {
      this.goToSlide(0, 0);
      return true;
    }
    return false;
  }

  prevSlide(): boolean {
    if (this.disposed || this.timeline.slides.length === 0) return false;
    if (this.slideIndex > 0) {
      this.goToSlide(this.slideIndex - 1, 0);
      return true;
    }
    return false;
  }

  goToFragment(step: number, options: { settle?: boolean } = {}): void {
    const slide = this.getCurrentSlideTimeline();
    if (!slide) return;
    const clamped =
      slide.fragments.totalSteps > 0
        ? clamp(Math.floor(step), 0, slide.fragments.totalSteps)
        : 0;
    this.fragmentStep = clamped;
    const settle = options.settle ?? this.status !== 'playing';
    this.slideTimeMs = getFragmentSeekTimeMs(slide.fragments, clamped, { settled: settle });
    this.globalTimeMs = slide.globalStartMs + this.slideTimeMs;
    this.syncRuntimeToCurrentTime();
    this.notify(false);
  }

  nextFragment(): boolean {
    const slide = this.getCurrentSlideTimeline();
    if (!slide) return false;
    const res = nextFragmentStep(slide.fragments, this.fragmentStep);
    if (!res.overflowedSlide) {
      this.goToFragment(res.step);
      return true;
    }
    return this.nextSlide();
  }

  prevFragment(): boolean {
    const slide = this.getCurrentSlideTimeline();
    if (!slide) return false;
    const res = prevFragmentStep(slide.fragments, this.fragmentStep);
    if (!res.underflowedSlide) {
      this.goToFragment(res.step);
      return true;
    }
    if (this.slideIndex > 0) {
      const prevSlideTl = this.timeline.slides[this.slideIndex - 1];
      this.goToSlide(this.slideIndex - 1, prevSlideTl.fragments.totalSteps);
      return true;
    }
    return false;
  }

  seek(globalTimeMs: number): void {
    if (this.disposed || this.timeline.slides.length === 0) return;
    const pos = globalTimeToSlidePosition(this.timeline, globalTimeMs);
    const changedSlide = pos.slideIndex !== this.slideIndex;
    this.slideIndex = pos.slideIndex;
    this.slideTimeMs = pos.slideTimeMs;
    this.globalTimeMs = pos.clampedGlobalTimeMs;

    const slide = this.getCurrentSlideTimeline()!;
    this.fragmentStep = evaluateFragmentsAtTime(slide.fragments, this.slideTimeMs).activeStep;

    if (changedSlide) {
      this.mountCurrentSlideTargets(false);
    } else {
      this.syncRuntimeToCurrentTime();
    }
    this.notify(false);
  }

  seekSlide(localTimeMs: number): void {
    const slide = this.getCurrentSlideTimeline();
    if (!slide) return;
    const clampedLocal = clamp(Number.isFinite(localTimeMs) ? localTimeMs : 0, 0, slide.durationMs);
    this.seek(slide.globalStartMs + clampedLocal);
  }

  // ─── RAF Loop ───────────────────────────────────────────────────────────────

  private startLoop(): void {
    if (this.rafHandle !== null) return;
    this.lastTickNowMs = this.clock.now();
    const step = (nowMs: number) => {
      this.rafHandle = null;
      if (this.disposed || this.status !== 'playing') return;

      const prevNow = this.lastTickNowMs ?? nowMs;
      this.lastTickNowMs = nowMs;
      const dtMs = Math.max(0, nowMs - prevNow) * this.playbackRate;

      this.advanceByDelta(dtMs);

      if (this.status === 'playing' && !this.disposed) {
        this.rafHandle = this.clock.requestFrame(step);
      }
    };
    this.rafHandle = this.clock.requestFrame(step);
  }

  private stopLoop(): void {
    if (this.rafHandle !== null) {
      this.clock.cancelFrame(this.rafHandle);
      this.rafHandle = null;
    }
    this.lastTickNowMs = null;
  }

  private advanceByDelta(deltaMs: number): void {
    const slide = this.getCurrentSlideTimeline();
    if (!slide) {
      this.status = 'ended';
      this.stopLoop();
      this.notify(false);
      return;
    }

    if (this.autoAdvanceSlides) {
      const nextGlobal = this.globalTimeMs + deltaMs;
      if (deltaMs >= 0 && nextGlobal >= this.timeline.totalDurationMs) {
        if (this.loop) {
          this.goToSlide(0, 0);
        } else {
          this.seek(this.timeline.totalDurationMs);
          this.status = 'ended';
          this.stopLoop();
          this.motionRuntime.pause();
          this.notify(false);
        }
        return;
      }
      if (deltaMs < 0 && nextGlobal <= 0) {
        this.seek(0);
        this.pause();
        return;
      }

      const pos = globalTimeToSlidePosition(this.timeline, nextGlobal);
      const changedSlide = pos.slideIndex !== this.slideIndex;
      this.slideIndex = pos.slideIndex;
      this.slideTimeMs = pos.slideTimeMs;
      this.globalTimeMs = pos.clampedGlobalTimeMs;
      const curSlide = this.getCurrentSlideTimeline()!;
      this.fragmentStep = evaluateFragmentsAtTime(curSlide.fragments, this.slideTimeMs).activeStep;

      if (changedSlide) {
        this.mountCurrentSlideTargets(true);
      } else {
        this.syncRuntimeToCurrentTime();
      }
      this.notify(true);
      return;
    }

    // Slide-scoped playback without auto-advancing across slides
    const nextLocal = this.slideTimeMs + deltaMs;
    if (deltaMs >= 0 && nextLocal >= slide.durationMs) {
      this.slideTimeMs = slide.durationMs;
      this.globalTimeMs = slide.globalEndMs;
      this.fragmentStep = slide.fragments.totalSteps;
      this.syncRuntimeToCurrentTime();
      this.pause();
      return;
    }
    if (deltaMs < 0 && nextLocal <= 0) {
      this.slideTimeMs = 0;
      this.globalTimeMs = slide.globalStartMs;
      this.fragmentStep = 0;
      this.syncRuntimeToCurrentTime();
      this.pause();
      return;
    }
    this.slideTimeMs = nextLocal;
    this.globalTimeMs = slide.globalStartMs + nextLocal;
    this.fragmentStep = evaluateFragmentsAtTime(slide.fragments, nextLocal).activeStep;
    this.syncRuntimeToCurrentTime();
    this.notify(true);
  }

  // ─── Visibility-Aware Auto Pause / Resume & Cleanup ─────────────────────────

  attachVisibilityHandler(doc?: Document): () => void {
    this.detachVisibility?.();
    const targetDoc = doc ?? (typeof document !== 'undefined' ? document : undefined);
    if (!targetDoc) {
      return () => undefined;
    }

    const onVisibilityChange = () => {
      if (this.disposed) return;
      if (targetDoc.hidden) {
        if (this.status === 'playing') {
          this.pausedByVisibility = true;
          this.status = 'paused';
          this.stopLoop();
          this.motionRuntime.pause();
          const slide = this.getCurrentSlideTimeline();
          if (slide?.scene) {
            this.sceneAdapter.setScenePlaying(slide.scene.sceneId, false, this.reducedMotion);
          }
          this.notify(false);
        }
      } else if (this.pausedByVisibility) {
        this.play();
      }
    };

    targetDoc.addEventListener('visibilitychange', onVisibilityChange);
    const cleanup = () => {
      targetDoc.removeEventListener('visibilitychange', onVisibilityChange);
      if (this.detachVisibility === cleanup) {
        this.detachVisibility = null;
      }
    };
    this.detachVisibility = cleanup;
    return cleanup;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();
    this.detachVisibility?.();
    this.motionRuntime.unmount();
    this.sceneAdapter.disposeAll();
    this.subscribers.clear();
    this.targetBinding = null;
    this.status = 'idle';
    this.currentSnapshot = this.buildSnapshot();
  }
}
