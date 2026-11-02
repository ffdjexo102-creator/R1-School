import { describe, expect, it } from 'vitest';
import { VisionLedger } from './vision-ledger';
import { runVisionRepairLoop } from './vision-repair';

function ledger(n = 4) {
  const ids = Array.from({ length: n }, (_, i) => `s${i + 1}`);
  return new VisionLedger({ slideIds: ids });
}

function ok(version: number) {
  return { version, ok: true, available: true, settled: true, defects: [] };
}

function bad(version: number, detail = 'content outside the viewport') {
  return { version, ok: false, available: true, settled: true, defects: [{ kind: 'content-outside-viewport', detail }] };
}

/** A ledger with every slide verified except s1, which is flagged. */
function flaggedDeck(n = 4) {
  const l = ledger(n);
  for (const id of l.slideIds) l.record(id, ok(0));
  // Re-record s1 as flagged at a new version (a repair was applied before the run).
  l.markModified('s1', 1);
  l.record('s1', bad(1));
  return l;
}

describe('repairing a concrete defect', () => {
  it('resolves a flagged slide and only then marks it verified', async () => {
    const l = flaggedDeck();
    const result = await runVisionRepairLoop({
      ledger: l,
      repair: async () => ({ operations: [{ op: 'resize_element' }], version: 2 }),
      inspect: async (_id, version) => ok(version),
    });

    expect(result.attempted).toEqual(['s1']);
    expect(result.repaired).toEqual(['s1']);
    expect(result.unresolved).toEqual([]);
    expect(l.stateOf('s1')).toBe('verified');
    // 4 initial calls + 1 reinspection when the deck was first flagged + 1
    // reinspection for the repaired slide.
    expect(l.usedInitial).toBe(4);
    expect(l.usedReinspect).toBe(2);
    expect(l.finalize().quality.pass).toBe(true);
  });

  it('uses a second attempt when the first repair does not fix it', async () => {
    // N=8 → reinspection pool 4: the initial flag + two repairs fit.
    const l = flaggedDeck(8);
    let count = 0;
    const result = await runVisionRepairLoop({
      ledger: l,
      repair: async () => ({ operations: [{ op: 'move_element' }], version: ++count + 1 }),
      inspect: async (_id, version) => (version === 3 ? ok(version) : bad(version)),
    });
    expect(result.attempted).toEqual(['s1']);
    expect(result.repaired).toEqual(['s1']);
    expect(l.repairIterations('s1')).toBe(2);
    expect(l.finalize().quality.pass).toBe(true);
  });

  it('gives up after the two-iteration loop bound', async () => {
    // N=8 → reinspection pool 4: enough for the initial flag + two repairs.
    const l = flaggedDeck(8);
    let count = 0;
    const result = await runVisionRepairLoop({
      ledger: l,
      repair: async () => ({ operations: [{ op: 'update_text' }], version: ++count + 1 }),
      inspect: async (_id, version) => bad(version, 'still broken'),
    });
    expect(result.attempted).toEqual(['s1']);
    expect(result.repaired).toEqual([]);
    expect(result.unresolved).toEqual(['s1']);
    expect(l.repairIterations('s1')).toBe(2);
    const report = l.finalize();
    expect(report.quality.pass).toBe(false);
    expect(report.verification.complete).toBe(true); // inspected, and failed
    expect(report.quality.tier1Failures).toEqual(['s1']);
  });
});

describe('an unverified repair never counts as success', () => {
  it('treats a repair with no re-inspection as unresolved and stale', async () => {
    const l = flaggedDeck();
    const result = await runVisionRepairLoop({
      ledger: l,
      repair: async () => ({ operations: [{ op: 'update_text' }], version: 2 }),
      inspect: async () => null,
    });
    expect(result.repaired).toEqual([]);
    expect(result.unresolved).toEqual(['s1']);
    expect(l.stateOf('s1')).toBe('stale_modified');
    const report = l.finalize();
    expect(report.verification.complete).toBe(false);
    expect(report.quality.pass).toBe(false);
    expect(report.vision.slide.s1.state).toBe('stale_modified');
  });

  it('does not clear a defect just because the repair was applied', async () => {
    const l = flaggedDeck();
    await runVisionRepairLoop({
      ledger: l,
      repair: async () => ({ operations: [{ op: 'update_text' }], version: 2 }),
      inspect: async (_id, version) => bad(version),
    });
    expect(l.stateOf('s1')).toBe('flagged');
  });
});

describe('budget and wall-clock stop conditions', () => {
  it('stops with budget when the reinspection pool is empty', async () => {
    // N=1 → reinspection pool ⌈0.5⌉ = 1. One repair is possible, not two.
    const l = ledger(1);
    l.record('s1', ok(0));
    l.markModified('s1', 1);
    l.record('s1', bad(1));
    expect(l.reinspectRemaining).toBe(0);

    const result = await runVisionRepairLoop({
      ledger: l,
      repair: async () => ({ operations: [], version: 2 }),
      inspect: async (_id, version) => ok(version),
    });
    expect(result.attempted).toEqual([]);
    expect(result.unresolved).toEqual(['s1']);
    expect(result.stoppedBy).toBe('budget');
    expect(l.finalize().quality.pass).toBe(false);
  });

  it('stops with wall_clock before starting a repair leg', async () => {
    const l = flaggedDeck();
    const result = await runVisionRepairLoop({
      ledger: l,
      canContinue: () => false,
      repair: async () => ({ operations: [], version: 2 }),
      inspect: async (_id, version) => ok(version),
    });
    expect(result.stoppedBy).toBe('wall_clock');
    expect(result.repaired).toEqual([]);
    expect(l.stateOf('s1')).toBe('flagged'); // nothing was changed
  });
});

describe('locality', () => {
  it('never touches a slide that was not flagged', async () => {
    const l = flaggedDeck(5);
    await runVisionRepairLoop({
      ledger: l,
      repair: async ({ slideId }) => ({ operations: [{ op: 'update_text', slideId }], version: 2 }),
      inspect: async (_id, version) => ok(version),
    });
    expect(l.stateOf('s2')).toBe('verified');
    expect(l.stateOf('s3')).toBe('verified');
    expect(l.finalize().verifiedIds).toEqual(['s1', 's2', 's3', 's4', 's5']);
  });
});