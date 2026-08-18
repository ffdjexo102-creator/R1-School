import { describe, expect, it } from 'vitest';
import {
  nextReviewIntervalDays,
  nextSpacingState,
  resetSpacingState,
  scheduleNextReview,
} from '@/lib/r1/learning-policy/spacing-policy';

const base = { spacingStrength: 0.5, masteryPct: 50, retrievalCount: 0, successStreak: 0 };

describe('spacing intervals', () => {
  it('never schedules below 1 day', () => {
    expect(nextReviewIntervalDays({ ...base, spacingStrength: 0.1, retrievalCount: 99 })).toBeGreaterThanOrEqual(1);
  });

  it('expands with each successful retrieval', () => {
    const wideBase = { ...base, spacingStrength: 0.7 };
    const first = nextReviewIntervalDays(wideBase);
    const second = nextReviewIntervalDays(nextSpacingState(wideBase));
    const third = nextReviewIntervalDays(nextSpacingState(nextSpacingState(wideBase)));
    expect(second).toBeGreaterThan(first);
    expect(third).toBeGreaterThan(second);
  });

  it('spaces wider when spacing_strength is high (widely spaced > dense)', () => {
    const dense = nextReviewIntervalDays({ ...base, spacingStrength: 0.2, retrievalCount: 5 });
    const wide = nextReviewIntervalDays({ ...base, spacingStrength: 1.0, retrievalCount: 5 });
    expect(wide).toBeGreaterThan(dense);
  });

  it('lengthens with mastery and success streak', () => {
    const low = nextReviewIntervalDays(base);
    const high = nextReviewIntervalDays({ ...base, masteryPct: 95, successStreak: 6 });
    expect(high).toBeGreaterThan(low);
  });

  it('caps intervals (7..21 days by spacing strength)', () => {
    const cap = nextReviewIntervalDays({ ...base, spacingStrength: 1.0, retrievalCount: 50, masteryPct: 100 });
    expect(cap).toBeLessThanOrEqual(21);
  });

  it('schedules next_review_at in the future', () => {
    const now = new Date('2026-08-15T10:00:00Z');
    const { intervalDays, nextReviewAt } = scheduleNextReview(base, now);
    expect(intervalDays).toBeGreaterThanOrEqual(1);
    expect(nextReviewAt.getTime()).toBeGreaterThan(now.getTime());
  });

  it('resets the interval after a failed retrieval', () => {
    const afterSuccess = nextSpacingState(base);
    const reset = resetSpacingState(afterSuccess);
    expect(reset.retrievalCount).toBe(0);
    expect(reset.successStreak).toBe(0);
  });
});