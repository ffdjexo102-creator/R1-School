/**
 * R1 policy engine — deterministic instructional policy computation.
 *
 * computePolicy extends the EXISTING strategy composition (composeStrategyParams
 * — base → profile → domain → stage → level → mastery → confidence safeguards)
 * with the policy layer:
 *
 *   1. mastery-driven fade/ramp using the profile's dynamic thresholds
 *      (scaffolding/hints fade late for guided_scaffold, immediately for
 *      mastery_challenger; challenge and transfer ramp on demonstrated
 *      mastery);
 *   2. short-horizon state (recent accuracy, error streaks, hint dependency,
 *      fatigue, independence) — without re-classifying the learner;
 *   3. mechanism composition (retrieval / spacing / worked examples /
 *      self-explanation / interleaving / generation / feedback specificity);
 *   4. concrete instructional actions: scaffolding mode, retrieval mode and
 *      share, practice mix, transfer ladder stage, hint budget, checkpoint
 *      count, metacognitive mode;
 *   5. a compact execution block the lesson generator and the tutor execute
 *      verbatim (the LLM executes — it never decides).
 *
 * Pure arithmetic on constants: fully deterministic, no LLM, no Math.random().
 */

import { composeStrategyParams, STRATEGY_KEYS } from '../strategy/strategy-engine';
import type { R1StrategyParamKey, R1StrategyParams } from '../types';
import { decidePracticeMix } from './interleaving-policy';
import { retrievalModeFor, retrievalShareOfSession } from './retrieval-policy';
import { masteryFadeDeltas, resolveScaffoldingMode } from './scaffolding-policy';
import { transferStageFor } from './transfer-policy';
import { getPolicyProfileDef } from './profiles';
import {
  R1_POLICY_VERSION,
  type R1InstructionalPolicy,
  type R1MechanismKey,
  type R1MechanismWeights,
  type R1PolicyInput,
} from './types';

const BALANCED_MECHANISMS: R1MechanismWeights = {
  retrieval: 0.5,
  spacing: 0.5,
  worked_example: 0.5,
  self_explanation: 0.5,
  interleaving: 0.5,
  generation: 0.5,
  feedback_specificity: 0.5,
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, Math.round(v * 1000) / 1000));
const clampPct = (v: number) => Math.min(100, Math.max(0, v));

export function computePolicy(input: R1PolicyInput): R1InstructionalPolicy {
  const isClassified = input.profile.status === 'classified' && input.profile.profile !== null;
  // When evidence is insufficient the policy is honest: no profile claims are
  // made and the balanced policy (neutral mechanisms) applies.
  const profileCode = input.profile.profile ?? 'balanced_adaptive';
  const def = getPolicyProfileDef(profileCode);
  const mastery = clampPct(input.mastery_pct);
  const recent = input.recentPerformance ?? {};
  const fatigue = input.focusState?.fatigue ?? 0;
  const independence =
    typeof input.independence === 'number' ? clampPct(input.independence) : undefined;

  // 1) Base strategy: existing composition order, reused verbatim.
  const base = composeStrategyParams({
    domainSlug: input.domainSlug,
    domainCategory: input.domainCategory,
    profile: input.profile,
    stage_number: input.stage_number,
    level_number: input.level_number,
    mastery_pct: mastery,
    measuredDimensions: isClassified ? ['knowledge'] : [],
  });

  const values: R1StrategyParams = { ...base.values };
  const reasons: Record<R1StrategyParamKey, string[]> = base.reasons;
  const reason = (key: R1StrategyParamKey, text: string) => {
    reasons[key].push(text);
  };

  // 2) Mastery-driven fade/ramp (profile thresholds decide HOW the learner
  //    should be treated at a given mastery — the policy's core behaviour).
  if (isClassified) {
    const fade = masteryFadeDeltas(profileCode, mastery);
    values.scaffolding_level = clamp01(values.scaffolding_level + fade.scaffolding_delta);
    values.hint_frequency = clamp01(values.hint_frequency + fade.hint_delta);
    values.challenge_frequency = clamp01(values.challenge_frequency + fade.challenge_delta);
    values.transfer_frequency = clamp01(values.transfer_frequency + fade.transfer_delta);
    values.consolidation_frequency = Math.max(
      def.dynamic_rules.consolidation_floor,
      clamp01(values.consolidation_frequency + fade.consolidation_delta)
    );
    reason('scaffolding_level', `Policy: mastery ${mastery}% fades scaffolding (fade at ${def.dynamic_rules.scaffold_fade_at}%).`);
    reason('hint_frequency', `Policy: mastery ${mastery}% fades hints (fade at ${def.dynamic_rules.hint_fade_at}%).`);
    reason('challenge_frequency', `Policy: mastery ${mastery}% ramps challenge (ramp at ${def.dynamic_rules.challenge_ramp_at}%).`);
    reason('transfer_frequency', `Policy: mastery ${mastery}% ramps transfer (ramp at ${def.dynamic_rules.transfer_ramp_at}%).`);
  }

  // 3) Short-horizon state — never re-classifies, only adjusts execution.
  if (typeof recent.recent_accuracy === 'number' && recent.recent_accuracy < 55) {
    values.challenge_frequency = clamp01(values.challenge_frequency - 0.1);
    values.consolidation_frequency = clamp01(values.consolidation_frequency + 0.1);
    reason('challenge_frequency', 'Policy: recent accuracy below 55% — lower challenge until stable.');
    reason('consolidation_frequency', 'Policy: recent accuracy below 55% — more consolidation.');
  }
  if (typeof recent.error_streak === 'number' && recent.error_streak >= 3) {
    values.scaffolding_level = clamp01(values.scaffolding_level + 0.1);
    values.challenge_frequency = clamp01(values.challenge_frequency - 0.1);
    reason('scaffolding_level', 'Policy: 3+ consecutive errors — restore support.');
    reason('challenge_frequency', 'Policy: 3+ consecutive errors — back off difficulty.');
  }
  if (typeof recent.hint_dependency === 'number' && recent.hint_dependency >= 0.5) {
    values.worked_example_frequency = clamp01(values.worked_example_frequency + 0.1);
    values.hint_frequency = clamp01(values.hint_frequency + 0.05);
    reason('worked_example_frequency', 'Policy: high hint dependency — model before asking.');
  }
  if (typeof recent.success_streak === 'number' && recent.success_streak >= 3) {
    values.challenge_frequency = clamp01(values.challenge_frequency + 0.05);
    values.progression_aggressiveness = clamp01(values.progression_aggressiveness + 0.05);
    reason('challenge_frequency', 'Policy: 3+ consecutive successes — escalate.');
    reason('progression_aggressiveness', 'Policy: 3+ consecutive successes — advance.');
  }
  if (fatigue >= 0.6) {
    values.session_chunk_size = clamp01(values.session_chunk_size + 0.1);
    values.challenge_frequency = clamp01(values.challenge_frequency - 0.05);
    values.consolidation_frequency = clamp01(values.consolidation_frequency + 0.05);
    reason('session_chunk_size', 'Policy: fatigue high — smaller chunks.');
    reason('challenge_frequency', 'Policy: fatigue high — ease difficulty.');
  }
  if (typeof independence === 'number') {
    if (independence >= 75) {
      values.scaffolding_level = clamp01(values.scaffolding_level - 0.1);
      values.hint_frequency = clamp01(values.hint_frequency - 0.1);
      reason('scaffolding_level', 'Policy: independence ≥ 75 — reduce support.');
      reason('hint_frequency', 'Policy: independence ≥ 75 — reduce hints.');
    } else if (independence <= 25 && mastery >= 60) {
      values.scaffolding_level = clamp01(values.scaffolding_level + 0.1);
      reason('scaffolding_level', 'Policy: low independence with mastery — keep support explicit.');
    }
  }

  // 4) Final clamp.
  for (const key of STRATEGY_KEYS) values[key] = clamp01(values[key]);

  // 5) Mechanism composition (profile deltas over balanced).
  const mechanisms: R1MechanismWeights = { ...BALANCED_MECHANISMS };
  for (const key of Object.keys(BALANCED_MECHANISMS) as R1MechanismKey[]) {
    const delta = def.mechanism_deltas[key];
    if (typeof delta === 'number') mechanisms[key] = clamp01(mechanisms[key] + delta);
  }

  // 6) Concrete instructional actions.
  const scaffolding = resolveScaffoldingMode({
    profile: profileCode,
    masteryPct: mastery,
    scaffoldingLevel: values.scaffolding_level,
    independence,
  });
  const retrieval = retrievalModeFor(profileCode, values.retrieval_frequency);
  const mix = decidePracticeMix({
    interleavingStrength: values.interleaving_strength,
    stageNumber: input.stage_number,
    masteryPct: mastery,
  });
  let maxHints = Math.min(4, Math.max(0, Math.round(def.max_hints_base * (0.5 + values.hint_frequency))));
  if (typeof independence === 'number' && independence >= 80) maxHints = Math.min(maxHints, 1);

  const policy: R1InstructionalPolicy = {
    version: R1_POLICY_VERSION,
    profile: isClassified ? profileCode : null,
    profile_name: isClassified ? def.name : null,
    classification_status: input.profile.status,
    params: values,
    reasons,
    mechanisms,
    lesson_format: def.lesson_format,
    scaffolding,
    retrieval,
    metacognitive: def.metacognitive,
    retrieval_share: Math.round(retrievalShareOfSession(values.retrieval_frequency) * 100) / 100,
    interleave_ratio: Math.round(mix.ratio * 100) / 100,
    transfer_stage: transferStageFor({
      profile: profileCode,
      masteryPct: mastery,
      transferFrequency: values.transfer_frequency,
    }),
    max_hints: maxHints,
    checkpoints_per_session: Math.min(6, Math.max(2, Math.round(2 + (1 - values.session_chunk_size) * 4))),
    execution_block: '',
  };

  policy.execution_block = buildPolicyExecutionBlock(policy);
  return policy;
}

/**
 * The deterministic instruction block that lesson generation and the tutor
 * append to their prompts. The LLM EXECUTES this — it never decides any value
 * in it.
 */
export function buildPolicyExecutionBlock(
  policy: R1InstructionalPolicy,
  dueReviews: string[] = []
): string {
  const p = policy.params;
  const fmt = (v: number) => v.toFixed(2);
  const dueLine =
    dueReviews.length > 0
      ? `\n- Due reviews this session (open with these, then continue the lesson): ${dueReviews.join(', ')}.`
      : '';
  return [
    `INSTRUCTIONAL POLICY (deterministic — R1 policy ${policy.version}; execute it exactly, never override it).`,
    `Profile: ${policy.profile_name ?? 'unclassified — balanced instruction'}` +
      (policy.profile ? ` (${policy.profile})` : '') +
      `. Priority: ${policyProfilePriority(policy)}`,
    `Lesson format: ${policy.lesson_format}. Scaffolding mode: ${policy.scaffolding}. Retrieval: ${policy.retrieval} (${Math.round(policy.retrieval_share * 100)}% of the session is recall). Practice mix: ${policy.interleave_ratio >= 0.35 ? 'interleaved' : 'blocked'} (ratio ${fmt(policy.interleave_ratio)}). Transfer ladder stage: ${policy.transfer_stage}/3. Max hints per exercise: ${policy.max_hints}. Checkpoints per session: ${policy.checkpoints_per_session}. Metacognition: ${policy.metacognitive}.`,
    `Key parameters: scaffolding ${fmt(p.scaffolding_level)} · hint ${fmt(p.hint_frequency)} · worked examples ${fmt(p.worked_example_frequency)} · challenge ${fmt(p.challenge_frequency)} · explanation depth ${fmt(p.explanation_depth)} · feedback detail ${fmt(p.feedback_detail)} · chunk size ${fmt(p.session_chunk_size)} · transfer ${fmt(p.transfer_frequency)} · progression ${fmt(p.progression_aggressiveness)} · consolidation ${fmt(p.consolidation_frequency)}.`,
    `Support rule: ${scaffoldRule(policy.scaffolding)}`,
    `Retrieval rule: open with recall; insert ${Math.max(1, Math.round(policy.retrieval_share * 4))} retrieval checks.`,
    `Error responses (classified deterministically): knowledge_gap→re-teach + one worked example; procedural_error→step-by-step trace; careless_error→verification pass; retrieval_failure→cue + earlier review; transfer_failure→familiar context first; time_pressure→lower time pressure.`,
    `Metacognition rule: ${metacognitionRule(policy.metacognitive)}`,
    `Avoid: ${policyAvoids(policy)}`.replace(/\.\s*Avoid: $/, 'Avoid: none.'),
    dueLine,
  ].join('\n');
}

function policyProfilePriority(policy: R1InstructionalPolicy): string {
  if (!policy.profile) return 'balanced mix of explanation, practice, retrieval and challenge.';
  return getPolicyProfileDef(policy.profile).instructional_priority;
}

function scaffoldRule(mode: R1InstructionalPolicy['scaffolding']): string {
  switch (mode) {
    case 'full_example':
      return 'show a fully worked example before every new problem type.';
    case 'partial_example':
      return 'show the first steps, then let the learner finish.';
    case 'completion':
      return 'present incomplete solutions the learner completes.';
    case 'hint':
      return 'offer hints instead of full solutions; one support layer per correct attempt.';
    case 'independent':
      return 'no solutions, no hints; let the learner solve and self-check.';
  }
}

function metacognitionRule(mode: R1InstructionalPolicy['metacognitive']): string {
  switch (mode) {
    case 'confidence-cycle':
      return 'predict (confidence 1..5) before every answer, then compare with the outcome.';
    case 'predict-reflect':
      return 'predict before attempting, reflect after feedback.';
    case 'light':
      return 'one-line reflection at each checkpoint.';
    default:
      return 'none required.';
  }
}

function policyAvoids(policy: R1InstructionalPolicy): string {
  if (!policy.profile) return 'none.';
  const avoids = getPolicyProfileDef(policy.profile).avoids;
  return avoids.length > 0 ? avoids.join('; ') + '.' : 'none.';
}