// ─── Circuit simulation (pure, deterministic) ────────────────────────────────
// The rules of physics are THE simulation:
//   V = IR                          (Ohm's law)
//   R_series = ΣR, 1/R_par = Σ1/R  (resistance rules)
//   ΣV = 0 around a loop            (Kirchhoff's voltage law)
//   ΣI = 0 at a junction            (Kirchhoff's current law)
//   P = I²R = VI                    (electric power)
// All functions are pure and unit-tested.

export type CircuitTopology = 'series' | 'parallel' | 'mixed';

export interface CircuitBranch {
  id: string;
  resistance: number; // Ω
}

export interface CircuitSolution {
  topology: CircuitTopology;
  totalResistance: number; // Ω
  supplyCurrent: number; // A
  branchCurrents: Record<string, number>; // A per branch
  branchVoltages: Record<string, number>; // V across each branch
  powers: Record<string, number>; // W per branch
  /** Kirchhoff loop check: ΣV around the loop must be 0. */
  loopVoltageSum: number; // V
  /** Kirchhoff junction check: currents entering vs leaving a node. */
  junctionError: number; // A (≈ 0 when conserved)
  resistanceLabel: string;
}

/**
 * Solve a three-branch DC network fed by one source:
 *  - series:  V − R1 − R2
 *  - parallel: V across R1 ∥ R2
 *  - mixed:   V − R1 − (R2 ∥ R3)
 */
export function solveCircuit(emf: number, branches: CircuitBranch[], topology: CircuitTopology): CircuitSolution {
  const [a, b, c] = [branches[0], branches[1], branches[2]].map(
    (br, i) => br ?? { id: `r${i + 1}`, resistance: 0 },
  );

  let rTotal = 0;
  let branchCurrents: Record<string, number> = {};
  let branchVoltages: Record<string, number> = {};
  const powers: Record<string, number> = {};

  if (topology === 'series') {
    rTotal = a.resistance + b.resistance;
    const i = emf / rTotal;
    branchCurrents = { [a.id]: i, [b.id]: i };
    branchVoltages = { [a.id]: i * a.resistance, [b.id]: i * b.resistance };
  } else if (topology === 'parallel') {
    const rp = (a.resistance * b.resistance) / (a.resistance + b.resistance) || 0;
    rTotal = rp;
    const i = emf / rp;
    const ia = emf / a.resistance;
    const ib = emf / b.resistance;
    branchCurrents = { [a.id]: ia, [b.id]: ib };
    branchVoltages = { [a.id]: emf, [b.id]: emf };
  } else {
    const rp = (b.resistance * c.resistance) / (b.resistance + c.resistance) || 0;
    rTotal = a.resistance + rp;
    const i = emf / rTotal;
    const vP = i * rp;
    branchCurrents = { [a.id]: i, [b.id]: vP / b.resistance, [c.id]: vP / c.resistance };
    branchVoltages = { [a.id]: i * a.resistance, [b.id]: vP, [c.id]: vP };
  }

  for (const br of [a, b, c]) {
    powers[br.id] = (branchCurrents[br.id] ?? 0) ** 2 * br.resistance;
  }

  // Kirchhoff verifications
  // Around the loop: series → V1+V2 = emf; parallel → emf = emf;
  // mixed → V1 + V(parallel pair) = emf. Parallel branches share one voltage.
  const loopVoltageSum =
    topology === 'parallel'
      ? emf - emf
      : branchVoltages[a.id] + branchVoltages[b.id] - emf;
  const junctionError =
    topology === 'mixed'
      ? branchCurrents[b.id] + branchCurrents[c.id] - branchCurrents[a.id]
      : 0;

  const resistanceLabel =
    topology === 'series'
      ? `R = R₁ + R₂ = ${a.resistance + b.resistance} Ω`
      : topology === 'parallel'
        ? `1/R = 1/R₁ + 1/R₂ → R = ${(rTotal || 0).toFixed(2)} Ω`
        : `R = R₁ + (R₂∥R₃) = ${rTotal.toFixed(2)} Ω`;

  return {
    topology,
    totalResistance: rTotal,
    supplyCurrent: emf / (rTotal || Infinity),
    branchCurrents,
    branchVoltages,
    powers,
    loopVoltageSum,
    junctionError,
    resistanceLabel,
  };
}