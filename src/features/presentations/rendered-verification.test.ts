// @vitest-environment jsdom
// ─── The bounded deck pass: cache, staleness, budget, selection ─────────────
// The pass owns no rendering: every DOM/measurement edge is injected, so these
// tests are about the decisions (what is inspected, what is discarded, what is
// restored) rather than about jsdom's missing layout engine.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnimationSettleResult, RenderedSlideEvidence } from '@/lib/presentations/render-inspection';
import { createPresentation, createSlide } from '@/lib/presentations/schema';
import { RenderedDeckSession } from '@/lib/presentations/agent/rendered-quality';
import { runRenderedDeckPass } from './rendered-verification';

const SETTLED: AnimationSettleResult = {
  status: 'settled', pending: 0, total: 0, settled: true, waitedMs: 0,
};

function evidence(): RenderedSlideEvidence {
  return {
    slideId: null,
    present: true,
    laidOut: true,
    available: true,
    width: 1280,
    height: 720,
    aspectRatio: 1280 / 720,
    aspectOk: true,
    authoring: 'structured',
    content: {
      textBlocks: 1, mediaBlocks: 0, paintedShapes: 0, characters: 12,
      hiddenElements: 0, detachedElements: 0, offscreenElements: 0,
    },
    hasMeaningfulContent: true,
    hasVisibleBackground: false,
    assets: { total: 0, loaded: 0, failed: [], pending: [], backgroundImages: 0 },
    animation: SETTLED,
    defects: [],
    ok: true,
  };
}

function captured() {
  return {
    available: true,
    width: 1280,
    height: 720,
    bytes: 512,
    fidelity: 'exact' as const,
    warnings: [],
    capturedAt: '2026-01-01T00:00:00.000Z',
    settle: SETTLED,
  };
}

const NO_CRITIC = { available: false, reason: 'no vision provider in this build' };

function deck(count = 2) {
  const doc = createPresentation('Pass deck');
  doc.slides = Array.from({ length: count }, (_, i) => createSlide(`Slide ${i + 1}`));
  return doc;
}

function detachedStage(): HTMLElement {
  const el = document.createElement('div');
  el.getAttribute = () => null;
  el.closest = () => null;
  return el;
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('capturing only what changed', () => {
  it('captures each slide once and leaves unchanged slides alone on the next pass', async () => {
    const doc = deck();
    const session = new RenderedDeckSession();
    const stage = detachedStage();
    const inspect = vi.fn(async () => evidence());
    const capture = vi.fn(async () => captured());

    const first = await runRenderedDeckPass({
      doc, session, stage: () => stage, inspect, capture, critic: NO_CRITIC,
    });
    expect(first.captured).toBe(2);
    expect(first.total).toBe(2);
    expect(first.final).toBe(true);
    expect(capture).toHaveBeenCalledTimes(2);

    const second = await runRenderedDeckPass({
      doc, session, stage: () => stage, inspect, capture, critic: NO_CRITIC,
    });
    expect(second.total).toBe(0);
    expect(second.captured).toBe(0);
    // The prior evidence is still current, so the report is still complete.
    expect(second.final).toBe(true);
    expect(capture).toHaveBeenCalledTimes(2);
    expect(inspect).toHaveBeenCalledTimes(2);
  });

  it('re-inspects only the slide whose content changed', async () => {
    const doc = deck();
    const session = new RenderedDeckSession();
    const stage = detachedStage();
    const capture = vi.fn(async () => captured());
    const run = (d: ReturnType<typeof deck>) => runRenderedDeckPass({
      doc: d, session, stage: () => stage, inspect: async () => evidence(), capture, critic: NO_CRITIC,
    });

    await run(doc);
    doc.slides[1].name = 'Edited';
    const result = await run(doc);
    expect(result.captured).toBe(1);
    expect(capture).toHaveBeenCalledTimes(3);
    expect(result.final).toBe(true);
  });
});

describe('a capture that lands after the document moved is discarded', () => {
  it('does not credit evidence for pixels that are no longer current', async () => {
    const doc = deck();
    const session = new RenderedDeckSession();
    const stage = detachedStage();
    let firstCapture = true;
    const capture = vi.fn(async () => {
      if (firstCapture) {
        firstCapture = false;
        // Simulate a concurrent edit while the rasteriser was working.
        doc.slides[0].name = 'Edited during capture';
        session.sync(doc.slides.map((s) => ({ id: s.id, content: s })));
      }
      return captured();
    });

    const result = await runRenderedDeckPass({
      doc, session, stage: () => stage, inspect: async () => evidence(), capture, critic: NO_CRITIC,
    });

    expect(result.captured).toBe(1);
    expect(result.report?.vision?.slide[doc.slides[0].id]?.state).toBe('skipped');
    expect(result.final).toBe(false);
  });
});

describe('bounds are explicit', () => {
  it('stops on the wall clock and says so instead of inspecting anyway', async () => {
    const doc = deck();
    const session = new RenderedDeckSession();
    const stage = detachedStage();
    const inspect = vi.fn(async () => evidence());
    let tick = 0;
    const result = await runRenderedDeckPass({
      doc,
      session,
      stage: () => stage,
      inspect,
      capture: async () => captured(),
      critic: NO_CRITIC,
      budgetMs: 1000,
      now: () => (tick++ === 0 ? 0 : 10_000),
    });

    expect(result.stoppedBy).toBe('wall_clock');
    expect(result.captured).toBe(0);
    expect(inspect).not.toHaveBeenCalled();
    expect(result.report).toBeNull();
  });

  it('records a capture failure without pretending the slide passed', async () => {
    const doc = deck(1);
    const session = new RenderedDeckSession();
    const stage = detachedStage();
    const result = await runRenderedDeckPass({
      doc,
      session,
      stage: () => stage,
      inspect: async () => evidence(),
      capture: async () => ({
        available: false,
        reason: 'unsupported' as const,
        detail: 'no 2D canvas',
        width: 1280,
        height: 720,
        warnings: [],
        settle: SETTLED,
      }),
      critic: NO_CRITIC,
    });

    expect(result.captureFailures[doc.slides[0].id]).toMatchObject({ reason: 'unsupported' });
    // The DOM measurement is still real evidence; the image is honestly absent.
    expect(result.final).toBe(true);
    expect(result.report?.capture.slidesCaptured).toBe(0);
  });

  it('treats a slide the editor never mounted as not laid out', async () => {
    const doc = deck(2);
    const session = new RenderedDeckSession();
    const surface = document.createElement('div');
    surface.setAttribute('data-surface', '');
    surface.setAttribute('data-slide-id', 's1');
    const stage = document.createElement('div');
    stage.setAttribute('data-slide-stage', '');
    surface.appendChild(stage);
    document.body.appendChild(surface);

    const result = await runRenderedDeckPass({
      doc,
      session,
      stage: () => stage,
      inspect: async () => evidence(),
      capture: async () => captured(),
      select: () => undefined,
      waitForPaint: async () => undefined,
      mountedSlideId: () => 'someone-else',
      critic: NO_CRITIC,
    });

    expect(result.captured).toBe(0);
    expect(Object.values(result.captureFailures)).toHaveLength(2);
    expect(Object.values(result.captureFailures)[0]?.reason).toBe('not-laid-out');
  });
});

describe('the user’s view is restored', () => {
  it('returns to the slide that was selected before the pass', async () => {
    const doc = deck();
    const session = new RenderedDeckSession();
    const surface = document.createElement('div');
    surface.setAttribute('data-surface', '');
    surface.setAttribute('data-slide-id', doc.slides[0].id);
    const stage = document.createElement('div');
    stage.setAttribute('data-slide-stage', '');
    surface.appendChild(stage);
    document.body.appendChild(surface);

    const calls: string[] = [];
    let mounted = doc.slides[0].id;
    const result = await runRenderedDeckPass({
      doc,
      session,
      stage: () => stage,
      inspect: async () => evidence(),
      capture: async () => captured(),
      select: (next) => {
        calls.push(next.slideId);
        mounted = next.slideId;
        surface.setAttribute('data-slide-id', next.slideId);
      },
      waitForPaint: async () => undefined,
      mountedSlideId: () => mounted,
      critic: NO_CRITIC,
    });

    expect(result.final).toBe(true);
    expect(calls).toEqual([doc.slides[0].id, doc.slides[1].id, doc.slides[0].id]);
    expect(surface.getAttribute('data-slide-id')).toBe(doc.slides[0].id);
  });
});
