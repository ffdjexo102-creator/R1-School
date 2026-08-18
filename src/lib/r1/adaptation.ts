import { levelFromMastery } from './placement';
import type { R1Dimension } from './types';

/**
 * Continuous adaptation (§10): deterministic updates applied to the learner's
 * persisted placement as real learning signals arrive (lesson completions,
 * exercise/quiz results). No full re-assessment, no LLM — the R1 engine merges
 * each observation into the stored state with a fixed exponential moving
 * average, so the profile and level evolve with actual behaviour.
 */

const MASTERY_ALPHA = 0.15;

const clamp = (v: number, min = 0, max = 100) => Math.min(max, Math.max(min, v));

/**
 * EMA merge of a new mastery observation (0..100) into the current stage
 * mastery. A single quiz result must never swing placement by a huge amount,
 * so the observation is blended gently.
 */
export function applyMasteryObservation(current: number, observation: number, alpha = MASTERY_ALPHA): number {
  const cur = clamp(current);
  const obs = clamp(observation);
  return Math.round(cur + alpha * (obs - cur));
}

/**
 * After a mastery observation, compute the new level within the placement
 * stage using the exact same rule as the initial placement.
 */
export function masteryLevelAfterObservation(
  currentMastery: number,
  observation: number,
  levelsPerStage: number
): { mastery_pct: number; level_number: number } {
  const mastery_pct = applyMasteryObservation(currentMastery, observation);
  return { mastery_pct, level_number: levelFromMastery(mastery_pct, levelsPerStage) };
}

/** Which dimension observations count as stage-mastery signals. */
export const MASTERY_DIMENSIONS: readonly R1Dimension[] = ['knowledge', 'accuracy'];

/** Sources that carry mastery observations (as opposed to behavioural ones). */
export const MASTERY_SOURCES = new Set(['lesson', 'exercise', 'quiz']);

/** Convenience: does this progress event inform stage mastery? */
export function isMasteryObservation(dimension: R1Dimension, source: string): boolean {
  return MASTERY_DIMENSIONS.includes(dimension) && MASTERY_SOURCES.has(source);
}
