// ─── Machine-Readable Provenance / Explanation Graph Builder ────────────────
// Builds structured explanation DAGs tracing:
// input → physical object → selected model → governing law → substituted parameters
//       → numerical solver → final observable.

import type { ExplanationGraph, ExplanationNodeSpec, PhysicsNode } from './types';

export interface ExplanationBuildInput {
  simulationId: string;
  objectType: string;
  objectParameters: Record<string, unknown>;
  targetNode: PhysicsNode;
  solverId: string;
  solverRationale: string;
  computedObservables: Record<string, { value: number | string; unit: string }>;
}

export function buildExplanationGraph(input: ExplanationBuildInput): ExplanationGraph {
  const nodes = new Map<string, ExplanationNodeSpec>();
  const edges: Array<{ from: string; to: string; relation: string }> = [];

  // 1. User / Initial Input Node
  const inputId = `exp-input-${input.simulationId}`;
  nodes.set(inputId, {
    id: inputId,
    type: 'input',
    label: 'Simulation Specification',
    description: `Initial conditions and user parameters configured for ${input.objectType}.`,
    data: input.objectParameters,
  });

  // 2. Physical Object Node
  const objId = `exp-obj-${input.simulationId}`;
  nodes.set(objId, {
    id: objId,
    type: 'physical_object',
    label: `Object: ${input.objectType}`,
    description: `Instantiated physical object belonging to domain ${input.targetNode.domain}.`,
  });
  edges.push({ from: inputId, to: objId, relation: 'instantiates' });

  // 3. Selected Model Node
  const modelId = `exp-model-${input.simulationId}`;
  nodes.set(modelId, {
    id: modelId,
    type: 'selected_model',
    label: `Model: ${input.targetNode.subdomain}`,
    description: `Regime of validity: ${input.targetNode.validity}`,
    data: { assumptions: input.targetNode.assumptions },
  });
  edges.push({ from: objId, to: modelId, relation: 'modeled_by' });

  // 4. Governing Law Node
  const lawId = `exp-law-${input.targetNode.id}`;
  nodes.set(lawId, {
    id: lawId,
    type: 'governing_law',
    label: `Governing Law: ${input.targetNode.name}`,
    description: input.targetNode.statement,
    data: {
      equations: input.targetNode.equations.map((e) => e.text),
      constants: input.targetNode.constants,
    },
  });
  edges.push({ from: modelId, to: lawId, relation: 'governed_by' });

  // 5. Substituted Parameters Node
  const paramId = `exp-params-${input.simulationId}`;
  nodes.set(paramId, {
    id: paramId,
    type: 'substituted_parameters',
    label: 'Substituted Equation Symbols',
    description: 'Calculated and bound SI unit symbols.',
    data: input.objectParameters,
  });
  edges.push({ from: lawId, to: paramId, relation: 'substitutes' });

  // 6. Numerical Solver Node
  const solverId = `exp-solver-${input.solverId}`;
  nodes.set(solverId, {
    id: solverId,
    type: 'numerical_solver',
    label: `Solver: ${input.solverId}`,
    description: input.solverRationale,
  });
  edges.push({ from: paramId, to: solverId, relation: 'solved_by' });

  // 7. Final Observable Nodes
  for (const [obsKey, obsVal] of Object.entries(input.computedObservables)) {
    const obsId = `exp-obs-${obsKey}-${input.simulationId}`;
    nodes.set(obsId, {
      id: obsId,
      type: 'final_observable',
      label: `Observable: ${obsKey}`,
      description: `Calculated physical observable: ${obsVal.value} ${obsVal.unit}`,
      data: obsVal,
    });
    edges.push({ from: solverId, to: obsId, relation: 'produces' });
  }

  return {
    nodes,
    edges,
    rootId: inputId,
  };
}
