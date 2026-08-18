/**
 * Scaffolding policy — deterministic support-fade ladder.
 *
 * Maps mastery + independence + the scaffolding parameter into a concrete
 * instructional mode: full worked example → partial example → completion →
 * hint → independent. Support fades as demonstrated mastery passes the
 * profile's fade threshold (foundational_builder / guided_scaffold fade
 * late; mastery_challenger / independent_investigator fade almost
 * immediately).
 */

import type { R1ProfileCode } from '../types';
import type { R1ScaffoldingMode } from './types';
import { getPolicyProfileDef } from './profiles';

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * 0 at 60% of the fade threshold, 1 at fade threshold + 25.
 * Deterministic and monotonic in mastery.
 */
export function scaffoldingFadeProgress(masteryPct: number, fadeAt: number): number {
  const start = fadeAt * 0.6;
  const end = fadeAt + 25;
  if (end <= start) return clamp01((masteryPct - start) / 25);
  return clamp01((masteryPct - start) / (end - start));
}

export function resolveScaffoldingMode(input: {
  profile: R1ProfileCode;
  masteryPct: number;
  /** The composed scaffolding_level parameter (0..1). */
  scaffoldingLevel: number;
  /** 0..100 — EMA of solved-without-support attempts. */
  independence?: number;
}): R1ScaffoldingMode {
  const { profile, masteryPct, scaffoldingLevel, independence } = input;
  const def = getPolicyProfileDef(profile);
  const fade = scaffoldingFadeProgress(masteryPct, def.dynamic_rules.scaffold_fade_at);
  // A high scaffolding parameter slows the fade (more support shown longer).
  const effective = clamp01(fade - (scaffoldingLevel - 0.4) * 0.4);

  // Independence override: consistent support-free solving earns independence
  // regardless of classification (never keep propping up a demonstrated skill).
  if (typeof independence === 'number' && independence >= 80 && masteryPct >= 70) {
    return 'independent';
  }

  if (effective < 0.2) return scaffoldingLevel >= 0.6 ? 'full_example' : 'partial_example';
  if (effective < 0.45) return 'partial_example';
  if (effective < 0.7) return 'completion';
  if (effective < 0.9) return 'hint';
  return 'independent';
}

/** 1 = maximal support … 0 = independent (used for assertions and ordering). */
export function supportLevel(mode: R1ScaffoldingMode): number {
  const levels: Record<R1ScaffoldingMode, number> = {
    full_example: 1,
    partial_example: 0.75,
    completion: 0.5,
    hint: 0.25,
    independent: 0,
  };
  return levels[mode];
}

export interface MasteryFadeDeltas {
  /** Delta to apply to scaffolding_level from mastery evidence. */
  scaffolding_delta: number;
  /** Delta to apply to hint_frequency from mastery evidence. */
  hint_delta: number;
  /** Delta to apply to challenge_frequency from mastery evidence. */
  challenge_delta: number;
  /** Delta to apply to transfer_frequency from mastery evidence. */
  transfer_delta: number;
  /** Delta to apply to consolidation_frequency from mastery evidence. */
  consolidation_delta: number;
}

/**
 * The mastery-driven part of the policy layer: as demonstrated mastery rises
 * past the profile's thresholds, scaffolding and hints fade while challenge
 * and transfer ramp. The fade thresholds come from the profile's dynamic
 * rules — that is what makes, e.g., guided_scaffold keep support at mastery
 * 0.41 where mastery_challenger would already be independent.
 */
export function masteryFadeDeltas(profile: R1ProfileCode, masteryPct: number): MasteryFadeDeltas {
  const def = getPolicyProfileDef(profile);
  const r = def.dynamic_rules;
  const scaffoldFade = scaffoldingFadeProgress(masteryPct, r.scaffold_fade_at);
  const hintFade = scaffoldingFadeProgress(masteryPct, r.hint_fade_at);
  const challengeRamp = scaffoldingFadeProgress(masteryPct, r.challenge_ramp_at);
  const transferRamp = scaffoldingFadeProgress(masteryPct, r.transfer_ramp_at);
  return {
    scaffolding_delta: -0.35 * scaffoldFade,
    hint_delta: -0.3 * hintFade,
    challenge_delta: 0.25 * challengeRamp,
    transfer_delta: 0.2 * transferRamp,
    consolidation_delta: -0.1 * challengeRamp,
  };
}