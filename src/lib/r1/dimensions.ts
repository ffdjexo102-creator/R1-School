import type { DomainConfig, R1Dimension, R1Question, R1Response } from './types';

export type { R1Dimension };

/**
 * The 12 R1 dimensions. Each dimension is measured deterministically from the
 * diagnostic signals (correctness, timing, attempts, self-reported
 * confidence). Weights from the domain config scale each dimension's impact.
 */
export const R1_DIMENSIONS = [
  'knowledge',
  'reasoning',
  'accuracy',
  'learning_speed',
  'focus',
  'persistence',
  'confidence',
  'memory',
  'adaptability',
  'independence',
  'curiosity',
  'transfer',
] as const satisfies readonly R1Dimension[];

export const DIMENSION_LABELS: Record<R1Dimension, string> = {
  knowledge: 'Knowledge',
  reasoning: 'Reasoning',
  accuracy: 'Accuracy',
  learning_speed: 'Learning Speed',
  focus: 'Focus',
  persistence: 'Persistence',
  confidence: 'Confidence',
  memory: 'Memory',
  adaptability: 'Adaptability',
  independence: 'Independence',
  curiosity: 'Curiosity',
  transfer: 'Transfer',
};

export const DIMENSION_DESCRIPTIONS: Record<R1Dimension, string> = {
  knowledge: 'Command of the core facts and procedures in this domain.',
  reasoning: 'Ability to work through unfamiliar problems step by step.',
  accuracy: 'Precision on first attempt — few careless errors.',
  learning_speed: 'How quickly correct answers are reached within time limits.',
  focus: 'Sustained attention across the assessment.',
  persistence: 'Sticking with difficult items instead of guessing or giving up.',
  confidence: 'Calibration between self-reported certainty and actual results.',
  memory: 'Recall of definitions, constants and established results.',
  adaptability: 'Recovering and adjusting after a wrong first attempt.',
  independence: 'Solving items without hints or help.',
  curiosity: 'Engagement and appetite for new material.',
  transfer: 'Applying a concept in novel contexts and representations.',
};

export function isDimension(value: string): value is R1Dimension {
  return (R1_DIMENSIONS as readonly string[]).includes(value);
}

export function dimensionWeights(config: DomainConfig): Record<R1Dimension, number> {
  const weights = {} as Record<R1Dimension, number>;
  for (const d of R1_DIMENSIONS) {
    weights[d] = config.dimensions?.[d] ?? 1;
  }
  return weights;
}

/** Sum of per-question weights for one dimension (used to normalize). */
export function totalDimensionWeight(
  questions: R1Question[],
  responses: R1Response[],
  dimension: R1Dimension,
  config: DomainConfig
): number {
  const answered = new Set(responses.map((r) => r.question_id));
  const domainWeight = dimensionWeights(config)[dimension];
  let total = 0;
  for (const q of questions) {
    if (!answered.has(q.id)) continue;
    const w = q.scoring_metadata.dimensions?.[dimension];
    if (w != null && w > 0) total += w * domainWeight;
  }
  return total;
}