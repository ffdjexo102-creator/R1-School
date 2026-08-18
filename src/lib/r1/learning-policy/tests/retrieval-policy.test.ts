import { describe, expect, it } from 'vitest';
import {
  buildReviewPlan,
  dueCountFor,
  duePriority,
  isDue,
  retrievalModeFor,
  retrievalShareOfSession,
  selectDueReviews,
} from '@/lib/r1/learning-policy/retrieval-policy';
import type { R1ReviewTask } from '@/lib/r1/learning-policy/types';

function task(overrides: Partial<R1ReviewTask> = {}): R1ReviewTask {
  return {
    skill_code: 's1',
    stage_number: 1,
    level_number: 1,
    mastery_pct: 50,
    importance: 0.5,
    retrieval_count: 0,
    success_streak: 0,
    next_review_at: '2026-08-01T00:00:00Z',
    ...overrides,
  };
}

const NOW = new Date('2026-08-15T12:00:00Z');

describe('retrieval modes and shares', () => {
  it('recall-after-explanation upgrades to recall-first when retrieval is high', () => {
    expect(retrievalModeFor('guided_scaffold', 0.5)).toBe('recall-after-explanation');
    expect(retrievalModeFor('guided_scaffold', 0.8)).toBe('recall-first');
  });

  it('retrieval_reinforcer stays recall-first; mastery_challenger produces', () => {
    expect(retrievalModeFor('retrieval_reinforcer', 0.7)).toBe('recall-first');
    expect(retrievalModeFor('mastery_challenger', 0.4)).toBe('production');
  });

  it('retrieval share rises with the retrieval parameter and stays in [0.15, 0.75]', () => {
    expect(retrievalShareOfSession(0)).toBe(0.15);
    expect(retrievalShareOfSession(1)).toBe(0.75);
    expect(retrievalShareOfSession(0.6)).toBeGreaterThan(retrievalShareOfSession(0.3));
  });

  it('due count grows with retrieval frequency (1..4)', () => {
    expect(dueCountFor(0)).toBe(1);
    expect(dueCountFor(1)).toBe(4);
    expect(dueCountFor(0.5)).toBe(3);
  });
});

describe('due review selection', () => {
  it('picks only due tasks', () => {
    const due = task({ next_review_at: '2026-08-01T00:00:00Z' });
    const notDue = task({ skill_code: 's2', next_review_at: '2026-09-01T00:00:00Z' });
    const picked = selectDueReviews([due, notDue], 5, NOW);
    expect(picked.map((t) => t.skill_code)).toEqual(['s1']);
  });

  it('orders by importance × weakness × overdue', () => {
    const weak = task({ skill_code: 'weak', mastery_pct: 20, importance: 0.9, next_review_at: '2026-08-01T00:00:00Z' });
    const strong = task({ skill_code: 'strong', mastery_pct: 90, importance: 0.9, next_review_at: '2026-08-01T00:00:00Z' });
    const picked = selectDueReviews([strong, weak], 5, NOW);
    expect(picked[0].skill_code).toBe('weak');
  });

  it('overdue tasks outrank barely-due ones of similar weakness', () => {
    const overdue = task({ skill_code: 'old', mastery_pct: 40, importance: 0.5, next_review_at: '2026-01-01T00:00:00Z' });
    const fresh = task({ skill_code: 'fresh', mastery_pct: 40, importance: 0.5, next_review_at: '2026-08-15T00:00:00Z' });
    const picked = selectDueReviews([fresh, overdue], 5, NOW);
    expect(picked[0].skill_code).toBe('old');
  });

  it('respects the limit and reports priority monotonically', () => {
    const tasks = [1, 2, 3, 4, 5].map((n) =>
      task({
        skill_code: `s${n}`,
        mastery_pct: 10 * n,
        importance: 1,
        next_review_at: '2026-08-01T00:00:00Z',
      })
    );
    const picked = selectDueReviews(tasks, 3, NOW);
    expect(picked).toHaveLength(3);
    expect(duePriority(picked[0], NOW)).toBeGreaterThanOrEqual(duePriority(picked[1], NOW));
  });

  it('buildReviewPlan sizes the review by retrieval frequency', () => {
    const tasks = [1, 2, 3, 4, 5].map((n) =>
      task({
        skill_code: `s${n}`,
        next_review_at: '2026-08-01T00:00:00Z',
      })
    );
    const plan = buildReviewPlan(tasks, 1, NOW);
    expect(plan.dueCount).toBe(4);
    expect(plan.due).toHaveLength(4);
  });

  it('isDue compares against now', () => {
    expect(isDue(task({ next_review_at: '2026-08-01T00:00:00Z' }), NOW)).toBe(true);
    expect(isDue(task({ next_review_at: '2026-09-01T00:00:00Z' }), NOW)).toBe(false);
  });
});