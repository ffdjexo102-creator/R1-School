import { totalDimensionWeight } from './dimensions';
import type { DomainConfig, R1Dimension, R1DimensionScore, R1Question, R1Response } from './types';

/**
 * Deterministic scoring of one question response across the R1 dimensions.
 * Every score is derived from observable signals only.
 */

const clamp = (v: number, min = 0, max = 100) => Math.min(max, Math.max(min, v));

/**
 * Correctness score: first-try correct = 100, corrected = 70, missed = 0.
 * A response whose `is_correct` is null (human-review item, verdict pending)
 * is NOT graded: it returns null so the caller emits NO evidence for it —
 * the engine never claims a submitted answer is correct.
 */
export function scoreCorrectness(r: R1Response): number | null {
  if (r.is_correct == null) return null;
  if (!r.is_correct) return r.attempts_count > 1 ? 30 : 0;
  return r.attempts_count <= 1 ? 100 : Math.max(50, 100 - 20 * (r.attempts_count - 1));
}

/** Speed score relative to the question's time limit (or 45s default). */
export function scoreSpeed(r: R1Response, timeLimit: number): number {
  if (!r.response_time_ms) return 50;
  const ratio = r.response_time_ms / (timeLimit * 1000);
  if (ratio <= 0.5) return 100;
  if (ratio <= 0.75) return 80;
  if (ratio <= 1) return 60;
  return 30;
}

/**
 * Confidence calibration: matches the self-report (1..5) against the outcome.
 * Confident-correct and humble-incorrect score high; over/under-confidence low.
 * Ungraded (human-review) responses produce no calibration evidence (null).
 */
export function scoreConfidence(r: R1Response): number | null {
  const c = r.confidence;
  if (!c || c < 1 || c > 5) return 0;
  if (r.is_correct == null) return null;
  if (r.is_correct) return c >= 4 ? 100 : c >= 3 ? 85 : 65;
  return c >= 4 ? 30 : c >= 3 ? 50 : 75;
}

/** Persistence: sticking with an item until it is solved. */
export function scorePersistence(r: R1Response): number | null {
  if (r.is_correct == null) return null;
  if (r.is_correct && r.attempts_count > 1) return 100;
  if (r.is_correct) return 70;
  return r.attempts_count > 1 ? 50 : 30;
}

/** Adaptability: recovering after a wrong first attempt, on higher difficulty. */
export function scoreAdaptability(r: R1Response, difficulty: number): number | null {
  if (r.is_correct == null) return null;
  if (r.is_correct && r.attempts_count > 1) return clamp(70 + difficulty * 7);
  if (r.is_correct) return 55;
  return 35;
}

/** Memory: correct recall on first try, penalized heavily by retries. */
export function scoreMemory(r: R1Response): number | null {
  if (r.is_correct == null) return null;
  if (!r.is_correct) return 0;
  return r.attempts_count <= 1 ? 100 : 55;
}

/** Independence: first-try correctness weighted by item difficulty. */
export function scoreIndependence(r: R1Response, difficulty: number): number | null {
  if (r.is_correct == null) return null;
  if (r.is_correct && r.attempts_count <= 1) return clamp(55 + difficulty * 9);
  if (r.is_correct) return 50;
  return 30;
}

/** Curiosity: engagement signal — confident engagement with non-trivial items. */
export function scoreCuriosity(r: R1Response, difficulty: number): number | null {
  const c = r.confidence || 0;
  if (r.is_correct == null) return null;
  if (c >= 4 && difficulty >= 3) return 90;
  if (c >= 4) return 75;
  if (r.is_correct && difficulty >= 3) return 65;
  return 50;
}

/**
 * Transfer: first-try correctness on non-trivial items (difficulty ≥ 3), where
 * the item demands applying a concept in a less familiar context. Only items
 * that declare a `transfer` weight contribute; a pending human-review item
 * contributes no transfer evidence.
 */
export function scoreTransfer(r: R1Response, difficulty: number): number | null {
  if (r.is_correct == null) return null;
  if (r.is_correct && r.attempts_count <= 1) return clamp(50 + difficulty * 10);
  if (r.is_correct) return 45;
  return 25;
}

/** Focus: finishing items within the time budget. */
export function scoreFocus(r: R1Response, timeLimit: number): number {
  if (!r.response_time_ms) return 60;
  return r.response_time_ms <= timeLimit * 1000 ? 100 : 50;
}

/**
 * Dimension score for one response. `null` means the question does not inform
 * this dimension (no weight in scoring_metadata.dimensions) or the response is
 * not yet graded (human-review item) — the caller must emit NO evidence for it.
 */
export function scoreResponseForDimension(
  q: R1Question,
  r: R1Response,
  dimension: R1Dimension
): number | null {
  switch (dimension) {
    case 'knowledge':
    case 'reasoning':
    case 'accuracy':
      return scoreCorrectness(r);
    case 'learning_speed':
      return scoreSpeed(r, q.scoring_metadata.time_limit_seconds ?? 45);
    case 'focus':
      return scoreFocus(r, q.scoring_metadata.time_limit_seconds ?? 45);
    case 'persistence':
      return scorePersistence(r);
    case 'confidence':
      return scoreConfidence(r);
    case 'memory':
      return scoreMemory(r);
    case 'adaptability':
      return scoreAdaptability(r, q.difficulty);
    case 'independence':
      return scoreIndependence(r, q.difficulty);
    case 'curiosity':
      return scoreCuriosity(r, q.difficulty);
    case 'transfer':
      return scoreTransfer(r, q.difficulty);
  }
}

/**
 * Aggregates all responses into one score (0..100) per dimension. Dimensions
 * with no applicable question weight are omitted from the result.
 */
export function computeAttemptScores(
  questions: R1Question[],
  responses: R1Response[],
  config: DomainConfig
): R1DimensionScore[] {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const totals = new Map<R1Dimension, { sum: number; weight: number }>();
  const answered = new Set(responses.map((r) => r.question_id));

  for (const r of responses) {
    const q = byId.get(r.question_id);
    if (!q || !answered.has(q.id)) continue;
    const dims = q.scoring_metadata.dimensions;
    if (!dims) continue;

    for (const [dim, w] of Object.entries(dims)) {
      const dimension = dim as R1Dimension;
      if (w == null || w <= 0) continue;
      const s = scoreResponseForDimension(q, r, dimension);
      if (s == null) continue;
      const t = totals.get(dimension) ?? { sum: 0, weight: 0 };
      t.sum += s * w;
      t.weight += w;
      totals.set(dimension, t);
    }
  }

  const scores: R1DimensionScore[] = [];
  for (const [dimension, { sum, weight }] of totals) {
    if (weight <= 0) continue;
    scores.push({ dimension_code: dimension, score: clamp(Math.round(sum / weight)) });
  }
  return scores;
}

/** Mastery (0..100) of one stage: accuracy over the stage's graded items. */
export function stageMastery(
  questions: R1Question[],
  responses: R1Response[],
  stageNumber: number
): number {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const answered = new Set(responses.map((r) => r.question_id));
  let correct = 0;
  let total = 0;
  for (const r of responses) {
    const q = byId.get(r.question_id);
    if (!q || q.stage_number !== stageNumber || !answered.has(q.id)) continue;
    // A pending human-review item carries no correctness verdict yet.
    if (r.is_correct == null) continue;
    total += 1;
    if (r.is_correct) correct += 1;
  }
  return total === 0 ? 0 : Math.round((correct / total) * 100);
}

/** Overall mastery across every stage (used for the capstone stage). */
export function overallMastery(questions: R1Question[], responses: R1Response[]): number {
  const graded = responses.filter((r) => r.is_correct != null);
  if (graded.length === 0) return 0;
  const correct = graded.filter((r) => r.is_correct).length;
  return Math.round((correct / graded.length) * 100);
}

export { totalDimensionWeight };