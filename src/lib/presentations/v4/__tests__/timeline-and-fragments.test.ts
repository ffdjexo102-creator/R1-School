import { describe, expect, it } from 'vitest';
import { createGoldenV3NativeDeck } from '../__fixtures__/golden-v3';
import { createGoldenV4FhdDeck, createGoldenV4HdBundle } from '../__fixtures__/golden-v4';
import {
  classifyFragmentTargetKind,
  compilePresentationTimeline,
  compileSlideFragments,
  compileThemeV4,
  evaluateEasing,
  evaluateFragmentsAtTime,
  evaluateFragmentStep,
  evaluateSlideAt,
  evaluateTimelineAt,
  evaluateTrackAt,
  flattenNestedSequence,
  getFragmentSeekTimeMs,
  nextFragmentStep,
  PresentationIRv4Schema,
  prevFragmentStep,
  adaptV3ToV4,
  themeV3ToSpecV4,
} from '../index';

describe('Timeline Engine & Fragment System', () => {
  it('evaluates easings deterministically including linear, presets, and cubic-bezier', () => {
    expect(evaluateEasing('linear', 0)).toBe(0);
    expect(evaluateEasing('linear', 0.5)).toBe(0.5);
    expect(evaluateEasing('linear', 1)).toBe(1);

    const easeOutMid = evaluateEasing('cubic-bezier(0.22, 1, 0.36, 1)', 0.5);
    expect(easeOutMid).toBeGreaterThan(0.75);
    expect(easeOutMid).toBeLessThan(1);

    expect(evaluateEasing('ease-in', 0.2)).toBeLessThan(0.2);
    expect(evaluateEasing('ease-out', 0.2)).toBeGreaterThan(0.2);
  });

  it('compiles golden v4 HD deck timeline and evaluates arbitrary forward/backward seeks with zero drift', () => {
    const { presentation } = createGoldenV4HdBundle();
    const compiledTheme = compileThemeV4(presentation.theme.inlineSpec!);
    const timeline = compilePresentationTimeline(presentation, compiledTheme);

    expect(timeline.slides).toHaveLength(2);
    expect(timeline.slides[0].durationMs).toBe(1200);
    expect(timeline.slides[1].durationMs).toBe(4000);
    expect(timeline.totalDurationMs).toBe(5200);

    // Seek forward, backward, then back to the exact same timestamp -> identical output
    const f1 = evaluateTimelineAt(timeline, 250);
    const fEnd = evaluateTimelineAt(timeline, 3200);
    const f0 = evaluateTimelineAt(timeline, 0);
    const f1Repeat = evaluateTimelineAt(timeline, 250);

    expect(f1.slideFrame?.slideIndex).toBe(0);
    expect(f1Repeat).toEqual(f1);
    expect(f0.slideFrame?.slideIndex).toBe(0);
    expect(fEnd.slideFrame?.slideIndex).toBe(1);
    expect(fEnd.slideFrame?.sceneState?.compositionId).toBe('comp-main-2');
    expect(fEnd.slideFrame?.sceneState?.localTimeMs).toBe(2000);
    expect(fEnd.slideFrame?.sceneState?.frame).toBe(60);

    // Title track mid-animation should have interpolated opacity & translateY between 0 and 1
    const titleStyles = f1.slideFrame?.targetStyles['el-v4-title'];
    expect(titleStyles).toBeDefined();
    expect(Number(titleStyles?.opacity)).toBeGreaterThan(0);
    expect(Number(titleStyles?.opacity)).toBeLessThan(1);
    expect(String(titleStyles?.transform)).toMatch(/^translateY\(/);
  });

  it('scales stage metadata cleanly for 1920x1080 Full-HD timelines', () => {
    const fhdDoc = createGoldenV4FhdDeck();
    const compiledTheme = compileThemeV4(fhdDoc.theme.inlineSpec!, { stage: fhdDoc.stage });
    const timeline = compilePresentationTimeline(fhdDoc, compiledTheme);
    expect(timeline.stage).toEqual({ width: 1920, height: 1080 });
  });

  it('integrates Theme Compiler motion tokens into element entrances when explicit tracks are absent', () => {
    const { presentation } = createGoldenV4HdBundle();
    const crispThemeSpec = {
      ...themeV3ToSpecV4({ name: 'R1 Midnight Executive' }),
      motion: {
        runtime: 'waapi-css' as const,
        profile: 'kinetic-bold' as const,
        defaultEntranceDurationMs: 640,
        defaultStaggerMs: 120,
        defaultEasing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
        reducedMotion: 'fade-only' as const,
      },
      transitions: {
        defaultKind: 'slide' as const,
        coverToContentKind: 'slide' as const,
        chapterBreakKind: 'wipe' as const,
        durationMs: 700,
        fallbackTransitionKind: 'fade' as const,
      },
    };
    const compiledTheme = compileThemeV4(crispThemeSpec);

    const slideNoTracks = PresentationIRv4Schema.parse({
      ...presentation,
      slides: [
        {
          ...presentation.slides[0],
          buildMode: 'auto',
          transition: 'slide',
          transitionSpec: undefined,
          transitionDuration: undefined,
          animation: { runtime: 'waapi-css', durationMs: 2000, reducedMotion: 'fade-only', fragments: [], tracks: [] },
          elements: [
            {
              ...presentation.slides[0].elements[0],
              animation: { entrance: { type: 'fade' } }, // no explicit duration -> uses theme token 640ms
            },
            {
              ...presentation.slides[0].elements[1],
              animation: { entrance: { type: 'slide-up' } },
            },
          ],
        },
      ],
    });

    const tl = compilePresentationTimeline(slideNoTracks, compiledTheme);
    expect(tl.slides[0].transition.durationMs).toBe(700);
    expect(tl.slides[0].tracks[0].durationMs).toBe(640);
    expect(tl.slides[0].tracks[1].effectiveStartMs).toBe(120); // stagger from theme token
  });

  it('flattens nested sequential and parallel sequences with delays and staggers', () => {
    const flattened = flattenNestedSequence({
      id: 'root-seq',
      mode: 'sequential',
      delayMs: 100,
      staggerMs: 50,
      children: [
        {
          id: 'nested-par',
          mode: 'parallel',
          staggerMs: 40,
          children: [
            {
              id: 't1',
              targetId: 'el-1',
              runtime: 'waapi',
              startMs: 0,
              delayMs: 0,
              durationMs: 300,
              iterations: 1,
              fillMode: 'forwards',
              easing: 'linear',
              stops: [
                { offset: 0, properties: [{ prop: 'opacity', value: 0 }] },
                { offset: 1, properties: [{ prop: 'opacity', value: 1 }] },
              ],
            },
            {
              id: 't2',
              targetId: 'el-2',
              runtime: 'waapi',
              startMs: 0,
              delayMs: 0,
              durationMs: 300,
              iterations: 1,
              fillMode: 'forwards',
              easing: 'linear',
              stops: [
                { offset: 0, properties: [{ prop: 'opacity', value: 0 }] },
                { offset: 1, properties: [{ prop: 'opacity', value: 1 }] },
              ],
            },
          ],
        },
        {
          id: 't3',
          targetId: 'el-3',
          runtime: 'waapi',
          startMs: 0,
          delayMs: 0,
          durationMs: 200,
          iterations: 1,
          fillMode: 'forwards',
          easing: 'linear',
          stops: [
            { offset: 0, properties: [{ prop: 'opacity', value: 0 }] },
            { offset: 1, properties: [{ prop: 'opacity', value: 1 }] },
          ],
        },
      ],
    });

    expect(flattened).toHaveLength(3);
    expect(flattened[0].effectiveStartMs).toBe(100);
    expect(flattened[1].effectiveStartMs).toBe(140);
    // nested parallel group ends at 140 + 300 = 440, plus parent sequential stagger 50ms -> 490
    expect(flattened[2].effectiveStartMs).toBe(490);
  });

  it('orders progressive fragments across bullets, charts, text, images, and diagrams cleanly', () => {
    const { presentation } = createGoldenV4HdBundle();
    const baseSlide = presentation.slides[0];
    const richSlide = {
      ...baseSlide,
      buildMode: 'manual' as const,
      elements: [
        { ...baseSlide.elements[0], id: 'el-text', kind: 'heading' as const, layerIndex: 0 },
        { ...baseSlide.elements[0], id: 'el-list', kind: 'list' as const, layerIndex: 1 },
        { ...baseSlide.elements[0], id: 'el-chart', kind: 'bar-chart' as const, layerIndex: 2 },
        { ...baseSlide.elements[1], id: 'el-img', kind: 'image' as const, layerIndex: 3 },
        { ...baseSlide.elements[2], id: 'el-diag', kind: 'flowchart' as const, layerIndex: 4 },
      ],
      animation: {
        runtime: 'waapi-css' as const,
        durationMs: 3000,
        reducedMotion: 'fade-only' as const,
        tracks: [],
        fragments: [
          { id: 'f1', index: 0, label: 'Headline', timeMs: 0, trigger: 'onClick' as const, targetElementIds: ['el-text'] },
          { id: 'f2', index: 1, label: 'Bullets & Chart', timeMs: 500, trigger: 'onClick' as const, targetElementIds: ['el-list'] },
          { id: 'f3', index: 2, label: 'Chart alongside bullets', timeMs: 650, trigger: 'withPrevious' as const, targetElementIds: ['el-chart'] },
          { id: 'f4', index: 3, label: 'Image', timeMs: 1200, trigger: 'onClick' as const, targetElementIds: ['el-img'] },
          { id: 'f5', index: 4, label: 'Diagram', timeMs: 1800, trigger: 'onClick' as const, targetElementIds: ['el-diag'] },
        ],
      },
    };

    const plan = compileSlideFragments(richSlide);
    expect(plan.totalSteps).toBe(4);
    expect(plan.steps[1].targetElementIds).toEqual(['el-list', 'el-chart']);
    expect(plan.steps[1].targetCategories).toEqual({
      'el-list': 'list',
      'el-chart': 'chart',
    });
    expect(classifyFragmentTargetKind('heading')).toBe('text');
    expect(classifyFragmentTargetKind('image')).toBe('image');
    expect(classifyFragmentTargetKind('flowchart')).toBe('diagram');

    expect(evaluateFragmentStep(plan, 0).visibleElementIds.size).toBe(0);
    expect(Array.from(evaluateFragmentStep(plan, 2).visibleElementIds)).toEqual([
      'el-text',
      'el-list',
      'el-chart',
    ]);
    expect(evaluateFragmentsAtTime(plan, 1250).activeStep).toBe(3);
    expect(nextFragmentStep(plan, 3)).toEqual({ step: 4, overflowedSlide: false });
    expect(nextFragmentStep(plan, 4)).toEqual({ step: 4, overflowedSlide: true });
    expect(prevFragmentStep(plan, 1)).toEqual({ step: 0, underflowedSlide: false });
    expect(prevFragmentStep(plan, 0)).toEqual({ step: 0, underflowedSlide: true });
    expect(getFragmentSeekTimeMs(plan, 3)).toBe(1200);
  });

  it('preserves legacy v3 manual buildMode ordering after adaptV3ToV4', () => {
    const v3 = createGoldenV3NativeDeck();
    const { doc } = adaptV3ToV4(v3);
    const compiledTheme = compileThemeV4(doc.theme.inlineSpec!);
    const timeline = compilePresentationTimeline(doc, compiledTheme);

    // Slide 0 in golden-v3 has buildMode: 'manual' with 1 animated element + 1 always-visible stat-card
    const s0 = timeline.slides[0];
    expect(s0.fragments.mode).toBe('manual');
    expect(s0.fragments.totalSteps).toBe(1);
    expect(s0.fragments.alwaysVisibleElementIds).toHaveLength(1);
    expect(s0.fragments.gatedElementIds).toHaveLength(1);
  });

  it('collapses transforms and settles immediately under static/instant reduced motion in evaluateSlideAt', () => {
    const { presentation } = createGoldenV4HdBundle();
    const compiledTheme = compileThemeV4(presentation.theme.inlineSpec!);
    const tl = compilePresentationTimeline(presentation, compiledTheme);
    const st = evaluateTrackAt(tl.slides[0].tracks[0], 250, {
      reducedMotion: true,
      strategy: 'fade-only',
    });
    expect(st.styles.transform).toBeUndefined();
    expect(st.styles.opacity).toBe(1); // 250ms >= min(500, 160)ms fade duration

    const frameStatic = evaluateSlideAt(tl.slides[0], 100, { reducedMotion: true });
    expect(frameStatic.fragmentState.activeStep).toBe(1);
  });
});
