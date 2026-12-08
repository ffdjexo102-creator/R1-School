// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import { createGoldenV4HdBundle } from '../__fixtures__/golden-v4';
import {
  compilePresentationTimeline,
  compileThemeV4,
  defaultTransitionRegistry,
  MotionRuntime,
  PROFESSIONAL_TRANSITION_IDS,
  resolveProfessionalTransitionId,
  themeV3ToSpecV4,
  type WaapiAnimationLike,
  type WaapiDriver,
} from '../index';

interface RecordedFakeAnimation extends WaapiAnimationLike {
  readonly element: HTMLElement;
  readonly keyframes: Keyframe[];
  readonly options: KeyframeAnimationOptions;
  cancelledCount: number;
  reverseCalledCount: number;
}

function createFakeWaapiDriver() {
  const created: RecordedFakeAnimation[] = [];

  const driver: WaapiDriver = {
    isSupported: () => true,
    animate(element, keyframes, options) {
      let state: AnimationPlayState = 'running';
      const anim: RecordedFakeAnimation = {
        element,
        keyframes,
        options,
        currentTime: 0,
        playbackRate: 1,
        cancelledCount: 0,
        reverseCalledCount: 0,
        get playState() {
          return state;
        },
        play() {
          state = 'running';
        },
        pause() {
          state = 'paused';
        },
        cancel() {
          state = 'idle';
          anim.cancelledCount += 1;
        },
        reverse() {
          anim.reverseCalledCount += 1;
          anim.playbackRate = -anim.playbackRate;
        },
        finish() {
          state = 'finished';
        },
      };
      created.push(anim);
      return anim;
    },
  };

  return { driver, created };
}

describe('Transition Registry & Motion Runtime', () => {
  it('registers all 6 professional transitions and maps legacy DeckCraft names safely without gimmicks', () => {
    expect(defaultTransitionRegistry.listIds()).toEqual([...PROFESSIONAL_TRANSITION_IDS]);
    expect(resolveProfessionalTransitionId('fade')).toBe('fade');
    expect(resolveProfessionalTransitionId('dissolve')).toBe('dissolve');
    expect(resolveProfessionalTransitionId('push')).toBe('slide');
    expect(resolveProfessionalTransitionId('uncover')).toBe('reveal');
    expect(resolveProfessionalTransitionId('clock')).toBe('wipe');
    expect(resolveProfessionalTransitionId('cube')).toBe('zoom');
    expect(resolveProfessionalTransitionId('cut')).toBe('none');
    expect(resolveProfessionalTransitionId('nonexistent-xyz', 'dissolve')).toBe('dissolve');
  });

  it('produces direction-aware, RTL-aware keyframes and reduced-motion transitions using theme tokens', () => {
    const spec = themeV3ToSpecV4({ name: 'R1 Obsidian Keynote' });
    const compiled = compileThemeV4(spec);

    for (const kind of PROFESSIONAL_TRANSITION_IDS) {
      const plan = defaultTransitionRegistry.resolve(
        { transition: kind, transitionDuration: undefined },
        { motion: compiled.motion, direction: 'forward', rtl: false, reducedMotion: false },
      );
      expect(plan.id).toBe(kind);
      expect(plan.durationMs).toBe(compiled.motion.durationsMs.transition);
      expect(plan.easing).toBe(compiled.motion.easings.standard);
      expect(plan.evaluateAt(0).incoming.opacity).toBeLessThanOrEqual(1);
      expect(plan.evaluateAt(1).incoming.opacity).toBe(1);
    }

    const slideLtr = defaultTransitionRegistry.resolve(
      { transition: 'slide' },
      { motion: compiled.motion, direction: 'forward', rtl: false },
    );
    const slideRtl = defaultTransitionRegistry.resolve(
      { transition: 'slide' },
      { motion: compiled.motion, direction: 'forward', rtl: true },
    );
    expect(slideLtr.evaluateAt(0).incoming.transform).toBe('translateX(48px)');
    expect(slideRtl.evaluateAt(0).incoming.transform).toBe('translateX(-48px)');

    // Reduced motion 'fade-only' caps duration at <=150ms and removes transforms/clips/blurs
    const reducedPlan = defaultTransitionRegistry.resolve(
      { transition: 'zoom', transitionDuration: 0.9 },
      { motion: compiled.motion, reducedMotion: true },
    );
    expect(reducedPlan.id).toBe('fade');
    expect(reducedPlan.reducedMotionApplied).toBe(true);
    expect(reducedPlan.durationMs).toBeLessThanOrEqual(150);
    expect(reducedPlan.evaluateAt(0.5).incoming.transform).toBeUndefined();
  });

  it('manages full WAAPI animation lifecycle: create, play, pause, resume, seek, rate, reverse, cancel, unmount', () => {
    const { presentation } = createGoldenV4HdBundle();
    const compiledTheme = compileThemeV4(presentation.theme.inlineSpec!);
    const timeline = compilePresentationTimeline(presentation, compiledTheme);
    const slide0 = timeline.slides[0];

    const titleEl = document.createElement('div');
    const imgEl = document.createElement('div');
    const map = new Map<string, HTMLElement>([
      ['el-v4-title', titleEl],
      ['el-v4-img', imgEl],
    ]);

    const { driver, created } = createFakeWaapiDriver();
    const runtime = new MotionRuntime({ driver });

    runtime.mountSlide(slide0, (id) => map.get(id) ?? null, { initialTimeMs: 0, autoPlay: false });
    expect(created).toHaveLength(1); // el-v4-title track
    expect(runtime.getStats().mode).toBe('waapi');
    expect(runtime.getStats().activeTrackCount).toBe(1);
    expect(created[0].playState).toBe('paused');

    runtime.play();
    expect(runtime.getStats().state).toBe('playing');
    expect(created[0].playState).toBe('running');

    runtime.setPlaybackRate(1.5);
    expect(runtime.getStats().playbackRate).toBe(1.5);
    expect(created[0].playbackRate).toBe(1.5);

    runtime.seek(250);
    expect(created[0].currentTime).toBe(250);

    const newRate = runtime.reverse();
    expect(newRate).toBe(-1.5);
    expect(created[0].reverseCalledCount).toBe(1);

    runtime.pause();
    expect(created[0].playState).toBe('paused');

    runtime.resume();
    expect(created[0].playState).toBe('running');

    // Run slide transition and ensure remount cancels obsolete handles cleanly
    runtime.runTransition(slide0.transition, document.createElement('div'));
    expect(created).toHaveLength(2);
    expect(runtime.getStats().activeTransitionCount).toBe(1);

    runtime.stop();
    expect(runtime.getStats().currentTimeMs).toBe(0);
    expect(runtime.getStats().state).toBe('stopped');

    // Remount cancels existing animations first (zero zombies)
    runtime.mountSlide(slide0, (id) => map.get(id) ?? null, { initialTimeMs: 100 });
    expect(created[0].cancelledCount).toBe(1);
    expect(created[1].cancelledCount).toBe(1);

    runtime.cancelTarget('el-v4-title');
    expect(runtime.getStats().activeTrackCount).toBe(0);

    runtime.unmount();
    expect(runtime.getStats().state).toBe('idle');
    expect(runtime.getStats().cancelledTotal).toBeGreaterThanOrEqual(3);
  });

  it('gracefully falls back to deterministic CSS inline evaluation when WAAPI is unavailable', () => {
    const { presentation } = createGoldenV4HdBundle();
    const compiledTheme = compileThemeV4(presentation.theme.inlineSpec!);
    const timeline = compilePresentationTimeline(presentation, compiledTheme);
    const slide0 = timeline.slides[0];

    const titleEl = document.createElement('div');
    titleEl.style.opacity = '1';

    // Default jsdom has no Element.prototype.animate -> triggers fallback automatically
    const runtime = new MotionRuntime();
    runtime.mountSlide(slide0, (id) => (id === 'el-v4-title' ? titleEl : null), {
      initialTimeMs: 0,
      autoPlay: false,
    });

    expect(runtime.getStats().mode).toBe('css-fallback');
    expect(Number(titleEl.style.opacity)).toBe(0);
    expect(titleEl.style.transform).toBe('translateY(16px)');

    runtime.seek(250);
    const midOpacity = Number(titleEl.style.opacity);
    expect(midOpacity).toBeGreaterThan(0.5);
    expect(midOpacity).toBeLessThan(1);

    runtime.seek(500);
    expect(Number(titleEl.style.opacity)).toBe(1);
    expect(titleEl.style.transform).toBe('translateY(0px)');

    // Clean unmount restores original inline style
    runtime.unmount();
    expect(titleEl.style.opacity).toBe('1');
    expect(titleEl.style.transform).toBe('');
  });
});
