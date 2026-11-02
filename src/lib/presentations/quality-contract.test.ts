import { describe, expect, it } from 'vitest';
import { readQuality } from './quality-contract';
import type { QualityReport } from './quality-contract';

/** A payload every §10 block populated, as a future vision loop would emit it. */
function fullReport(): Record<string, unknown> {
  return {
    inspected: 6,
    passes: 4,
    resolved: 3,
    remaining: 1,
    notes: ['inspection clean', 'refinement pass 1 failed'],
    requirements: { checked: 5, unmet: ['a named source'] },
    vision: {
      budget: { N: 6, initial: 6, reinspect: 3, total: 9, initialUsed: 6, reinspectUsed: 2, remaining: 1 },
      slide: {
        s1: { state: 'verified', version: 7, lastCheckedAt: '2026-10-31T10:00:00.000Z' },
        s2: { state: 'stale_modified', version: 8 },
        s3: { state: 'skipped', version: 7 },
      },
      verifiedIds: ['s1'],
      unverifiedIds: ['s2'],
      skippedIds: ['s3'],
      stoppedBy: 'budget',
    },
    verification: { complete: false, coverage: 0.5, stoppedBy: 'budget' },
    quality: { pass: false, minSlideScore: 3.2, tier1Failures: ['overflow on s2'], reasons: ['incomplete_verification'] },
    publication: { status: 'partial_gaps', disclosureRequired: true, unverifiedIds: ['s2'] },
  };
}

describe('readQuality — §10 block passthrough', () => {
  it('copies every populated block verbatim', () => {
    const q = readQuality(fullReport());
    expect(q).not.toBeNull();
    expect(q).toMatchObject(fullReport());
  });

  it('keeps a base report with no new blocks working unchanged', () => {
    const q = readQuality({ passes: 2, remaining: 1, inspected: 5, notes: ['a'] });
    expect(q).toMatchObject({ passes: 2, remaining: 1, inspected: 5, notes: ['a'] });
    expect(q?.vision).toBeUndefined();
    expect(q?.verification).toBeUndefined();
    expect(q?.quality).toBeUndefined();
    expect(q?.publication).toBeUndefined();
    expect(q?.requirements).toBeUndefined();
  });

  it('returns null only when there is nothing object-shaped to read', () => {
    expect(readQuality(undefined)).toBeNull();
    expect(readQuality(null)).toBeNull();
    expect(readQuality('nope')).toBeNull();
    expect(readQuality(42)).toBeNull();
    expect(readQuality([1, 2, 3])).toBeNull();
  });

  it('keeps only the blocks that were actually present (partial payload)', () => {
    const q = readQuality({
      inspected: 1,
      verification: { complete: true, coverage: 1, stoppedBy: null },
    });
    expect(q?.vision).toBeUndefined();
    expect(q?.quality).toBeUndefined();
    expect(q?.publication).toBeUndefined();
    expect(q?.verification).toEqual({ complete: true, coverage: 1, stoppedBy: null });
  });
});

describe('readQuality — forward compatibility', () => {
  it('preserves unknown top-level fields a future contract may add', () => {
    const q = readQuality({ passes: 1, futureCounter: 9, futureBlock: { a: 1 } }) as unknown as Record<string, unknown>;
    expect(q.futureCounter).toBe(9);
    expect(q.futureBlock).toEqual({ a: 1 });
  });

  it('preserves unknown fields inside each known block', () => {
    const q = readQuality({
      vision: {
        budget: { N: 2, extraBudget: 'keep' },
        slide: { s1: { state: 'verified', version: 3, futureVerdictField: true } },
        futureVisionField: 7,
      },
      verification: { complete: true, coverage: 1, stoppedBy: null, futureVerification: 'x' },
      quality: { pass: true, minSlideScore: 4, tier1Failures: [], reasons: [], futureQuality: 1 },
      publication: { status: 'all_verified', disclosureRequired: false, unverifiedIds: [], futurePublication: 'y' },
    });
    const vision = q?.vision as unknown as Record<string, unknown>;
    const budget = vision.budget as Record<string, unknown>;
    const slide = vision.slide as Record<string, Record<string, unknown>>;
    expect(vision.futureVisionField).toBe(7);
    expect(budget.extraBudget).toBe('keep');
    expect(slide.s1.futureVerdictField).toBe(true);
    expect((q?.verification as unknown as Record<string, unknown>).futureVerification).toBe('x');
    expect((q?.quality as unknown as Record<string, unknown>).futureQuality).toBe(1);
    expect((q?.publication as unknown as Record<string, unknown>).futurePublication).toBe('y');
  });

  it('does not truncate notes or unmet requirements anymore', () => {
    const notes = ['n1', 'n2', 'n3', 'n4', 'n5'];
    const unmet = ['u1', 'u2', 'u3', 'u4', 'u5'];
    const q = readQuality({ notes, requirements: { checked: 9, unmet } });
    expect(q?.notes).toEqual(notes);
    expect(q?.requirements).toEqual({ checked: 9, unmet });
  });
});

describe('readQuality — never invents success', () => {
  it('does not coerce a non-boolean quality.pass into true', () => {
    expect(readQuality({ quality: { pass: 'true' } })?.quality?.pass).toBe(false);
    expect(readQuality({ quality: { pass: 1 } })?.quality?.pass).toBe(false);
    expect(readQuality({ quality: { pass: 'yes' } })?.quality?.pass).toBe(false);
    expect(readQuality({ quality: {} })?.quality?.pass).toBe(false);
  });

  it('does not coerce a non-boolean verification.complete into true', () => {
    expect(readQuality({ verification: { complete: 'yes', coverage: 1 } })?.verification?.complete).toBe(false);
    expect(readQuality({ verification: { complete: 1, coverage: 1 } })?.verification?.complete).toBe(false);
    expect(readQuality({ verification: {} })?.verification?.complete).toBe(false);
  });

  it('only reports pass when the payload literally said true', () => {
    expect(readQuality({ quality: { pass: true } })?.quality?.pass).toBe(true);
  });

  it('omits a publication block whose status is not a known verdict', () => {
    expect(readQuality({ publication: { status: 'ok', disclosureRequired: true } })?.publication).toBeUndefined();
    expect(readQuality({ publication: { disclosureRequired: true } })?.publication).toBeUndefined();
    expect(readQuality({ publication: { status: 'all_verified' } })?.publication?.status).toBe('all_verified');
  });

  it('under-reports coverage rather than trusting an out-of-range value', () => {
    expect(readQuality({ verification: { coverage: 1.5, complete: true } })?.verification?.coverage).toBe(0);
    expect(readQuality({ verification: { coverage: -0.2, complete: true } })?.verification?.coverage).toBe(0);
    expect(readQuality({ verification: { coverage: 0.75, complete: true } })?.verification?.coverage).toBe(0.75);
  });
});

describe('readQuality — invalid data is rejected, not passed through', () => {
  it('normalises non-numeric counters to 0', () => {
    const q = readQuality({ inspected: 'x', passes: null, resolved: {}, remaining: -3 });
    expect(q).toMatchObject({ inspected: 0, passes: 0, resolved: 0, remaining: 0 });
  });

  it('accepts numeric strings but never NaN', () => {
    expect(readQuality({ passes: '3', inspected: Number.NaN })?.passes).toBe(3);
    expect(readQuality({ passes: '3', inspected: Number.NaN })?.inspected).toBe(0);
  });

  it('drops a requirements block that is not an object', () => {
    expect(readQuality({ requirements: 5 })?.requirements).toBeUndefined();
    expect(readQuality({ requirements: { checked: '4', unmet: [1, 'keep', null] } })?.requirements).toEqual({
      checked: 4,
      unmet: ['keep'],
    });
  });

  it('keeps a requirements block even when nothing is unmet (checked is not discarded)', () => {
    expect(readQuality({ requirements: { checked: 4, unmet: [] } })?.requirements).toEqual({ checked: 4, unmet: [] });
  });

  it('drops only the slide entries with an unrecognised state', () => {
    const q = readQuality({
      vision: {
        slide: {
          good: { state: 'verified', version: 1 },
          bad: { state: 'probably-fine', version: 2 },
        },
      },
    });
    expect(Object.keys(q?.vision?.slide ?? {})).toEqual(['good']);
  });

  it('normalises an unrecognised stoppedBy to null without dropping the block', () => {
    const q = readQuality({
      vision: { verifiedIds: ['s1'], stoppedBy: 'nope' },
      verification: { complete: false, coverage: 0, stoppedBy: 'nope' },
    });
    expect(q?.vision?.stoppedBy).toBeNull();
    expect(q?.vision?.verifiedIds).toEqual(['s1']);
    expect(q?.verification?.stoppedBy).toBeNull();
  });

  it('treats a present-but-empty block as valid empty data, not as missing', () => {
    const q = readQuality({ vision: {}, verification: {}, quality: {} });
    expect(q?.vision).toBeDefined();
    expect(q?.vision?.verifiedIds).toEqual([]);
    expect(q?.vision?.stoppedBy).toBeNull();
    expect(q?.verification).toEqual({ complete: false, coverage: 0, stoppedBy: null });
    expect(q?.quality).toEqual({ pass: false, minSlideScore: null, tier1Failures: [], reasons: [] });
  });
});

describe('readQuality — existing workflow compatibility', () => {
  it('reads the exact shape the agent route emits today (base + requirements)', () => {
    const emitted: QualityReport = {
      inspected: 4,
      passes: 1,
      resolved: 2,
      remaining: 1,
      notes: ['refinement stopped: execution budget exhausted — keeping the validated result'],
      requirements: { checked: 3, unmet: ['mention the deadline'] },
    };
    expect(readQuality(emitted)).toEqual(emitted);
  });

  it('keeps the old tolerant contract for missing counters', () => {
    const q = readQuality({ passes: 2, remaining: 1, inspected: 5, notes: ['a'] });
    expect(q).toMatchObject({ passes: 2, remaining: 1, inspected: 5, resolved: 0 });
    expect(q?.requirements).toBeUndefined();
  });
});
