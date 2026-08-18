/**
 * Transfer policy — the novel-context task ladder.
 *
 * Transfer tasks are introduced only once mastery is demonstrated (threshold
 * per profile — transfer_specialist ramps at mastery ~30, foundational_builder
 * not until ~80). Each stage changes the task type:
 *   0 none, 1 context change (same structure, new surface features),
 *   2 analogical (same structure, new domain), 3 open application (design/investigate).
 */

import type { R1ProfileCode } from '../types';
import { getPolicyProfileDef } from './profiles';

export type R1TransferTaskType =
  | 'none'
  | 'context_change'
  | 'analogical'
  | 'open_application';

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** 0..3 — transfer ladder stage for the learner's current state. */
export function transferStageFor(input: {
  profile: R1ProfileCode;
  masteryPct: number;
  /** 0..1 — composed transfer_frequency parameter. */
  transferFrequency: number;
}): number {
  const { profile, masteryPct, transferFrequency } = input;
  const rampAt = getPolicyProfileDef(profile).dynamic_rules.transfer_ramp_at;
  const progress = clamp01((masteryPct - rampAt * 0.7) / (rampAt * 0.3 + 25));
  const scaled = progress * 3 * (0.5 + transferFrequency);
  return Math.min(3, Math.floor(scaled));
}

export function transferTaskTypeFor(stage: number): R1TransferTaskType {
  switch (stage) {
    case 0:
      return 'none';
    case 1:
      return 'context_change';
    case 2:
      return 'analogical';
    default:
      return 'open_application';
  }
}

export function transferTaskType(input: {
  profile: R1ProfileCode;
  masteryPct: number;
  transferFrequency: number;
}): R1TransferTaskType {
  return transferTaskTypeFor(transferStageFor(input));
}