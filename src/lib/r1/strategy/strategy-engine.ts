import { buildStrategy as buildLegacyStrategyItems } from '../strategy';
import { getProfileDef } from '../profiles/profiles';
import { getDomainSpec } from '../domains/registry';
import type {
  R1Dimension,
  R1ProfileClassification,
  R1StrategyItem,
  R1StrategyParamKey,
  R1StrategyParams,
  R1StrategyVersioned,
} from '../types';

/**
 * R1 executable strategy engine (spec §10).
 *
 * Produces the deterministic strategy for an attempt:
 *  1. `R1StrategyVersioned.values` — the 11 spec-named parameters in [0,1],
 *     composed in the mandated order:
 *        base defaults → profile modifiers → domain modifiers → stage
 *        modifiers → level modifiers → mastery modifiers → confidence
 *        safeguards → clamp.
 *     Every applied modifier records a documented reason, and the parameter
 *     reasons are persisted with the strategy (spec: "Strategy composition
 *     order… every modifier must have a documented reason").
 *  2. `R1StrategyItem[]` — the human-readable item list, reusing the existing
 *     rules engine (`buildStrategy`) plus an explicit profile item.
 *
 * Pure arithmetic on constants — fully deterministic, never an LLM decision.
 */

export const STRATEGY_KEYS: R1StrategyParamKey[] = [
  'concept_practice_ratio',
  'retrieval_frequency',
  'spacing_strength',
  'interleaving_strength',
  'challenge_frequency',
  'scaffolding_level',
  'hint_frequency',
  'explanation_depth',
  'session_chunk_size',
  'transfer_frequency',
  'feedback_detail',
  'worked_example_frequency',
  'progression_aggressiveness',
  'consolidation_frequency',
];

export const BASE_STRATEGY_PARAMS: R1StrategyParams = {
  concept_practice_ratio: 0.5,
  retrieval_frequency: 0.5,
  spacing_strength: 0.5,
  interleaving_strength: 0.4,
  challenge_frequency: 0.5,
  scaffolding_level: 0.4,
  hint_frequency: 0.4,
  explanation_depth: 0.4,
  session_chunk_size: 0.5,
  transfer_frequency: 0.4,
  feedback_detail: 0.4,
  worked_example_frequency: 0.4,
  progression_aggressiveness: 0.5,
  consolidation_frequency: 0.4,
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, Math.round(v * 1000) / 1000));

export interface StrategyModifier {
  key: R1StrategyParamKey;
  delta: number;
  reason: string;
}

/** Domain category modifiers (spec §5.x, §18.x.DOMAIN — disciplinary demands). */
const CATEGORY_MODIFIERS: Record<string, StrategyModifier[]> = {
  quantitative: [
    { key: 'concept_practice_ratio', delta: 0.05, reason: 'Quantitative domains need explicit conceptual grounding before practice.' },
    { key: 'challenge_frequency', delta: 0.05, reason: 'Quantitative domains benefit from regular harder items to build transfer.' },
    { key: 'feedback_detail', delta: 0.05, reason: 'Worked-through working is core to quantitative instruction.' },
  ],
  humanities: [
    { key: 'concept_practice_ratio', delta: 0.15, reason: 'Humanities instruction is primarily interpretive and conceptual.' },
    { key: 'worked_example_frequency', delta: 0.1, reason: 'Modelled analysis of texts and arguments is the core instructional form.' },
    { key: 'transfer_frequency', delta: 0.05, reason: 'Applying frameworks to new cases is the domain\'s key competence.' },
  ],
  languages: [
    { key: 'retrieval_frequency', delta: 0.15, reason: 'Language acquisition depends on frequent recall and production.' },
    { key: 'spacing_strength', delta: -0.1, reason: 'Spaced repetition requires dense scheduled retrieval sessions.' },
    { key: 'interleaving_strength', delta: 0.1, reason: 'Interleaved forms strengthen durable retention.' },
    { key: 'consolidation_frequency', delta: 0.1, reason: 'Consolidating learned forms prevents regression.' },
  ],
  creative: [
    { key: 'transfer_frequency', delta: 0.1, reason: 'Creative domains are evaluated through novel application.' },
    { key: 'feedback_detail', delta: 0.1, reason: 'Critique-style feedback is the central instructional tool.' },
    { key: 'session_chunk_size', delta: 0.05, reason: 'Iterative small drafts keep creative work revisable.' },
  ],
  practical: [
    { key: 'retrieval_frequency', delta: 0.1, reason: 'Hands-on domains need procedural recall under varied conditions.' },
    { key: 'feedback_detail', delta: 0.1, reason: 'Immediate corrective feedback prevents unsafe habits.' },
    { key: 'worked_example_frequency', delta: 0.1, reason: 'Demonstrated procedure is the primary instructional form.' },
    { key: 'session_chunk_size', delta: -0.05, reason: 'Practical tasks are performed in larger physical chunks.' },
  ],
  sciences: [
    { key: 'worked_example_frequency', delta: 0.05, reason: 'Modelled experiments and derivations anchor science learning.' },
    { key: 'feedback_detail', delta: 0.05, reason: 'Method-level feedback supports experimental reasoning.' },
  ],
};

/** Stage modifiers (spec §9 — earlier stages scaffold more). */
const STAGE_MODIFIERS: Partial<Record<number, StrategyModifier[]>> = {
  1: [
    { key: 'scaffolding_level', delta: 0.1, reason: 'Stage 1 learners benefit from heavier support.' },
    { key: 'hint_frequency', delta: 0.1, reason: 'Stage 1 offers more hints while fundamentals solidify.' },
    { key: 'challenge_frequency', delta: -0.05, reason: 'Stage 1 establishes baseline before escalation.' },
    { key: 'session_chunk_size', delta: 0.05, reason: 'Stage 1 keeps chunks small while fundamentals solidify.' },
  ],
  2: [
    { key: 'worked_example_frequency', delta: 0.05, reason: 'Stage 2 introduces new representations worth modelling.' },
  ],
  3: [
    { key: 'challenge_frequency', delta: 0.05, reason: 'Stage 3 permits controlled difficulty escalation.' },
    { key: 'transfer_frequency', delta: 0.05, reason: 'Stage 3 starts connecting skills across contexts.' },
  ],
  4: [
    { key: 'challenge_frequency', delta: 0.1, reason: 'Stage 4 sustains advanced difficulty.' },
    { key: 'transfer_frequency', delta: 0.1, reason: 'Stage 4 emphasises independent transfer.' },
    { key: 'scaffolding_level', delta: -0.1, reason: 'Stage 4 fades procedural support.' },
    { key: 'hint_frequency', delta: -0.1, reason: 'Stage 4 expects independent solving.' },
  ],
};

export interface StrategyComposeInput {
  domainSlug: string;
  domainCategory: string | undefined;
  profile: R1ProfileClassification;
  stage_number: number;
  level_number: number;
  mastery_pct: number;
  measuredDimensions: R1Dimension[];
}

export function composeStrategyParams(input: StrategyComposeInput): R1StrategyVersioned {
  const params: R1StrategyParams = { ...BASE_STRATEGY_PARAMS };
  const reasons: Record<R1StrategyParamKey, string[]> = STRATEGY_KEYS.reduce(
    (acc, k) => ({ ...acc, [k]: ['Base default.'] }),
    {} as Record<R1StrategyParamKey, string[]>
  );

  const apply = (mods: StrategyModifier[]) => {
    for (const m of mods) {
      params[m.key] = clamp01(params[m.key] + m.delta);
      reasons[m.key].push(m.reason);
    }
  };

  // 1) Profile modifiers (spec §6 — selected profile affects strategy params).
  if (input.profile.status === 'classified' && input.profile.profile) {
    const def = getProfileDef(input.profile.profile);
    const mods: StrategyModifier[] = (Object.keys(def.base_strategy) as R1StrategyParamKey[])
      .filter((k) => typeof def.base_strategy[k] === 'number')
      .map((k) => ({
        key: k,
        delta: def.base_strategy[k] as number,
        reason: `Profile "${def.name}" instructional response.`,
      }));
    apply(mods);
  }

  // 2) Domain category modifiers.
  const category = input.domainCategory ?? getDomainSpec(input.domainSlug)?.category;
  if (category && CATEGORY_MODIFIERS[category]) apply(CATEGORY_MODIFIERS[category]);

  // 3) Stage modifiers.
  const stageMods = STAGE_MODIFIERS[input.stage_number];
  if (stageMods) apply(stageMods);

  // 4) Level modifiers (deeper levels edge toward independence).
  apply([
    { key: 'scaffolding_level', delta: -input.level_number * 0.02, reason: `Level ${input.level_number} fades support.` },
    { key: 'hint_frequency', delta: -input.level_number * 0.02, reason: `Level ${input.level_number} expects less prompting.` },
    { key: 'session_chunk_size', delta: input.level_number * 0.02, reason: `Level ${input.level_number} allows finer-grained checkpoints.` },
  ]);

  // 5) Mastery modifiers (mastery evidence adjusts progression).
  const masteryDelta = clamp01((input.mastery_pct - 50) / 500); // ±0.1 at extremes
  apply([
    { key: 'progression_aggressiveness', delta: masteryDelta, reason: 'Higher observed mastery supports faster progression.' },
    { key: 'challenge_frequency', delta: masteryDelta * 0.5, reason: 'Mastery evidence allows more frequent challenge.' },
    { key: 'consolidation_frequency', delta: -masteryDelta * 0.5, reason: 'Stable mastery needs less consolidation.' },
  ]);

  // 6) Confidence safeguards (spec §10 order): low confidence pulls strategy
  // toward neutrality instead of pretending certainty.
  if (input.profile.status === 'classified' && input.profile.confidence > 0 && input.profile.confidence < 0.5) {
    const shrink = 0.7;
    for (const key of STRATEGY_KEYS) {
      params[key] = clamp01(0.5 + (params[key] - 0.5) * shrink);
    }
    reasons.progression_aggressiveness.push('Confidence safeguard: low classification confidence pulls strategy toward neutral.');
    reasons.challenge_frequency.push('Confidence safeguard: low classification confidence pulls strategy toward neutral.');
  }

  // 7) Clamp (already applied per modifier; final clamp for safety).
  for (const key of STRATEGY_KEYS) params[key] = clamp01(params[key]);

  return { values: params, reasons };
}

export interface FullStrategy {
  params: R1StrategyVersioned;
  items: R1StrategyItem[];
}

export function buildFullStrategy(
  input: StrategyComposeInput,
  profileScores: Partial<Record<R1Dimension, number>>
): FullStrategy {
  const params = composeStrategyParams(input);
  const items = buildLegacyStrategyItems(profileScores);

  if (input.profile.status === 'classified' && input.profile.profile && input.profile.name) {
    items.unshift({
      code: 'profile',
      label: `${input.profile.name} Profile`,
      description: getProfileDef(input.profile.profile).description,
      dimensions: input.profile.measured_dimensions > 0 ? ['knowledge'] : [],
    });
  }

  return { params, items };
}