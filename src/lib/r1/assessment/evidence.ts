import { isDimension, type R1Dimension } from '../dimensions';
import { scoreResponseForDimension } from '../scoring';
import type { R1DimensionEvidence, R1Question, R1Response } from '../types';

/**
 * Evidence extraction — the first stage of the R1 scoring pipeline.
 *
 * Every response is decomposed into per-dimension evidence entries using the
 * item's declared `scoring_metadata.dimensions` weights and the item's
 * difficulty. A question that carries no weight for a dimension contributes
 * NO evidence for that dimension — we never pretend an item measured
 * something it was not designed to measure (see Part 3/12 of the R1
 * assessment architecture).
 */

export function extractEvidence(
  questions: R1Question[],
  responses: R1Response[]
): Map<R1Dimension, R1DimensionEvidence[]> {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const evidence = new Map<R1Dimension, R1DimensionEvidence[]>();

  for (const r of responses) {
    const q = byId.get(r.question_id);
    if (!q) continue;
    const dims = q.scoring_metadata.dimensions;
    if (!dims) continue;

    for (const [dim, weight] of Object.entries(dims)) {
      if (!isDimension(dim)) continue;
      const w = typeof weight === 'number' ? weight : 0;
      if (!(w > 0)) continue;
      const item_score = scoreResponseForDimension(q, r, dim);
      if (item_score == null) continue;

      const entry: R1DimensionEvidence = {
        question_id: q.id,
        skill_code: q.skill_code,
        stage_number: q.stage_number,
        level_number: q.level_number,
        difficulty: q.difficulty,
        item_score,
        weight: w,
        /** Null while a human-review item awaits a teacher/admin verdict. */
        correct: r.is_correct,
        response_time_ms: r.response_time_ms,
      };
      const list = evidence.get(dim);
      if (list) list.push(entry);
      else evidence.set(dim, [entry]);
    }
  }
  return evidence;
}

/** Dimensions for which this question bank actually carries evidence. */
export function measuredDimensions(
  questions: R1Question[],
  responses: R1Response[]
): R1Dimension[] {
  return [...extractEvidence(questions, responses).keys()].sort();
}