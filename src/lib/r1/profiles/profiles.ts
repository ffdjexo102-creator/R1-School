import { MIN_CLASSIFIABLE_DIMENSIONS } from '../assessment/scoring';
import type {
  R1Dimension,
  R1DimensionResult,
  R1ProfileClassification,
  R1ProfileCode,
  R1StrategyParams,
} from '../types';

/**
 * R1 learner classification (spec Parts 16, 17, 18).
 *
 * The fourteen R1 learning paths are operational instructional strategy
 * profiles grounded in measured performance characteristics — NOT learning
 * styles, NOT personality diagnoses, NOT arbitrary labels. They are derived
 * deterministically from measured dimensions; when the diagnostic does not
 * carry enough evidence, the result is `insufficient_evidence`, never a
 * fabricated label.
 *
 * Each path lists the dimensions its selection rules depend on. If a rule
 * dimension has insufficient evidence, the path cannot be scored for this
 * attempt (honest: we do not classify from unmeasured signals).
 *
 * Selection is deterministic (spec Part 17): evidence → dimension
 * normalization → learner state → candidate paths → path scoring →
 * confidence/ambiguity → primary path + candidates. No Math.random(), no LLM.
 *
 * Thresholds and weights are centralized here (spec: "the actual thresholds
 * must be centralized and configurable").
 */

export interface R1ProfileRule {
  dimension: R1Dimension;
  expectation: 'high' | 'low';
  weight: number;
}

export interface R1ProfileDef {
  code: R1ProfileCode;
  name: string;
  description: string;
  /** Rules used for selection (all dimensions must be measurable). */
  rules: R1ProfileRule[];
  /** Base strategy parameters for this path (0..1 deltas over defaults). */
  base_strategy: Partial<R1StrategyParams>;
}

/** Centralized classification thresholds (spec Part 17). */
export const PATH_THRESHOLDS = {
  /** A dimension score at or above this counts as "high" for a rule. */
  high: 65,
  /** A dimension score at or below this counts as "low" for a rule. */
  low: 45,
  /** Minimum match fraction for a path to be reported as primary. */
  min_match: 0.5,
  /** Gap below which the top two paths are reported as ambiguous. */
  ambiguity_gap: 0.15,
} as const;

export const R1_PROFILES: readonly R1ProfileDef[] = [
  {
    code: 'foundational_builder',
    name: 'Foundational Builder',
    description:
      'Significant prerequisite gaps — the path starts by repairing fundamentals with short units, worked examples and frequent low-stakes practice.',
    rules: [
      { dimension: 'knowledge', expectation: 'low', weight: 2 },
      { dimension: 'accuracy', expectation: 'low', weight: 1.5 },
      { dimension: 'reasoning', expectation: 'low', weight: 1.5 },
    ],
    base_strategy: {
      scaffolding_level: 0.25,
      worked_example_frequency: 0.25,
      retrieval_frequency: 0.25,
      consolidation_frequency: 0.15,
      challenge_frequency: -0.2,
      progression_aggressiveness: -0.2,
      concept_practice_ratio: -0.1,
      session_chunk_size: 0.1,
    },
  },
  {
    code: 'structured_practitioner',
    name: 'Structured Practitioner',
    description:
      'Performs well with clear structure and sequencing — explicit objectives, ordered progression and mastery checkpoints.',
    rules: [
      { dimension: 'accuracy', expectation: 'high', weight: 1.5 },
      { dimension: 'adaptability', expectation: 'low', weight: 1.5 },
      { dimension: 'learning_speed', expectation: 'low', weight: 1 },
    ],
    base_strategy: {
      session_chunk_size: 0.15,
      consolidation_frequency: 0.1,
      interleaving_strength: -0.1,
      challenge_frequency: -0.05,
      progression_aggressiveness: 0.05,
    },
  },
  {
    code: 'retrieval_reinforcer',
    name: 'Retrieval Reinforcer',
    description:
      'Performance suggests weak retention — spaced retrieval, cumulative review, interleaving and delayed re-testing.',
    rules: [
      { dimension: 'memory', expectation: 'low', weight: 2 },
      { dimension: 'accuracy', expectation: 'low', weight: 1 },
    ],
    base_strategy: {
      retrieval_frequency: 0.25,
      spacing_strength: -0.15,
      consolidation_frequency: 0.2,
      interleaving_strength: 0.15,
      worked_example_frequency: 0.1,
      challenge_frequency: -0.1,
    },
  },
  {
    code: 'deep_reasoner',
    name: 'Deep Reasoner',
    description:
      'Strong reasoning with partial knowledge — conceptual explanations, multi-step problems and transfer tasks over repetition.',
    rules: [
      { dimension: 'reasoning', expectation: 'high', weight: 2 },
      { dimension: 'accuracy', expectation: 'high', weight: 1 },
      { dimension: 'learning_speed', expectation: 'low', weight: 1 },
      { dimension: 'adaptability', expectation: 'high', weight: 1 },
    ],
    base_strategy: {
      concept_practice_ratio: 0.25,
      session_chunk_size: 0.15,
      explanation_depth: 0.15,
      feedback_detail: 0.15,
      retrieval_frequency: -0.2,
      spacing_strength: 0.1,
      challenge_frequency: 0.1,
      progression_aggressiveness: 0.1,
    },
  },
  {
    code: 'rapid_advancer',
    name: 'Rapid Advancer',
    description:
      'High accuracy and mastery at speed — faster progression, higher difficulty, reduced redundant practice.',
    rules: [
      { dimension: 'learning_speed', expectation: 'high', weight: 2 },
      { dimension: 'knowledge', expectation: 'high', weight: 1.5 },
      { dimension: 'accuracy', expectation: 'high', weight: 1 },
    ],
    base_strategy: {
      progression_aggressiveness: 0.3,
      transfer_frequency: 0.2,
      challenge_frequency: 0.15,
      retrieval_frequency: -0.2,
      spacing_strength: 0.15,
      consolidation_frequency: -0.15,
      scaffolding_level: -0.1,
    },
  },
  {
    code: 'deliberate_accuracy',
    name: 'Deliberate Accuracy',
    description:
      'Understands the concepts but makes frequent errors — error analysis, verification steps and accuracy checkpoints.',
    rules: [
      { dimension: 'knowledge', expectation: 'high', weight: 1.5 },
      { dimension: 'accuracy', expectation: 'low', weight: 2 },
    ],
    base_strategy: {
      feedback_detail: 0.25,
      explanation_depth: 0.1,
      session_chunk_size: 0.1,
      challenge_frequency: -0.1,
      progression_aggressiveness: -0.1,
      worked_example_frequency: 0.1,
    },
  },
  {
    code: 'confidence_calibrator',
    name: 'Confidence Calibrator',
    description:
      'Self-reported confidence diverges from measured accuracy — confidence prediction, answer justification and calibration exercises.',
    rules: [
      { dimension: 'confidence', expectation: 'low', weight: 2 },
      { dimension: 'accuracy', expectation: 'low', weight: 1 },
    ],
    base_strategy: {
      feedback_detail: 0.2,
      explanation_depth: 0.15,
      retrieval_frequency: 0.1,
      worked_example_frequency: 0.1,
      challenge_frequency: -0.05,
    },
  },
  {
    code: 'exploratory_connector',
    name: 'Exploratory Connector',
    description:
      'Strong curiosity and transfer across concepts — interdisciplinary connections, concept mapping and multiple representations.',
    rules: [
      { dimension: 'reasoning', expectation: 'high', weight: 2 },
      { dimension: 'adaptability', expectation: 'high', weight: 1.5 },
      { dimension: 'knowledge', expectation: 'high', weight: 1 },
    ],
    base_strategy: {
      concept_practice_ratio: 0.3,
      transfer_frequency: 0.2,
      interleaving_strength: 0.15,
      worked_example_frequency: 0.15,
      spacing_strength: 0.1,
      challenge_frequency: 0.1,
    },
  },
  {
    code: 'focus_sustainer',
    name: 'Focus Sustainer',
    description:
      'Performance degrades on longer or more complex tasks — shorter sessions, staged complexity and progressive endurance.',
    rules: [
      { dimension: 'focus', expectation: 'low', weight: 2 },
      { dimension: 'accuracy', expectation: 'low', weight: 1 },
    ],
    base_strategy: {
      session_chunk_size: 0.25,
      challenge_frequency: -0.15,
      consolidation_frequency: 0.1,
      retrieval_frequency: 0.1,
      progression_aggressiveness: -0.1,
    },
  },
  {
    code: 'independent_investigator',
    name: 'Independent Investigator',
    description:
      'Strong independent problem solving — open-ended tasks, fewer hints, research-style problems and self-directed progression.',
    rules: [
      { dimension: 'knowledge', expectation: 'high', weight: 2 },
      { dimension: 'reasoning', expectation: 'high', weight: 1.5 },
      { dimension: 'accuracy', expectation: 'high', weight: 1 },
    ],
    base_strategy: {
      scaffolding_level: -0.2,
      hint_frequency: -0.2,
      worked_example_frequency: -0.1,
      challenge_frequency: 0.15,
      transfer_frequency: 0.15,
      retrieval_frequency: -0.15,
      spacing_strength: 0.1,
      progression_aggressiveness: 0.15,
      feedback_detail: -0.1,
    },
  },
  {
    code: 'guided_scaffold',
    name: 'Guided Scaffold',
    description:
      'Benefits from explicit support on unfamiliar problems — hints, worked examples and gradual removal of scaffolding.',
    rules: [
      { dimension: 'knowledge', expectation: 'low', weight: 1.5 },
      { dimension: 'reasoning', expectation: 'low', weight: 1.5 },
      { dimension: 'adaptability', expectation: 'low', weight: 1.5 },
    ],
    base_strategy: {
      scaffolding_level: 0.25,
      hint_frequency: 0.25,
      worked_example_frequency: 0.2,
      retrieval_frequency: 0.2,
      consolidation_frequency: 0.15,
      challenge_frequency: -0.2,
      progression_aggressiveness: -0.15,
      session_chunk_size: 0.1,
    },
  },
  {
    code: 'transfer_specialist',
    name: 'Transfer Specialist',
    description:
      'Performs well in familiar contexts but struggles when the context changes — varied examples, analogies and novel-context problems.',
    rules: [
      { dimension: 'knowledge', expectation: 'high', weight: 1.5 },
      { dimension: 'transfer', expectation: 'low', weight: 2 },
    ],
    base_strategy: {
      transfer_frequency: 0.25,
      interleaving_strength: 0.15,
      worked_example_frequency: 0.1,
      explanation_depth: 0.1,
      challenge_frequency: -0.05,
    },
  },
  {
    code: 'mastery_challenger',
    name: 'Mastery Challenger',
    description:
      'Advanced learner who needs sustained high difficulty — olympiad-level challenges, independent proof/design and expert feedback.',
    rules: [
      { dimension: 'knowledge', expectation: 'high', weight: 2 },
      { dimension: 'reasoning', expectation: 'high', weight: 1.5 },
      { dimension: 'accuracy', expectation: 'high', weight: 1 },
      { dimension: 'learning_speed', expectation: 'high', weight: 1 },
    ],
    base_strategy: {
      challenge_frequency: 0.3,
      transfer_frequency: 0.2,
      progression_aggressiveness: 0.25,
      scaffolding_level: -0.25,
      hint_frequency: -0.2,
      consolidation_frequency: -0.15,
      retrieval_frequency: -0.1,
    },
  },
  {
    code: 'balanced_adaptive',
    name: 'Balanced Adaptive',
    description:
      'No extreme strength or weakness pattern — a balanced mix of explanation, practice, retrieval and challenge, with periodic reassessment.',
    rules: [],
    base_strategy: {},
  },
];

const byCode = new Map(R1_PROFILES.map((p) => [p.code, p]));

export function getProfileDef(code: R1ProfileCode): R1ProfileDef {
  const def = byCode.get(code);
  if (!def) throw new Error(`Unknown R1 learning path: ${code}`);
  return def;
}

/** Deterministic path selection from measured dimension results. */
export function classifyLearner(dimensions: R1DimensionResult[]): R1ProfileClassification {
  const measured = dimensions.filter((d) => d.sufficient);

  if (measured.length < MIN_CLASSIFIABLE_DIMENSIONS) {
    return {
      status: 'insufficient_evidence',
      profile: null,
      name: null,
      match_score: 0,
      confidence: 0,
      measured_dimensions: measured.length,
      candidates: [],
      ambiguity: false,
    };
  }

  const byDim = new Map(measured.map((d) => [d.dimension, d]));

  const scored: { def: R1ProfileDef; score: number; confidence: number }[] = [];

  for (const def of R1_PROFILES) {
    if (def.rules.length === 0) continue;
    let totalWeight = 0;
    let matchedWeight = 0;
    let usable = true;
    const confidences: number[] = [];
    for (const rule of def.rules) {
      const dim = byDim.get(rule.dimension);
      if (!dim) {
        usable = false;
        break;
      }
      totalWeight += rule.weight;
      confidences.push(dim.confidence);
      const satisfied =
        rule.expectation === 'high'
          ? dim.score >= PATH_THRESHOLDS.high
          : dim.score <= PATH_THRESHOLDS.low;
      if (satisfied) matchedWeight += rule.weight;
    }
    if (!usable || totalWeight === 0) continue;

    const score = matchedWeight / totalWeight;
    const evidenceConfidence =
      confidences.reduce((a, b) => a + b, 0) / confidences.length;
    const confidence = evidenceConfidence * (0.6 + 0.4 * score);
    scored.push({ def, score, confidence });
  }

  scored.sort((a, b) => b.score - a.score || b.confidence - a.confidence);

  const candidates = scored.map((s) => ({
    profile: s.def.code,
    name: s.def.name,
    match_score: round2(s.score),
    confidence: round2(s.confidence),
  }));

  const meanConfidence =
    measured.reduce((a, d) => a + d.confidence, 0) / measured.length;

  const best = scored[0];
  // Spec Part 18: when multiple paths match closely, preserve the ambiguity
  // instead of inventing certainty.
  const ambiguity =
    scored.length > 1 && best.score - scored[1].score < PATH_THRESHOLDS.ambiguity_gap;

  if (best && best.score >= PATH_THRESHOLDS.min_match) {
    return {
      status: 'classified',
      profile: best.def.code,
      name: best.def.name,
      match_score: round2(best.score),
      confidence: round2(best.confidence),
      measured_dimensions: measured.length,
      candidates,
      ambiguity,
    };
  }

  // No path's rules were satisfied strongly enough → the balanced path
  // (no extreme pattern) is the deterministic fallback (spec Part 16, PATH 14).
  const balanced = getProfileDef('balanced_adaptive');
  return {
    status: 'classified',
    profile: balanced.code,
    name: balanced.name,
    match_score: 0.4,
    confidence: round2(meanConfidence * 0.8),
    measured_dimensions: measured.length,
    candidates,
    ambiguity: false,
  };
}

const round2 = (v: number) => Math.round(v * 100) / 100;