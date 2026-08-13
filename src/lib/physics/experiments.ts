// ─── R1 Experiment Template Generator ───────────────────────────────────────
// Auto‑generate lean experiment templates from PhysicsNode metadata, plus a few
// hand‑crafted seed templates for core laws. All generated templates conform to
// the `ExperimentTemplate` schema used by the R1 Lab experiment pipeline.

import type {
  PhysicsNode,
  ExperimentTemplate,
  PhysicsEquation,
  EquationSymbolDef,
  EducationalLevel,
} from './types';
import { CONSERVATION_RULES } from './conservation';

/**
 * Convert a lean `PhysicsNode` into an `ExperimentTemplate`. Fields mapped:
 *
 *   node.id           → experiment id prefix
 *   node.name         → title
 *   node.statement    → objective (short)
 *   node.assumptions  → assumptions list
 *   node.equations    → equations referenced
 *   node.inputParameters → controllable parameters
 *   node.observableOutputs → measured variables
 *   node.educationalLevel → estimatedTimeMinutes scaling
 */
export function nodeToExperimentTemplate(node: PhysicsNode): ExperimentTemplate {
  // 1️⃣ Controllable parameters
  type InputParam = { symbol: string; name: string; unit: string; defaultValue?: number; range?: [number, number]; description?: string };
  let controllableParameters: { symbol: string; unit: string; typicalRange: string; description: string }[] = [];
  if (node.inputParameters && node.inputParameters.length > 0) {
    controllableParameters = node.inputParameters.map((p) => ({
      symbol: p.symbol,
      unit: p.unit,
      typicalRange: `${p.defaultValue ?? 0}–${p.range ? (p.range[1] ?? 10) : 10}`,
      description: p.description ?? '',
    }));
  }
  if (controllableParameters.length === 0) {
    // Fall back to symbols from equations
    const symbols = node.equations.flatMap((eq) => eq.symbols);
    const seen = new Set<string>();
    controllableParameters = symbols
      .filter((s) => !seen.has(s.symbol) && seen.add(s.symbol))
      .map((s) => ({
        symbol: s.symbol,
        unit: s.unit,
        typicalRange: '0–10',
        description: s.name,
      }));
  }

  // 2️⃣ Measured variables
  let measuredVariables: { symbol: string; unit: string; description: string }[] = [];
  if (node.observableOutputs && node.observableOutputs.length > 0) {
    measuredVariables = node.observableOutputs.map((o) => {
      const symInfo = node.equations.length > 0
        ? node.equations[0].symbols.find((s) => s.symbol === o)
        : undefined;
      return {
        symbol: o,
        unit: symInfo?.unit ?? 'unknown',
        description: o,
      };
    });
  }

  // 3️⃣ Predicted variables
  type PredVar = { symbol: string; unit: string; derivedFrom: string[]; expectedRange?: string };
  let predictedVariables: PredVar[] = [];
  if (node.outputParameters && node.outputParameters.length > 0) {
    predictedVariables = node.outputParameters.map((p) => ({
      symbol: p.symbol,
      unit: p.unit,
      derivedFrom: p.derivedFrom ?? [],
      expectedRange: p.expectedRange,
    }));
  }

  // 4️⃣ Educational level → estimated time (minutes).
  const eduToMinutes: Record<EducationalLevel, number> = {
    high: 10,
    undergraduate: 30,
    graduate: 60,
  };
  const estimatedTime = eduToMinutes[node.educationalLevel] ?? 30;

  // 5️⃣ Assemble the template.
  return {
    id: node.id.replace(/\./g, '-'),
    title: node.name,
    objective: node.statement,
    nodeIds: [node.id],
    controllableParameters,
    measuredVariables,
    predictedVariables,
    procedure: node.assumptions?.map((a) => `Apply assumption: ${a}`) ?? [],
    expectedGraphs: [],
    expectedInvariants: node.conservationLaws?.map((ruleId) => {
      const rule = (global as any).CONSERVATION_RULE_MAP.get(ruleId);
      if (!rule) return null;
      return {
        name: rule.name,
        expression: `d${rule.conservedQuantity.toLowerCase()}/dt ≈ 0`,
        conservationLawId: ruleId,
      };
    }).filter(Boolean) ?? [],
    uncertaintySources: [],
    failureModes: [],
    interpretation: node.statement,
    extensionExperiments: [],
    educationalLevel: node.educationalLevel,
    estimatedTimeMinutes: estimatedTime,
  } as ExperimentTemplate;
}

/**
 * Hand‑crafted seed experiments for core laws – these provide structured
 * procedure, measured/predicted variables, expected graphs and invariants that
 * the auto‑generator cannot produce without extra domain knowledge.
 */
export const SEED_EXPERIMENTS: Record<string, ExperimentTemplate> = {
  // 1️⃣ Projectile motion (Newton's second law, acceleration form)
  'exp.projectile': {
    id: 'exp.projectile',
    title: 'Projectile Motion',
    objective: 'Launch a projectile at a given angle and speed; measure its trajectory, range and peak height.',
    nodeIds: ['mech.projectile'],
    controllableParameters: [
      { symbol: 'v0', unit: 'm/s', typicalRange: '10–50', description: 'initial speed' },
      { symbol: 'theta', unit: 'rad', typicalRange: '0.1–1.5', description: 'launch angle' },
      { symbol: 'g', unit: 'm/s²', typicalRange: '8–10', description: 'gravity' },
    ],
    measuredVariables: [
      { symbol: 'x', unit: 'm', description: 'horizontal position' },
      { symbol: 'y', unit: 'm', description: 'vertical position' },
      { symbol: 'vx', unit: 'm/s', description: 'horizontal velocity' },
      { symbol: 'vy', unit: 'm/s', description: 'vertical velocity' },
    ],
    predictedVariables: [
      { symbol: 'R', unit: 'm', derivedFrom: ['mech.projectile'], expectedRange: '20–200', description: 'theoretical range' },
      { symbol: 'H', unit: 'm', derivedFrom: ['mech.projectile'], expectedRange: '5–25', description: 'theoretical max height' },
    ],
    procedure: [
      'Set launch angle θ and initial speed v0.',
      'Release projectile from rest at origin.',
      'Record x(t), y(t) at 0.01 s intervals until y ≤ 0.',
      'Compute range R = max x(t) and peak height H = max y(t).',
    ],
    expectedGraphs: [
      { xAxis: 'Time (s)', yAxis: 'Height (m)', expectedShape: 'parabola opening downwards', keyFeatures: ['vertex at t = v0 sinθ / g', 'intercept at t = 2 v0 sinθ / g'] },
      { xAxis: 'Time (s)', yAxis: 'Horizontal position (m)', expectedShape: 'linear increase', keyFeatures: ['slope = v0 cosθ'] },
    ],
    expectedInvariants: [
      { name: 'Energy conservation', expression: '½ m v₀² ≈ m g H + ½ m (vₓ² + vᵧ²) at any t', conservationLawId: 'conservation.energy' },
    ],
    uncertaintySources: ['Air resistance (neglected)', 'Measurement timing error (±0.01 s)', 'Angle setter calibration (±1°)'],
    failureModes: ['String snaps', 'Release mechanism jams', 'Angle scale misread'],
    interpretation: 'The horizontal range is R = v₀² sin(2θ)/g; peak height H = v₀² sin²θ/(2g). Deviations signal unmodelled drag or release errors.',
    extensionExperiments: ['vary mass', 'compare vacuum vs air', 'add wind vector'],
    educationalLevel: 'high',
    estimatedTimeMinutes: 45,
  },

  // 2️⃣ Simple harmonic oscillator (small‑oscillations node)
  'exp.shm': {
    id: 'exp.shm',
    title: 'Simple Harmonic Oscillator',
    objective: 'Verify that a mass‑spring system obeys SHM: period independent of amplitude for small oscillations.',
    nodeIds: ['mech.small-oscillations'],
    controllableParameters: [
      { symbol: 'm', unit: 'kg', typicalRange: '0.1–2', description: 'mass' },
      { symbol: 'k', unit: 'N/m', typicalRange: '1–20', description: 'spring constant' },
    ],
    measuredVariables: [
      { symbol: 'x', unit: 'm', description: 'displacement from equilibrium' },
      { symbol: 'T', unit: 's', description: 'measured period' },
    ],
    predictedVariables: [
      { symbol: 'T', unit: 's', derivedFrom: ['mech.small-oscillations'], expectedRange: '0.45–2.0', description: 'theoretical T = 2π√(m/k)' },
    ],
    procedure: [
      'Attach mass m to spring of constant k; set vertical or horizontal.',
      'Displace mass by small amplitude (≤ 10% of spring rest length).',
      'Release from rest and record time for 10 complete oscillations.',
      'Compute period T = recorded_time / 10.',
    ],
    expectedGraphs: [
      { xAxis: 'Time (s)', yAxis: 'Displacement (m)', expectedShape: 'sinusoidal', keyFeatures: ['zero crossings at T/2 intervals'] },
      { xAxis: 'T vs 2π√(m/k)', yAxis: '', expectedShape: 'identity line', keyFeatures: ['slope ≈ 1'] },
    ],
    expectedInvariants: [
      { name: 'Energy conservation', expression: '½ k A² ≈ ½ m v² + ½ k x²', conservationLawId: 'conservation.energy' },
    ],
    uncertaintySources: ['Amplitude too large (non‑linear regime)', 'Friction at pivot', 'Timing accuracy (±0.05 s)'],
    failureModes: ['Spring yields permanently', 'Mass hits stops', 'Pivot seizes'],
    interpretation: 'Period T = 2π√(m/k) holds for amplitudes where Hooke’s law is linear; large amplitudes require the full nonlinear ODE.',
    extensionExperiments: ['add damping', 'use two springs in series/parallel', 'measure velocity at equilibrium'],
    educationalLevel: 'high',
    estimatedTimeMinutes: 45,
  },

  // 3️⃣ Ideal gas law verification
  'exp.ideal-gas': {
    id: 'exp.ideal-gas',
    title: 'Ideal Gas Law',
    objective: 'Verify pV = nRT for a fixed mass of gas at constant temperature.',
    nodeIds: ['thermo.ideal-gas'],
    controllableParameters: [
      { symbol: 'p', unit: 'Pa', typicalRange: '1e4–1e5', description: 'pressure' },
      { symbol: 'V', unit: 'm³', typicalRange: '0.01–0.1', description: 'volume' },
      { symbol: 'T', unit: 'K', typicalRange: '300–400', description: 'temperature' },
    ],
    measuredVariables: [
      { symbol: 'p', unit: 'Pa', description: 'measured pressure' },
      { symbol: 'V', unit: 'm³', description: 'measured volume' },
      { symbol: 'T', unit: 'K', description: 'measured temperature' },
    ],
    predictedVariables: [
      { symbol: 'n', unit: 'mol', derivedFrom: ['thermo.ideal-gas'], expectedRange: '0.01–0.1', description: 'computed n = pV/(RT)' },
    ],
    procedure: [
      'Fill a sealed syringe with air at room temperature.',
      'Set syringe plunger to a target volume V and record equilibrium pressure p.',
      'Record temperature T with a thermometer.',
      'Repeat for at least three different volumes.',
      'Compute n = pV/(R T) for each trial and report the average.',
    ],
    expectedGraphs: [
      { xAxis: '1/V (m⁻³)', yAxis: 'p (Pa)', expectedShape: 'straight line', keyFeatures: ['slope = n R', 'intercept ≈ 0'] },
      { xAxis: 'p (Pa)', yAxis: 'V (m³)', expectedShape: 'hyperbola', keyFeatures: ['p·V = const (isotherm)'] },
    ],
    expectedInvariants: [
      { name: 'Ideal gas constancy', expression: 'p·V/(n R) ≈ T', conservationLawId: 'conservation.energy' },
    ],
    uncertaintySources: ['Temperature fluctuations (±1 K)', 'Pressure sensor accuracy (±0.5 Pa)', 'Volume calibration (±1 mL)'],
    failureModes: ['Syringe leaks', 'Temperature not equilibrated', 'Gas condensation at low T'],
    interpretation: 'The ideal gas law is verified if p·V/(n R) is constant across trials and within experimental uncertainty of T.',
    extensionExperiments: ['add heater/cooler to vary T', 'use different gases (He, CO₂)', 'verify Boyle’s law (isothermal) and Charles’s law (isobaric)'],
    educationalLevel: 'undergraduate',
    estimatedTimeMinutes: 60,
  },
};

/** Auto‑generate a template from a node; falls back to hand‑crafted seed if present. */
export function generateExperimentTemplate(node: PhysicsNode): ExperimentTemplate {
  if (SEED_EXPERIMENTS[node.id]) {
    return SEED_EXPERIMENTS[node.id];
  }
  return nodeToExperimentTemplate(node);
}

/** Retrieve a previously generated (or seeded) template by node id. */
export function getExperimentTemplate(nodeId: string): ExperimentTemplate | undefined {
  return SEED_EXPERIMENTS[nodeId] || (global as any).GENERATED_TEMPLATE_MAP?.[nodeId];
}

/** Populate the global generated‑template map for all nodes in a list. */
export function populateGeneratedTemplates(nodes: PhysicsNode[]): void {
  for (const n of nodes) {
    if (!SEED_EXPERIMENTS[n.id]) {
      (global as any).GENERATED_TEMPLATE_MAP!.set(n.id, nodeToExperimentTemplate(n));
    }
  }
}

/** Convenience: map every node in a PhysicsNode[] to its template. */
export function templatesForNodes(nodes: PhysicsNode[]): Record<string, ExperimentTemplate> {
  const out: Record<string, ExperimentTemplate> = {};
  for (const n of nodes) {
    out[n.id] = generateExperimentTemplate(n);
  }
  return out;
}