import { stageMastery } from './scoring';
import type { DomainConfig, R1Question, R1Response } from './types';

export interface PlacementResult {
  stage_number: number;
  level_number: number;
  mastery_pct: number;
  stage_scores: number[];
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * Level (1..levelsPerStage) derived from a stage mastery percentage. The same
 * formula is used at placement time and during continuous adaptation, so the
 * learner's level moves deterministically as mastery is observed to change.
 */
export function levelFromMastery(mastery: number, levelsPerStage: number): number {
  return clamp(1 + Math.floor(mastery / (100 / levelsPerStage)), 1, levelsPerStage);
}

/**
 * Deterministic placement:
 *  - the learner is placed in the first stage whose mastery < threshold
 *    (i.e. the first stage NOT mastered);
 *  - if every stage meets the threshold, they reach the capstone stage;
 *  - level within the stage is derived from that stage's mastery.
 */
export function computePlacement(
  questions: R1Question[],
  responses: R1Response[],
  config: DomainConfig
): PlacementResult {
  const stages = [...new Set(questions.map((q) => q.stage_number))].sort((a, b) => a - b);
  const threshold = config.stage_mastery ?? 70;
  const levelsPerStage = config.levels_per_stage ?? 4;

  const stageScores = stages.map((s) => stageMastery(questions, responses, s));
  const maxStage = Math.max(1, ...stages);

  let stageNumber = maxStage;
  for (let i = 0; i < stages.length; i += 1) {
    if (stageScores[i] < threshold) {
      stageNumber = stages[i];
      break;
    }
  }

  const mastery = stageScores[stages.indexOf(stageNumber)] ?? 0;
  const levelNumber = levelFromMastery(mastery, levelsPerStage);

  return { stage_number: stageNumber, level_number: levelNumber, mastery_pct: mastery, stage_scores: stageScores };
}