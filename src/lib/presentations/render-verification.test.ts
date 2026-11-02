import { describe, expect, it } from 'vitest';
import type { AnimationSettleResult, RenderDefect, RenderedSlideEvidence } from './render-inspection';
import { buildRenderVerification, renderVerificationViolations } from './render-verification';

const SETTLED: AnimationSettleResult = {
  status: 'settled', pending: 0, total: 0, settled: true, waitedMs: 0,
};
const TIMEOUT: AnimationSettleResult = {
  status: 'timeout', pending: 1, total: 1, settled: false, waitedMs: 4000,
};

function evidence(
  slideId: string,
  overrides: Partial<RenderedSlideEvidence> = {},
): RenderedSlideEvidence {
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
      textBlocks: 2, mediaBlocks: 0, paintedShapes: 0, characters: 24,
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

function defect(kind: RenderDefect['kind'], detail = 'a defect'): RenderDefect {
  return { kind, detail };
}

describe('refusing to claim what was not measured', () => {
  it('returns null when no shoe was laid out (jsdom, hidden panel)', () => {
    const unmeasured = evidence('s1', { available: false, laidOut: false, ok: false });
    expect(buildRenderVerification({ evidence: [unmeasured], slideIds: ['s1'] })).toBeNull();
  });

  it('returns null for an empty evidence set', () => {
    expect(buildRenderVerification({ evidence: [] })).toBeNull();
  });

  it('never invents a pass for evidence with no slide id', () => {
    const anonymous = evidence('', { available: true });
    expect(buildRenderVerification({ evidence: [anonymous] })).toBeNull();
  });
});

describe('a fully verified deck', () => {
  it('is complete, covers every slide and passes', () => {
    const result = buildRenderVerification({
      evidence: [evidence('s1'), evidence('s2'), evidence('s3')],
      slideIds: ['s1', 's2', 's3'],
    });
    expect(result).not.toBeNull();
    const { vision, verification, quality } = result!;
    expect(verification.complete).toBe(true);
    expect(verification.coverage).toBe(1);
    expect(quality.pass).toBe(true);
    expect(quality.minSlideScore).toBeNull();
    expect(vision.verifiedIds).toEqual(['s1', 's2', 's3']);
    expect(vision.unverifiedIds).toEqual([]);
    expect(vision.skippedIds).toEqual([]);
    expect(renderVerificationViolations(vision, verification, quality)).toEqual([]);
  });

  it('keeps the §10 budget arithmetic exact', () => {
    const ids = ['s1', 's2', 's3', 's4', 's5'];
    const result = buildRenderVerification({ evidence: ids.map((id) => evidence(id)), slideIds: ids })!;
    const { budget } = result.vision;
    expect(budget.N).toBe(5);
    expect(budget.initial).toBe(5);
    expect(budget.reinspect).toBe(3); // ⌈0.5·N⌉
    expect(budget.total).toBe(budget.initial + budget.reinspect);
    expect(budget.initialUsed).toBe(5);
    expect(budget.remaining).toBe(budget.total - budget.initialUsed - budget.reinspectUsed);
    expect(renderVerificationViolations(result.vision, result.verification, result.quality)).toEqual([]);
  });
});

describe('defects block a pass', () => {
  it('flags a blank slide and refuses to pass the deck', () => {
    const result = buildRenderVerification({
      evidence: [evidence('s1'), evidence('s2', { ok: false, defects: [defect('blank', 'nothing visible was painted')] })],
      slideIds: ['s1', 's2'],
    })!;
    expect(result.vision.slide.s2.state).toBe('flagged');
    expect(result.vision.unverifiedIds).toEqual(['s2']);
    expect(result.quality.pass).toBe(false);
    expect(result.quality.tier1Failures).toEqual(['s2']);
    expect(result.quality.reasons.join(' ')).toMatch(/nothing visible was painted/);
    expect(result.verification.complete).toBe(true); // it WAS verified — and failed
    expect(renderVerificationViolations(result.vision, result.verification, result.quality)).toEqual([]);
  });

  it('treats an unsettled animation as unverifiable, not as a pass', () => {
    const result = buildRenderVerification({
      evidence: [evidence('s1', { animation: TIMEOUT, ok: false, defects: [defect('animation-incomplete')] })],
      slideIds: ['s1'],
    })!;
    expect(result.verification.complete).toBe(false);
    expect(result.quality.pass).toBe(false);
    expect(result.vision.unverifiedIds).toEqual(['s1']);
  });

  it('marks slides with no evidence as skipped and incomplete', () => {
    const result = buildRenderVerification({
      evidence: [evidence('s1')],
      slideIds: ['s1', 's2'],
    })!;
    expect(result.vision.skippedIds).toEqual(['s2']);
    expect(result.verification.complete).toBe(false);
    expect(result.verification.coverage).toBe(0.5);
    expect(result.quality.pass).toBe(false);
    expect(renderVerificationViolations(result.vision, result.verification, result.quality)).toEqual([]);
  });

  it('marks evidence older than the document as stale_modified', () => {
    const result = buildRenderVerification({
      evidence: [evidence('s1', { slideVersion: 1 }), evidence('s2', { slideVersion: 3 })],
      slideIds: ['s1', 's2'],
      version: 3,
    })!;
    expect(result.vision.slide.s1.state).toBe('stale_modified');
    expect(result.vision.unverifiedIds).toEqual(['s1']);
    expect(result.quality.pass).toBe(false);
  });
});

describe('consistency guardrails', () => {
  it('catches a payload whose pass contradicts completeness', () => {
    const result = buildRenderVerification({ evidence: [evidence('s1')], slideIds: ['s1'] })!;
    const broken = { ...result.verification, complete: false };
    expect(renderVerificationViolations(result.vision, broken, result.quality).join(' ')).toMatch(
      /quality\.pass is true while verification\.complete is false/,
    );
  });

  it('catches an id listed with the wrong state and duplicated ids', () => {
    const result = buildRenderVerification({
      evidence: [evidence('s1'), evidence('s2', { ok: false, defects: [defect('blank')] })],
      slideIds: ['s1', 's2'],
    })!;
    const brokenVision = {
      ...result.vision,
      verifiedIds: [...result.vision.verifiedIds, 's2'],
      unverifiedIds: [...result.vision.unverifiedIds, 's2'],
    };
    const violations = renderVerificationViolations(brokenVision, result.verification, result.quality);
    expect(violations.join(' ')).toMatch(/appears in both/);
    expect(violations.join(' ')).toMatch(/s2 is in verifiedIds but its state is flagged/);
  });

  it('catches a broken budget total', () => {
    const result = buildRenderVerification({ evidence: [evidence('s1')], slideIds: ['s1'] })!;
    const broken = { ...result.vision, budget: { ...result.vision.budget, total: 99 } };
    expect(renderVerificationViolations(broken, result.verification, result.quality).join(' ')).toMatch(/budget\.total/);
  });
});