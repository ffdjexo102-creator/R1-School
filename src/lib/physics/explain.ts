// ─── R1 Explanation Graph ───────────────────────────────────────────────────
// Machine‑readable provenance chain for every displayed simulation result.
// Every displayed result must expose a causal/graph‑structured explanation:
//   input → physical object → selected model → governing law
//   → substituted parameters → intermediate quantities → numerical solver
//   → final observable.
//
// This module builds the ExplanationGraph from a PhysicsNode + supplied inputs.

import type {
  ExplanationGraph,
  ExplanationNodeSpec,
  ExplanationNodeType,
  PhysicsNode,
  PhysicsEquation,
  EquationSymbolDef,
} from './types';

export interface ExplanationBuildInput {
  /** The physics node whose law produced the result. */
  node: PhysicsNode;
  /** Optional numeric inputs keyed by symbol name. */
  parameterValues: Record<string, number>;
  /** Optional intermediate quantities computed by the engine. */
  intermediateQuantities?: Record<string, number>;
  /** Optional final observable value. */
  finalObservableValue?: number;
  /** Optional human‑readable result description. */
  resultLabel?: string;
}

/** Build a provenance/explanation graph for a physics‐engine result. */
export function buildExplanation(input: ExplanationBuildInput): ExplanationGraph {
  const { node, parameterValues, intermediateQuantities, finalObservableValue, resultLabel } = input;

  const graph: ExplanationGraph = {
    nodes: new Map(),
    edges: [],
    rootId: node.id,
  };

  // 1️⃣ Input / initial state node
  const inputNodeId = `${node.id}:input`;
  graph.nodes.set(inputNodeId, {
    id: inputNodeId,
    type: 'input',
    label: `${node.name} — input state`,
    description: node.statement,
    data: { symbols: node.equations.map((e) => e.symbols.map((s) => s.symbol)) },
  });
  graph.rootId = inputNodeId;

  // 2️⃣ Physical object / simulation state node
  const objNodeId = `${node.id}:object`;
  graph.nodes.set(objNodeId, {
    id: objNodeId,
    type: 'physical_object',
    label: `${node.name} — simulated object`,
    description: `Domain: ${node.domain}; Type: ${node.type}`,
    data: { domain: node.domain, nodeId: node.id },
  });
  graph.edges.push({ from: inputNodeId, to: objNodeId, relation: 'initializes' });

  // 3️⃣ Selected model / governing law node
  const lawNodeId = `${node.id}:law`;
  graph.nodes.set(lawNodeId, {
    id: lawNodeId,
    type: 'governing_law',
    label: `${node.name} — governing law`,
    description: node.statement,
    data: {
      equations: node.equations.map((eq) => ({
        id: eq.id,
        text: eq.text,
        symbols: eq.symbols.map((s) => ({ name: s.name, unit: s.unit })),
        inverseKind: eq.inverseKind,
        derivedFrom: eq.derivedFrom,
      })),
      assumptions: node.assumptions,
      validity: node.validity,
    },
  });
  graph.edges.push({ from: objNodeId, to: lawNodeId, relation: 'governed_by' });

  // 4️⃣ Substituted parameters node
  const subParamsNodeId = `${node.id}:substituted-params`;
  const resolvedSymbols = node.equations.reduce((acc, eq) => {
    eq.symbols.forEach((s) => {
      if (parameterValues[s.symbol] !== undefined) acc[s.symbol] = parameterValues[s.symbol];
    });
    return acc;
  }, {} as Record<string, number>);
  graph.nodes.set(subParamsNodeId, {
    id: subParamsNodeId,
    type: 'substituted_parameters',
    label: `${node.name} — substituted parameters`,
    description: `Resolved { ${Object.keys(resolvedSymbols).map((k) => `${k}=${resolvedSymbols[k]}`.trim()).join(', ')} }`,
    data: { resolvedSymbols },
  });
  graph.edges.push({ from: lawNodeId, to: subParamsNodeId, relation: 'uses_parameters' });

  // 5️⃣ Intermediate quantities node (optional)
  let intermediateNodeId: string | undefined;
  if (intermediateQuantities) {
    intermediateNodeId = `${node.id}:intermediate`;
    graph.nodes.set(intermediateNodeId, {
      id: intermediateNodeId,
      type: 'intermediate_quantity',
      label: `${node.name} — intermediate quantities`,
      description: 'Quantities evaluated after parameter substitution.',
      data: { quantities: intermediateQuantities },
    });
    graph.edges.push({ from: subParamsNodeId, to: intermediateNodeId, relation: 'computes' });
  }

  // 6️⃣ Numerical solver node (optional – present when a solver was invoked)
  let solverNodeId: string | undefined;
  if (node.numericalMethods?.length) {
    solverNodeId = `${node.id}:solver`;
    graph.nodes.set(solverNodeId, {
      id: solverNodeId,
      type: 'numerical_solver',
      label: `${node.name} — numerical solver`,
      description: `Selected: ${node.numericalMethods.join(', ')}`,
      data: { methods: node.numericalMethods },
    });
    const target = intermediateNodeId || subParamsNodeId;
    graph.edges.push({ from: solverNodeId, to: target, relation: 'applied' });
  }

  // 7️⃣ Final observable node
  const finalNodeId = `${node.id}:final-observable`;
  graph.nodes.set(finalNodeId, {
    id: finalNodeId,
    type: 'final_observable',
    label: resultLabel || `${node.name} — final observable`,
    description: `Result of applying ${node.name} to the simulated system`,
    data: {
      value: finalObservableValue,
      unit: node.outputParameters?.find((p) => p.symbol === node.observableOutputs?.[0])?.unit ?? 'unknown',
    },
  });
  const source = intermediateNodeId || solverNodeId || subParamsNodeId;
  graph.edges.push({ from: source, to: finalNodeId, relation: 'produces' });

  return graph;
}

/** Render the explanation graph as a human‑readable dot‑style string (useful for UI tooltips). */
export function explainGraphToString(graph: ExplanationGraph): string {
  const lines: string[] = [];
  for (const node of graph.nodes.values()) {
    const label = node.label.replace(/\n/g, ' ');
    lines.push(`${node.id} [label="${label}", shape=box]`);
  }
  for (const edge of graph.edges) {
    lines.push(`${edge.from} -> ${edge.to} [label="${edge.relation}"]`);
  }
  return lines.join('\n');
}