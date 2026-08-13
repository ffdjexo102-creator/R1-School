// ─── Automatic Educational Experiment Template Generator ─────────────────────
// Generates structured classroom & lab experiment templates for any capability node.

import type { ExperimentTemplate, PhysicsNode, EducationalLevel } from './types';

export function generateExperimentTemplate(node: PhysicsNode): ExperimentTemplate {
  const eqMain = node.equations[0];
  const primarySymbols = eqMain ? eqMain.symbols : [];

  const controllable = primarySymbols.slice(1).map((s) => ({
    symbol: s.symbol,
    unit: s.unit,
    typicalRange: '0.1 - 100.0',
    description: `Independent variable: ${s.name}`,
  }));

  const targetSymbol = primarySymbols[0] ?? { symbol: 'y', name: 'dependent quantity', unit: 'SI unit' };

  return {
    id: `exp-template-${node.id}`,
    title: `Experimental Investigation of ${node.name}`,
    objective: `Verify the physical validity of ${node.name} and measure ${targetSymbol.name} under controlled lab conditions.`,
    nodeIds: [node.id, ...node.dependencies],
    controllableParameters: controllable,
    measuredVariables: [
      { symbol: targetSymbol.symbol, unit: targetSymbol.unit, description: `Dependent output: ${targetSymbol.name}` },
      ...controllable.map((c) => ({ symbol: c.symbol, unit: c.unit, description: c.description })),
    ],
    predictedVariables: [
      {
        symbol: targetSymbol.symbol,
        unit: targetSymbol.unit,
        derivedFrom: eqMain ? [eqMain.id] : [],
      },
    ],
    procedure: [
      `1. Set up the apparatus ensuring ${node.assumptions.join('; ') || 'standard laboratory conditions'}.`,
      `2. Calibrate sensor equipment to record ${targetSymbol.name} (${targetSymbol.unit}).`,
      `3. Systematically vary parameter ${controllable[0]?.symbol ?? 'x'} while holding other variables constant.`,
      `4. Record 10 independent measurement data points and compute mean and standard error.`,
      `5. Plot ${targetSymbol.symbol} versus ${controllable[0]?.symbol ?? 'x'} and fit theoretical equation: ${eqMain?.text ?? node.statement}.`,
      `6. Check for conservation laws: ${node.conservationLaws.join(', ') || 'mechanical energy conservation'}.`,
    ],
    expectedGraphs: [
      {
        xAxis: controllable[0]?.symbol ?? 'Independent parameter',
        yAxis: targetSymbol.symbol,
        expectedShape: node.type === 'law' ? 'Linear / Power law scaling' : 'Functional dependence',
      },
    ],
    expectedInvariants: node.conservationLaws.map((ruleId) => ({
      name: `Conservation Rule: ${ruleId}`,
      expression: 'dE/dt = 0 or ΔP = 0',
      conservationLawId: ruleId,
    })),
    uncertaintySources: [
      'Sensor calibration tolerance',
      'Frictional drag and thermal dissipation losses',
      'Human response time / digital sampling discretization error',
    ],
    failureModes: [
      `Operating outside validity regime: ${node.validity}`,
      'Uncalibrated background offset',
      'Structural resonance or numerical solver divergence',
    ],
    interpretation: `If the experimental data points lie within 2σ confidence bounds of the curve predicted by ${node.name}, the model regime holds. Deviations indicate out-of-domain phenomena or unmodeled dissipation.`,
    extensionExperiments: [
      `Extend to high-velocity / non-linear regime to test validity bounds.`,
      `Incorporate secondary damping and friction parameters.`,
    ],
    educationalLevel: 'undergraduate',
    estimatedTimeMinutes: 45,
  };
}
