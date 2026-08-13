// ─── Nuclear decay simulation (pure, deterministic) ──────────────────────────
// The rules of physics are THE simulation:
//   N(t) = N₀·e^(−λt) = N₀·2^(−t/t½)   (radioactive decay law)
//   t½ = ln2/λ                          (half-life)
//   A(t) = λN(t)                        (activity)
// All functions are pure and unit-tested.

export function decayCount(N0: number, lambda: number, t: number): number {
  return N0 * Math.exp(-lambda * t);
}

export function halfLifeFromLambda(lambda: number): number {
  return Math.LN2 / lambda;
}

export function lambdaFromHalfLife(tHalf: number): number {
  return Math.LN2 / tHalf;
}

/** Count after t half-lives: N = N₀·2^(−t/t½). */
export function decayByHalfLives(N0: number, tHalf: number, t: number): number {
  return N0 * Math.pow(2, -t / tHalf);
}

/** Activity A = λN (decays per second). */
export function activity(N: number, lambda: number): number {
  return lambda * N;
}

/** Time elapsed for the population to drop to a given fraction, t = ln(N₀/N)/λ. */
export function timeToFraction(N0: number, N: number, lambda: number): number {
  return Math.log(N0 / Math.max(N, 1e-300)) / lambda;
}