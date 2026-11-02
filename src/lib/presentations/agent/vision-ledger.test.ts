import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FIX_RESERVE_MS,
  DEFAULT_VISION_CALL_P95_MS,
  MAX_CALLS_PER_TURN,
  MAX_REPAIR_ITERATIONS,
  VisionLedger,
} from './vision-ledger';

function ledger(n: number, extra: Partial<ConstructorParameters<typeof VisionLedger>[0]> = {}) {
  const slideIds = Array.from({ length: n }, (_, i) => `s${i + 1}`);
  return new VisionLedger({ slideIds, ...extra });
}

function ok(version = 0) {
  return { version, ok: true, available: true, settled: true, defects: [] };
}

function bad(detail = 'a defect', version = 0) {
  return { version, ok: false, available: true, settled: true, defects: [{ kind: 'blank', detail }] };
}

describe('exact §5 budget arithmetic', () => {
  it.each([
    [1, 1], [2, 1], [3, 2], [4, 2], [5, 3], [10, 5], [15, 8], [20, 10], [21, 11], [50, 25],
  ])('N=%i → initial %i + reinspect ⌈0.5N⌉', (n, reinspect) => {
    const l = ledger(n);
    expect(l.initial).toBe(n);
    expect(l.reinspect).toBe(reinspect);
    expect(l.total).toBe(n + reinspect); // NOT 1.5N: differs at odd N
  });

  it('N=21 is 32 — the exact pool, not a truncated 1.5N', () => {
    const l = ledger(21);
    expect(l.total).toBe(32);
    expect(l.total).not.toBe(Math.floor(21 * 1.5)); // 31 would be the truncation error
  });
});

describe('initial inspection', () => {
  it('spends one initial unit per slide and no reinspection units', () => {
    const l = ledger(4);
    for (const id of l.slideIds) l.record(id, ok(0));
    const { budget } = l.finalize().vision;
    expect(budget.initialUsed).toBe(4);
    expect(budget.reinspectUsed).toBe(0);
    expect(budget.remaining).toBe(budget.total - 4);
  });

  it('refuses to inspect beyond B_initial and reports skipped, not verified', () => {
    // No slide ids → no initial budget at all.
    const empty = new VisionLedger({ slideIds: [] });
    expect(empty.record('ghost', ok()).state).toBe('skipped');
    expect(empty.finalize().verification.complete).toBe(false);
  });

  it('does not charge the budget for an unmeasurable surface', () => {
    const l = ledger(2);
    const result = l.record('s1', { version: 0, ok: false, available: false });
    expect(result.spent).toBe('none');
    expect(l.used).toBe(0);
    // Never inspected is `skipped`, not a failing verdict: there was no claim.
    expect(l.finalize().finalStates.s1).toBe('skipped');
    expect(l.finalize().verification.complete).toBe(false);
  });
});

describe('versioning and stale invalidation', () => {
  it('treats the same version as a free cache hit', () => {
    const l = ledger(1);
    expect(l.record('s1', ok(0)).spent).toBe('initial');
    expect(l.record('s1', ok(0)).spent).toBe('cached');
    expect(l.used).toBe(1);
  });

  it('charges a reinspection for a new version', () => {
    const l = ledger(1);
    l.record('s1', ok(0));
    l.markModified('s1');
    const result = l.record('s1', ok(1));
    expect(result.spent).toBe('reinspect');
    expect(l.usedInitial).toBe(1);
    expect(l.usedReinspect).toBe(1);
  });

  it('invalidates a verified slide on any modification', () => {
    const l = ledger(2);
    l.record('s1', ok(0));
    l.record('s2', ok(0));
    expect(l.finalize().claim).toBe('all_verified');
    l.markModified('s1');
    const report = l.finalize();
    expect(report.finalStates.s1).toBe('unverified');
    expect(report.vision.slide.s1.state).toBe('stale_modified');
    expect(report.verifiedIds).toEqual(['s2']);
    expect(report.claim).toBe('partial');
    expect(report.verification.complete).toBe(false);
    expect(report.quality.pass).toBe(false);
  });

  it('restores verified only after a new call at the current version', () => {
    const l = ledger(1);
    l.record('s1', ok(0));
    l.markModified('s1');
    expect(l.finalize().finalStates.s1).toBe('unverified');
    l.record('s1', ok(1));
    expect(l.finalize().finalStates.s1).toBe('verified');
  });

  it('never lets an unsettled frame count as verified', () => {
    const l = ledger(1);
    l.record('s1', { version: 0, ok: true, available: true, settled: false });
    const report = l.finalize();
    expect(report.finalStates.s1).toBe('flagged');
    expect(report.quality.pass).toBe(false);
  });
});

describe('final report semantics', () => {
  it('separates verification completeness from quality pass', () => {
    const l = ledger(2);
    l.record('s1', ok(0));
    l.record('s2', bad('nothing visible was painted', 0));
    const report = l.finalize();
    expect(report.verification.complete).toBe(true); // both were inspected
    expect(report.quality.pass).toBe(false);         // one failed
    expect(report.claim).toBe('partial');
    expect(report.quality.tier1Failures).toEqual(['s2']);
    expect(report.quality.reasons.join(' ')).toMatch(/nothing visible was painted/);
  });

  it('is incomplete when a slide was never inspected', () => {
    const l = ledger(2);
    l.record('s1', ok(0));
    l.skip('s2');
    const report = l.finalize();
    expect(report.verification.complete).toBe(false);
    expect(report.verification.coverage).toBe(0.5);
    expect(report.vision.skippedIds).toEqual(['s2']);
    expect(report.claim).toBe('partial');
  });

  it('keeps every slide id in exactly one list', () => {
    const l = ledger(3);
    l.record('s1', ok(0));
    l.record('s2', bad('blank', 0));
    l.skip('s3');
    const { vision } = l.finalize();
    const all = [...vision.verifiedIds, ...vision.unverifiedIds, ...vision.skippedIds];
    expect(new Set(all).size).toBe(3);
    expect(all.sort()).toEqual(['s1', 's2', 's3']);
    for (const id of all) expect(vision.slide[id]).toBeTruthy();
  });

  it('never invents a slide score', () => {
    const l = ledger(1);
    l.record('s1', ok());
    expect(l.finalize().quality.minSlideScore).toBeNull();
  });
});

describe('per-turn planning and wall clock', () => {
  it('plans at most four calls per turn', () => {
    const l = ledger(10);
    const plan = l.planTurn();
    expect(plan.calls).toBe(MAX_CALLS_PER_TURN);
    expect(plan.initial.length).toBe(4);
    expect(plan.reinspect.length).toBe(0);
  });

  it('splits the turn between initial and reinspection quotas', () => {
    const l = ledger(4);
    for (const id of l.slideIds) l.record(id, ok(0));
    for (const id of l.slideIds) l.markModified(id);
    const plan = l.planTurn();
    // No initial work remains; the reinspection pool is ⌈0.5·4⌉ = 2.
    expect(plan.initial).toEqual([]);
    expect(plan.reinspect).toEqual(['s1', 's2']);
    expect(plan.calls).toBe(2);
  });

  it('drops reinspection before initial inspection when the reserve fails', () => {
    const l = ledger(10, {
      remainingMs: () => 2 * DEFAULT_VISION_CALL_P95_MS + DEFAULT_FIX_RESERVE_MS - 1,
    });
    l.record('s1', ok(0));
    l.markModified('s1');
    const plan = l.planTurn();
    expect(plan.reinspect).toEqual([]);
    expect(plan.initial.length).toBeLessThanOrEqual(1);
    expect(plan.calls).toBe(1);
  });

  it('stops with wall_clock when not even one call fits', () => {
    const l = ledger(5, { remainingMs: () => DEFAULT_FIX_RESERVE_MS - 1 });
    const plan = l.planTurn();
    expect(plan.calls).toBe(0);
    expect(plan.stoppedBy).toBe('wall_clock');
    expect(l.finalize().verification.stoppedBy).toBe('wall_clock');
    expect(l.finalize().verification.complete).toBe(false);
  });
});

describe('deterministic priority when the pool is short', () => {
  it('orders unresolved Layer-0 defects above role and plan flags', () => {
    const l = ledger(6, {
      roles: { s1: 'title', s2: 'body', s3: 'section', s4: 'closing', s5: 'body', s6: 'body' },
      layer0Defects: { s2: 1 },
      planFlagged: ['s6'],
      // Force a one-call turn by starving the wall clock.
      remainingMs: () => DEFAULT_VISION_CALL_P95_MS + DEFAULT_FIX_RESERVE_MS,
    });
    const plan = l.planTurn();
    expect(plan.initial).toEqual(['s2']); // 5×1 beats title/section/closing (2×)
  });

  it('breaks ties by slide index', () => {
    const l = ledger(4, {
      roles: { s1: 'title', s2: 'section', s3: 'closing', s4: 'body' },
      remainingMs: () => DEFAULT_VISION_CALL_P95_MS + DEFAULT_FIX_RESERVE_MS,
    });
    expect(l.planTurn().initial).toEqual(['s1']);
  });
});

describe('repair iterations are a loop bound, not currency', () => {
  it('allows 1 initial + 2 repair reinspections and no more', () => {
    // N=4 → reinspect pool ⌈0.5·4⌉ = 2, enough for two repair rounds on one slide.
    const l = ledger(4);
    l.record('s1', bad('defect', 0));
    // Repair 1.
    l.markModified('s1');
    l.beginRepair('s1');
    expect(l.record('s1', bad('still bad', 1)).spent).toBe('reinspect');
    // Repair 2.
    l.markModified('s1');
    l.beginRepair('s1');
    expect(l.record('s1', bad('still bad', 2)).spent).toBe('reinspect');
    // The loop bound is separate from the currency: a third repair attempt must
    // be refused by the loop, and the ledger would also refuse to charge a
    // third reinspection for a 2-unit pool.
    expect(l.repairIterations('s1')).toBe(MAX_REPAIR_ITERATIONS);
    expect(l.used).toBe(3);
    expect(l.finalize().finalStates.s1).toBe('flagged');
  });

  it('marks a repaired slide stale before it is re-measured', () => {
    const l = ledger(1);
    l.record('s1', ok(0));
    l.markModified('s1');
    expect(l.stateOf('s1')).toBe('stale_modified');
    expect(l.finalize().verification.complete).toBe(false);
  });
});