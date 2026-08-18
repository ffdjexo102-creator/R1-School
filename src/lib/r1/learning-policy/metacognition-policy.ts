/**
 * Metacognition policy — when the learner must predict, justify and reflect.
 *
 * Confidence_calibrator and mastery_challenger run the full confidence cycle
 * (predict → answer → compare); deep_reasoner, deliberate_accuracy,
 * exploratory_connector, guided_scaffold and transfer_specialist get
 * predict-reflect; the rest get light prompting or none. All deterministic.
 */

import type { R1ProfileCode } from '../types';
import type { R1CalibrationRecord, R1MetacognitiveMode } from './types';
import { getPolicyProfileDef } from './profiles';

export function metacognitiveModeFor(profile: R1ProfileCode): R1MetacognitiveMode {
  return getPolicyProfileDef(profile).metacognitive;
}

/** Should the learner predict their own success BEFORE the attempt? */
export function shouldPromptPrediction(mode: R1MetacognitiveMode): boolean {
  return mode === 'predict-reflect' || mode === 'confidence-cycle';
}

export interface ReflectionContext {
  mode: R1MetacognitiveMode;
  masteryPct: number;
  /** Minutes spent in the current session. */
  sessionMinutes: number;
  /** 0..1 fatigue. */
  fatigue: number;
}

/** Should a reflection prompt be inserted after this item's feedback? */
export function shouldPromptReflection(ctx: ReflectionContext): boolean {
  if (ctx.mode === 'none') return false;
  if (ctx.fatigue >= 0.9) return false;
  if (ctx.mode === 'light') return ctx.sessionMinutes >= 15 && ctx.masteryPct >= 60;
  return ctx.sessionMinutes >= 8 || ctx.masteryPct >= 60;
}

/** Map a 1..5 self-rating to a probability (0, 0.25, 0.5, 0.75, 1). */
export function calibratedProbability(confidenceRating: number): number {
  const clamped = Math.min(5, Math.max(1, confidenceRating));
  return (clamped - 1) / 4;
}

/** |predicted − actual| for one item (0 = perfectly calibrated). */
export function calibrationError(record: R1CalibrationRecord): number {
  const actual = record.correct ? 1 : 0;
  return Math.abs(record.calibrated_probability - actual);
}

/** EMA update of the learner's running calibration error. */
export function updateCalibrationEMA(
  current: number,
  newError: number,
  alpha = 0.2
): number {
  return Math.round((current + alpha * (newError - current)) * 1000) / 1000;
}

/** The deterministic reflection prompt for a mode. */
export function reflectionPrompt(mode: R1MetacognitiveMode): string {
  switch (mode) {
    case 'confidence-cycle':
      return 'Rate how sure you were before the answer, compare it with the outcome, and state what you will do differently next time.';
    case 'predict-reflect':
      return 'State your prediction before attempting, then explain why the outcome matched or did not match.';
    case 'light':
      return 'One line: what worked, what did not, what changes next.';
    default:
      return '';
  }
}