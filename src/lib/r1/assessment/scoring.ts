import { extractEvidence } from './evidence';
import { stageMastery } from '../scoring';
import type {
  DomainConfig,
  R1AttemptScoring,
  R1Dimension,
  R1DimensionResult,
  R1Question,
  R1Response,
} from '../types';

/**
 * Deterministic R1 scoring engine (Parts 3, 4, 12 of the R1 assessment
 * architecture).
 *
 * Pipeline: responses → evidence → dimension scores → mastery map.
 *
 * Honesty rules enforced here:
 *  - a dimension is only reported when the item bank carried explicit
 *    metadata weights for it (no fabricated measurements);
 *  - a dimension score is only exposed as `measured` once it reaches its
 *    minimum evidence requirement — below that the result is
 *    `insufficient_evidence`, never a confident-looking number;
 *  - confidence grows with evidence count and consistency and is capped so a
 *    handful of items can never claim precision it does not have.
 *
 * Deterministic: identical inputs always produce identical outputs.
 */

const round = (v: number) => Math.round(v * 1000) / 1000;

/** Minimum number of evidence entries a dimension needs to be reported. */
export const DIMENSION_MIN_EVIDENCE: Partial<Record<R1Dimension, number>> = {
  knowledge: 3,
  reasoning: 3,
  accuracy: 3,
  learning_speed: 3,
  focus: 2,
  adaptability: 2,
  confidence: 2,
  memory: 2,
};

export const DEFAULT_MIN_EVIDENCE = 3;

/** Minimum measured dimensions required for any learner classification. */
export const MIN_CLASSIFIABLE_DIMENSIONS = 3;

function dimensionConfidence(evidenceCount: number, itemScores: number[]): number {
  if (evidenceCount === 0) return 0;
  const mean = itemScores.reduce((a, b) => a + b, 0) / itemScores.length;
  const variance =
    itemScores.reduce((a, b) => a + (b - mean) * (b - mean), 0) / itemScores.length;
  const consistency = evidenceCount <= 1 ? 0.5 : Math.max(0, Math.min(1, 1 - Math.sqrt(variance) / 50));
  // Evidence-count factor: 1 item ≈ 0.43, 3 items ≈ 0.59, 6 items ≈ 0.83,
  // capped at 0.9. A single question can never yield a confident score.
  const evidenceFactor = Math.min(0.9, 0.35 + 0.08 * evidenceCount);
  return round(evidenceFactor * (0.75 + 0.25 * consistency));
}

export function scoreAttempt(
  questions: R1Question[],
  responses: R1Response[],
  config: DomainConfig
): R1AttemptScoring {
  const evidence = extractEvidence(questions, responses);

  const dimensions: R1DimensionResult[] = [];
  for (const [dimension, entries] of evidence) {
    const totalWeight = entries.reduce((a, e) => a + e.weight, 0);
    const score = Math.round(entries.reduce((a, e) => a + e.item_score * e.weight, 0) / totalWeight);
    const minEvidence = DIMENSION_MIN_EVIDENCE[dimension] ?? DEFAULT_MIN_EVIDENCE;
    const sufficient = entries.length >= minEvidence;
    dimensions.push({
      dimension,
      score,
      confidence: dimensionConfidence(
        entries.length,
        entries.map((e) => e.item_score)
      ),
      evidence_count: entries.length,
      min_evidence: minEvidence,
      sufficient,
      status: sufficient ? 'measured' : 'insufficient_evidence',
    });
  }
  dimensions.sort((a, b) => a.dimension.localeCompare(b.dimension));

  // ── Stage mastery (reuses the existing deterministic rule) ────────────────
  const stageNumbers = [...new Set(questions.map((q) => q.stage_number))].sort((a, b) => a - b);
  const stage_mastery = stageNumbers.map((stageNumber) => {
    const stageQuestions = questions.filter((q) => q.stage_number === stageNumber);
    const stageResponses = responses.filter((r) =>
      stageQuestions.some((q) => q.id === r.question_id)
    );
    return {
      stage_number: stageNumber,
      mastery_pct: stageMastery(questions, responses, stageNumber),
      answered: stageResponses.length,
    };
  });

  // ── Skill mastery map (aggregated over the skill's items) ─────────────────
  const skillMap = new Map<string, { stage: number; level: number; correct: number; answered: number }>();
  for (const q of questions) {
    const entry = skillMap.get(q.skill_code) ?? { stage: q.stage_number, level: q.level_number, correct: 0, answered: 0 };
    const r = responses.find((x) => x.question_id === q.id);
    if (r) {
      // Pending human-review items are answered but not graded: they never
      // count as correct, and they do not count against mastery either.
      if (r.is_correct != null) {
        entry.answered += 1;
        if (r.is_correct) entry.correct += 1;
      }
    }
    skillMap.set(q.skill_code, entry);
  }
  const skills = [...skillMap.entries()]
    .map(([skill_code, s]) => ({
      skill_code,
      stage_number: s.stage,
      level_number: s.level,
      answered: s.answered > 0,
      correct: s.answered > 0 && s.correct === s.answered,
      mastery_pct: s.answered > 0 ? Math.round((s.correct / s.answered) * 100) : null,
    }))
    .sort((a, b) => a.stage_number - b.stage_number || a.level_number - b.level_number);

  const graded = responses.filter((r) => r.is_correct != null);
  const overall_mastery = graded.length === 0 ? 0 : Math.round(
    (graded.filter((r) => r.is_correct).length / graded.length) * 100
  );

  return { dimensions, stage_mastery, overall_mastery, skills };
}

/** Persisted dimension scores: only dimensions with sufficient evidence. */
export function sufficientScores(scoring: R1AttemptScoring): { dimension_code: string; score: number }[] {
  return scoring.dimensions
    .filter((d) => d.sufficient)
    .map((d) => ({ dimension_code: d.dimension, score: d.score }));
}