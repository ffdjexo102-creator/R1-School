// ─── World Engine Plan — capability resolution for Lab worlds ────────────────
// Pure, deterministic translation of an ExperimentDefinition into the canonical
// physics capabilities (node ids from the master capability graph) that the
// LabEngine will actually execute, the solver it will use, the conservation
// expectations that hold for the world, and the boundary / initial conditions
// encoded by the definition.
//
// This is the "intent → world spec → capability selection → engine execution"
// seam: the LLM only produces a world specification; the physics it exercises
// is decided HERE, from engine truth — never invented by the model.

import { getNodeById } from '../physics/masterRegistry';
import { selectSolver, SOLVER_REGISTRY } from '../physics/solvers';
import { readinessOfNode } from '../physics/engineReadiness';
import type { PhysicsDomain, SolverSelection } from '../physics/types';
import type { ExperimentDefinition, LabObjectTypeId, MeasurementKind } from './types';

export type WorldCapabilityRole =
  | 'engine-executed'
  | 'analytic-oracle'
  | 'boundary'
  | 'constraint'
  | 'conservation'
  | 'observable'
  | 'solver';

export interface WorldCapabilityResolution {
  /** Canonical capability node id from the master physics graph. */
  nodeId: string;
  nodeName: string;
  domain: PhysicsDomain;
  /** How the engine engages this capability for THIS world. */
  role: WorldCapabilityRole;
  /** What in the definition exercises it. */
  reference: string;
}

export interface ConservationExpectation {
  ruleId: string;
  name: string;
  rationale: string;
}

export interface WorldEnginePlan {
  definitionId: string;
  title: string;
  /** Canonical node ids the plan resolves to (sorted, unique). */
  capabilityNodeIds: string[];
  resolutions: WorldCapabilityResolution[];
  /** Solver selected from the physics solver registry for this world. */
  solver: SolverSelection;
  /** Solver registry entry the report describes. */
  solverName: string;
  conservationExpectations: ConservationExpectation[];
  boundaryConditions: string[];
  initialConditions: string[];
  engineNote: string;
}

interface Res {
  resolutions: WorldCapabilityResolution[];
  seen: Set<string>;
}

const resolve = (res: Res, nodeId: string, role: WorldCapabilityRole, reference: string) => {
  if (res.seen.has(nodeId)) return;
  const node = getNodeById(nodeId);
  if (!node) return;
  res.seen.add(nodeId);
  res.resolutions.push({
    nodeId,
    nodeName: node.name,
    domain: node.domain,
    role,
    reference,
  });
};

const objectMotion = (o: { velocity: { x: number; y: number; z: number } }): boolean =>
  Math.hypot(o.velocity.x, o.velocity.y, o.velocity.z) > 1e-9;

const MOVING_TYPES: LabObjectTypeId[] = ['ball', 'sphere', 'box', 'block', 'cylinder', 'weight', 'pendulum', 'pulley'];

/**
 * Deterministically map a validated world definition onto the canonical
 * capability nodes the LabEngine executes. Roles distinguish engine-executed
 * features, analytic oracles, structural boundaries, constraints, conservation
 * expectations, observables and the selected solver.
 */
export function buildWorldEnginePlan(def: ExperimentDefinition): WorldEnginePlan {
  const res: Res = { resolutions: [], seen: new Set() };
  const refs = {
    gravity: `world.gravity = ${def.world.gravity} m/s²`,
    forceCount: def.forces.filter((f) => f.enabled).length,
    objectCount: def.objects.length,
  };

  const resolver = (nodeId: string, role: WorldCapabilityRole, reference: string) =>
    resolve(res, nodeId, role, reference);

  // ── Mechanics: laws & motion ──────────────────────────────────────────────
  resolver('mech.Newton-laws', 'engine-executed', `${refs.objectCount} rigid body(ies) integrated by the engine`);
  resolver('mech.newton2', 'engine-executed', refs.forceCount > 0 ? `${refs.forceCount} enabled constant force(s)` : 'gravity response of dynamic bodies');
  resolver('mech.rigid-body', 'engine-executed', `${refs.objectCount} body(ies) with mass/inertia/colliders`);

  const hasMoving = def.objects.some((o) => !o.fixed && MOVING_TYPES.includes(o.type));
  const hasHorizontalMotion = def.objects.some(
    (o) => !o.fixed && Math.hypot(o.velocity.x, o.velocity.z) > 1e-6,
  );
  const kinds = new Set<MeasurementKind>(def.measurements.map((m) => m.kind));
  if (def.world.gravity !== 0 || def.objects.some((o) => o.gravityScale !== 1)) {
    resolver('mech.gravitation', 'engine-executed', `${refs.gravity}; gravityScale overrides on ${def.objects.filter((o) => o.gravityScale !== 1).length} object(s)`);
  }
  if (def.objects.some((o) => objectMotion(o))) {
    resolver('mech.impulse', 'engine-executed', 'initial velocities applied at load (J = Δp)');
  }
  const hasProjectileMeasurement = kinds.has('range') || kinds.has('maxHeight');
  if (
    hasHorizontalMotion &&
    def.objects.some((o) => !o.fixed && o.type === 'ball' && o.gravityScale === 1) &&
    (hasMoving || hasProjectileMeasurement)
  ) {
    resolver('mech.projectile-motion', 'analytic-oracle', 'constant-acceleration trajectory under world.gravity');
  }

  // ── Contacts: collisions, friction, restitution, momentum ────────────────
  const dynamic = def.objects.filter((o) => !o.fixed);
  if (dynamic.length >= 2 || def.objects.some((o) => o.restitution > 0)) {
    resolver('mech.momentum', 'engine-executed', 'linear momentum from live state per body');
    resolver('conservation.linear-momentum', 'conservation', 'collision response conserves momentum within the dynamic set');
  }
  if (def.objects.some((o) => o.friction > 0)) {
    resolver('mech.friction', 'engine-executed', `friction on ${def.objects.filter((o) => o.friction > 0).length} object(s)`);
  }
  if (def.objects.some((o) => o.restitution > 0)) {
    resolver('mech.friction', 'engine-executed', 'restitution contact model shared with friction solver');
  }

  // ── Constraints & periodic motion ─────────────────────────────────────────
  if (def.objects.some((o) => o.type === 'spring' && !!o.spring)) {
    resolver('elastic.hooke', 'engine-executed', 'spring joint(s): F = -k·x with rest length + damping');
    resolver('mech.small-oscillations', 'analytic-oracle', 'SHM period T = 2π√(m/k) predicted from joint parameters');
    if (def.objects.some((o) => o.spring && o.spring.damping > 0)) {
      resolver('mech.damped-oscillator', 'engine-executed', 'spring damping parameter c > 0');
    }
  }
  if (def.objects.some((o) => o.type === 'pendulum' || o.type === 'pulley')) {
    resolver('mech.small-oscillations', 'analytic-oracle', 'periodic motion of constrained bodies (pendulum/pulley)');
  }

  // ── Observables ───────────────────────────────────────────────────────────
  if (kinds.has('momentum')) resolver('mech.momentum', 'observable', 'momentum measurement(s)');
  if (kinds.has('energy')) {
    resolver('mech.kinetic-energy', 'observable', 'energy measurement (KE = ½mv²)');
    resolver('mech.potential-energy', 'observable', 'energy measurement (GPE = mgh)');
    resolver('mech.conservation-energy', 'conservation', 'mechanical energy tracked across the run');
  }
  if (kinds.has('force')) resolver('mech.newton2', 'observable', 'force measurement(s)');
  if (hasHorizontalMotion && (kinds.has('range') || kinds.has('maxHeight'))) {
    resolver('mech.projectile-motion', 'analytic-oracle', 'range / maxHeight extrema tracked from live trajectory');
  }
  if (def.forces.some((f) => f.enabled)) {
    resolver('mech.newton2', 'engine-executed', 'enabled constant forces produce F = ma on target bodies');
  }

  // ── Conservation expectations ─────────────────────────────────────────────
  const conservationExpectations: ConservationExpectation[] = [];
  if (hasMoving && def.world.gravity === 0 && def.forces.filter((f) => f.enabled).length === 0) {
    conservationExpectations.push({
      ruleId: 'conservation.linear-momentum',
      name: 'Conservation of Linear Momentum',
      rationale: 'No external forces act — total momentum of the dynamic set is conserved.',
    });
  }
  if (def.measurements.some((m) => m.kind === 'energy')) {
    conservationExpectations.push({
      ruleId: 'conservation.energy',
      name: 'Conservation of Energy',
      rationale: 'Mechanical energy is tracked; drift signals friction/restitution losses.',
    });
  }
  if (def.objects.length >= 2) {
    conservationExpectations.push({
      ruleId: 'conservation.mass',
      name: 'Conservation of Mass',
      rationale: 'Bodies are rigid — no mass exchange between objects.',
    });
  }

  // ── Solver selection from the physics solver registry ─────────────────────
  const solver = selectSolver({
    problemType: 'constrained_dynamics',
    domain: 'classical-mechanics',
    hasContacts: def.objects.length >= 2,
  });
  const solverName = SOLVER_REGISTRY[solver.solverId]?.name ?? solver.solverId;

  // ── Boundary / initial conditions (structural, from the definition) ───────
  const boundaryConditions = [
    `floor at groundY = ${def.world.groundY} m (contact, restitution/friction per body)`,
    `containment walls at x/z = ±${def.world.bounds} m (fixed colliders)`,
  ];
  const initialConditions = def.objects.map(
    (o) => `${o.name} at (${o.position.x}, ${o.position.y}, ${o.position.z}) m, v = (${o.velocity.x}, ${o.velocity.y}, ${o.velocity.z}) m/s${o.fixed ? ', fixed' : ''}`,
  );

  res.resolutions.sort((a, b) => a.nodeId.localeCompare(b.nodeId));

  const engineNote =
    'All physics is executed by the LabEngine (Rapier rigid-body solver, fixed 60 Hz step). ' +
    `Selected registry solver: ${solverName}. The AI did not define any physics — only the world specification.`;

  return {
    definitionId: def.id,
    title: def.title,
    capabilityNodeIds: res.resolutions.map((r) => r.nodeId),
    resolutions: res.resolutions,
    solver,
    solverName,
    conservationExpectations,
    boundaryConditions,
    initialConditions,
    engineNote,
  };
}

/** Compact view for the AI result card / syllabus-readiness reporting. */
export function summarizeEnginePlan(plan: WorldEnginePlan): string[] {
  const ready: string[] = [];
  const others: string[] = [];
  for (const r of plan.resolutions) {
    const info = readinessOfNode(getNodeById(r.nodeId)!);
    const line = `${r.nodeId} (${r.role})`;
    (info.readiness === 'engine-ready' ? ready : others).push(line);
  }
  return [...ready, ...others];
}