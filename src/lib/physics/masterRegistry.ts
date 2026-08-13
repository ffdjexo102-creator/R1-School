// ─── R1 Master Physics Engine Capability Registry ───────────────────────────
// Central singleton aggregating capability nodes across all 16 physics domains,
// building the unified master DAG, running integrity validation, and exposing O(1) queries.

import {
  createPhysicsGraph,
  registerNodes,
  validateGraph,
  getAncestors,
  getDescendants,
  findNodesByDomain,
  findNodesByType,
  type GraphIssue,
} from './capabilityGraph';
import { CONSERVATION_NODES } from './datasets/conservationLaws';
import { ELECTROMAGNETISM_DATASET } from './datasets/electromagnetism';
import { ELECTROMAGNETISM_PART2 } from './datasets/electromagnetism2';
import { FLUIDS_NODES } from './datasets/fluids';
import { FLUIDS_PART2 } from './datasets/fluids2';
import { FRONTIER_PHYSICS_DATASET } from './datasets/frontierPhysics';
import { MATH_SOLVERS_DATASET } from './datasets/mathSolvers';
import { MECHANICS_PART2 } from './datasets/mechanics2';
import { MECHANICS_PART3 } from './datasets/mechanics3';
import { OPTICS_DATASET } from './datasets/optics';
import { OPTICS_PART2 } from './datasets/optics2';
import { QUANTUM_DATASET } from './datasets/quantum';
import { QUANTUM_PART2 } from './datasets/quantum2';
import { ATOMIC_DATASET } from './datasets/atomic';
import { NUCLEAR_DATASET } from './datasets/nuclear';
import { NUCLEAR_PART2 } from './datasets/nuclear2';
import { PARTICLE_PART2 } from './datasets/particle2';
import { CONDENSED_PART2 } from './datasets/condensed2';
import { PLASMA_PART2 } from './datasets/plasma2';
import { ASTRO_PART2 } from './datasets/astro2';
import { RELATIVITY_DATASET } from './datasets/relativity';
import { RELATIVITY_PART2 } from './datasets/relativity2';
import { THERMO_NODES } from './datasets/thermo';
import { THERMO_PART2 } from './datasets/thermo2';
import { WAVES_DATASET } from './datasets/waves';
import { WAVES_PART2 } from './datasets/waves2';
import { MATH_PART2 } from './datasets/math2';
import {
  MASTER_SYLLABUS,
  getSyllabusCoverage,
  getSyllabusForDomain,
  findSyllabusEntriesForNode,
} from './masterSyllabus';
import type { NodeType, PhysicsDomain, PhysicsGraph, PhysicsNode } from './types';

export const ALL_DATASETS: PhysicsNode[] = [
  ...MECHANICS_PART2,
  ...MECHANICS_PART3,
  ...FLUIDS_NODES,
  ...FLUIDS_PART2,
  ...THERMO_NODES,
  ...THERMO_PART2,
  ...CONSERVATION_NODES,
  ...ELECTROMAGNETISM_DATASET,
  ...ELECTROMAGNETISM_PART2,
  ...OPTICS_DATASET,
  ...OPTICS_PART2,
  ...WAVES_DATASET,
  ...WAVES_PART2,
  ...RELATIVITY_DATASET,
  ...RELATIVITY_PART2,
  ...QUANTUM_DATASET,
  ...QUANTUM_PART2,
  ...ATOMIC_DATASET,
  ...NUCLEAR_DATASET,
  ...NUCLEAR_PART2,
  ...PARTICLE_PART2,
  ...CONDENSED_PART2,
  ...PLASMA_PART2,
  ...ASTRO_PART2,
  ...FRONTIER_PHYSICS_DATASET,
  ...MATH_SOLVERS_DATASET,
  ...MATH_PART2,
];

let MASTER_GRAPH: PhysicsGraph | null = null;
let GRAPH_ISSUES: GraphIssue[] = [];

/**
 * Initializes and returns the master unified physics capability graph.
 */
export function getMasterPhysicsGraph(): PhysicsGraph {
  if (!MASTER_GRAPH) {
    const graph = createPhysicsGraph();
    registerNodes(graph, ALL_DATASETS);
    GRAPH_ISSUES = validateGraph(graph);
    MASTER_GRAPH = graph;
  }
  return MASTER_GRAPH;
}

/**
 * Get all validation issues (errors and warnings) detected during graph construction.
 */
export function getMasterGraphIssues(): GraphIssue[] {
  getMasterPhysicsGraph();
  return GRAPH_ISSUES;
}

/**
 * Retrieve a physics capability node by its unique ID.
 */
export function getNodeById(id: string): PhysicsNode | undefined {
  const graph = getMasterPhysicsGraph();
  return graph.nodes.get(id);
}

/**
 * Get all nodes registered under a specific physics domain.
 */
export function getNodesByDomain(domain: PhysicsDomain): PhysicsNode[] {
  const graph = getMasterPhysicsGraph();
  return findNodesByDomain(graph, domain);
}

/**
 * Get all nodes registered under a specific node type (law, definition, solver, experiment, etc.).
 */
export function getNodesByType(type: NodeType): PhysicsNode[] {
  const graph = getMasterPhysicsGraph();
  return findNodesByType(graph, type);
}

/**
 * Get all descendant node IDs of a given node in the DAG.
 */
export function getNodeDescendants(id: string): string[] {
  const graph = getMasterPhysicsGraph();
  return getDescendants(graph, id);
}

/**
 * Get all ancestor node IDs of a given node in the DAG.
 */
export function getNodeAncestors(id: string): string[] {
  const graph = getMasterPhysicsGraph();
  return getAncestors(graph, id);
}

/**
 * Search capability nodes by keyword matching against name, aliases, statement, or tags.
 */
export function searchCapabilityNodes(query: string): PhysicsNode[] {
  const graph = getMasterPhysicsGraph();
  const lower = query.toLowerCase().trim();
  if (!lower) return Array.from(graph.nodes.values());

  return Array.from(graph.nodes.values()).filter(
    (n) =>
      n.name.toLowerCase().includes(lower) ||
      n.id.toLowerCase().includes(lower) ||
      n.statement.toLowerCase().includes(lower) ||
      n.aliases.some((a) => a.toLowerCase().includes(lower)) ||
      n.tags.some((t) => t.toLowerCase().includes(lower)),
  );
}

// ─── Master syllabus exposure ────────────────────────────────────────────────

export { MASTER_SYLLABUS, getSyllabusCoverage, getSyllabusForDomain, findSyllabusEntriesForNode };export type { SyllabusEntry } from './masterSyllabus';
