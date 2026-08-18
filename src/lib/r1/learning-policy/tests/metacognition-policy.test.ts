import { describe, expect, it } from 'vitest';
import {
  calibratedProbability,
  calibrationError,
  metacognitiveModeFor,
  reflectionPrompt,
  shouldPromptPrediction,
  shouldPromptReflection,
  updateCalibrationEMA,
} from '@/lib/r1/learning-policy/metacognition-policy';

describe('confidence calibration', () => {
  it('maps 1..5 ratings to probabilities', () => {
    expect(calibratedProbability(1)).toBe(0);
    expect(calibratedProbability(3)).toBe(0.5);
    expect(calibratedProbability(5)).toBe(1);
    expect(calibratedProbability(9)).toBe(1);
  });

  it('computes calibration error as |predicted - actual|', () => {
    expect(calibrationError({ confidence_rating: 5, calibrated_probability: 1, correct: true })).toBe(0);
    expect(calibrationError({ confidence_rating: 5, calibrated_probability: 1, correct: false })).toBe(1);
    expect(calibrationError({ confidence_rating: 3, calibrated_probability: 0.5, correct: true })).toBe(0.5);
  });

  it('EMA update moves toward the new error without jumping', () => {
    expect(updateCalibrationEMA(0.8, 0.2)).toBeCloseTo(0.68, 3);
    expect(updateCalibrationEMA(0, 1)).toBeCloseTo(0.2, 3);
  });
});

describe('metacognitive prompting', () => {
  it('only calibration-heavy profiles run the full confidence cycle', () => {
    expect(metacognitiveModeFor('confidence_calibrator')).toBe('confidence-cycle');
    expect(metacognitiveModeFor('mastery_challenger')).toBe('confidence-cycle');
    expect(metacognitiveModeFor('rapid_advancer')).toBe('light');
  });

  it('prediction is prompted only for predict-reflect / confidence-cycle modes', () => {
    expect(shouldPromptPrediction('confidence-cycle')).toBe(true);
    expect(shouldPromptPrediction('predict-reflect')).toBe(true);
    expect(shouldPromptPrediction('light')).toBe(false);
    expect(shouldPromptPrediction('none')).toBe(false);
  });

  it('reflection is not prompted in none mode, even late in a session', () => {
    expect(
      shouldPromptReflection({ mode: 'none', masteryPct: 90, sessionMinutes: 40, fatigue: 0.1 })
    ).toBe(false);
    expect(
      shouldPromptReflection({ mode: 'predict-reflect', masteryPct: 90, sessionMinutes: 10, fatigue: 0.1 })
    ).toBe(true);
  });

  it('fatigue suppresses reflection', () => {
    expect(
      shouldPromptReflection({ mode: 'predict-reflect', masteryPct: 90, sessionMinutes: 40, fatigue: 0.95 })
    ).toBe(false);
  });

  it('produces deterministic reflection prompts', () => {
    expect(reflectionPrompt('confidence-cycle')).toContain('Rate how sure');
    expect(reflectionPrompt('none')).toBe('');
  });
});