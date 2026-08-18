import { R1_DIMENSIONS } from './dimensions';
import type { R1Dimension, R1Profile } from './types';

const ALPHA = 0.3;

/** Merge a new attempt's dimension scores into the learner profile (EMA). */
export function mergeProfile(
  existing: Partial<Record<R1Dimension, number>> | null,
  attemptScores: Partial<Record<R1Dimension, number>>
): Partial<Record<R1Dimension, number>> {
  const base = existing ?? {};
  const merged: Partial<Record<R1Dimension, number>> = { ...base };
  for (const dim of R1_DIMENSIONS) {
    const newScore = attemptScores[dim];
    if (newScore == null) continue;
    const old = base[dim];
    merged[dim] = old == null ? Math.round(newScore) : Math.round(old + ALPHA * (newScore - old));
  }
  return merged;
}

/** Overall "R1 strength" — mean of all known dimensions (0..100). */
export function overallStrength(profile: Partial<Record<R1Dimension, number>>): number {
  const values = R1_DIMENSIONS.map((d) => profile[d]).filter((v): v is number => v != null);
  if (values.length === 0) return 0;
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

/** The strongest and weakest dimensions (used by the strategy engine). */
export function dimensionExtremes(profile: Partial<Record<R1Dimension, number>>): {
  strongest: R1Dimension | null;
  weakest: R1Dimension | null;
} {
  let strongest: R1Dimension | null = null;
  let weakest: R1Dimension | null = null;
  for (const dim of R1_DIMENSIONS) {
    const v = profile[dim];
    if (v == null) continue;
    if (strongest == null || v > (profile[strongest] ?? -1)) strongest = dim;
    if (weakest == null || v < (profile[weakest] ?? 101)) weakest = dim;
  }
  return { strongest, weakest };
}

export function toProfileRecord(
  rows: { dimension_code: string; score: number }[]
): Partial<Record<R1Dimension, number>> {
  const out: Partial<Record<R1Dimension, number>> = {};
  for (const row of rows) {
    const dim = row.dimension_code as R1Dimension;
    if (R1_DIMENSIONS.includes(dim)) out[dim] = row.score;
  }
  return out;
}

export function profileToJson(profile: R1Profile | null): Partial<Record<R1Dimension, number>> | null {
  if (!profile) return null;
  return profile.dimensions ?? null;
}