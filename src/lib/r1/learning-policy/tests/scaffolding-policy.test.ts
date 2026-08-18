import { describe, expect, it } from 'vitest';
import {
  masteryFadeDeltas,
  resolveScaffoldingMode,
  scaffoldingFadeProgress,
  supportLevel,
} from '@/lib/r1/learning-policy/scaffolding-policy';

describe('scaffolding fade progress', () => {
  it('is 0 before 60% of the fade threshold and 1 at threshold + 25', () => {
    expect(scaffoldingFadeProgress(0, 60)).toBe(0);
    expect(scaffoldingFadeProgress(85, 60)).toBeCloseTo(1, 5);
    expect(scaffoldingFadeProgress(100, 60)).toBe(1);
  });

  it('is monotonic in mastery', () => {
    let prev = -1;
    for (let m = 0; m <= 100; m += 5) {
      const v = scaffoldingFadeProgress(m, 70);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
});

describe('scaffolding mode resolution', () => {
  it('stays in full/partial support for a low-mastery guided learner', () => {
    const mode = resolveScaffoldingMode({
      profile: 'guided_scaffold',
      masteryPct: 30,
      scaffoldingLevel: 0.65,
    });
    expect(['full_example', 'partial_example']).toContain(mode);
  });

  it('fades past full support at mid mastery', () => {
    const mode = resolveScaffoldingMode({
      profile: 'guided_scaffold',
      masteryPct: 65,
      scaffoldingLevel: 0.4,
    });
    expect(['partial_example', 'completion', 'hint', 'independent']).toContain(mode);
    expect(mode).not.toBe('full_example');
  });

  it('reaches independence at high mastery', () => {
    const mode = resolveScaffoldingMode({
      profile: 'guided_scaffold',
      masteryPct: 95,
      scaffoldingLevel: 0.4,
    });
    expect(mode).toBe('independent');
  });

  it('a demonstrated independent learner earns independence regardless of classification', () => {
    const mode = resolveScaffoldingMode({
      profile: 'foundational_builder',
      masteryPct: 75,
      scaffoldingLevel: 0.6,
      independence: 90,
    });
    expect(mode).toBe('independent');
  });

  it('supportLevel orders the ladder from most to least support', () => {
    expect(supportLevel('full_example')).toBe(1);
    expect(supportLevel('independent')).toBe(0);
    expect(supportLevel('completion')).toBeGreaterThan(supportLevel('hint'));
  });
});

describe('mastery fade deltas', () => {
  it('mastery_challenger fades support almost immediately; guided_scaffold keeps it', () => {
    const challenger = masteryFadeDeltas('mastery_challenger', 40);
    const guided = masteryFadeDeltas('guided_scaffold', 40);
    expect(challenger.scaffolding_delta).toBeLessThan(guided.scaffolding_delta);
    expect(challenger.challenge_delta).toBeGreaterThan(guided.challenge_delta);
  });

  it('deltas stay in [-0.35, +0.25]', () => {
    for (const m of [0, 41, 87, 100]) {
      const d = masteryFadeDeltas('guided_scaffold', m);
      expect(d.scaffolding_delta).toBeGreaterThanOrEqual(-0.35);
      expect(d.scaffolding_delta).toBeLessThanOrEqual(0);
      expect(d.challenge_delta).toBeGreaterThanOrEqual(0);
      expect(d.challenge_delta).toBeLessThanOrEqual(0.25);
    }
  });
});