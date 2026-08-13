// ─── Capability Graph Registry ────────────────────────────────────────────────
// Provides a branching graph of physics capabilities / nodes as defined in
// physicsTypes.ts. This is the core data structure for the expanded registry.

import type {
  PhysicsNode,
  PhysicsGraph,
  GraphEdge,
  NodeType,
  Status,
} from './physicsTypes';

/**
 * Create an empty graph instance.
 */
export function createPhysicsGraph(): PhysicsGraph {
  return {
    nodes: new Map<string, PhysicsNode>(),
    edges: [],
    adjacency: new Map<string, Set<string>>(),
    reverseAdjacency: new Map<string, Set<string>>(),
  };
}

/** Global singleton graph for the application lifecycle. */
let GLOBAL_GRAPH: PhysicsGraph | null = null;

/** Initialise the global graph if not already done. */
export function initGlobalGraph(): PhysicsGraph {
  if (!GLOBAL_GRAPH) {
    GLOBAL_GRAPH = createPhysicsGraph();
  }
  return GLOBAL_GRAPH;
}

/** Add a node to the graph, replacing any existing node with the same id. */
export function addNode(node: PhysicsNode): void {
  const graph = initGlobalGraph();
  graph.nodes.set(node.id, node);
  // Ensure adjacency entries exist
  if (!graph.adjacency.has(node.id)) graph.adjacency.set(node.id, new Set());
  if (!graph.reverseAdjacency.has(node.id)) graph.reverseAdjacency.set(node.id, new Set());
}

/** Add an edge – it updates adjacency maps for fast queries. */
export function addEdge(edge: GraphEdge): void {
  const graph = initGlobalGraph();
  graph.edges.push(edge);
  // forward adjacency
  let set = graph.adjacency.get(edge.from);
  if (!set) {
    set = new Set();
    graph.adjacency.set(edge.from, set);
  }
  set.add(edge.to);
  // reverse adjacency
  let rev = graph.reverseAdjacency.get(edge.to);
  if (!rev) {
    rev = new Set();
    graph.reverseAdjacency.set(edge.to, rev);
  }
  rev.add(edge.from);
}

/** Retrieve a node by id – throws if missing. */
export function getNode(id: string): PhysicsNode {
  const graph = initGlobalGraph();
  const node = graph.nodes.get(id);
  if (!node) throw new Error(`Physics node not found: ${id}`);
  return node;
}

/** Get all direct child node ids of a given node. */
export function getChildren(id: string): string[] {
  const graph = initGlobalGraph();
  const set = graph.adjacency.get(id);
  return set ? Array.from(set) : [];
}

/** Get all direct parent node ids of a given node. */
export function getParents(id: string): string[] {
  const graph = initGlobalGraph();
  const set = graph.reverseAdjacency.get(id);
  return set ? Array.from(set) : [];
}

/** Find nodes by type – useful for listing all laws, solvers, etc. */
export function findNodesByType(type: NodeType): PhysicsNode[] {
  const graph = initGlobalGraph();
  const result: PhysicsNode[] = [];
  for (const node of graph.nodes.values()) {
    if (node.type === type) result.push(node);
  }
  return result;
}

/** Helper to create a minimal PhysicsNode from legacy capability data. */
export function nodeFromLegacyCapability(data: {
  id: string;
  name: string;
  description: string;
  status: 'supported' | 'partial' | 'planned';
  parameters: string[];
  supportedObjectTypes: string[];
}): PhysicsNode {
  const now = new Date().toISOString();
    const node: PhysicsNode = {
    id: data.id,
    name: data.name,
    aliases: [],
    domain: 'classical_mechanics', // legacy caps belong to classical mechanics
    subdomain: 'core',
    type: 'law',
    // Legacy status values ('supported','partial','planned') are mapped to a generic
    // node status. Using 'exact' for supported, 'approximate' for partial, and 'model' for planned.
    status: (data.status === 'supported'
      ? 'exact'
      : data.status === 'partial'
      ? 'approximate'
      : 'model') as any as import('./physicsTypes').Status,
    statement: data.description,
    equations: [],
    variables: [],
    constants: [],
    units: {},
    assumptions: [],
    validity: {
      description: 'Applicable within standard classroom physics assumptions.',
      constraints: {},
    },
    dependencies: [],
    parentNodes: [],
    childNodes: [],
    derivedNodes: [],
    inverseRelations: [],
    conservationLaws: [],
    symmetries: [],
    initialConditions: [],
    boundaryConditions: [],
    constraints: [],
    solverRequirements: [],
    numericalMethod: null,
    visualization: null,
    observableOutputs: [],
    inputParameters: [],
    outputParameters: [],
    uncertaintyModel: null,
    educationalLevel: 'high_school',
    difficulty: 1,
    examples: [],
    counterexamples: [],
    tests: [],
    references: [],
    tags: [],
    createdAt: now,
    updatedAt: now,
  };

  return node;
}

/** Load legacy capability list into the graph – called once at startup. */
export function loadLegacyCapabilities(legacy: {
  id: string;
  name: string;
  description: string;
  status: 'supported' | 'partial' | 'planned';
  parameters: string[];
  supportedObjectTypes: string[];
}[]): void {
  // Clear existing nodes/edges first
  const graph = initGlobalGraph();
  graph.nodes.clear();
  graph.edges.length = 0;
  graph.adjacency.clear();
  graph.reverseAdjacency.clear();

  // Insert nodes
  for (const cap of legacy) {
    const node = nodeFromLegacyCapability(cap);
    addNode(node);
  }

  // Establish simple dependency edges: e.g., everything depends on "gravity" if needed
  // Here we create a minimal example – later the full system will add richer edges.
  const gravityNode = graph.nodes.get('gravity');
  if (gravityNode) {
    for (const node of graph.nodes.values()) {
      if (node.id !== 'gravity') {
        addEdge({ from: node.id, to: 'gravity', type: 'depends_on' });
      }
    }
  }
}

/** Export the singleton graph for read‑only consumers. */
export function getGraph(): PhysicsGraph {
  return initGlobalGraph();
}

/** Utility: retrieve ids of all nodes that are marked as status 'supported'. */
export function getSupportedNodeIds(): string[] {
  const graph = initGlobalGraph();
  const ids: string[] = [];
  for (const node of graph.nodes.values()) {
    // In the graph, a 'supported' legacy capability maps to status 'exact'.
    if (node.status === 'exact') ids.push(node.id);
  }
  return ids;
}

/** Convenience wrapper used by old API – returns legacy‑style capability objects. */
export function getLegacyCapability(id: string) {
  const node = getNode(id);
  // Map back to the shape expected by older code
  return {
    id: node.id,
    name: node.name,
    description: node.statement,
    status: node.status,
    parameters: node.inputParameters.map((p) => p.name),
    supportedObjectTypes: node.tags, // legacy used tags for object types; placeholder
  };
}