/**
 * R1 Adaptive Learning Path System — the 14 canonical instructional policies.
 *
 * Each of the 14 R1 learning paths is expanded here from a strategy-parameter
 * signature (the existing `base_strategy` deltas, single source of truth in
 * profiles/profiles.ts) into a FULL instructional policy: lesson format,
 * mechanism composition (retrieval / spacing / worked examples / self-
 * explanation / interleaving / generation / feedback specificity), retrieval
 * mode, metacognitive prompting, hint budget, and the mastery thresholds at
 * which support fades and challenge/transfer ramp.
 *
 * These are behavioural policy definitions — NOT learning styles, NOT
 * personality labels. Everything here is deterministic and executed by the
 * lesson/tutor/review pipeline; the LLM only carries it out.
 */

import type { R1StrategyParams } from '../types';
import { R1_PROFILES } from '../profiles/profiles';
import type { R1ProfileCode } from '../types';
import type {
  R1LessonFormat,
  R1MechanismWeights,
  R1MetacognitiveMode,
  R1RetrievalMode,
} from './types';

export interface R1DynamicRules {
  /** Mastery % at which scaffolding starts fading toward independence. */
  scaffold_fade_at: number;
  /** Mastery % at which hint offers start dropping. */
  hint_fade_at: number;
  /** Mastery % at which harder items start appearing regularly. */
  challenge_ramp_at: number;
  /** Mastery % at which novel-context transfer tasks start appearing. */
  transfer_ramp_at: number;
  /** Minimum consolidation frequency the profile keeps. */
  consolidation_floor: number;
}

export interface R1PolicyProfileDef {
  code: R1ProfileCode;
  name: string;
  description: string;
  /** Existing strategy-parameter deltas (from profiles/profiles.ts). */
  base_strategy: Partial<R1StrategyParams>;
  /** One-line statement of the policy's top priority (LLM-executable). */
  instructional_priority: string;
  /** Default lesson shape produced for this learner. */
  lesson_format: R1LessonFormat;
  /** Mechanism composition deltas over the balanced default (0.5). */
  mechanism_deltas: Partial<R1MechanismWeights>;
  retrieval_mode: R1RetrievalMode;
  metacognitive: R1MetacognitiveMode;
  /** Base hint budget per exercise before state adjustments. */
  max_hints_base: number;
  dynamic_rules: R1DynamicRules;
  /** Instructional anti-patterns the policy must avoid. */
  avoids: string[];
}

const PROFILES_BY_CODE = new Map(R1_PROFILES.map((p) => [p.code, p]));

const baseStrategyFor = (code: R1ProfileCode): Partial<R1StrategyParams> =>
  PROFILES_BY_CODE.get(code)?.base_strategy ?? {};

export const R1_POLICY_PROFILES: readonly R1PolicyProfileDef[] = [
  {
    code: 'foundational_builder',
    name: 'Foundational Builder',
    description:
      'Significant prerequisite gaps — the path starts by repairing fundamentals with short units, worked examples and frequent low-stakes practice.',
    base_strategy: baseStrategyFor('foundational_builder'),
    instructional_priority: 'Repair prerequisite gaps before advancing; every new concept is modelled first.',
    lesson_format: 'example-first',
    mechanism_deltas: {
      worked_example: 0.3,
      retrieval: 0.1,
      spacing: 0.1,
      generation: -0.2,
      interleaving: -0.1,
      self_explanation: 0.1,
      feedback_specificity: 0.15,
    },
    retrieval_mode: 'recall-after-explanation',
    metacognitive: 'light',
    max_hints_base: 3,
    dynamic_rules: {
      scaffold_fade_at: 70,
      hint_fade_at: 75,
      challenge_ramp_at: 75,
      transfer_ramp_at: 80,
      consolidation_floor: 0.4,
    },
    avoids: [
      'introducing new material before prerequisites are demonstrated',
      'jumping to multi-step transfer tasks early',
      'lecture without any guided practice',
    ],
  },
  {
    code: 'structured_practitioner',
    name: 'Structured Practitioner',
    description:
      'Performs well with clear structure and sequencing — explicit objectives, ordered progression and mastery checkpoints.',
    base_strategy: baseStrategyFor('structured_practitioner'),
    instructional_priority: 'Follow a strict sequence: objective, taught step, checkpoint, next step.',
    lesson_format: 'structure-first',
    mechanism_deltas: {
      retrieval: 0.1,
      spacing: 0.1,
      self_explanation: 0.1,
      interleaving: -0.2,
      generation: -0.05,
      worked_example: 0.05,
      feedback_specificity: 0.05,
    },
    retrieval_mode: 'recall-after-explanation',
    metacognitive: 'light',
    max_hints_base: 2,
    dynamic_rules: {
      scaffold_fade_at: 65,
      hint_fade_at: 70,
      challenge_ramp_at: 65,
      transfer_ramp_at: 70,
      consolidation_floor: 0.4,
    },
    avoids: ['unstructured exploration without a roadmap', 'switching skill types mid-sequence'],
  },
  {
    code: 'retrieval_reinforcer',
    name: 'Retrieval Reinforcer',
    description:
      'Performance suggests weak retention — spaced retrieval, cumulative review, interleaving and delayed re-testing.',
    base_strategy: baseStrategyFor('retrieval_reinforcer'),
    instructional_priority: 'Retrieve before restudy; keep every session opening with cumulative recall.',
    lesson_format: 'retrieval-first',
    mechanism_deltas: {
      retrieval: 0.3,
      spacing: 0.3,
      interleaving: 0.2,
      worked_example: 0.05,
      self_explanation: 0.05,
      generation: -0.05,
      feedback_specificity: 0.1,
    },
    retrieval_mode: 'recall-first',
    metacognitive: 'light',
    max_hints_base: 2,
    dynamic_rules: {
      scaffold_fade_at: 60,
      hint_fade_at: 65,
      challenge_ramp_at: 65,
      transfer_ramp_at: 70,
      consolidation_floor: 0.5,
    },
    avoids: ['massed restudy without recall', 'long periods without scheduled review'],
  },
  {
    code: 'deep_reasoner',
    name: 'Deep Reasoner',
    description:
      'Strong reasoning with partial knowledge — conceptual explanations, multi-step problems and transfer tasks over repetition.',
    base_strategy: baseStrategyFor('deep_reasoner'),
    instructional_priority: 'Build deep understanding: explain why, then solve multi-step problems and transfer them.',
    lesson_format: 'concept-first',
    mechanism_deltas: {
      self_explanation: 0.3,
      generation: 0.2,
      feedback_specificity: 0.25,
      retrieval: -0.15,
      spacing: 0.1,
      worked_example: 0.05,
      interleaving: 0.1,
    },
    retrieval_mode: 'recall-after-explanation',
    metacognitive: 'predict-reflect',
    max_hints_base: 1,
    dynamic_rules: {
      scaffold_fade_at: 55,
      hint_fade_at: 60,
      challenge_ramp_at: 55,
      transfer_ramp_at: 60,
      consolidation_floor: 0.3,
    },
    avoids: ['rote drill without conceptual grounding', 'shallow single-step items'],
  },
  {
    code: 'rapid_advancer',
    name: 'Rapid Advancer',
    description:
      'High accuracy and mastery at speed — faster progression, higher difficulty, reduced redundant practice.',
    base_strategy: baseStrategyFor('rapid_advancer'),
    instructional_priority: 'Advance aggressively; use difficulty to keep the learner engaged, skip redundant practice.',
    lesson_format: 'challenge-first',
    mechanism_deltas: {
      generation: 0.25,
      interleaving: 0.1,
      worked_example: -0.2,
      retrieval: -0.1,
      self_explanation: 0.05,
      feedback_specificity: 0.1,
    },
    retrieval_mode: 'production',
    metacognitive: 'light',
    max_hints_base: 1,
    dynamic_rules: {
      scaffold_fade_at: 40,
      hint_fade_at: 45,
      challenge_ramp_at: 35,
      transfer_ramp_at: 45,
      consolidation_floor: 0.2,
    },
    avoids: ['redundant easy practice', 'heavy scaffolding', 'slowing the pace without evidence'],
  },
  {
    code: 'deliberate_accuracy',
    name: 'Deliberate Accuracy',
    description:
      'Understands the concepts but makes frequent errors — error analysis, verification steps and accuracy checkpoints.',
    base_strategy: baseStrategyFor('deliberate_accuracy'),
    instructional_priority: 'Slow the output: verification steps after each solve; every error gets a diagnostic trace.',
    lesson_format: 'structure-first',
    mechanism_deltas: {
      feedback_specificity: 0.3,
      self_explanation: 0.2,
      worked_example: 0.1,
      retrieval: 0.05,
      generation: -0.1,
      spacing: 0.1,
      interleaving: 0.05,
    },
    retrieval_mode: 'recall-after-explanation',
    metacognitive: 'predict-reflect',
    max_hints_base: 2,
    dynamic_rules: {
      scaffold_fade_at: 55,
      hint_fade_at: 65,
      challenge_ramp_at: 70,
      transfer_ramp_at: 70,
      consolidation_floor: 0.35,
    },
    avoids: ['speed pressure', 'vague feedback like "careful" without a specific trace'],
  },
  {
    code: 'confidence_calibrator',
    name: 'Confidence Calibrator',
    description:
      'Self-reported confidence diverges from measured accuracy — confidence prediction, answer justification and calibration exercises.',
    base_strategy: baseStrategyFor('confidence_calibrator'),
    instructional_priority: 'Calibrate confidence: predict before answering, justify, compare prediction with outcome.',
    lesson_format: 'retrieval-first',
    mechanism_deltas: {
      self_explanation: 0.3,
      feedback_specificity: 0.25,
      retrieval: 0.15,
      worked_example: 0.1,
      generation: -0.1,
      spacing: 0.1,
      interleaving: 0.1,
    },
    retrieval_mode: 'recall-first',
    metacognitive: 'confidence-cycle',
    max_hints_base: 2,
    dynamic_rules: {
      scaffold_fade_at: 60,
      hint_fade_at: 65,
      challenge_ramp_at: 65,
      transfer_ramp_at: 70,
      consolidation_floor: 0.35,
    },
    avoids: ['answering without a confidence estimate', 'feedback that hides the right answer'],
  },
  {
    code: 'exploratory_connector',
    name: 'Exploratory Connector',
    description:
      'Strong curiosity and transfer across concepts — interdisciplinary connections, concept mapping and multiple representations.',
    base_strategy: baseStrategyFor('exploratory_connector'),
    instructional_priority: 'Connect concepts: multiple representations, analogies across contexts, concept maps.',
    lesson_format: 'exploration-first',
    mechanism_deltas: {
      interleaving: 0.25,
      self_explanation: 0.2,
      generation: 0.1,
      worked_example: 0.05,
      spacing: 0.1,
      feedback_specificity: 0.1,
    },
    retrieval_mode: 'recall-after-explanation',
    metacognitive: 'predict-reflect',
    max_hints_base: 1,
    dynamic_rules: {
      scaffold_fade_at: 55,
      hint_fade_at: 60,
      challenge_ramp_at: 60,
      transfer_ramp_at: 50,
      consolidation_floor: 0.3,
    },
    avoids: ['single-representation lessons', 'topics presented in isolation'],
  },
  {
    code: 'focus_sustainer',
    name: 'Focus Sustainer',
    description:
      'Performance degrades on longer or more complex tasks — shorter sessions, staged complexity and progressive endurance.',
    base_strategy: baseStrategyFor('focus_sustainer'),
    instructional_priority: 'Keep sessions short and stepped; escalate complexity gradually to build endurance.',
    lesson_format: 'structure-first',
    mechanism_deltas: {
      retrieval: 0.15,
      spacing: 0.1,
      worked_example: 0.1,
      self_explanation: 0.05,
      generation: -0.2,
      interleaving: -0.1,
      feedback_specificity: 0.1,
    },
    retrieval_mode: 'recall-after-explanation',
    metacognitive: 'light',
    max_hints_base: 2,
    dynamic_rules: {
      scaffold_fade_at: 60,
      hint_fade_at: 65,
      challenge_ramp_at: 70,
      transfer_ramp_at: 75,
      consolidation_floor: 0.4,
    },
    avoids: ['marathon sessions', 'sudden difficulty spikes mid-session'],
  },
  {
    code: 'independent_investigator',
    name: 'Independent Investigator',
    description:
      'Strong independent problem solving — open-ended tasks, fewer hints, research-style problems and self-directed progression.',
    base_strategy: baseStrategyFor('independent_investigator'),
    instructional_priority: 'Let the learner lead: open problems, minimal hints, self-checked progression.',
    lesson_format: 'exploration-first',
    mechanism_deltas: {
      generation: 0.3,
      interleaving: 0.15,
      worked_example: -0.25,
      retrieval: -0.05,
      self_explanation: 0.15,
      feedback_specificity: -0.05,
    },
    retrieval_mode: 'production',
    metacognitive: 'light',
    max_hints_base: 0,
    dynamic_rules: {
      scaffold_fade_at: 35,
      hint_fade_at: 40,
      challenge_ramp_at: 45,
      transfer_ramp_at: 45,
      consolidation_floor: 0.25,
    },
    avoids: ['over-hinting', 'step-by-step hand-holding', 'changing the problem mid-solve'],
  },
  {
    code: 'guided_scaffold',
    name: 'Guided Scaffold',
    description:
      'Benefits from explicit support on unfamiliar problems — hints, worked examples and gradual removal of scaffolding.',
    base_strategy: baseStrategyFor('guided_scaffold'),
    instructional_priority: 'Model, then guide: worked example → completion → independent attempt; fade support only on demonstrated mastery.',
    lesson_format: 'example-first',
    mechanism_deltas: {
      worked_example: 0.3,
      retrieval: 0.1,
      spacing: 0.1,
      self_explanation: 0.15,
      generation: -0.2,
      interleaving: -0.1,
      feedback_specificity: 0.2,
    },
    retrieval_mode: 'recall-after-explanation',
    metacognitive: 'predict-reflect',
    max_hints_base: 3,
    dynamic_rules: {
      scaffold_fade_at: 75,
      hint_fade_at: 80,
      challenge_ramp_at: 75,
      transfer_ramp_at: 80,
      consolidation_floor: 0.4,
    },
    avoids: ['removing support before mastery is demonstrated', 'independent leaps on unfamiliar problems'],
  },
  {
    code: 'transfer_specialist',
    name: 'Transfer Specialist',
    description:
      'Performs well in familiar contexts but struggles when the context changes — varied examples, analogies and novel-context problems.',
    base_strategy: baseStrategyFor('transfer_specialist'),
    instructional_priority: 'Vary the context constantly: same skill, new setting, analogy, then open application.',
    lesson_format: 'example-first',
    mechanism_deltas: {
      worked_example: 0.1,
      feedback_specificity: 0.15,
      self_explanation: 0.15,
      retrieval: 0.05,
      spacing: 0.1,
    },
    retrieval_mode: 'recall-after-explanation',
    metacognitive: 'predict-reflect',
    max_hints_base: 2,
    dynamic_rules: {
      scaffold_fade_at: 55,
      hint_fade_at: 60,
      challenge_ramp_at: 60,
      transfer_ramp_at: 30,
      consolidation_floor: 0.35,
    },
    avoids: ['repeating the same context', 'never changing the surface features of problems'],
  },
  {
    code: 'mastery_challenger',
    name: 'Mastery Challenger',
    description:
      'Advanced learner who needs sustained high difficulty — olympiad-level challenges, independent proof/design and expert feedback.',
    base_strategy: baseStrategyFor('mastery_challenger'),
    instructional_priority: 'Sustain high difficulty: olympiad-style items, independent design, expert-level feedback.',
    lesson_format: 'challenge-first',
    mechanism_deltas: {
      generation: 0.3,
      interleaving: 0.2,
      worked_example: -0.25,
      retrieval: 0.05,
      spacing: 0.1,
      self_explanation: 0.2,
      feedback_specificity: 0.2,
    },
    retrieval_mode: 'production',
    metacognitive: 'confidence-cycle',
    max_hints_base: 0,
    dynamic_rules: {
      scaffold_fade_at: 30,
      hint_fade_at: 35,
      challenge_ramp_at: 25,
      transfer_ramp_at: 35,
      consolidation_floor: 0.2,
    },
    avoids: ['trivial items', 'excessive consolidation of mastered skills'],
  },
  {
    code: 'balanced_adaptive',
    name: 'Balanced Adaptive',
    description:
      'No extreme strength or weakness pattern — a balanced mix of explanation, practice, retrieval and challenge, with periodic reassessment.',
    base_strategy: baseStrategyFor('balanced_adaptive'),
    instructional_priority: 'Keep a balanced mix of explanation, practice, retrieval and challenge; reassess periodically.',
    lesson_format: 'concept-first',
    mechanism_deltas: {},
    retrieval_mode: 'recall-after-explanation',
    metacognitive: 'light',
    max_hints_base: 1,
    dynamic_rules: {
      scaffold_fade_at: 60,
      hint_fade_at: 65,
      challenge_ramp_at: 60,
      transfer_ramp_at: 60,
      consolidation_floor: 0.3,
    },
    avoids: [],
  },
];

const POLICY_BY_CODE = new Map(R1_POLICY_PROFILES.map((p) => [p.code, p]));

export function getPolicyProfileDef(code: R1ProfileCode): R1PolicyProfileDef {
  const def = POLICY_BY_CODE.get(code);
  if (!def) throw new Error(`Unknown R1 policy profile: ${code}`);
  return def;
}

/** All 14 codes in the canonical spec order. */
export const POLICY_PROFILE_CODES: readonly R1ProfileCode[] = R1_POLICY_PROFILES.map(
  (p) => p.code
);