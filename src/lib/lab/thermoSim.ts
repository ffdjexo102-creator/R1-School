// ─── Thermodynamics simulation (pure, deterministic) ─────────────────────────
// The rules of physics are THE simulation:
//   PV = nRT                         (ideal gas law)
//   PV^γ = const, W = (P₂V₂−P₁V₁)/(1−γ)  (adiabatic process)
//   W = nRT·ln(V₂/V₁)                (isothermal work)
//   ΔU = Q − W, Cv = 3R/2            (first law, monatomic ideal gas)
// All functions are pure and unit-tested.

export const R_GAS = 8.314; // J/(mol·K)
export const GAMMA_MONATOMIC = 5 / 3;

export function idealGasPressure(n: number, T: number, V: number): number {
  return (n * R_GAS * T) / V;
}

export function isothermalWork(n: number, T: number, V1: number, V2: number): number {
  return n * R_GAS * T * Math.log(V2 / V1);
}

export function adiabaticPressure(P1: number, V1: number, V2: number, gamma = GAMMA_MONATOMIC): number {
  return P1 * Math.pow(V1 / V2, gamma);
}

export function adiabaticWork(P1: number, V1: number, P2: number, V2: number, gamma = GAMMA_MONATOMIC): number {
  return (P2 * V2 - P1 * V1) / (1 - gamma);
}

export function internalEnergy(n: number, T: number): number {
  return (3 / 2) * n * R_GAS * T;
}

export type ThermoProcessKind = 'isothermal' | 'adiabatic' | 'isobaric' | 'isochoric';

export interface ThermoProcessResult {
  kind: ThermoProcessKind;
  from: { P: number; V: number; T: number };
  to: { P: number; V: number; T: number };
  work: number; // J (by the gas)
  heat: number; // J (into the gas)
  dU: number; // J
  /** First-law check: ΔU − (Q − W) should be ~0. */
  firstLawError: number;
  label: string;
}

/**
 * Run one quasi-static process of a monatomic ideal gas from state A:
 *  - volume processes (isothermal / adiabatic / isobaric): to volume V2
 *  - isochoric: temperature changes T1 → T2 with V fixed
 * Returns the final state and, from the rules, the work, heat and ΔU.
 */
export function runThermoProcess(
  n: number,
  T1: number,
  V1: number,
  options: { kind: ThermoProcessKind; V2?: number; T2?: number; gamma?: number },
): ThermoProcessResult {
  const gamma = options.gamma ?? GAMMA_MONATOMIC;
  const kind = options.kind;
  const P1 = idealGasPressure(n, T1, V1);
  let V2: number;
  let P2: number;
  let T2: number;
  let work: number;
  let heat: number;
  let label: string;

  if (kind === 'isochoric') {
    V2 = V1;
    T2 = options.T2 ?? T1;
    if (T2 === T1) {
      T2 = 2 * T1; // a genuine heating step by default
    }
    P2 = idealGasPressure(n, T2, V1);
    work = 0;
    heat = internalEnergy(n, T2) - internalEnergy(n, T1);
    label = `W = 0 · Q = ΔU = nCvΔT = ${heat.toFixed(1)} J`;
  } else {
    V2 = options.V2 ?? 2 * V1;
    if (kind === 'isothermal') {
      P2 = idealGasPressure(n, T1, V2);
      T2 = T1;
      work = isothermalWork(n, T1, V1, V2);
      heat = work; // ΔU = 0 ⇒ Q = W
      label = `W = nRT·ln(V₂/V₁) = ${work.toFixed(1)} J · Q = W = ${heat.toFixed(1)} J · ΔU = 0`;
    } else if (kind === 'adiabatic') {
      P2 = adiabaticPressure(P1, V1, V2, gamma);
      T2 = (P2 * V2) / (n * R_GAS);
      work = adiabaticWork(P1, V1, P2, V2, gamma);
      heat = 0;
      label = `Q = 0 · W = (P₂V₂−P₁V₁)/(1−γ) = ${work.toFixed(1)} J · ΔU = −W`;
    } else {
      // isobaric
      P2 = P1;
      T2 = (P2 * V2) / (n * R_GAS);
      work = P1 * (V2 - V1);
      heat = work + internalEnergy(n, T2) - internalEnergy(n, T1);
      label = `W = PΔV = ${work.toFixed(1)} J · Q = ΔU + W = ${heat.toFixed(1)} J`;
    }
  }

  const dU = internalEnergy(n, T2) - internalEnergy(n, T1);
  return {
    kind,
    from: { P: P1, V: V1, T: T1 },
    to: { P: P2, V: V2, T: T2 },
    work,
    heat,
    dU,
    firstLawError: dU - (heat - work),
    label,
  };
}