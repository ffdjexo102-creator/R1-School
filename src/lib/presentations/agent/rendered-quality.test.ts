import { describe, expect, it } from 'vitest';
import type { AnimationSettleResult, RenderedSlideEvidence } from '@/lib/presentations/render-inspection';
import type { QualityReport } from '@/lib/presentations/quality-contract';
import { createPresentation, createSlide } from '@/lib/presentations/schema';
import {
  buildInAppQualityReport,
  RenderedDeckSession,
  slideContentHash,
  slideVerificationViews,
  verificationHeadline,
  visualAssessmentOf,
  type CriticAvailabilityNote,
} from './rendered-quality';

const SETTLED: AnimationSettleResult = {
  status: 'settled', pending: 0, total: 0, settled: true, waitedMs: 0,
};

function evidence(slideId: string, overrides: Partial<RenderedSlideEvidence> = {}): RenderedSlideEvidence {
  return {
    slideId,
    present: true,
    laidOut: true,
    available: true,
    width: 1280,
    height: 720,
    aspectRatio: 1280 / 720,
    aspectOk: true,
    authoring: 'structured',
    content: {
      textBlocks: 1, mediaBlocks: 0, paintedShapes: 0, characters: 16,
      hiddenElements: 0, detachedElements: 0, offscreenElements: 0,
    },
    hasMeaningfulContent: true,
    hasVisibleBackground: false,
    assets: { total: 0, loaded: 0, failed: [], pending: [], backgroundImages: 0 },
    animation: SETTLED,
    defects: [],
    ok: true,
    ...overrides,
  };
}

const NO_CRITIC: CriticAvailabilityNote = {
  available: false,
  reason: 'no vision provider is configured in this browser',
};

const CAPTURED = {
  available: true,
  width: 1280,
  height: 720,
  bytes: 1024,
  fidelity: 'exact' as const,
  warnings: [],
  capturedAt: '2026-01-01T00:00:00.000Z',
};

function deck(count = 2) {
  const doc = createPresentation('Verification deck');
  doc.slides = Array.from({ length: count }, (_, i) => createSlide(`Slide ${i + 1}`));
  return doc;
}

function recordAll(session: RenderedDeckSession, doc: ReturnType<typeof deck>) {
  for (const slide of doc.slides) {
    session.sync(doc.slides.map((s) => ({ id: s.id, content: s })));
    const hash = session.hashOf(slide.id);
    session.record(slide.id, { evidence: evidence(slide.id), capture: CAPTURED }, hash ?? undefined);
  }
}

describe('content-versioned session', () => {
  it('gives every slide an initial version and reports it as changed', () => {
    const doc = deck();
    const session = new RenderedDeckSession();
    const result = session.sync(doc.slides.map((s) => ({ id: s.id, content: s })));
    expect(result.changed).toEqual(doc.slides.map((s) => s.id));
    expect(result.fresh).toEqual([]);
    expect(session.versionOf(doc.slides[0].id)).toBe(1);
  });

  it('keeps an unchanged slide fresh and never bumps its version', () => {
    const doc = deck();
    const session = new RenderedDeckSession();
    const slides = () => doc.slides.map((s) => ({ id: s.id, content: s }));
    session.sync(slides());
    session.record(doc.slides[0].id, {
      evidence: evidence(doc.slides[0].id),
      capture: CAPTURED,
    }, session.hashOf(doc.slides[0].id) ?? undefined);
    session.record(doc.slides[1].id, {
      evidence: evidence(doc.slides[1].id),
      capture: CAPTURED,
    }, session.hashOf(doc.slides[1].id) ?? undefined);

    const second = session.sync(slides());
    expect(second.changed).toEqual([]);
    expect(second.fresh).toEqual(doc.slides.map((s) => s.id));
    expect(session.versionOf(doc.slides[0].id)).toBe(1);
  });

  it('invalidates the record the moment content changes, and advances the version', () => {
    const doc = deck();
    const session = new RenderedDeckSession();
    recordAll(session, doc);
    expect(session.isFresh(doc.slides[0].id)).toBe(true);

    doc.slides[0].name = 'Renamed';
    const result = session.sync(doc.slides.map((s) => ({ id: s.id, content: s })));
    expect(result.changed).toEqual([doc.slides[0].id]);
    expect(session.isFresh(doc.slides[0].id)).toBe(false);
    expect(session.versionOf(doc.slides[0].id)).toBe(2);
    expect(session.recordOf(doc.slides[0].id)).toBeNull();
    // The untouched slide keeps its evidence.
    expect(session.isFresh(doc.slides[1].id)).toBe(true);
  });

  it('drops a capture that finished after the document moved on', () => {
    const doc = deck();
    const session = new RenderedDeckSession();
    session.sync(doc.slides.map((s) => ({ id: s.id, content: s })));
    const staleHash = session.hashOf(doc.slides[0].id);
    doc.slides[0].name = 'Changed meanwhile';
    session.sync(doc.slides.map((s) => ({ id: s.id, content: s })));

    const stored = session.record(
      doc.slides[0].id,
      { evidence: evidence(doc.slides[0].id), capture: CAPTURED },
      staleHash ?? undefined,
    );
    expect(stored).toBe(false);
    expect(session.isFresh(doc.slides[0].id)).toBe(false);
  });

  it('forgets slides that left the deck', () => {
    const doc = deck();
    const session = new RenderedDeckSession();
    const removedId = doc.slides[1].id;
    session.sync(doc.slides.map((s) => ({ id: s.id, content: s })));
    const result = session.sync([{ id: doc.slides[0].id, content: doc.slides[0] }]);
    expect(result.removed).toEqual([removedId]);
    expect(session.hashOf(removedId)).toBeNull();
  });

  it('hashes canonically: key order does not change identity', () => {
    expect(slideContentHash({ a: 1, b: 2 })).toBe(slideContentHash({ b: 2, a: 1 }));
    expect(slideContentHash({ a: 1 })).not.toBe(slideContentHash({ a: 2 }));
  });
});

describe('QualityReport from measured slides only', () => {
  it('returns null when nothing was measured (no empty pass)', () => {
    const doc = deck();
    const result = buildInAppQualityReport({ doc, session: new RenderedDeckSession(), critic: NO_CRITIC });
    expect(result).toBeNull();
  });

  it('builds a complete, passing report without inventing a score', () => {
    const doc = deck();
    const session = new RenderedDeckSession();
    recordAll(session, doc);

    const result = buildInAppQualityReport({ doc, session, critic: NO_CRITIC });
    expect(result).not.toBeNull();
    expect(result!.final).toBe(true);
    expect(result!.report.quality?.pass).toBe(true);
    expect(result!.report.verification?.complete).toBe(true);
    expect(result!.report.vision?.verifiedIds).toEqual(doc.slides.map((s) => s.id));
    expect(visualAssessmentOf(result!.report)?.aestheticScore).toBeNull();
    expect(visualAssessmentOf(result!.report)?.verdict).toBe('not-assessed');
    expect(result!.report.capture.slidesCaptured).toBe(2);
    expect(result!.report.capture.slidesTotal).toBe(2);
  });

  it('keeps DOM verification valid when the image capture is unavailable, and says so', () => {
    const doc = deck(1);
    const session = new RenderedDeckSession();
    session.sync([{ id: doc.slides[0].id, content: doc.slides[0] }]);
    session.record(doc.slides[0].id, {
      evidence: evidence(doc.slides[0].id),
      capture: { available: false, reason: 'unsupported', width: 1280, height: 720, warnings: [] },
    }, session.hashOf(doc.slides[0].id) ?? undefined);

    const result = buildInAppQualityReport({ doc, session, critic: NO_CRITIC });
    expect(result!.final).toBe(true);
    expect(result!.report.capture.slidesCaptured).toBe(0);
    expect(result!.report.capture.unavailable[0]).toMatchObject({ slideId: doc.slides[0].id, reason: 'unsupported' });
    expect(result!.report.notes.join(' ')).toContain('No slide image could be captured');
  });

  it('is not final while a modified slide waits for reinspection', () => {
    const doc = deck();
    const session = new RenderedDeckSession();
    recordAll(session, doc);
    doc.slides[0].name = 'Changed after inspection';
    session.sync(doc.slides.map((s) => ({ id: s.id, content: s })));

    const result = buildInAppQualityReport({ doc, session, critic: NO_CRITIC });
    expect(result).not.toBeNull();
    expect(result!.final).toBe(false);
    expect(result!.report.quality?.pass).toBe(false);
    expect(result!.report.vision?.slide[doc.slides[0].id]?.state).toBe('skipped');
    expect(result!.report.vision?.verifiedIds).not.toContain(doc.slides[0].id);
  });

  it('marks a slide skipped when no evidence exists for its current content', () => {
    const doc = deck(2);
    const session = new RenderedDeckSession();
    session.sync(doc.slides.map((s) => ({ id: s.id, content: s })));
    session.record(doc.slides[0].id, {
      evidence: evidence(doc.slides[0].id),
      capture: CAPTURED,
    }, session.hashOf(doc.slides[0].id) ?? undefined);

    const result = buildInAppQualityReport({ doc, session, critic: NO_CRITIC });
    expect(result!.final).toBe(false);
    expect(result!.report.vision?.slide[doc.slides[1].id]?.state).toBe('skipped');
    expect(result!.report.vision?.skippedIds).toContain(doc.slides[1].id);
  });

  it('carries a stop reason into the persisted blocks', () => {
    const doc = deck();
    const session = new RenderedDeckSession();
    recordAll(session, doc);
    const result = buildInAppQualityReport({ doc, session, critic: NO_CRITIC, stoppedBy: 'wall_clock' });
    expect(result!.final).toBe(false);
    expect(result!.report.vision?.stoppedBy).toBe('wall_clock');
    expect(result!.report.verification?.stoppedBy).toBe('wall_clock');
  });
});

describe('UI state mapping', () => {
  it('never renders missing evidence as verified', () => {
    expect(slideVerificationViews(null, ['s1'])).toEqual([
      { slideId: 's1', state: 'unassessed', detail: 'not assessed' },
    ]);
  });

  it('maps each stored verdict to a distinguishable state', () => {
    const doc = deck(2);
    const session = new RenderedDeckSession();
    recordAll(session, doc);
    doc.slides[1].name = 'Changed';
    session.sync(doc.slides.map((s) => ({ id: s.id, content: s })));
    const result = buildInAppQualityReport({ doc, session, critic: NO_CRITIC })!;

    const views = slideVerificationViews(result.report, doc.slides.map((s) => s.id));
    expect(views[0]).toMatchObject({ slideId: doc.slides[0].id, state: 'verified' });
    expect(views[1]).toMatchObject({ slideId: doc.slides[1].id, state: 'skipped' });
    expect(views[1].detail).not.toBe('');
  });

  it('surfaces the measured defect instead of a generic label', () => {
    const report = {
      inspected: 1,
      passes: 0,
      resolved: 0,
      remaining: 1,
      notes: [],
      vision: {
        budget: { total: 2, initial: 1, reinspect: 1, initialUsed: 1, reinspectUsed: 0, remaining: 1 },
        slide: { s1: { state: 'flagged', version: 1 } },
        verifiedIds: [],
        unverifiedIds: ['s1'],
        skippedIds: [],
        stoppedBy: null,
      },
      verification: { complete: true, coverage: 0, stoppedBy: null },
      quality: {
        pass: false,
        minSlideScore: null,
        tier1Failures: ['s1'],
        reasons: ['slide s1: the footer is clipped by the slide edge'],
      },
    } as unknown as QualityReport;

    expect(slideVerificationViews(report, ['s1'])[0]).toEqual({
      slideId: 's1',
      state: 'flagged',
      detail: 'the footer is clipped by the slide edge',
    });
  });

  it('headlines coverage and states that aesthetic quality was not assessed', () => {
    const doc = deck(2);
    const session = new RenderedDeckSession();
    recordAll(session, doc);
    const result = buildInAppQualityReport({ doc, session, critic: NO_CRITIC })!;
    const headline = verificationHeadline(result.report);
    expect(headline).toContain('2/2 slides verified');
    expect(headline).toContain('aesthetic quality not assessed');
  });
});

describe('report typing safety', () => {
  it('keeps the non-§10 blocks readable through the defensive readers', () => {
    const doc = deck(1);
    const session = new RenderedDeckSession();
    recordAll(session, doc);
    const report: QualityReport = buildInAppQualityReport({ doc, session, critic: NO_CRITIC })!.report;
    expect(visualAssessmentOf(report)?.method).toBe('deterministic-composition');
    expect(visualAssessmentOf(null)).toBeNull();
  });
});

// ─── the composition gate ────────────────────────────────────────────────────
// A slide can be measured on a real layout and pass every structural check —
// it fits, nothing overflows, it settled — and still be visually empty. These
// tests pin the gate that turns such a slide from "verified" into "flagged",
// and pin the fact that a composed slide is NOT flagged.

const TEXT_ONLY_HTML = [
  '<section class="intro">',
  '<h1 class="title">The water cycle and why it matters</h1>',
  '<p class="lead">Water moves between the ocean, the atmosphere and the land in one continuous loop that has shaped this planet for billions of years.</p>',
  '<p class="body">Evaporation lifts vapour from warm surfaces, condensation gathers that vapour into cloud, and precipitation returns it to the ground below where the whole journey begins again the moment the sun rises.</p>',
  '</section>',
].join('');

const TEXT_ONLY_CSS = [
  '.title { font-size: 60px; line-height: 1.05; }',
  '.lead { font-size: 26px; line-height: 1.5; }',
  '.body { font-size: 22px; line-height: 1.6; }',
].join('\n');

const DRAWN_HTML = [
  '<section class="cycle">',
  '<h1 class="title">The water cycle</h1>',
  '<svg viewBox="0 0 400 200" role="img" aria-label="a drawn loop">',
  '<rect x="0" y="0" width="400" height="200"></rect>',
  '<circle cx="100" cy="100" r="40"></circle>',
  '<path d="M140 100 L300 100"></path>',
  '</svg>',
  '<p class="caption">A drawn loop</p>',
  '</section>',
].join('');

const DRAWN_CSS = '.title { font-size: 56px; } .caption { font-size: 20px; }';

function sceneDeck(): ReturnType<typeof deck> {
  const doc = createPresentation('Composition deck');
  doc.slides = [createSlide('Text only'), createSlide('Drawn')];
  doc.slides[0].source = { html: TEXT_ONLY_HTML, css: TEXT_ONLY_CSS, js: '', sourceVersion: 1 };
  doc.slides[1].source = { html: DRAWN_HTML, css: DRAWN_CSS, js: '', sourceVersion: 1 };
  return doc;
}

function recordScenes(session: RenderedDeckSession, doc: ReturnType<typeof sceneDeck>): void {
  session.sync(doc.slides.map((s) => ({ id: s.id, content: s })));
  const [plain, drawn] = doc.slides;
  session.record(plain.id, {
    evidence: evidence(plain.id, {
      authoring: 'source',
      content: {
        textBlocks: 3, mediaBlocks: 0, paintedShapes: 0, characters: 380,
        hiddenElements: 0, detachedElements: 0, offscreenElements: 0,
      },
    }),
    capture: CAPTURED,
  }, session.hashOf(plain.id) ?? undefined);
  session.record(drawn.id, {
    evidence: evidence(drawn.id, {
      authoring: 'source',
      content: {
        textBlocks: 2, mediaBlocks: 1, paintedShapes: 2, characters: 40,
        hiddenElements: 0, detachedElements: 0, offscreenElements: 0,
      },
    }),
    capture: CAPTURED,
  }, session.hashOf(drawn.id) ?? undefined);
}

describe('the composition gate', () => {
  it('flags a slide that measured cleanly but has nothing drawn on it', () => {
    const doc = sceneDeck();
    const session = new RenderedDeckSession();
    recordScenes(session, doc);

    const result = buildInAppQualityReport({ doc, session, critic: NO_CRITIC })!;
    const [plain, drawn] = doc.slides;

    expect(result.report.vision?.slide[plain.id]?.state).toBe('flagged');
    expect(result.report.vision?.slide[drawn.id]?.state).toBe('verified');
    expect(result.report.vision?.verifiedIds).not.toContain(plain.id);
    expect(result.final).toBe(false);
    expect(result.report.notes.join(' ')).toMatch(/visually empty/);
    expect(result.visualQuality.findings.some((f) => f.kind === 'text-only-slide' && f.scope === plain.id)).toBe(true);
    expect(result.visualQuality.findings.some((f) => f.kind === 'text-only-slide' && f.scope === drawn.id)).toBe(false);
  });

  it('does not flag a slide the evidence shows is composed', () => {
    const doc = sceneDeck();
    const session = new RenderedDeckSession();
    recordScenes(session, doc);
    const result = buildInAppQualityReport({ doc, session, critic: NO_CRITIC })!;
    const drawnId = doc.slides[1].id;
    expect(result.report.vision?.slide[drawnId]?.state).toBe('verified');
  });

  it('never condemns a slide on the document alone: evidence must agree', () => {
    const doc = sceneDeck();
    const session = new RenderedDeckSession();
    recordScenes(session, doc);
    const plain = doc.slides[0];
    // The rendered slide actually painted a panel, even though the document
    // model does not describe one. The evidence wins — no flag.
    session.record(plain.id, {
      evidence: evidence(plain.id, {
        authoring: 'source',
        content: {
          textBlocks: 3, mediaBlocks: 0, paintedShapes: 1, characters: 380,
          hiddenElements: 0, detachedElements: 0, offscreenElements: 0,
        },
      }),
      capture: CAPTURED,
    }, session.hashOf(plain.id) ?? undefined);

    const result = buildInAppQualityReport({ doc, session, critic: NO_CRITIC })!;
    expect(result.report.vision?.slide[plain.id]?.state).toBe('verified');
  });

  it('does not flag a small, short slide just for being text-led', () => {
    const doc = deck(1);
    const session = new RenderedDeckSession();
    recordAll(session, doc);
    const result = buildInAppQualityReport({ doc, session, critic: NO_CRITIC })!;
    expect(result.final).toBe(true);
    expect(result.report.vision?.slide[doc.slides[0].id]?.state).toBe('verified');
  });
});
