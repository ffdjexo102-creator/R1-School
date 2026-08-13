// ─── Special relativity simulation (pure, deterministic) ─────────────────────
// The rules of physics are THE simulation:
//   γ = 1/√(1 − v²/c²)                (Lorentz factor)
//   t' = γt,  L' = L₀/γ               (time dilation, length contraction)
//   p = γmv,  E = γmc²,  Eₖ = (γ−1)mc²
//   w = (u+v)/(1+uv/c²)               (relativistic velocity addition)
// All functions are pure and unit-tested.

export const C = 299_792_458; // m/s

/** Lorentz factor (1 ≤ γ; infinite at v = c). */
export function lorentzFactor(v: number): number {
  if (v >= C) return Infinity;
  return 1 / Math.sqrt(1 - (v * v) / (C * C));
}

/**
 * γ − 1 computed in a cancellation-free form:
 *   γ − 1 = x / (s·(1 + s)),  x = (v/c)², s = √(1 − x)
 * (Directly subtracting 1 from γ loses all precision at low speeds.)
 */
export function gammaMinusOne(v: number): number {
  if (v >= C) return Infinity;
  const x = (v * v) / (C * C);
  const s = Math.sqrt(1 - x);
  return x / (s * (1 + s));
}

/** Proper time t₀ as measured by a lab clock dilated in the moving frame. */
export function timeDilation(v: number, properTime: number): number {
  return lorentzFactor(v) * properTime;
}

/** Length measured in a frame moving at v (shorter than rest length L₀). */
export function lengthContraction(v: number, restLength: number): number {
  return restLength / lorentzFactor(v);
}

/** Relativistic momentum p = γmv. */
export function relativisticMomentum(v: number, m: number): number {
  return lorentzFactor(v) * m * v;
}

/** Relativistic momentum for a given momentum: β = v/c. */
export function beta(v: number): number {
  return v / C;
}

export function restEnergy(m: number): number {
  return m * C * C;
}

/** Total energy E = γmc². */
export function totalEnergy(v: number, m: number): number {
  return lorentzFactor(v) * m * C * C;
}

/** Kinetic energy (relativistic) (γ−1)mc². */
export function relativisticKineticEnergy(v: number, m: number): number {
  return gammaMinusOne(v) * m * C * C;
}

/** Classical kinetic energy ½mv² (its limit at small v). */
export function classicalKineticEnergy(v: number, m: number): number {
  return 0.5 * m * v * v;
}

/** Relativistic velocity addition w = (u+v)/(1+uv/c²). */
export function velocityAddition(u: number, v: number): number {
  return (u + v) / (1 + (u * v) / (C * C));
}