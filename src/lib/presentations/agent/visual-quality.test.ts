import { describe, expect, it } from 'vitest';
import { createPresentation, textFromString, type Presentation, type TextContent } from '../schema';
import { runPipeline } from './pipeline';
import type { AgentOp } from './ops-schema';
import { analyzeVisualQuality } from './visual-quality';
import type { RenderedSlideEvidence } from '../render-inspection';

function text(value: string, fontSize: number, color = '#111111'): TextContent {
  const base = textFromString(value);
  return {
    ...base,
    paragraphs: base.paragraphs.map((p) => ({
      ...p,
      runs: p.runs.map((r) => ({ ...r, fontSize, color })),
    })),
  };
}

function build(ops: AgentOp[]): Presentation {
  const result = runPipeline(createPresentation('visual quality'), ops, '');
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.document;
}

/** Three clean slides: heading + body, aligned to the 8px grid. */
function cleanDeck(): Presentation {
  const ops: AgentOp[] = [];
  for (let i = 1; i <= 3; i += 1) {
    ops.push(
      { op: 'create_slide', ref: `s${i}`, name: `Slide ${i}` },
      {
        op: 'add_element', slideRef: `s${i}`, kind: 'heading', ref: `h${i}`,
        x: 96, y: 96, w: 880, h: 120, props: { text: text(`Heading ${i}`, 56) },
      },
      {
        op: 'add_element', slideRef: `s${i}`, kind: 'paragraph', ref: `b${i}`,
        x: 96, y: 288, w: 880, h: 160, props: { text: text('A readable body paragraph that explains the idea clearly.', 24) },
      },
    );
  }
  return build(ops);
}

describe('deterministic composition analysis', () => {
  it('measures a clean deck without inventing a score or a pass', () => {
    const report = analyzeVisualQuality(cleanDeck());
    expect(report.deck.slideCount).toBe(3);
    expect(report.slides).toHaveLength(3);
    expect(report.slides[0].maxFontPx).toBe(56);
    expect(report.slides[0].minBodyPx).toBe(24);
    expect(report.slides[0].hasHeading).toBe(true);
    expect(report.aestheticScore).toBeNull();
    expect(report.visualVerdict).toBe('not-assessed');
  });

  it('flags body text below the 18px floor', () => {
    const deck = build([
      { op: 'create_slide', ref: 's', name: 'Tiny' },
      {
        op: 'add_element', slideRef: 's', kind: 'heading', ref: 'h',
        x: 96, y: 96, w: 880, h: 120, props: { text: text('Heading', 56) },
      },
      {
        op: 'add_element', slideRef: 's', kind: 'paragraph', ref: 'b',
        x: 96, y: 288, w: 880, h: 120, props: { text: text('Too small to read when projected.', 12) },
      },
    ]);
    const report = analyzeVisualQuality(deck);
    const finding = report.findings.find((f) => f.kind === 'tiny-body-text');
    expect(finding).toBeTruthy();
    expect(finding!.level).toBe('attention');
    expect(finding!.measured).toMatchObject({ minBodyPx: 12, floorPx: 18 });
  });

  it('flags an element that leaves the 1280×720 slide', () => {
    const deck = build([
      { op: 'create_slide', ref: 's', name: 'Out' },
      {
        op: 'add_element', slideRef: 's', kind: 'heading', ref: 'h',
        x: 1120, y: 96, w: 600, h: 120, props: { text: text('Past the edge', 48) },
      },
    ]);
    const report = analyzeVisualQuality(deck);
    const finding = report.findings.find((f) => f.kind === 'element-outside-slide');
    expect(finding).toBeTruthy();
    expect(finding!.level).toBe('attention');
    expect(finding!.measured).toMatchObject({ right: 1720, bottom: 216 });
  });

  it('measures WCAG contrast rather than trusting the colour choice', () => {
    const deck = build([
      { op: 'create_slide', ref: 's', name: 'Low contrast' },
      {
        op: 'add_element', slideRef: 's', kind: 'heading', ref: 'h',
        x: 96, y: 96, w: 880, h: 120, props: { text: text('Almost invisible', 56, '#eeeeee') },
      },
    ]);
    const report = analyzeVisualQuality(deck);
    const finding = report.findings.find((f) => f.kind === 'low-contrast-text');
    expect(finding).toBeTruthy();
    expect(finding!.measured?.contrast).toBeLessThan(4.5);
  });

  it('flags the same structural signature repeated three times', () => {
    const deck = build([
      { op: 'create_slide', ref: 'a', name: 'A' },
      { op: 'add_element', slideRef: 'a', kind: 'heading', ref: 'a-h', x: 96, y: 96, w: 600, h: 120, props: { text: text('One', 56) } },
      { op: 'add_element', slideRef: 'a', kind: 'paragraph', ref: 'a-b', x: 96, y: 280, w: 600, h: 120, props: { text: text('Body one', 24) } },
      { op: 'create_slide', ref: 'b', name: 'B' },
      { op: 'add_element', slideRef: 'b', kind: 'heading', ref: 'b-h', x: 96, y: 96, w: 600, h: 120, props: { text: text('Two', 56) } },
      { op: 'add_element', slideRef: 'b', kind: 'paragraph', ref: 'b-b', x: 96, y: 280, w: 600, h: 120, props: { text: text('Body two', 24) } },
      { op: 'create_slide', ref: 'c', name: 'C' },
      { op: 'add_element', slideRef: 'c', kind: 'heading', ref: 'c-h', x: 96, y: 96, w: 600, h: 120, props: { text: text('Three', 56) } },
      { op: 'add_element', slideRef: 'c', kind: 'paragraph', ref: 'c-b', x: 96, y: 280, w: 600, h: 120, props: { text: text('Body three', 24) } },
    ]);
    const report = analyzeVisualQuality(deck);
    expect(report.deck.longestRepeatRun).toBe(3);
    expect(report.findings.some((f) => f.kind === 'repeated-layout')).toBe(true);
    expect(report.findings.some((f) => f.kind === 'no-heading')).toBe(false);
  });

  it('uses rendered evidence for asset facts but not for taste', () => {
    const deck = cleanDeck();
    const slideId = deck.slides[1].id;
    const evidence = {
      slideId,
      present: true,
      laidOut: true,
      available: true,
      width: 1280,
      height: 720,
      aspectRatio: 1280 / 720,
      aspectOk: true,
      authoring: 'structured',
      content: { textBlocks: 2, mediaBlocks: 0, paintedShapes: 0, characters: 40, hiddenElements: 0, detachedElements: 0, offscreenElements: 0 },
      hasMeaningfulContent: true,
      hasVisibleBackground: false,
      assets: { total: 1, loaded: 0, failed: ['/media/x.png'], pending: [], backgroundImages: 0 },
      animation: { status: 'settled', pending: 0, total: 0, settled: true, waitedMs: 0 },
      defects: [],
      ok: false,
    } as RenderedSlideEvidence;

    const report = analyzeVisualQuality(deck, new Map([[slideId, evidence]]));
    expect(report.findings.some((f) => f.kind === 'missing-asset' && f.scope === slideId)).toBe(true);
    expect(report.slides[1].rendered?.assetsFailed).toBe(1);
    expect(report.aestheticScore).toBeNull();
  });
});

describe('honesty about what was not measured', () => {
  it('reports aesthetic, narrative, image and chart judgement as not assessable', () => {
    const report = analyzeVisualQuality(cleanDeck());
    const aspects = report.notAssessable.map((n) => n.aspect);
    expect(aspects).toEqual(expect.arrayContaining([
      'aesthetic-quality', 'narrative-coherence', 'image-relevance', 'chart-clarity',
    ]));
    expect(report.notAssessable.every((n) => n.reason.length > 20)).toBe(true);
  });

  it('never emits a numeric aesthetic score', () => {
    const report = analyzeVisualQuality(build([
      { op: 'create_slide', ref: 's', name: 'Sparse' },
      { op: 'add_element', slideRef: 's', kind: 'paragraph', ref: 'p', x: 96, y: 96, w: 240, h: 40, props: { text: text('Hi', 24) } },
    ]));
    expect(report.aestheticScore).toBeNull();
    expect(JSON.stringify(report)).not.toMatch(/"score"\s*:\s*\d/);
  });
});