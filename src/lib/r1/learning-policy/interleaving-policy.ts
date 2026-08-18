/**
 * Interleaving policy — blocked vs interleaved practice.
 *
 * Structured/foundational learners practice blocked (one skill type at a
 * time) until basics are stable; exploratory/retrieval learners interleave
 * heavily. The ratio rises with the interleaving parameter, mastery and
 * stage.
 */

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export interface InterleaveInput {
  /** 0..1 — composed interleaving_strength parameter. */
  interleavingStrength: number;
  stageNumber: number;
  masteryPct: number;
}

export interface PracticeMix {
  /** True when the session should mix skill types. */
  interleaved: boolean;
  /** 0..1 — fraction of exercises drawn from other skills. */
  ratio: number;
}

export function decidePracticeMix(input: InterleaveInput): PracticeMix {
  const { interleavingStrength, stageNumber, masteryPct } = input;
  const ratio = clamp01(
    interleavingStrength - 0.1 + (masteryPct - 50) / 200 + (stageNumber - 1) * 0.05
  );
  return { interleaved: ratio >= 0.35, ratio };
}

/**
 * How many different skill types should share one session when interleaving
 * (2 when lightly mixed … 4 when heavily interleaved).
 */
export function interleaveSpan(ratio: number): number {
  return Math.min(4, Math.max(2, Math.round(1 + ratio * 3)));
}