/**
 * Retrieval policy — when and how much the learner must retrieve.
 *
 * Determines (a) the retrieval MODE (recall before any re-exposure, recall
 * only after explanation, or full production), (b) the share of a session
 * dedicated to retrieval, and (c) which skills are due for review today,
 * ordered by need (importance × weakness × overdue).
 */

import type { R1ProfileCode } from '../types';
import type { R1RetrievalMode, R1ReviewTask } from './types';
import { getPolicyProfileDef } from './profiles';

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Retrieval mode for the learner, adjusted by the retrieval parameter. */
export function retrievalModeFor(
  profile: R1ProfileCode,
  retrievalFrequency: number
): R1RetrievalMode {
  const mode = getPolicyProfileDef(profile).retrieval_mode;
  if (mode === 'recall-after-explanation' && retrievalFrequency >= 0.7) {
    return 'recall-first';
  }
  return mode;
}

/** Fraction of a session that should be pure retrieval (recall, no notes). */
export function retrievalShareOfSession(retrievalFrequency: number): number {
  return clamp01(0.15 + retrievalFrequency * 0.6);
}

/** How many due skills a session should open with (1..4). */
export function dueCountFor(retrievalFrequency: number): number {
  return Math.min(4, Math.max(1, Math.round(1 + retrievalFrequency * 3)));
}

export function isDue(task: R1ReviewTask, now: Date = new Date()): boolean {
  return new Date(task.next_review_at).getTime() <= now.getTime();
}

/** Need score for a due task: importance × weakness × overdue pressure. */
export function duePriority(task: R1ReviewTask, now: Date = new Date()): number {
  const overdueDays = Math.max(
    0,
    (now.getTime() - new Date(task.next_review_at).getTime()) / 86_400_000
  );
  const overdue = 1 + Math.min(2, overdueDays * 0.1);
  const weakness = 1 - Math.min(100, task.mastery_pct) / 100;
  return task.importance * weakness * overdue;
}

/**
 * Select the due reviews for the next session, highest need first.
 * Deterministic: sort by duePriority desc, tie-break by earlier due date.
 */
export function selectDueReviews(
  tasks: R1ReviewTask[],
  limit: number,
  now: Date = new Date()
): R1ReviewTask[] {
  return tasks
    .filter((t) => isDue(t, now))
    .sort((a, b) => {
      const d = duePriority(b, now) - duePriority(a, now);
      if (Math.abs(d) < 1e-9) {
        return new Date(a.next_review_at).getTime() - new Date(b.next_review_at).getTime();
      }
      return d;
    })
    .slice(0, limit);
}

export function buildReviewPlan(
  tasks: R1ReviewTask[],
  retrievalFrequency: number,
  now: Date = new Date()
): { due: R1ReviewTask[]; dueCount: number } {
  const dueCount = dueCountFor(retrievalFrequency);
  return { due: selectDueReviews(tasks, dueCount, now), dueCount };
}