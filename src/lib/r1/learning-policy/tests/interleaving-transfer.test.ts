import { describe, expect, it } from 'vitest';
import {
  decidePracticeMix,
  interleaveSpan,
} from '@/lib/r1/learning-policy/interleaving-policy';
import {
  transferStageFor,
  transferTaskType,
  transferTaskTypeFor,
} from '@/lib/r1/learning-policy/transfer-policy';

describe('practice mix', () => {
  it('stays blocked early with low interleaving and low mastery', () => {
    const mix = decidePracticeMix({ interleavingStrength: 0.2, stageNumber: 1, masteryPct: 30 });
    expect(mix.interleaved).toBe(false);
    expect(mix.ratio).toBeLessThan(0.35);
  });

  it('interleaves heavily for retrieval_reinforcer-style strength at stage 3', () => {
    const mix = decidePracticeMix({ interleavingStrength: 0.8, stageNumber: 3, masteryPct: 70 });
    expect(mix.interleaved).toBe(true);
    expect(mix.ratio).toBeGreaterThanOrEqual(0.7);
  });

  it('ratio is monotonic in interleaving strength and mastery', () => {
    const low = decidePracticeMix({ interleavingStrength: 0.3, stageNumber: 2, masteryPct: 40 });
    const high = decidePracticeMix({ interleavingStrength: 0.6, stageNumber: 2, masteryPct: 80 });
    expect(high.ratio).toBeGreaterThan(low.ratio);
  });

  it('interleaveSpan stays in [2, 4]', () => {
    expect(interleaveSpan(0)).toBe(2);
    expect(interleaveSpan(1)).toBe(4);
  });
});

describe('transfer ladder', () => {
  it('transfer_specialist reaches the ladder at mastery 40; foundational_builder does not', () => {
    expect(
      transferStageFor({ profile: 'transfer_specialist', masteryPct: 40, transferFrequency: 0.6 })
    ).toBeGreaterThanOrEqual(1);
    expect(
      transferStageFor({ profile: 'foundational_builder', masteryPct: 40, transferFrequency: 0.6 })
    ).toBe(0);
  });

  it('reaches stage 3 only at high mastery with high transfer frequency', () => {
    expect(
      transferStageFor({ profile: 'mastery_challenger', masteryPct: 95, transferFrequency: 1 })
    ).toBe(3);
  });

  it('maps stages to task types deterministically', () => {
    expect(transferTaskTypeFor(0)).toBe('none');
    expect(transferTaskTypeFor(1)).toBe('context_change');
    expect(transferTaskTypeFor(2)).toBe('analogical');
    expect(transferTaskTypeFor(3)).toBe('open_application');
    expect(transferTaskType({ profile: 'transfer_specialist', masteryPct: 40, transferFrequency: 0.6 })).toBe(
      'context_change'
    );
  });
});