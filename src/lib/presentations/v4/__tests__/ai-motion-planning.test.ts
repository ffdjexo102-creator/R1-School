import { describe, expect, it } from 'vitest';
import { applyCommand } from '../../ops';
import { createPresentation, textFromString } from '../../schema';
import { createGoldenV4HdBundle } from '../__fixtures__/golden-v4';
import {
  adaptV3ToV4,
  compileAiMotionPlanToIRv4,
  compilePresentationTimeline,
  compileThemeV4,
  directiveToKeyframeTracks,
  evaluateSlideAt,
  evaluateTimelineAt,
  planAndApplyStudio4Motion,
  recoverAiMotionPlan,
  themeV3ToSpecV4,
  validateAiMotionPlan,
  type AiMotionPlan,
} from '../index';

function buildMultiElementV4Deck() {
  let doc = createPresentation('Motion Planning Deck');
  doc = applyCommand(doc, {
    type: 'create_slide',
    label: 's1',
    payload: { slideId: 'slide-mp-1', name: 'Overview' },
  });
  const sId = doc.slides[0].id;
  doc = applyCommand(doc, {
    type: 'add_element',
    label: 'h1',
    payload: {
      slideId: sId,
      kind: 'heading',
      x: 64,
      y: 64,
      w: 800,
      h: 90,
      props: { text: textFromString('System Dynamics') },
    },
  });
  doc = applyCommand(doc, {
    type: 'add_element',
    label: 'list1',
    payload: {
      slideId: sId,
      kind: 'list',
      x: 64,
      y: 180,
      w: 520,
      h: 220,
      props: { text: textFromString('State vector\nFeedback loop\nSteady state') },
    },
  });
  doc = applyCommand(doc, {
    type: 'add_element',
    label: 'chart1',
    payload: {
      slideId: sId,
      kind: 'bar-chart',
      x: 640,
      y: 180,
      w: 560,
      h: 340,
      props: {
        chartData: {
          labels: ['T1', 'T2', 'T3'],
          series: [{ name: 'Output', values: [25, 60, 95] }],
        },
      },
    },
  });
  const [headEl, listEl, chartEl] = doc.slides[0].elements;
  return {
    doc: adaptV3ToV4(doc).doc,
    slideId: sId,
    headId: headEl.id,
    listId: listEl.id,
    chartId: chartEl.id,
  };
}

describe('Phase 4 — AI Motion Planning & Validation', () => {
  it('compiles entrance, emphasis, exit, sequential, parallel, and staggered motion into seekable KeyframeTracks', () => {
    const { doc, slideId, headId, listId, chartId } = buildMultiElementV4Deck();
    const theme = compileThemeV4(themeV3ToSpecV4({ name: 'R1 Midnight Executive' }));

    // Parallel vs Sequential vs Staggered tracks via SequenceNode + Timeline Engine
    const parTracks = directiveToKeyframeTracks(
      {
        id: 'par_intro',
        kind: 'entrance',
        targetIds: [headId, listId],
        preset: 'fade',
        mode: 'parallel',
        startMs: 0,
        durationMs: 400,
      },
      theme,
    );
    expect(parTracks).toHaveLength(2);
    expect(parTracks[0].startMs).toBe(0);
    expect(parTracks[1].startMs).toBe(0);

    const seqTracks = directiveToKeyframeTracks(
      {
        id: 'seq_cards',
        kind: 'entrance',
        targetIds: [listId, chartId],
        preset: 'slide-up',
        mode: 'sequential',
        startMs: 500,
        durationMs: 300,
        staggerMs: 60,
      },
      theme,
    );
    expect(seqTracks[0].startMs).toBe(500);
    expect(seqTracks[1].startMs).toBe(860); // 500 + 300 + 60 stagger

    const stagTracks = directiveToKeyframeTracks(
      {
        id: 'stag_cards',
        kind: 'entrance',
        targetIds: [listId, chartId],
        preset: 'zoom',
        mode: 'staggered',
        startMs: 0,
        durationMs: 300,
        staggerMs: 90,
      },
      theme,
    );
    expect(stagTracks[0].startMs).toBe(0);
    expect(stagTracks[1].startMs).toBe(90);

    // Valid full AiMotionPlan using entrance + emphasis + non-overlapping exit
    const aiPlan: AiMotionPlan = {
      planVersion: '4.0.0',
      themeId: theme.metadata.id,
      motionProfile: theme.motion.profile,
      reducedMotionRespect: true,
      slides: [
        {
          slideId,
          transition: { kind: 'dissolve', durationMs: 450, direction: 'forward' },
          fragments: [],
          animations: [
            {
              id: 'a_head_in',
              kind: 'entrance',
              targetIds: [headId],
              preset: 'slide-up',
              mode: 'parallel',
              startMs: 0,
              durationMs: 450,
            },
            {
              id: 'a_chart_emp',
              kind: 'emphasis',
              targetIds: [chartId],
              preset: 'pulse',
              mode: 'parallel',
              startMs: 500,
              durationMs: 250,
              iterations: 1,
            },
            {
              id: 'a_head_out',
              kind: 'exit',
              targetIds: [headId],
              preset: 'fade-out',
              mode: 'parallel',
              startMs: 2400,
              durationMs: 350,
            },
          ],
          tracks: [],
        },
      ],
    };

    const applied = planAndApplyStudio4Motion({
      doc,
      theme,
      aiPlan,
      allowRecovery: false,
    });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;

    const timeline = compilePresentationTimeline(applied.doc, theme);
    const frameEarly = evaluateSlideAt(timeline.slides[0], 225);
    const frameLate = evaluateTimelineAt(timeline, 2750);

    expect(Number(frameEarly.targetStyles[headId]?.opacity)).toBeGreaterThan(0);
    expect(Number(frameEarly.targetStyles[headId]?.opacity)).toBeLessThan(1);
    expect(Number(frameLate.slideFrame?.targetStyles[headId]?.opacity)).toBe(0);
  });

  it('rejects invalid keyframe properties, excessive rotations, neon gimmicks, infinite loops, and overlapping timing conflicts', () => {
    const { doc, slideId, headId } = buildMultiElementV4Deck();
    const theme = compileThemeV4(themeV3ToSpecV4({ name: 'R1 Editorial' }));

    const badPlan = {
      planVersion: '4.0.0',
      reducedMotionRespect: true,
      slides: [
        {
          slideId,
          fragments: [],
          animations: [
            {
              id: 'bad_rot',
              kind: 'entrance',
              targetIds: [headId],
              preset: 'fade',
              mode: 'parallel',
              startMs: 0,
              durationMs: 500,
              iterations: 99,
              stops: [
                {
                  offset: 0,
                  properties: [
                    { prop: 'opacity', value: 0 },
                    { prop: 'transform', value: 'rotate(720deg) scale(2.5)' },
                    { prop: 'boxShadow', value: '0 0 20px #00ffcc' },
                    { prop: 'filter', value: 'drop-shadow(0 0 12px red)' },
                  ],
                },
                {
                  offset: 1,
                  properties: [{ prop: 'opacity', value: 1 }],
                },
              ],
            },
            {
              id: 'overlap_head',
              kind: 'entrance',
              targetIds: [headId],
              preset: 'slide-up',
              mode: 'parallel',
              startMs: 100, // overlaps bad_rot on opacity & transform!
              durationMs: 400,
            },
          ],
          tracks: [],
        },
      ],
    };

    const res = validateAiMotionPlan(badPlan, doc, theme);
    expect(res.valid).toBe(false);
    const codes = new Set(res.issues.map((i) => i.code));
    expect(codes.has('theme_motion_violation')).toBe(true); // iterations=99
    expect(codes.has('invalid_keyframe_property')).toBe(true); // rotate(720deg), scale(2.5), boxShadow, drop-shadow
    expect(codes.has('invalid_timing')).toBe(true); // overlap on el-head-1

    // Recover fixes conflicts, strips neon/disallowed props, clamps rotation & iterations
    const recovered = recoverAiMotionPlan(badPlan, doc, theme);
    expect(recovered.validation.valid).toBe(true);
    expect(recovered.recoveryApplied).toBe(true);
    expect(recovered.appliedRepairs.length).toBeGreaterThan(0);

    const compiled = compileAiMotionPlanToIRv4(doc, recovered.recoveredPlan, theme);
    expect(compiled.slides[0].animation?.tracks.every((tr) => tr.iterations <= 3)).toBe(true);
  });

  it('enforces static reduced-motion restrictions and theme static intent', () => {
    const { presentation } = createGoldenV4HdBundle();
    const staticTheme = compileThemeV4({
      ...presentation.theme.inlineSpec!,
      motion: {
        ...presentation.theme.inlineSpec!.motion,
        reducedMotion: 'static',
      },
    });

    const resStaticIntent = planAndApplyStudio4Motion({
      doc: presentation,
      theme: staticTheme,
      intent: 'Create a slide deck with static only no motion policy',
      reducedMotion: true,
    });
    expect(resStaticIntent.ok).toBe(true);
    if (!resStaticIntent.ok) return;
    expect(resStaticIntent.doc.slides[0].transitionSpec?.kind).toBe('none');
    expect(resStaticIntent.doc.slides[0].animation?.tracks).toHaveLength(0);
    expect(resStaticIntent.doc.slides[0].animation?.fragments).toHaveLength(0);

    // Explicitly passing non-empty tracks under reducedMotion + static theme must fail strict validation
    const violatingPlan: AiMotionPlan = {
      planVersion: '4.0.0',
      reducedMotionRespect: true,
      slides: [
        {
          slideId: presentation.slides[0].id,
          transition: { kind: 'zoom', durationMs: 500 },
          fragments: [],
          animations: [
            {
              id: 'violating_move',
              kind: 'entrance',
              targetIds: [presentation.slides[0].elements[0].id],
              preset: 'slide-up',
              mode: 'parallel',
              startMs: 0,
              durationMs: 400,
            },
          ],
          tracks: [],
        },
      ],
    };

    const strictViolation = validateAiMotionPlan(violatingPlan, presentation, staticTheme, {
      reducedMotion: true,
    });
    expect(strictViolation.valid).toBe(false);
    expect(strictViolation.issues.some((i) => i.code === 'theme_motion_violation')).toBe(true);
  });
});
