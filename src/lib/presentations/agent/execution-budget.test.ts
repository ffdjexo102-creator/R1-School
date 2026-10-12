import { afterEach, describe, expect, it, vi } from 'vitest';

// Request execution budget, lock ownership, and refinement gating for the
// presentation agent route (see execution-budget.ts and quality.ts).

import {
  AGENT_REQUEST_TIMEOUT_MS,
  MIN_LEG_MS,
  acquireLock,
  createAgentBudget,
  releaseLock,
} from './execution-budget';
import { runRefineLoop } from './quality';
import { createPresentation } from '../schema';
import { applyCommand } from '../ops';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('createAgentBudget', () => {
  it('documents a default budget inside the deployment envelope', () => {
    // Well under Node's ~300s default request timeout, with headroom.
    expect(AGENT_REQUEST_TIMEOUT_MS).toBeGreaterThanOrEqual(30_000);
    expect(AGENT_REQUEST_TIMEOUT_MS).toBeLessThanOrEqual(280_000);
    expect(MIN_LEG_MS).toBeGreaterThan(0);
  });

  it('clamps per-call timeouts to the remaining budget', () => {
    const budget = createAgentBudget(60_000);
    try {
      expect(budget.timeoutMsFor(120_000)).toBeLessThanOrEqual(60_000);
      expect(budget.timeoutMsFor(120_000)).toBeGreaterThan(0);
      expect(budget.timeoutMsFor(5_000)).toBe(5_000);
      expect(budget.canStartLeg()).toBe(true);
      expect(budget.timedOut()).toBe(false);
    } finally {
      budget.dispose();
    }
  });

  it('refuses new legs and reports expiry after the deadline', () => {
    vi.useFakeTimers();
    const budget = createAgentBudget(50_000);
    try {
      expect(budget.canStartLeg()).toBe(true);
      vi.advanceTimersByTime(50_000);
      expect(budget.timedOut()).toBe(true);
      expect(budget.canStartLeg()).toBe(false);
      expect(budget.remainingMs()).toBe(0);
      expect(budget.timeoutMsFor(120_000)).toBe(0);
    } finally {
      budget.dispose();
    }
  });

  it('propagates an already-aborted outer signal (client disconnect)', () => {
    const outer = new AbortController();
    outer.abort();
    const budget = createAgentBudget(60_000, outer.signal);
    try {
      expect(budget.signal.aborted).toBe(true);
      expect(budget.canStartLeg()).toBe(false);
      expect(budget.timedOut()).toBe(false);
    } finally {
      budget.dispose();
    }
  });

  it('aborts mid-flight when the outer signal fires', () => {
    vi.useFakeTimers();
    const outer = new AbortController();
    const budget = createAgentBudget(60_000, outer.signal);
    try {
      expect(budget.signal.aborted).toBe(false);
      outer.abort();
      expect(budget.signal.aborted).toBe(true);
      expect(budget.canStartLeg()).toBe(false);
    } finally {
      budget.dispose();
    }
  });
});

describe('advisory lock ownership', () => {
  it('hands out an owner token and refuses a second holder', () => {
    const owner = acquireLock('pres-lock-1');
    expect(owner).toBeTruthy();
    try {
      expect(acquireLock('pres-lock-1')).toBeNull();
    } finally {
      expect(releaseLock('pres-lock-1', owner as string)).toBe(true);
    }
    // Released: acquirable again.
    const again = acquireLock('pres-lock-1');
    expect(again).toBeTruthy();
    if (again) releaseLock('pres-lock-1', again);
  });

  it('never lets one request release another request’s lock', () => {
    const owner = acquireLock('pres-lock-2') as string;
    try {
      expect(releaseLock('pres-lock-2', 'not-the-owner')).toBe(false);
      expect(acquireLock('pres-lock-2')).toBeNull();
    } finally {
      expect(releaseLock('pres-lock-2', owner)).toBe(true);
    }
  });

  it('lets a new holder in after TTL expiry, and the old token is worthless', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const stale = acquireLock('pres-lock-3') as string;
    expect(stale).toBeTruthy();
    vi.setSystemTime(1_000_000 + 90_001);
    const fresh = acquireLock('pres-lock-3');
    expect(fresh).toBeTruthy();
    expect(fresh).not.toBe(stale);
    // The expired holder cannot release the new holder's lock…
    expect(releaseLock('pres-lock-3', stale)).toBe(false);
    // …which is still held.
    expect(acquireLock('pres-lock-3')).toBeNull();
    if (fresh) expect(releaseLock('pres-lock-3', fresh)).toBe(true);
    vi.useRealTimers();
  });
});

function deckWithWeakness() {
  let doc = createPresentation('Refine deck');
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });
  return doc;
}

describe('runRefineLoop budget gate', () => {
  it('does not start a pass when the budget cannot start a leg', async () => {
    const refiner = vi.fn(async () => null);
    const loop = await runRefineLoop(deckWithWeakness(), () => null, {
      maxPasses: 2,
      refiner,
      shouldContinue: () => false,
    });
    expect(refiner).not.toHaveBeenCalled();
    expect(loop.passes).toBe(0);
    expect(loop.notes.some((n) => /budget exhausted/i.test(n))).toBe(true);
  });

  it('keeps validated work when the refiner itself fails', async () => {
    const seed = deckWithWeakness();
    const refiner = vi.fn(async () => {
      throw new Error('model exploded');
    });
    const loop = await runRefineLoop(seed, () => seed, {
      maxPasses: 2,
      refiner,
      shouldContinue: () => true,
    });
    expect(loop.passes).toBe(0);
    // The seed document survives: a failed refinement never destroys it.
    expect(loop.document.slides).toHaveLength(seed.slides.length);
    expect(loop.notes.some((n) => /failed/i.test(n))).toBe(true);
  });
});
