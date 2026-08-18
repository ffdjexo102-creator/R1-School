/**
 * Spacing policy — deterministic expanding review intervals.
 *
 * Retrieval_reinforcer / languages-style learners review densely (short
 * intervals, more frequent); rapid_advancer-style learners space widely.
 * Intervals expand with each successful retrieval, mastery, and success
 * streak, and are bounded per learner so review never disappears entirely.
 */

const MIN_INTERVAL_DAYS = 1;
const MAX_INTERVAL_DAYS = 21;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export interface SpacingInput {
  /** 0..1 — the composed spacing_strength parameter. */
  spacingStrength: number;
  /** 0..100 — skill mastery estimate. */
  masteryPct: number;
  /** Number of successful retrievals so far (0 on first review). */
  retrievalCount: number;
  /** Consecutive correct reviews. */
  successStreak: number;
}

/**
 * Days until the next review of a skill.
 *   base 1 day, multiplied by a spacing factor per successful retrieval,
 *   lengthened by mastery and success streak, capped per spacing strength.
 */
export function nextReviewIntervalDays(input: SpacingInput): number {
  const { spacingStrength, masteryPct, retrievalCount, successStreak } = input;
  // Growth per successful retrieval: 1.2 (dense review) .. 2.2 (widely
  // spaced). Never below 1, so successful retrievals always expand the
  // interval; spacing_strength decides HOW fast.
  const factor = 1.2 + spacingStrength;
  const maxDays = 7 + spacingStrength * 14; // 7 .. 21
  const growth = Math.pow(factor, Math.max(0, retrievalCount));
  const mastery = 1 + masteryPct / 100;
  const streak = 1 + Math.min(successStreak, 10) * 0.15;
  const days = Math.ceil(MIN_INTERVAL_DAYS * growth * mastery * streak);
  return clamp(days, MIN_INTERVAL_DAYS, Math.round(maxDays));
}

/** When the next review of a task becomes due, given today. */
export function scheduleNextReview(
  input: SpacingInput,
  now: Date = new Date()
): { intervalDays: number; nextReviewAt: Date } {
  const intervalDays = nextReviewIntervalDays(input);
  const next = new Date(now.getTime());
  next.setDate(next.getDate() + intervalDays);
  return { intervalDays, nextReviewAt: next };
}

/** Expand the interval after a successful retrieval (state transition helper). */
export function nextSpacingState(input: SpacingInput): SpacingInput {
  return {
    ...input,
    retrievalCount: input.retrievalCount + 1,
    successStreak: input.successStreak + 1,
  };
}

/** Collapse the interval after a failed retrieval (re-review sooner). */
export function resetSpacingState(input: SpacingInput): SpacingInput {
  return {
    ...input,
    retrievalCount: 0,
    successStreak: 0,
  };
}