import { describe, expect, it } from 'vitest';
import { applyCommand } from '../../ops';
import { createPresentation, textFromString } from '../../schema';
import { createGoldenV3NativeDeck } from '../__fixtures__/golden-v3';
import {
  adaptV3ToV4,
  compileSlideFragments,
  compileThemeV4,
  planAndApplyStudio4Motion,
  planSlideFragmentsForAi,
  planSlideTransitionForAi,
  PROFESSIONAL_TRANSITION_IDS,
  recoverAiMotionPlan,
  themeV3ToSpecV4,
  validateAiMotionPlan,
  type AiMotionPlan,
} from '../index';

function buildRichContentDeck() {
  let doc = createPresentation('Fragment & Transition Deck');
  doc = applyCommand(doc, {
    type: 'create_slide',
    label: 's1',
    payload: { slideId: 'slide-rich-1', name: 'Analysis' },
  });
  const sId = doc.slides[0].id;

  doc = applyCommand(doc, {
    type: 'add_element',
    label: 'h',
    payload: { slideId: sId, kind: 'heading', x: 64, y: 64, w: 800, h: 80, props: { text: textFromString('Findings') } },
  });
  doc = applyCommand(doc, {
    type: 'add_element',
    label: 'b',
    payload: { slideId: sId, kind: 'list', x: 64, y: 170, w: 500, h: 160, props: { text: textFromString('Point 1\nPoint 2') } },
  });
  doc = applyCommand(doc, {
    type: 'add_element',
    label: 'c',
    payload: {
      slideId: sId,
      kind: 'bar-chart',
      x: 600,
      y: 170,
      w: 500,
      h: 220,
      props: { chartData: { labels: ['A', 'B'], series: [{ name: 'Val', values: [40, 80] }] } },
    },
  });
  doc = applyCommand(doc, {
    type: 'add_element',
    label: 'd',
    payload: {
      slideId: sId,
      kind: 'flowchart',
      x: 64,
      y: 410,
      w: 500,
      h: 220,
      props: {
        diagramData: {
          title: 'Flow',
          nodes: [{ id: 'n1', label: 'Start' }, { id: 'n2', label: 'End' }],
          edges: [{ id: 'e1', from: 'n1', to: 'n2' }],
        },
      },
    },
  });
  doc = applyCommand(doc, {
    type: 'add_element',
    label: 'img',
    payload: {
      slideId: sId,
      kind: 'image-slot',
      x: 600,
      y: 410,
      w: 500,
      h: 220,
      props: { imageSlot: { subject: 'Architecture', aspect: '16:9', status: 'missing' } },
    },
  });
  doc = applyCommand(doc, {
    type: 'add_element',
    label: 'g1',
    payload: { slideId: sId, kind: 'caption', x: 64, y: 650, w: 220, h: 36, props: { text: textFromString('Source A') } },
  });
  doc = applyCommand(doc, {
    type: 'add_element',
    label: 'g2',
    payload: { slideId: sId, kind: 'caption', x: 300, y: 650, w: 220, h: 36, props: { text: textFromString('Source B') } },
  });

  const [headEl, , , , imgEl, cap1El, cap2El] = doc.slides[0].elements;
  doc = applyCommand(doc, {
    type: 'group',
    label: 'grp-caps',
    payload: { slideId: sId, elementIds: [cap1El.id, cap2El.id] },
  });

  return {
    doc: adaptV3ToV4(doc).doc,
    headId: headEl.id,
    imgId: imgEl.id,
    cap1Id: cap1El.id,
    cap2Id: cap2El.id,
  };
}

describe('Phase 4 — Intelligent Fragment & Professional Transition Planning', () => {
  it('plans progressive fragments for headings, bullets, charts, diagrams, images, and grouped elements', () => {
    const { doc, imgId, cap1Id, cap2Id } = buildRichContentDeck();
    const theme = compileThemeV4(themeV3ToSpecV4({ name: 'R1 Data' }));
    const slide = doc.slides[0];

    const planned = planSlideFragmentsForAi({ slide, theme });
    expect(planned.mode).toBe('manual');
    expect(planned.fragments.length).toBeGreaterThanOrEqual(5);

    // Every generated fragment has sequential index, monotonic timeMs, and unique valid targets
    let prevTime = -1;
    planned.fragments.forEach((f, idx) => {
      expect(f.index).toBe(idx);
      expect(f.timeMs).toBeGreaterThanOrEqual(prevTime);
      expect(f.targetElementIds.length).toBeGreaterThanOrEqual(1);
      prevTime = f.timeMs;
    });

    // Grouped captions reveal together in one group cue
    const groupCue = planned.fragments.find((f) => f.groupId !== undefined);
    expect(groupCue).toBeDefined();
    expect(groupCue?.targetElementIds).toEqual([cap1Id, cap2Id]);

    // Image anchor uses `withPrevious` when pairing with preceding visual/copy cues
    const imageCue = planned.fragments.find((f) => f.targetElementIds.includes(imgId));
    expect(imageCue?.trigger).toBe('withPrevious');

    // Compiles cleanly via Phase 3 FragmentSystem
    const compiledPlan = compileSlideFragments(
      {
        ...slide,
        buildMode: 'manual',
        animation: {
          runtime: 'waapi-css',
          durationMs: 4000,
          reducedMotion: 'fade-only',
          tracks: [],
          fragments: planned.fragments,
        },
      },
      theme.motion,
    );
    expect(compiledPlan.totalSteps).toBeGreaterThanOrEqual(4);
  });

  it('rejects duplicate fragment IDs, unknown element refs, non-monotonic time, and multi-onClick conflicts, then recovers cleanly', () => {
    const { doc, headId } = buildRichContentDeck();
    const theme = compileThemeV4(themeV3ToSpecV4({ name: 'R1 Editorial' }));
    const slideId = doc.slides[0].id;

    const invalidFragmentsPlan = {
      planVersion: '4.0.0',
      reducedMotionRespect: true,
      slides: [
        {
          slideId,
          fragments: [
            { id: 'dup-f', index: 0, timeMs: 600, trigger: 'onClick', targetElementIds: [headId] },
            { id: 'dup-f', index: 5, timeMs: 100, trigger: 'onClick', targetElementIds: [headId, 'missing-el'] },
          ],
          animations: [],
          tracks: [],
        },
      ],
    };

    const check = validateAiMotionPlan(invalidFragmentsPlan, doc, theme);
    expect(check.valid).toBe(false);
    const codes = new Set(check.issues.map((i) => i.code));
    expect(codes.has('duplicate_id')).toBe(true);
    expect(codes.has('invalid_fragment_order')).toBe(true);
    expect(codes.has('unknown_element_ref')).toBe(true);

    const recovery = recoverAiMotionPlan(invalidFragmentsPlan, doc, theme);
    expect(recovery.validation.valid).toBe(true);
    expect(recovery.recoveredPlan.slides[0].fragments).toHaveLength(1);
    expect(recovery.recoveredPlan.slides[0].fragments[0].index).toBe(0);
    expect(recovery.recoveredPlan.slides[0].fragments[0].targetElementIds).toEqual([headId]);
  });

  it('preserves legacy v3 buildMode: manual fragment steps cleanly', () => {
    const v3Deck = createGoldenV3NativeDeck();
    const v4 = adaptV3ToV4(v3Deck).doc;
    const theme = compileThemeV4(v4.theme.inlineSpec!);

    const planned = planSlideFragmentsForAi({ slide: v4.slides[0], theme });
    expect(planned.mode).toBe('manual');
    expect(planned.fragments).toHaveLength(1);
    expect(planned.fragments[0].targetElementIds).toEqual([v4.slides[0].elements[0].id]);

    const applied = planAndApplyStudio4Motion({ doc: v4, theme });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.doc.slides[0].buildMode).toBe('manual');
    expect(applied.doc.slides[0].animation?.fragments).toHaveLength(1);
  });

  it('plans all 6 professional transitions, rejects arbitrary transition names with fallback, and honors RTL + reduced motion', () => {
    const { doc } = buildRichContentDeck();
    const keynoteTheme = compileThemeV4(themeV3ToSpecV4({ name: 'R1 Midnight Executive' }));
    const slide = doc.slides[0];

    // Explicit check of all 6 curated transitions
    for (const kind of PROFESSIONAL_TRANSITION_IDS) {
      const planned = planSlideTransitionForAi({
        slide,
        slideIndex: 1,
        totalSlides: 5,
        theme: keynoteTheme,
        requestedKind: kind,
      });
      expect(planned.transitionSpec.kind).toBe(kind);
      expect(planned.usedFallback).toBe(false);
    }

    // Semantic selection across slide roles covers diverse professional transitions
    const timelineTr = planSlideTransitionForAi({
      slide,
      slideIndex: 2,
      totalSlides: 5,
      theme: keynoteTheme,
      role: 'timeline',
      rtl: true,
    });
    expect(timelineTr.transitionSpec.kind).toBe('slide');
    expect(timelineTr.compiledTransition.rtl).toBe(true);
    expect(timelineTr.compiledTransition.evaluateAt(0).incoming.transform).toBe('translateX(-48px)');

    const compareTr = planSlideTransitionForAi({
      slide,
      slideIndex: 3,
      totalSlides: 5,
      theme: keynoteTheme,
      role: 'comparison',
    });
    expect(compareTr.transitionSpec.kind).toBe('wipe');

    const chartTr = planSlideTransitionForAi({
      slide,
      slideIndex: 2,
      totalSlides: 5,
      theme: keynoteTheme,
      role: 'data-chart',
    });
    expect(chartTr.transitionSpec.kind).toBe('zoom');

    // Reduced motion downgrades zoom/slide cleanly to quick fade crossfade (<=150ms, no transform)
    const reducedTr = planSlideTransitionForAi({
      slide,
      slideIndex: 2,
      totalSlides: 5,
      theme: keynoteTheme,
      requestedKind: 'slide',
      reducedMotion: true,
    });
    expect(reducedTr.compiledTransition.id).toBe('fade');
    expect(reducedTr.compiledTransition.durationMs).toBeLessThanOrEqual(150);
    expect(reducedTr.compiledTransition.evaluateAt(0.2).incoming.transform).toBeUndefined();

    // Arbitrary AI transition rejected in strict validator, safely resolved via recovery fallback
    const badTransPlan: AiMotionPlan = {
      planVersion: '4.0.0',
      reducedMotionRespect: true,
      slides: [
        {
          slideId: slide.id,
          transition: { kind: 'fireworks-explosion', fallbackKind: 'dissolve' },
          fragments: [],
          animations: [],
          tracks: [],
        },
      ],
    };
    const invalidRes = validateAiMotionPlan(badTransPlan, doc, keynoteTheme);
    expect(invalidRes.valid).toBe(false);
    expect(invalidRes.issues.some((i) => i.code === 'invalid_transition')).toBe(true);

    const fallbackPlan = recoverAiMotionPlan(badTransPlan, doc, keynoteTheme);
    expect(fallbackPlan.validation.valid).toBe(true);
    expect(fallbackPlan.recoveredPlan.slides[0].transition?.kind).toBe('dissolve');
  });
});
