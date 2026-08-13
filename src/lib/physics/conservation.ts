// ─── R1 Conservation Law Layer ────────────────────────────────────────────────
// First-class conservation framework with declarative rule specifications and
// independently testable evaluators. Every simulation run can check conservation
// drift over time without relying on a full 3D physics engine.

import type { ConservationRule } from './types';

export const CONSERVATION_RULES: ConservationRule[] = [
  {
    id: 'conservation.mass',
    name: 'Conservation of mass',
    conservedQuantity: 'total mass',
    symbol: 'M',
    unit: 'kg',
    statement: 'In a closed system without nuclear or pair processes, total mass is constant over time.',
    continuityEquation: '∂ρ/∂t + ∇·(ρu) = 0',
    noetherSymmetry: 'Global U(1) phase symmetry in non-relativistic field theory',
    domain: 'classical-mechanics',
    applicableRegimes: ['Non-relativistic closed systems', 'Incompressible continuum fluids'],
    violations: ['Nuclear reactions (E=mc²)', 'Pair production/annihilation', 'Open systems with mass transfer'],
  },
  {
    id: 'conservation.linear-momentum',
    name: 'Conservation of linear momentum',
    conservedQuantity: 'total linear momentum',
    symbol: 'P',
    unit: 'kg·m/s',
    statement: 'In an isolated system, total linear momentum is conserved in all directions.',
    continuityEquation: '∂(ρu)/∂t + ∇·(ρu⊗u − σ) = f_ext',
    noetherSymmetry: 'Homogeneity of space (spatial translation invariance)',
    domain: 'classical-mechanics',
    applicableRegimes: ['Isolated mechanical systems', 'Particle collisions', 'Closed continuum regions'],
    violations: ['Non-isolated systems subject to external forces', 'Non-inertial reference frames'],
  },
  {
    id: 'conservation.angular-momentum',
    name: 'Conservation of angular momentum',
    conservedQuantity: 'total angular momentum',
    symbol: 'L',
    unit: 'kg·m²/s',
    statement: 'In an isolated system with central forces, total angular momentum about any fixed origin is conserved.',
    noetherSymmetry: 'Isotropy of space (rotational invariance)',
    domain: 'classical-mechanics',
    applicableRegimes: ['Central-force orbits', 'Spinning rigid bodies', 'Isolated particle systems'],
    violations: ['Systems subjected to external torques', 'Non-central internal forces'],
  },
  {
    id: 'conservation.energy',
    name: 'Conservation of energy',
    conservedQuantity: 'total energy',
    symbol: 'E',
    unit: 'J',
    statement: 'Total energy (kinetic + potential + thermal + internal) is conserved in an isolated system.',
    noetherSymmetry: 'Homogeneity of time (time translation invariance)',
    domain: 'thermodynamics',
    applicableRegimes: ['All isolated physical systems', 'Conservative mechanical systems'],
    violations: ['Time-dependent external potentials', 'Expanding FLRW cosmological spacetimes'],
  },
  {
    id: 'conservation.charge',
    name: 'Conservation of electric charge',
    conservedQuantity: 'net electric charge',
    symbol: 'Q',
    unit: 'C',
    statement: 'Net electric charge in any closed system is strictly conserved across all known interactions.',
    continuityEquation: '∂ρ_e/∂t + ∇·J_e = 0',
    noetherSymmetry: 'Global gauge invariance U(1) in electrodynamics',
    domain: 'electromagnetism',
    applicableRegimes: ['All electromagnetic processes', 'Particle decay and scattering'],
    violations: [],
  },
  {
    id: 'conservation.probability',
    name: 'Probability normalisation',
    conservedQuantity: 'total probability',
    symbol: '∫|Ψ|²dV',
    unit: '1',
    statement: 'The spatial integral of wave-function probability density equals 1 for all time under unitary evolution.',
    continuityEquation: '∂P/∂t + ∇·j = 0',
    noetherSymmetry: 'Global U(1) phase invariance of the Schrödinger equation',
    domain: 'quantum',
    applicableRegimes: ['Closed quantum systems evolving under Hermitian Hamiltonians'],
    violations: ['Non-Hermitian effective Hamiltonians', 'Unnormalised state collapse models'],
  },
  {
    id: 'conservation.entropy',
    name: 'Entropy inequality (Second Law)',
    conservedQuantity: 'entropy lower bound',
    symbol: 'S',
    unit: 'J/K',
    statement: 'Entropy of an isolated macroscopic system satisfies dS/dt ≥ 0; strictly conserved only for reversible paths.',
    domain: 'thermodynamics',
    applicableRegimes: ['Isolated thermodynamic systems in the thermodynamic limit'],
    violations: ['Microscopic fluctuations over short time scales (Fluctuation theorem)'],
  },
  {
    id: 'conservation.charge-continuity',
    name: 'Charge/current continuity',
    conservedQuantity: 'local charge density',
    symbol: 'J^μ',
    unit: 'A/m²',
    statement: 'Local conservation of electric charge expressed by the four-divergence ∂_μ J^μ = 0.',
    continuityEquation: '∂ρ/∂t + ∇·J = 0',
    noetherSymmetry: 'U(1) local gauge invariance',
    domain: 'electromagnetism',
    applicableRegimes: ['Classical electrodynamics', 'Relativistic field theory'],
    violations: [],
  },
  {
    id: 'conservation.four-momentum',
    name: 'Relativistic four-momentum conservation',
    conservedQuantity: 'four-momentum vector',
    symbol: 'P^μ',
    unit: 'kg·m/s',
    statement: 'In special relativity, the sum of four-momenta P^μ = (E/c, p) is conserved in every inertial frame.',
    noetherSymmetry: 'Poincaré spacetime translation invariance',
    domain: 'special-relativity',
    applicableRegimes: ['Relativistic particle collisions', 'Particle creation and annihilation'],
    violations: ['Curved spacetimes without time-like Killing vector fields'],
  },
  {
    id: 'conservation.stress-energy',
    name: 'Stress-energy conservation',
    conservedQuantity: 'stress-energy tensor divergence',
    symbol: 'T^μν',
    unit: 'J/m³',
    statement: 'Covariant conservation of energy and momentum in general relativity: ∇_μ T^μν = 0.',
    continuityEquation: '∇_μ T^μν = 0',
    noetherSymmetry: 'General coordinate invariance (diffeomorphism symmetry)',
    domain: 'general-relativity',
    applicableRegimes: ['Curved spacetimes', 'Relativistic fluid dynamics'],
    violations: [],
  },
  {
    id: 'conservation.particle-number',
    name: 'Particle-number conservation (model-dependent)',
    conservedQuantity: 'particle count',
    symbol: 'N',
    unit: 'dimensionless',
    statement: 'Total particle count N is conserved in non-relativistic classical or closed quantum systems.',
    domain: 'classical-mechanics',
    applicableRegimes: ['Non-relativistic classical particle dynamics', 'Ideal gases without chemical reactions'],
    violations: ['Relativistic pair production', 'Nuclear reactions', 'Chemical reactions'],
  },
];

const RULE_MAP = new Map<string, ConservationRule>(CONSERVATION_RULES.map((r) => [r.id, r]));

export function getConservationRule(id: string): ConservationRule | undefined {
  return RULE_MAP.get(id);
}

// ─── Testable Evaluators ─────────────────────────────────────────────────────

export interface ParticleState {
  mass: number;
  position: { x: number; y: number; z: number };
  velocity: { x: number; y: number; z: number };
  charge?: number;
}

export interface ConservationReport {
  ruleId: string;
  conserved: boolean;
  initialValue: number | { x: number; y: number; z: number };
  finalValue: number | { x: number; y: number; z: number };
  absoluteDrift: number;
  relativeDrift: number;
  tolerance: number;
  message: string;
}

/** Check conservation of mass across two particle state snapshots. */
export function checkMassConservation(
  initial: ParticleState[],
  final: ParticleState[],
  tolerance = 1e-6
): ConservationReport {
  const m0 = initial.reduce((sum, p) => sum + p.mass, 0);
  const m1 = final.reduce((sum, p) => sum + p.mass, 0);
  const drift = Math.abs(m1 - m0);
  const relDrift = m0 !== 0 ? drift / Math.abs(m0) : drift;
  const conserved = relDrift <= tolerance;
  return {
    ruleId: 'conservation.mass',
    conserved,
    initialValue: m0,
    finalValue: m1,
    absoluteDrift: drift,
    relativeDrift: relDrift,
    tolerance,
    message: conserved
      ? `Mass conserved within tolerance (${relDrift.toExponential(2)} ≤ ${tolerance}).`
      : `Mass violation detected: initial ${m0.toFixed(4)} kg vs final ${m1.toFixed(4)} kg (drift: ${relDrift.toExponential(2)}).`,
  };
}

/** Check conservation of linear momentum across snapshots. */
export function checkLinearMomentumConservation(
  initial: ParticleState[],
  final: ParticleState[],
  tolerance = 1e-5
): ConservationReport {
  const p0 = initial.reduce(
    (acc, p) => ({
      x: acc.x + p.mass * p.velocity.x,
      y: acc.y + p.mass * p.velocity.y,
      z: acc.z + p.mass * p.velocity.z,
    }),
    { x: 0, y: 0, z: 0 }
  );
  const p1 = final.reduce(
    (acc, p) => ({
      x: acc.x + p.mass * p.velocity.x,
      y: acc.y + p.mass * p.velocity.y,
      z: acc.z + p.mass * p.velocity.z,
    }),
    { x: 0, y: 0, z: 0 }
  );
  const drift = Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z);
  const mag0 = Math.hypot(p0.x, p0.y, p0.z);
  const relDrift = mag0 > 1e-9 ? drift / mag0 : drift;
  const conserved = relDrift <= tolerance;
  return {
    ruleId: 'conservation.linear-momentum',
    conserved,
    initialValue: p0,
    finalValue: p1,
    absoluteDrift: drift,
    relativeDrift: relDrift,
    tolerance,
    message: conserved
      ? `Linear momentum conserved within tolerance.`
      : `Linear momentum violation: drift magnitude ${drift.toFixed(5)} kg·m/s (relative: ${relDrift.toExponential(2)}).`,
  };
}

/** Check conservation of angular momentum about origin across snapshots. */
export function checkAngularMomentumConservation(
  initial: ParticleState[],
  final: ParticleState[],
  tolerance = 1e-5
): ConservationReport {
  const calcL = (particles: ParticleState[]) =>
    particles.reduce(
      (acc, p) => {
        // L = r x p
        const px = p.mass * p.velocity.x;
        const py = p.mass * p.velocity.y;
        const pz = p.mass * p.velocity.z;
        return {
          x: acc.x + (p.position.y * pz - p.position.z * py),
          y: acc.y + (p.position.z * px - p.position.x * pz),
          z: acc.z + (p.position.x * py - p.position.y * px),
        };
      },
      { x: 0, y: 0, z: 0 }
    );

  const L0 = calcL(initial);
  const L1 = calcL(final);
  const drift = Math.hypot(L1.x - L0.x, L1.y - L0.y, L1.z - L0.z);
  const mag0 = Math.hypot(L0.x, L0.y, L0.z);
  const relDrift = mag0 > 1e-9 ? drift / mag0 : drift;
  const conserved = relDrift <= tolerance;
  return {
    ruleId: 'conservation.angular-momentum',
    conserved,
    initialValue: L0,
    finalValue: L1,
    absoluteDrift: drift,
    relativeDrift: relDrift,
    tolerance,
    message: conserved
      ? `Angular momentum conserved within tolerance.`
      : `Angular momentum violation: drift ${drift.toFixed(5)} kg·m²/s (relative: ${relDrift.toExponential(2)}).`,
  };
}

/** Check total mechanical energy (kinetic + potential) given energy scalars. */
export function checkEnergyConservation(
  initialEnergy: number,
  finalEnergy: number,
  tolerance = 1e-4
): ConservationReport {
  const drift = Math.abs(finalEnergy - initialEnergy);
  const relDrift = Math.abs(initialEnergy) > 1e-9 ? drift / Math.abs(initialEnergy) : drift;
  const conserved = relDrift <= tolerance;
  return {
    ruleId: 'conservation.energy',
    conserved,
    initialValue: initialEnergy,
    finalValue: finalEnergy,
    absoluteDrift: drift,
    relativeDrift: relDrift,
    tolerance,
    message: conserved
      ? `Energy conserved within tolerance (${relDrift.toExponential(2)} ≤ ${tolerance}).`
      : `Energy non-conservation: initial ${initialEnergy.toFixed(4)} J vs final ${finalEnergy.toFixed(4)} J (drift: ${relDrift.toExponential(2)}).`,
  };
}

/** Check probability normalization over a discrete quantum state vector. */
export function checkProbabilityNormalization(
  probabilities: number[],
  tolerance = 1e-6
): ConservationReport {
  const sum = probabilities.reduce((acc, p) => acc + p, 0);
  const drift = Math.abs(sum - 1.0);
  const conserved = drift <= tolerance;
  return {
    ruleId: 'conservation.probability',
    conserved,
    initialValue: 1.0,
    finalValue: sum,
    absoluteDrift: drift,
    relativeDrift: drift,
    tolerance,
    message: conserved
      ? `Probability norm equals 1 within tolerance.`
      : `Probability normalization failed: sum = ${sum.toFixed(6)} (drift: ${drift.toExponential(2)}).`,
  };
}
