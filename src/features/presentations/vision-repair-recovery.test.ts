// @vitest-environment node
// ─── Vision repair recovery: the concurrency contract ───────────────────────
//
// A repair must never overwrite a newer document with stale AI output, and must
// still recover when it safely can. These tests drive the whole flow with a fake
// server + editor so every branch is deterministic.

import { describe, expect, it } from 'vitest';
import { createPresentation } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';
import {
  recoverVisionRepair,
  snapshotPresentation,
  type RepairAttempt,
  type RepairAttemptResponse,
  type RepairDefect,
  type RepairRecoveryIo,
} from './vision-repair-recovery';

// ── fixtures ─────────────────────────────────────────────────────────────────

function deck(): Presentation {
  const base = createPresentation('Recovery deck');
  return {
    ...base,
    slides: [
      { ...base.slides[0], id: 's1', name: 'Title' },
      { ...base.slides[0], id: 's2', name: 'Body' },
      { ...base.slides[0], id: 's3', name: 'Closing' },
    ],
  };
}

function withSlideName(doc: Presentation, slideId: string, name: string): Presentation {
  return {
    ...doc,
    slides: doc.slides.map((s) => (s.id === slideId ? { ...s, name } : s)),
  };
}

const CLIP: RepairDefect = { id: 'clipped', detail: 'the h1.title text “R1” is clipped inside its own box' };
const CONTRAST: RepairDefect = { id: 'contrast', detail: 'the h2.subtitle text has a contrast ratio of 2.5:1' };
const DENSITY: RepairDefect = { id: 'too-dense', detail: 'one slide contains 1,917 characters and is excessively dense' };
const DEFECTS = [CLIP, CONTRAST, DENSITY];

interface Harness {
  io: RepairRecoveryIo;
  /** What the editor holds right now. */
  local: () => Presentation;
  /** What the server holds right now. */
  server: () => { document: Presentation; version: number };
  setLocal: (doc: Presentation) => void;
  setServer: (doc: Presentation, version?: number) => void;
  requests: RepairAttempt[];
  /** Queue of measurement results: one entry is reused for every call; several are consumed in order. */
  queueMeasure: (...sets: RepairDefect[][]) => void;
}

/**
 * A fake editor + server. `respond` decides what each repair request returns; it
 * may also mutate the server (a concurrent writer) or the local document (the
 * user typing) to simulate the race.
 */
function harness(options: {
  /** Given the 1-based round number, decide what the server returns. */
  respond: (attempt: number, h: Harness) => RepairAttemptResponse;
  measure?: (doc: Presentation, slideId: string) => RepairDefect[];
  maxAttempts?: number;
}): Harness {
  let localDoc = deck();
  let serverDoc = deck();
  let serverVersion = 7;
  const requests: RepairAttempt[] = [];
  let pending: RepairDefect[][] = [];

  const h: Harness = {
    io: {
      snapshotOf: snapshotPresentation,
      currentDocument: () => localDoc,
      readLatest: async () => ({ document: serverDoc, version: serverVersion }),
      requestRepair: async (req) => {
        requests.push(req);
        // The harness hands the responder the round number, which is what a
        // scenario wants to branch on.
        return options.respond(req.attempt, h);
      },
      measure: async (doc, slideId) => {
        if (pending.length > 1) return pending.shift()!;
        if (pending.length === 1) return pending[0];
        return options.measure ? options.measure(doc, slideId) : [];
      },
      maxAttempts: options.maxAttempts ?? 2,
    },
    local: () => localDoc,
    server: () => ({ document: serverDoc, version: serverVersion }),
    setLocal: (doc) => { localDoc = doc; },
    setServer: (doc, version) => { serverDoc = doc; if (version !== undefined) serverVersion = version; },
    requests,
    queueMeasure: (...sets) => { pending = sets; },
  };
  return h;
}

/** A repair that renames the target slide on the server and returns it. */
function appliesRepair(self: Harness, name = 'Body (repaired)', version = 8): RepairAttemptResponse {
  const repaired = withSlideName(self.server().document, 's2', name);
  self.setServer(repaired, version);
  return { status: 'applied', document: repaired, version };
}

// ── 1. no concurrent change ──────────────────────────────────────────────────

describe('no concurrent change', () => {
  it('applies the repair, verifies it, and sends the exact measured defects', async () => {
    const h = harness({ respond: (_a, self) => appliesRepair(self), measure: () => [] });

    const result = await recoverVisionRepair(h.io, { slideId: 's2', defects: DEFECTS });

    expect(result.ok).toBe(true);
    expect(result.reason).toBe('repaired');
    expect(result.applied?.version).toBe(8);
    expect(result.remaining).toEqual([]);
    expect(result.discardedStale).toBe(0);
    expect(h.requests).toHaveLength(1);
    expect(h.requests[0].defects.map((d) => d.id)).toEqual(['clipped', 'contrast', 'too-dense']);
    expect(h.requests[0].defects[1].detail).toMatch(/2\.5:1/);
    expect(h.requests[0].snapshot.slide).not.toBeNull();
  });
});

// ── 2. unrelated slide changed ───────────────────────────────────────────────

describe('an unrelated slide changed', () => {
  it('discards the first result, recovers, and keeps the other edit', async () => {
    const h = harness({
      respond: (attempt, self) => {
        if (attempt === 1) {
          // The user renamed a slide the repair does not touch while it was in flight.
          const edited = withSlideName(self.server().document, 's3', 'Closing (renamed)');
          self.setLocal(edited);
          self.setServer(edited, 8);
          return { status: 'applied', document: edited, version: 8 };
        }
        return appliesRepair(self, 'Body (repaired)', 9);
      },
    });
    h.queueMeasure(DEFECTS, []);

    const result = await recoverVisionRepair(h.io, { slideId: 's2', defects: DEFECTS });

    expect(result.reason).toBe('repaired');
    expect(result.discardedStale).toBe(1);
    expect(result.applied?.version).toBe(9);
    expect(result.applied?.document.slides.find((s) => s.id === 's3')?.name).toBe('Closing (renamed)');
    expect(h.requests).toHaveLength(2);
  });
});

// ── 3. target slide changed ──────────────────────────────────────────────────

describe('the target slide changed', () => {
  it('never applies the stale patch and re-issues a fresh repair', async () => {
    const h = harness({
      respond: (attempt, self) => {
        if (attempt === 1) {
          // The user edited the slide under repair; both copies move.
          const changed = withSlideName(self.server().document, 's2', 'Body (user edit)');
          self.setServer(changed, 8);
          self.setLocal(changed);
          return { status: 'applied', document: changed, version: 9 };
        }
        return appliesRepair(self, 'Body (user edit + repair)', 10);
      },
    });
    h.queueMeasure(DEFECTS, []);

    const result = await recoverVisionRepair(h.io, { slideId: 's2', defects: DEFECTS });

    expect(result.reason).toBe('repaired');
    expect(result.discardedStale).toBe(1);
    expect(result.applied?.version).toBe(10);
    expect(result.applied?.document.slides.find((s) => s.id === 's2')?.name).toBe('Body (user edit + repair)');
    expect(result.notes.join('\n')).toMatch(/target slide itself changed/i);
    expect(result.applied?.version).not.toBe(9);
  });

  it('stops with an explanation when the target slide has unsaved edits', async () => {
    const h = harness({
      respond: (attempt, self) => {
        if (attempt === 1) {
          const savedChange = withSlideName(self.server().document, 's2', 'Body (saved)');
          self.setServer(savedChange, 8);
          self.setLocal(withSlideName(savedChange, 's2', 'Body (unsaved edit)'));
          return { status: 'applied', document: savedChange, version: 8 };
        }
        throw new Error('must not retry');
      },
      measure: () => DEFECTS,
    });

    const result = await recoverVisionRepair(h.io, { slideId: 's2', defects: DEFECTS });

    expect(result.ok).toBe(false);
    expect(result.reason).toBe('invalidated');
    expect(result.applied).toBeNull();
    expect(result.message).toMatch(/not saved yet/i);
    expect(h.requests).toHaveLength(1);
    expect(h.local().slides.find((s) => s.id === 's2')?.name).toBe('Body (unsaved edit)');
  });
});

// ── 4. multiple concurrent changes ───────────────────────────────────────────

describe('multiple concurrent changes', () => {
  it('recovers across several stale rounds and then succeeds', async () => {
    let sent = 0;
    const h = harness({
      maxAttempts: 4,
      respond: (attempt, self) => {
        sent += 1;
        if (attempt < 3) {
          const edited = withSlideName(self.server().document, 's3', `Closing v${attempt}`);
          self.setLocal(edited);
          self.setServer(edited, 8 + attempt);
          return { status: 'applied', document: edited, version: 8 + attempt };
        }
        return appliesRepair(self, 'Body (repaired)', 20);
      },
    });
    h.queueMeasure(DEFECTS, DEFECTS, []);

    const result = await recoverVisionRepair(h.io, { slideId: 's2', defects: DEFECTS });

    expect(result.reason).toBe('repaired');
    expect(result.discardedStale).toBe(2);
    expect(sent).toBe(3);
    expect(result.attempts).toBe(3);
  });
});

// ── 5. defect already fixed before retry ─────────────────────────────────────

describe('the defect was already fixed before the retry', () => {
  it('reports it resolved without applying anything', async () => {
    const h = harness({
      respond: (_attempt, self) => {
        const edited = withSlideName(self.server().document, 's3', 'Closing (other edit)');
        self.setLocal(edited);
        self.setServer(edited, 8);
        return { status: 'stale', message: 'changed while working' };
      },
      measure: () => [],
    });

    const result = await recoverVisionRepair(h.io, { slideId: 's2', defects: DEFECTS });

    expect(result.ok).toBe(false);
    expect(result.reason).toBe('resolved-elsewhere');
    expect(result.applied).toBeNull();
    expect(result.remaining).toEqual([]);
    expect(result.message).toMatch(/no longer present/i);
  });
});

// ── 6. retry limit reached ───────────────────────────────────────────────────

describe('the retry limit is reached', () => {
  it('stops, reports the remaining defect, and never claims success', async () => {
    const h = harness({
      maxAttempts: 2,
      respond: (attempt, self) => {
        const edited = withSlideName(self.server().document, 's3', `Closing ${attempt}`);
        self.setLocal(edited);
        self.setServer(edited, 8 + attempt);
        return { status: 'stale' };
      },
      measure: () => DEFECTS,
    });

    const result = await recoverVisionRepair(h.io, { slideId: 's2', defects: DEFECTS });

    expect(result.ok).toBe(false);
    expect(result.reason).toBe('retry-limit');
    expect(result.applied).toBeNull();
    expect(result.remaining.map((d) => d.id)).toEqual(['clipped', 'contrast', 'too-dense']);
    expect(result.message).toMatch(/after 2 attempts/i);
    expect(h.requests).toHaveLength(2);
  });

  it('clamps a hostile attempt bound into the allowed range', async () => {
    const h = harness({
      maxAttempts: 99,
      respond: (attempt, self) => {
        const edited = withSlideName(self.server().document, 's3', `Closing ${attempt}`);
        self.setLocal(edited);
        self.setServer(edited, 8 + attempt);
        return { status: 'stale' };
      },
      measure: () => DEFECTS,
    });

    const result = await recoverVisionRepair(h.io, { slideId: 's2', defects: DEFECTS });

    expect(result.reason).toBe('retry-limit');
    expect(h.requests).toHaveLength(5); // clamped to the documented maximum
  });
});

// ── 7. user edits preserved in all cases ─────────────────────────────────────

describe('user edits are preserved', () => {
  it('never mutates the caller document when a repair succeeds', async () => {
    const h = harness({ respond: (_a, self) => appliesRepair(self), measure: () => [] });
    const before = JSON.stringify(h.local());

    const result = await recoverVisionRepair(h.io, { slideId: 's2', defects: DEFECTS });

    expect(result.ok).toBe(true);
    expect(JSON.stringify(h.local())).toBe(before);
  });

  it('never returns a document for a failed, stale or invalidated flow', async () => {
    const failed = harness({ respond: () => ({ status: 'failed', message: 'no provider' }), measure: () => DEFECTS });
    const stale = harness({
      maxAttempts: 1,
      respond: (_attempt, self) => {
        self.setLocal(withSlideName(self.local(), 's3', 'x'));
        return { status: 'stale' };
      },
      measure: () => DEFECTS,
    });
    const invalidated = harness({
      maxAttempts: 1,
      respond: (_attempt, self) => {
        self.setLocal(withSlideName(self.local(), 's2', 'unsaved'));
        self.setServer(withSlideName(self.server().document, 's2', 'saved'), 8);
        return { status: 'applied', document: self.server().document, version: 8 };
      },
      measure: () => DEFECTS,
    });

    for (const h of [failed, stale, invalidated]) {
      const result = await recoverVisionRepair(h.io, { slideId: 's2', defects: DEFECTS });
      expect(result.ok).toBe(false);
      expect(result.applied).toBeNull();
    }
  });

  it('preserves an unrelated edit made before the request even started', async () => {
    const h = harness({ respond: (_a, self) => appliesRepair(self), measure: () => [] });
    const edited = withSlideName(h.local(), 's3', 'Closing (mine)');
    h.setLocal(edited);
    h.setServer(edited, 8);

    const result = await recoverVisionRepair(h.io, { slideId: 's2', defects: DEFECTS });

    expect(result.ok).toBe(true);
    expect(result.applied?.document.slides.find((s) => s.id === 's3')?.name).toBe('Closing (mine)');
  });
});

// ── extra: removed slide, server failure, IO exception ───────────────────────

describe('edge cases', () => {
  it('explains clearly when the slide was removed instead of failing silently', async () => {
    const h = harness({ respond: () => ({ status: 'stale' }), measure: () => DEFECTS });
    h.setServer({ ...deck(), slides: deck().slides.filter((s) => s.id !== 's2') }, 9);

    const result = await recoverVisionRepair(h.io, { slideId: 's2', defects: DEFECTS });

    expect(result.reason).toBe('slide-removed');
    expect(result.applied).toBeNull();
    expect(result.message).toMatch(/removed/i);
  });

  it('reports a server failure as not-repairable', async () => {
    const h = harness({
      respond: () => ({ status: 'failed', message: 'The model could not be reached.' }),
      measure: () => DEFECTS,
    });

    const result = await recoverVisionRepair(h.io, { slideId: 's2', defects: DEFECTS });

    expect(result.reason).toBe('not-repairable');
    expect(result.message).toBe('The model could not be reached.');
    expect(result.applied).toBeNull();
  });

  it('turns an IO exception into an error result instead of throwing', async () => {
    const h = harness({ respond: () => { throw new Error('network down'); }, measure: () => DEFECTS });

    const result = await recoverVisionRepair(h.io, { slideId: 's2', defects: DEFECTS });

    expect(result.reason).toBe('error');
    expect(result.message).toBe('network down');
    expect(result.applied).toBeNull();
  });
});
