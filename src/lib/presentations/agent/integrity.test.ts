import { describe, expect, it } from 'vitest';
import { sanitizeSlideSource, slideSourceScope } from '../custom-code';
import { createPresentation, SlideSchema, type Slide } from '../schema';
import { buildDeterministicBlueprint } from './architect';
import {
  buildDeterministicRepairOps,
  inspectDeckIntegrity,
  verifyCompletion,
} from './integrity';
import { runPipeline } from './pipeline';

function validSceneSource(title: string, subtitle = 'Measured operational summary for the deck.'): {
  html: string;
  css: string;
  js: string;
  sourceVersion: number;
} {
  return {
    html: `<section class="r1-stage r1-scene"><header class="r1-header-block"><span class="r1-eyebrow">Section</span><h1 class="r1-title">${title}</h1><p class="r1-subtitle">${subtitle}</p></header><div class="r1-grid-2"><article class="r1-card"><h2 class="r1-body">Observation One</h2></article><article class="r1-card"><h2 class="r1-body">Observation Two</h2></article></div></section>`,
    css: `.r1-scene { padding: 48px 56px; }\n.r1-title { font-size: 56px; color: #F8FAFC; }\n.r1-subtitle { font-size: 20px; color: #94A3B8; }`,
    js: '',
    sourceVersion: 1,
  };
}

function makeSlide(
  id: string,
  name: string,
  source?: { html: string; css: string; js: string; sourceVersion: number },
  sanitize = false,
): Slide {
  const effectiveSource =
    sanitize && source
      ? (() => {
          const san = sanitizeSlideSource(source, slideSourceScope(id));
          return san.ok ? { ...san.value, sourceVersion: 1 } : source;
        })()
      : source;
  return SlideSchema.parse({
    id,
    name,
    elements: [],
    ...(effectiveSource ? { source: effectiveSource } : {}),
  });
}

describe('integrity inspection & completion verification', () => {
  it('flags empty slides in the middle and tail of a generated deck as blocking', () => {
    const base = createPresentation('Audit Deck');
    const s1 = makeSlide('s1', 'Cover', validSceneSource('Opening Claim'));
    const s2 = makeSlide('s2', 'Empty Middle');
    const s3 = makeSlide('s3', 'Empty Tail');
    const doc = { ...base, slides: [s1, s2, s3] };

    const report = inspectDeckIntegrity(doc, { expectedSlides: 3, isDeckGeneration: true });
    expect(report.complete).toBe(false);
    expect(report.emptySlideIds).toEqual(['s2', 's3']);
    expect(report.blockingIssues.some((i) => i.code === 'empty-slide' && i.slideId === 's2')).toBe(true);
    expect(report.blockingIssues.some((i) => i.code === 'empty-slide' && i.slideId === 's3')).toBe(true);
  });

  it('detects hidden roots, unbalanced markup/CSS, oversized dimensions, and text overflow', () => {
    const base = createPresentation('Defect Showcase');
    const s1 = makeSlide('s1', 'Hidden', {
      html: `<section class="r1-scene"><h1>Hidden</h1><p>Should not pass blank root check.</p></section>`,
      css: `.r1-scene { opacity: 0; }`,
      js: '',
      sourceVersion: 1,
    });
    const longBody = 'Evidence point '.repeat(120);
    const s2 = makeSlide('s2', 'Broken', {
      html: `<section class="r1-scene"><h1>Broken</h1><p>Unclosed CSS.</p></section>`,
      css: `.r1-scene { width: 1800px;`,
      js: '',
      sourceVersion: 1,
    });
    const s3 = makeSlide('s3', 'Overflow', {
      html: `<section class="r1-scene"><h1>Overflow</h1><p>${longBody}</p></section>`,
      css: `.r1-scene { width: 100vw; padding: 48px; } h1 { font-size: 56px; }`,
      js: '',
      sourceVersion: 1,
    });
    const doc = { ...base, slides: [s1, s2, s3] };

    const report = inspectDeckIntegrity(doc, { expectedSlides: 3, isDeckGeneration: true });
    expect(report.complete).toBe(false);
    const codes = new Set(report.blockingIssues.map((i) => i.code));
    expect(codes.has('blank-root')).toBe(true);
    expect(codes.has('broken-source')).toBe(true);
    expect(codes.has('source-oversized')).toBe(true);
    expect(codes.has('source-text-overflow')).toBe(true);
  });

  it('repairs empty middle slides and missing trailing slides using buildDeterministicRepairOps', () => {
    const base = createPresentation('Solar Microgrids');
    const blueprint = buildDeterministicBlueprint({
      intent: 'Create a 4-slide presentation about Solar Microgrids',
      doc: base,
    });
    const s1 = makeSlide('s1', 'Cover', validSceneSource('Solar Microgrids'), true);
    const s2 = makeSlide('s2', 'Empty Gap');
    const partialDoc = { ...base, slides: [s1, s2] };

    const initial = verifyCompletion(partialDoc, { expectedSlides: 4, isDeckGeneration: true });
    expect(initial.complete).toBe(false);
    expect(initial.emptySlideIds).toEqual(['s2']);
    expect(initial.missingSlideNumbers).toEqual([3, 4]);

    const { ops, repairedSlideIds } = buildDeterministicRepairOps({
      doc: partialDoc,
      integrity: initial,
      blueprint,
      intent: 'Create a 4-slide presentation about Solar Microgrids',
    });
    expect(repairedSlideIds).toContain('s2');
    expect(ops.length).toBeGreaterThanOrEqual(3);

    const applied = runPipeline(partialDoc, ops, '');
    expect(applied.ok, applied.ok ? '' : JSON.stringify(applied.errors)).toBe(true);
    if (!applied.ok) return;

    const after = verifyCompletion(applied.document, {
      expectedSlides: 4,
      isDeckGeneration: true,
      repairedSlides: repairedSlideIds,
    });
    expect(after.complete).toBe(true);
    expect(after.emptySlideIds).toEqual([]);
    expect(after.missingSlideNumbers).toEqual([]);
    expect(after.actualSlides).toBe(4);
  });

  it('flags thin sparse slides as warnings and banned placeholder copy as blocking issues, repairing boilerplate safely', () => {
    const base = createPresentation('Thermal Systems');
    const blueprint = buildDeterministicBlueprint({
      intent: 'Create a 3-slide presentation about Thermal Systems',
      doc: base,
    });
    const s1 = makeSlide('s1', 'Cover', validSceneSource('Thermal Systems'), true);
    const s2Thin = makeSlide(
      's2',
      'Sparse Slide',
      {
        html: '<section class="r1-stage"><h2>Brief</h2><p>Almost empty.</p></section>',
        css: '.r1-stage{padding:40px}',
        js: '',
        sourceVersion: 1,
      },
      true,
    );
    const s3Placeholder = makeSlide(
      's3',
      'Placeholder Slide',
      validSceneSource('Core transformation pathway', 'Feedback stabilization & control for the module....'),
      true,
    );
    const partial = { ...base, slides: [s1, s2Thin, s3Placeholder] };

    const report = inspectDeckIntegrity(partial, { expectedSlides: 3, isDeckGeneration: true });
    expect(report.complete).toBe(false);
    const blockingCodes = new Set(report.blockingIssues.map((i) => i.code));
    const warningCodes = new Set(report.warnings.map((i) => i.code));
    expect(warningCodes.has('thin-scene')).toBe(true);
    expect(blockingCodes.has('placeholder-copy')).toBe(true);

    const { ops, repairedSlideIds } = buildDeterministicRepairOps({
      doc: partial,
      integrity: report,
      blueprint,
      intent: 'Create a 3-slide presentation about Thermal Systems',
    });
    expect(repairedSlideIds).toContain('s3');

    const applied = runPipeline(partial, ops, '');
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;

    const after = verifyCompletion(applied.document, {
      expectedSlides: 3,
      isDeckGeneration: true,
      repairedSlides: repairedSlideIds,
    });
    expect(after.complete).toBe(true);
  });
});
