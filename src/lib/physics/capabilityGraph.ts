// ─── R1 Physics Capability Graph — node factory, graph assembly, validation ─
// Datasets (src/lib/physics/datasets/*) declare capability nodes with a terse
// factory; this module stores them in a branching graph and validates the
// integrity of every node before it is served to the rest of the R1 Lab.

import type {
  GraphEdge,
  NodeType,
  PhysicsDomain,
  PhysicsGraph,
  PhysicsNode,
} from './types';

// Datasets import these types via '../capabilityGraph' — re-export for compat.
export type { PhysicsDomain, PhysicsNode, EquationSymbolDef, PhysicsEquation } from './types';

// ─── Node factory ────────────────────────────────────────────────────────────

export type NodeInput = Partial<PhysicsNode> &
  Pick<PhysicsNode, 'id' | 'name' | 'statement' | 'type'>;

const DEFAULTS = {
  aliases: [],
  subdomain: 'core',
  equations: [],
  constants: [],
  assumptions: [],
  validity: 'Not declared.',
  dependencies: [],
  derivedNodes: [],
  conservationLaws: [],
  symmetries: [],
  numericalMethods: [],
  observableOutputs: [],
  educationalLevel: 'undergraduate',
  difficulty: 2,
  status: 'planned',
  inverseRelations: [],
  tags: [],
  crossDomainLinks: [],
  references: [],
} as const;

/** Build a fully-populated PhysicsNode from a partial definition. */
export function node(input: NodeInput): PhysicsNode {
  const domain: PhysicsDomain = (input.domain ?? 'classical-mechanics') as PhysicsDomain;
  return {
    ...DEFAULTS,
    ...input,
    domain,
  } as PhysicsNode;
}

// ─── Graph operations ────────────────────────────────────────────────────────

export function createPhysicsGraph(): PhysicsGraph {
  return {
    nodes: new Map<string, PhysicsNode>(),
    edges: [],
    adjacency: new Map<string, Set<string>>(),
    reverseAdjacency: new Map<string, Set<string>>(),
  };
}

export function addNodeToGraph(graph: PhysicsGraph, n: PhysicsNode): void {
  graph.nodes.set(n.id, n);
  if (!graph.adjacency.has(n.id)) graph.adjacency.set(n.id, new Set());
  if (!graph.reverseAdjacency.has(n.id)) graph.reverseAdjacency.set(n.id, new Set());
}

export function addEdgeToGraph(graph: PhysicsGraph, edge: GraphEdge): void {
  graph.edges.push(edge);
  let fwd = graph.adjacency.get(edge.from);
  if (!fwd) {
    fwd = new Set();
    graph.adjacency.set(edge.from, fwd);
  }
  fwd.add(edge.to);
  let rev = graph.reverseAdjacency.get(edge.to);
  if (!rev) {
    rev = new Set();
    graph.reverseAdjacency.set(edge.to, rev);
  }
  rev.add(edge.from);
}

/**
 * Register an array of nodes plus the edges implied by their structure:
 * derivedNodes → 'derives' edge; dependencies → 'depends_on' edge;
 * conservationLaws → 'conserves' edge; numericalMethods → 'solves' edge;
 * crossDomainLinks → 'cross_domain' edge.
 */
export function registerNodes(graph: PhysicsGraph, nodes: PhysicsNode[]): void {
  for (const n of nodes) addNodeToGraph(graph, n);
  for (const n of nodes) {
    for (const child of n.derivedNodes) {
      addEdgeToGraph(graph, { from: n.id, to: child, type: 'derives' });
    }
    for (const dep of n.dependencies) {
      addEdgeToGraph(graph, { from: n.id, to: dep, type: 'depends_on' });
    }
    for (const rule of n.conservationLaws) {
      addEdgeToGraph(graph, { from: n.id, to: rule, type: 'conserves' });
    }
    for (const solverId of n.numericalMethods) {
      addEdgeToGraph(graph, { from: n.id, to: solverId, type: 'solves' });
    }
    for (const link of n.crossDomainLinks) {
      addEdgeToGraph(graph, { from: n.id, to: link.target, type: 'cross_domain', description: link.relation });
    }
  }
}

// ─── Queries ─────────────────────────────────────────────────────────────────

export function getChildren(graph: PhysicsGraph, id: string): string[] {
  const set = graph.adjacency.get(id);
  return set ? Array.from(set) : [];
}

export function getParents(graph: PhysicsGraph, id: string): string[] {
  const set = graph.reverseAdjacency.get(id);
  return set ? Array.from(set) : [];
}

/** Breadth-first descendant ids. */
export function getDescendants(graph: PhysicsGraph, id: string): string[] {
  const seen = new Set<string>();
  const queue = [id];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const next of getChildren(graph, cur)) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  seen.delete(id);
  return Array.from(seen);
}

/** Breadth-first ancestor ids. */
export function getAncestors(graph: PhysicsGraph, id: string): string[] {
  const seen = new Set<string>();
  const queue = [id];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const next of getParents(graph, cur)) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  seen.delete(id);
  return Array.from(seen);
}

export function findNodesByType(graph: PhysicsGraph, type: NodeType): PhysicsNode[] {
  const out: PhysicsNode[] = [];
  for (const n of graph.nodes.values()) if (n.type === type) out.push(n);
  return out;
}

export function findNodesByDomain(graph: PhysicsGraph, domain: PhysicsDomain): PhysicsNode[] {
  const out: PhysicsNode[] = [];
  for (const n of graph.nodes.values()) if (n.domain === domain) out.push(n);
  return out;
}

// ─── Validation ──────────────────────────────────────────────────────────────

export interface GraphIssue {
  severity: 'error' | 'warning';
  nodeId?: string;
  message: string;
}

/**
 * Integrity checks required before the registry may be served:
 * - ids are unique
 * - dependencies / derivedNodes / conservationLaws / numericalMethods resolve
 * - every equation symbol is declared with a unit
 * - derivedFrom points at an existing equation id
 * - derivedNodes round-trips (a child that lists the node as dependency is a warning)
 */
export function validateGraph(graph: PhysicsGraph): GraphIssue[] {
  const issues: GraphIssue[] = [];
  const knownEquationIds = new Set<string>();
  for (const n of graph.nodes.values()) {
    for (const e of n.equations) knownEquationIds.add(e.id);
  }

  for (const n of graph.nodes.values()) {
    const check = (refs: string[], what: string) => {
      for (const ref of refs) {
        if (!graph.nodes.has(ref)) {
          if (what === 'solver' && (ref.startsWith('solver.') || ref.startsWith('solver_'))) {
            continue; // Solver registry handles solvers
          }
          issues.push({
            severity: 'error',
            nodeId: n.id,
            message: `Unknown ${what} reference: ${ref}`,
          });
        }
      }
    };
    check(n.dependencies, 'dependency');
    check(n.derivedNodes, 'derivedNode');
    check(n.conservationLaws, 'conservationLaw');
    check(n.numericalMethods, 'solver');

    const declared = new Set<string>();
    for (const e of n.equations) {
      if (!e.id || !e.text) {
        issues.push({ severity: 'error', nodeId: n.id, message: 'Equation missing id or text.' });
      }
      for (const s of e.symbols) {
        if (!s.symbol || !s.name || !s.unit) {
          issues.push({
            severity: 'error',
            nodeId: n.id,
            message: `Symbol ${JSON.stringify(s)} in equation ${e.id} must declare symbol, name and unit.`,
          });
        }
        declared.add(s.symbol);
      }
      for (const from of e.derivedFrom ?? []) {
        if (!knownEquationIds.has(from)) {
          issues.push({
            severity: 'warning',
            nodeId: n.id,
            message: `derivedFrom references unknown equation: ${from}`,
          });
        }
      }
    }

    for (const ref of n.derivedNodes) {
      if (graph.nodes.has(ref) && !graph.nodes.get(ref)!.dependencies.includes(n.id)) {
        issues.push({
          severity: 'warning',
          nodeId: n.id,
          message: `Derived node ${ref} does not list this node as a dependency (parent/child asymmetry).`,
        });
      }
    }
    if (!n.statement || n.statement.length < 8) {
      issues.push({ severity: 'warning', nodeId: n.id, message: 'Statement is missing or too short.' });
    }
    if (n.difficulty < 1 || n.difficulty > 5) {
      issues.push({ severity: 'error', nodeId: n.id, message: `Difficulty ${n.difficulty} out of range 1-5.` });
    }
  }

  // Duplicate id detection
  const seenIds = new Set<string>();
  for (const n of graph.nodes.values()) {
    if (seenIds.has(n.id)) {
      issues.push({ severity: 'error', message: `Duplicate node id: ${n.id}` });
    }
    seenIds.add(n.id);
  }

  return issues;
}

export function hasErrors(issues: GraphIssue[]): boolean {
  return issues.some((i) => i.severity === 'error');
}
