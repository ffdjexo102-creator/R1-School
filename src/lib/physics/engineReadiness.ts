// ─── Engine Readiness Layer — can the Physics Engine execute a capability? ────
// Distinguishes "the syllabus knows this topic maps to a node" (coverage) from
// "the LabEngine can actually construct, calculate, constrain, evolve or
// simulate physics derived from this node" (engine readiness).
//
// Honesty contract:
//  - `ENGINE_EXECUTED_NODES` is the ONLY source of 'engine-ready' — it must
//    mirror features the LabEngine (src/lib/lab/engine.ts) really implements
//    (rigid-body dynamics, uniform gravity, constant forces, spring/revolute
//    joints, collisions, friction/restitution, measurements, analytic oracles).
//  - `ENGINE_PARTIAL_NODES` mirrors capabilities the engine only approximates.
//  - Everything else is 'knowledge-only' by default — equations on a node are
//    NOT sufficient to claim the engine executes them.
//
// This module never mutates nodes or syllabus mappings.

import { getNodeById, getMasterPhysicsGraph } from './masterRegistry';
import { getSyllabusCoverage, MASTER_SYLLABUS } from './masterSyllabus';
import type { PhysicsNode } from './types';

export type EngineReadiness = 'engine-ready' | 'partial' | 'knowledge-only';

export interface EngineSupportEntry {
  /** Lab capability id (documentation anchor, see lab/capabilityRegistry.ts). */
  capability: string;
  /** How the engine engages the capability. */
  role: 'engine-executed' | 'analytic-oracle' | 'conservation-evaluator';
  rationale: string;
}

/**
 * Canonical nodes the LabEngine genuinely executes. Mirrors:
 *  - engine.ts (Rapier rigid bodies, gravity, user forces, spring/rope/revolute
 *    joints, collisions, friction/restitution, measurements)
 *  - measurements.ts (energy = KE + GPE + spring PE, momentum = m·v,
 *    range / maxHeight analytics)
 *  - physicsUtils.ts (free-fall / projectile / spring / pendulum analytic oracles)
 *  - conservation.ts (mass / linear momentum / energy evaluators over sim state)
 */
export const ENGINE_EXECUTED_NODES: Record<string, EngineSupportEntry> = {
  'mech.Newton-laws': {
    capability: 'rigidBodies',
    role: 'engine-executed',
    rationale: 'Governing law for every rigid body integrated by the engine (F = dp/dt).',
  },
  'mech.newton2': {
    capability: 'userForces',
    role: 'engine-executed',
    rationale: 'F = ma drives constant user forces (v += (F/m)·dt) and gravity response of dynamic bodies.',
  },
  'mech.projectile-motion': {
    capability: 'gravity',
    role: 'analytic-oracle',
    rationale: 'Constant-acceleration projectile: engine integrates motion under world.gravity; flight time / range / max height read out analytically.',
  },
  'mech.rigid-body': {
    capability: 'rigidBodies',
    role: 'engine-executed',
    rationale: 'Bodies with mass, inertia, collision geometry and velocity are the engine core.',
  },
  'mech.momentum': {
    capability: 'momentum',
    role: 'engine-executed',
    rationale: 'p = m·v measurement computed per body from live state.',
  },
  'mech.impulse': {
    capability: 'impulse',
    role: 'engine-executed',
    rationale: 'Instantaneous velocity changes (J = Δp) applied via applyImpulse.',
  },
  'mech.friction': {
    capability: 'friction',
    role: 'engine-executed',
    rationale: 'Contact friction coefficient applied to colliders.',
  },
  'mech.kinetic-energy': {
    capability: 'kineticEnergy',
    role: 'engine-executed',
    rationale: 'KE = ½mv² computed by the energy measurement.',
  },
  'mech.potential-energy': {
    capability: 'potentialEnergy',
    role: 'engine-executed',
    rationale: 'GPE = mgh computed by the energy measurement against groundY.',
  },
  'mech.conservation-energy': {
    capability: 'conservationOfEnergy',
    role: 'engine-executed',
    rationale: 'Mechanical energy tracked across the run; conservation checked against sim state.',
  },
  'elastic.hooke': {
    capability: 'springs',
    role: 'engine-executed',
    rationale: 'F = -k·x spring joints with damping; spring force and spring PE sampled per step.',
  },
  'mech.small-oscillations': {
    capability: 'periodicMotion',
    role: 'analytic-oracle',
    rationale: 'SHM period oracles for springs (2π√(m/k)) and pendulums (2π√(L/g)) against simulated oscillations.',
  },
  'mech.damped-oscillator': {
    capability: 'springs',
    role: 'engine-executed',
    rationale: 'Spring joint damping parameter is implemented (exponential amplitude decay).',
  },
  'conservation.mass': {
    capability: 'collisions',
    role: 'conservation-evaluator',
    rationale: 'Mass conservation evaluator (conservation.ts) checked over sim state.',
  },
  'conservation.energy': {
    capability: 'conservationOfEnergy',
    role: 'conservation-evaluator',
    rationale: 'Energy conservation evaluator (conservation.ts) checked over sim state.',
  },
  'conservation.linear-momentum': {
    capability: 'conservationOfMomentum',
    role: 'conservation-evaluator',
    rationale: 'Linear momentum conservation evaluator (conservation.ts) checked over collisions.',
  },
};

/**
 * Canonical nodes whose physics the engine only approximates or partially
 * exposes. Never 'engine-ready' — the engine does not fully execute them.
 */
export const ENGINE_PARTIAL_NODES: Record<string, EngineSupportEntry> = {
  'mech.gravitation': {
    capability: 'gravity',
    role: 'engine-executed',
    rationale: 'Only the uniform-field limit (g = world.gravity) is executed; inverse-square universal gravitation is not simulated.',
  },
  'mech.drag': {
    capability: 'airResistance',
    role: 'engine-executed',
    rationale: 'Air resistance is not applied by the engine step; analytic drag models only.',
  },
  'mech.terminal-velocity': {
    capability: 'airResistance',
    role: 'analytic-oracle',
    rationale: 'Terminal velocity requires drag, which the engine only partially supports.',
  },
  'mech.angular-momentum': {
    capability: 'angularMomentum',
    role: 'engine-executed',
    rationale: 'Rotation is simulated but angular momentum is not measured.',
  },
  'conservation.angular-momentum': {
    capability: 'angularMomentum',
    role: 'conservation-evaluator',
    rationale: 'Angular momentum evaluator exists but the engine exposes no L = Iω output.',
  },
  'mech.rotational-dynamics': {
    capability: 'angularDynamics',
    role: 'engine-executed',
    rationale: 'Body rotation is simulated (angular damping, lockRotations) but torque/angular velocity are not measurable.',
  },
  'mech.uniform-circular-motion': {
    capability: 'centripetalForce',
    role: 'engine-executed',
    rationale: 'Circular motion emerges from joint constraints (pendulum), no centripetal observable.',
  },
  'mech.centripetal-acceleration': {
    capability: 'centripetalForce',
    role: 'analytic-oracle',
    rationale: 'a = v²/r holds analytically for joint-constrained bodies; not measured directly.',
  },
};

export interface NodeReadinessInfo {
  nodeId: string;
  name: string;
  readiness: EngineReadiness;
  /** Why the engine can/cannot execute this node. */
  rationale: string;
  entry?: EngineSupportEntry;
}

const KNOWLEDGE_TYPE_RATIONALE = {
  law: 'Acknowledged physical law in the knowledge graph; the engine does not execute a dedicated law engine for it.',
  definition: 'Descriptive definition — describes a quantity, not a runnable rule.',
  principle: 'Foundational principle recorded for syllabus reasoning; not directly executed.',
  theorem: 'Mathematical theorem recorded in the knowledge graph.',
  postulate: 'Postulate recorded in the knowledge graph.',
  constitutive_relation: 'Material relation recorded; no matching material model in the engine.',
  empirical_relation: 'Empirical relation recorded; no backing engine feature.',
  approximation: 'Approximation formula recorded; engine does not apply it.',
  model: 'Model description; requires engine features to run, which are not implemented.',
  conservation_law: 'Conservation rule catalogued; execution requires its evaluator to be wired to sim state.',
  symmetry: 'Structured symmetry description; not executed.',
  equation: 'Equation on a node is structured knowledge — execution requires an engine feature.',
  derived_equation: 'Derived relation recorded; execution requires an engine feature.',
  identity: 'Mathematical identity recorded; not executed.',
  boundary_condition: 'Boundary specification; engine bounds are world.cfg (bounds/groundY), not a BC solver.',
  initial_condition: 'Initial-state specification; the engine loads initial conditions from the definition.',
  constraint: 'Constraint description; engine implements spring/revolute/rope joints only.',
  constant: 'Constant value (CODATA) catalogued; no runtime need.',
  observable: 'Observation description; measurements exist only where the engine exposes them.',
  solver: 'Registered solver tool; execution depends on the integration target.',
  experiment: 'Experiment template description.',
  visualization: 'Visual description; no engine feature.',
  material_model: 'Material model described; no material registry in the engine.',
  particle_model: 'Particle model described; the engine simulates rigid bodies, not particles.',
  field_model: 'Field model described; the engine has no field solver.',
  statistical_model: 'Statistical model described; no statistical sampling in the engine.',
} as const;

export const DEFAULT_READINESS: EngineReadiness = 'knowledge-only';

/** Deterministic readiness of a single canonical node (no side effects). */
export function readinessOfNode(node: PhysicsNode): NodeReadinessInfo {
  const executed = ENGINE_EXECUTED_NODES[node.id];
  if (executed) {
    return { nodeId: node.id, name: node.name, readiness: 'engine-ready', rationale: executed.rationale, entry: executed };
  }
  const partial = ENGINE_PARTIAL_NODES[node.id];
  if (partial) {
    return { nodeId: node.id, name: node.name, readiness: 'partial', rationale: partial.rationale, entry: partial };
  }
  return {
    nodeId: node.id,
    name: node.name,
    readiness: 'knowledge-only',
    rationale:
      KNOWLEDGE_TYPE_RATIONALE[node.type] ??
      'Structured knowledge without a matching engine feature — the engine cannot execute it.',
  };
}

export function getNodeReadiness(nodeId: string): NodeReadinessInfo | undefined {
  const node = getNodeById(nodeId);
  return node ? readinessOfNode(node) : undefined;
}

/** All canonical node ids the engine executes (sorted, deterministic). */
export function getEngineExecutedNodeIds(): string[] {
  return Object.keys(ENGINE_EXECUTED_NODES).sort();
}

// ─── Syllabus readiness (Phase 3) ─────────────────────────────────────────────

/** Classification of one syllabus topic (partition, exactly one bucket). */
export type TopicReadiness =
  | 'engine-ready'
  | 'partial'
  | 'knowledge-only'
  | 'missing';

export interface SyllabusTopicReadiness {
  topicCode: string;
  topic: string;
  domain: string;
  nodeIds: string[];
  readiness: TopicReadiness;
  /** Readiness of every mapped node (for UI detail). */
  nodeReadiness: NodeReadinessInfo[];
}

const RANK: Record<TopicReadiness, number> = {
  'engine-ready': 3,
  partial: 2,
  'knowledge-only': 1,
  missing: 0,
};

export const bestTopicReadiness = (infos: NodeReadinessInfo[]): TopicReadiness => {
  if (infos.length === 0) return 'missing';
  const levels = infos.map((i) => i.readiness);
  if (levels.includes('engine-ready')) return 'engine-ready';
  if (levels.includes('partial')) return 'partial';
  return 'knowledge-only';
};

/**
 * Deterministic readiness classification of every syllabus topic. A topic is
 * 'engine-ready' only when at least one of its mapped nodes is executed by the
 * engine. This does NOT touch MASTER_SYLLABUS mappings — coverage and
 * readiness stay independent axes.
 */
export function getSyllabusTopicReadiness(): SyllabusTopicReadiness[] {
  const graph = getMasterPhysicsGraph();
  return MASTER_SYLLABUS.map((entry) => {
    const infos = entry.nodeIds
      .filter((id) => graph.nodes.has(id))
      .map((id) => readinessOfNode(graph.nodes.get(id)!));
    return {
      topicCode: entry.topicCode,
      topic: entry.topic,
      domain: entry.domain,
      nodeIds: entry.nodeIds,
      nodeReadiness: infos,
      readiness: infos.length === 0 ? 'missing' : bestTopicReadiness(infos),
    };
  });
}

export interface SyllabusReadinessReport {
  totalTopics: number;
  covered: number;
  engineReady: number;
  partial: number;
  knowledgeOnly: number;
  missing: number;
  coverageFraction: number;
  engineReadyFraction: number;
  byDomain: Record<string, { total: number; engineReady: number; partial: number; knowledgeOnly: number; missing: number }>;
}

export function getSyllabusReadinessReport(): SyllabusReadinessReport {
  const topics = getSyllabusTopicReadiness();
  const byDomain: SyllabusReadinessReport['byDomain'] = {};
  let engineReady = 0;
  let partial = 0;
  let knowledgeOnly = 0;
  let missing = 0;
  for (const t of topics) {
    if (t.readiness === 'engine-ready') engineReady++;
    else if (t.readiness === 'partial') partial++;
    else if (t.readiness === 'knowledge-only') knowledgeOnly++;
    else missing++;
    const d = byDomain[t.domain] ?? { total: 0, engineReady: 0, partial: 0, knowledgeOnly: 0, missing: 0 };
    d.total++;
    if (t.readiness === 'engine-ready') d.engineReady++;
    else if (t.readiness === 'partial') d.partial++;
    else if (t.readiness === 'knowledge-only') d.knowledgeOnly++;
    else d.missing++;
    byDomain[t.domain] = d;
  }
  const total = topics.length;
  const covered = engineReady + partial + knowledgeOnly;
  return {
    totalTopics: total,
    covered,
    engineReady,
    partial,
    knowledgeOnly,
    missing,
    coverageFraction: covered / total,
    engineReadyFraction: engineReady / total,
    byDomain,
  };
}

// ─── Engine asset census for the final report ─────────────────────────────────

export interface EngineCatalogCounts {
  laws: number;
  equations: number;
  models: number;
  constraints: number;
  conservation: number;
  solvers: number;
  materials: number;
  fields: number;
  particles: number;
}

/** Count canonical nodes per structural kind (type-based, deterministic). */
export function getEngineCatalogCounts(): EngineCatalogCounts {
  const graph = getMasterPhysicsGraph();
  let laws = 0;
  let equations = 0;
  let models = 0;
  let constraints = 0;
  let conservation = 0;
  let solvers = 0;
  let materials = 0;
  let fields = 0;
  let particles = 0;
  for (const n of graph.nodes.values()) {
    switch (n.type) {
      case 'law': laws++;
        break;
      case 'equation':
      case 'derived_equation': equations++;
        break;
      case 'model':
      case 'approximation': models++;
        break;
      case 'constraint': constraints++;
        break;
      case 'conservation_law': conservation++;
        break;
      case 'solver': solvers++;
        break;
      case 'material_model': materials++;
        break;
      case 'field_model': fields++;
        break;
      case 'particle_model': particles++;
        break;
      default: break;
    }
  }
  return { laws, equations, models, constraints, conservation, solvers, materials, fields, particles };
}

export { getSyllabusCoverage };