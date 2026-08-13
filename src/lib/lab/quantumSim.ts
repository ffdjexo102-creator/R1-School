// ─── Quantum physics simulation (pure, deterministic) ────────────────────────
// The rules of physics are THE simulation:
//   E = hf = hc/λ                    (photon energy)
//   K_max = hf − Φ                   (photoelectric effect, Einstein)
//   V₀ = K_max/e                     (stopping voltage)
//   λ₀ = hc/Φ                        (threshold wavelength)
//   Eₙ = −13.6/n² eV                 (hydrogen levels → Balmer etc.)
// All functions are pure and unit-tested.

export const H_PLANCK = 6.626_070_15e-34; // J·s
export const E_CHARGE = 1.602_176_634e-19; // C
export const C = 299_792_458; // m/s
export const EV_TO_J = E_CHARGE;
export const J_TO_EV = 1 / E_CHARGE;

/** Photon energy in joules from frequency f (Hz). */
export function photonEnergyFromFrequency(f: number): number {
  return H_PLANCK * f;
}

/** Photon energy in joules from wavelength λ (m). */
export function photonEnergyFromWavelength(lambda: number): number {
  return (H_PLANCK * C) / lambda;
}

/**
 * Maximum kinetic energy of a photoelectron (J). Negative result means the
 * photon energy is below the work function → no emission.
 */
export function maxKineticEnergyJ(f: number, workFunctionJ: number): number {
  return photonEnergyFromFrequency(f) - workFunctionJ;
}

/** Stopping voltage V₀ = K_max/e (V). */
export function stoppingVoltage(f: number, workFunctionJ: number): number {
  const k = maxKineticEnergyJ(f, workFunctionJ);
  return k > 0 ? k / E_CHARGE : 0;
}

/** Threshold wavelength λ₀ = hc/Φ (m); light longer than this emits nothing. */
export function thresholdWavelength(workFunctionJ: number): number {
  return (H_PLANCK * C) / workFunctionJ;
}

/** Hydrogen energy level (eV): Eₙ = −13.6/n². */
export function hydrogenLevel(n: number): number {
  return (-13.6) / (n * n);
}

/** Photon emitted when an electron drops from n₂ to n₁ (n₂ > n₁): {eV, nm}. */
export function hydrogenTransition(n2: number, n1: number): { energyEv: number; wavelengthNm: number } | null {
  if (n2 <= n1 || n1 < 1) return null;
  const energyEv = hydrogenLevel(n2) - hydrogenLevel(n1);
  const energyJ = energyEv * EV_TO_J;
  const wavelengthNm = ((H_PLANCK * C) / energyJ) * 1e9;
  return { energyEv, wavelengthNm };
}