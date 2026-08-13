// ─── Constraint Registry — declarative joint model for future experiments ─────
// Lab constraints are built from object types today (spring/pendulum/pulley
// create their joints during world load). This registry is the declarative
// model future experiments will reference; the engine's createConstraint /
// removeConstraint API is the stable entry point. Kinds marked `supported`
// are fully wired; the rest are reserved for later experiments.

export type LabConstraintKind = 'spring' | 'revolute' | 'rope';

export interface LabConstraintDef {
  kind: LabConstraintKind;
  label: string;
  description: string;
  /** Whether the engine can currently create this constraint type. */
  supported: boolean;
  /** Whether an implicit anchor body (pivot/wheel) is required. */
  requiresAnchor: boolean;
}

export interface SpringConstraintParams {
  restLength: number;
  stiffness: number; // N/m
  damping: number; // N·s/m
}

export interface RevoluteConstraintParams {
  anchorRelative: { x: number; y: number; z: number };
  axis: { x: number; y: number; z: number };
}

export interface RopeConstraintParams {
  restLength: number;
  stiffness: number;
  damping: number;
}

export type LabConstraintParams =
  | { kind: 'spring'; params: SpringConstraintParams }
  | { kind: 'revolute'; params: RevoluteConstraintParams }
  | { kind: 'rope'; params: RopeConstraintParams };

export const CONSTRAINT_REGISTRY: LabConstraintDef[] = [
  {
    kind: 'spring',
    label: 'Spring',
    description: 'Elastic coupling between a fixed anchor and a dynamic body (Hooke force + damping).',
    supported: true,
    requiresAnchor: true,
  },
  {
    kind: 'revolute',
    label: 'Hinge (revolute)',
    description: 'Rotational joint about a fixed pivot — the pendulum rod. Built implicitly today from pendulum objects.',
    supported: false,
    requiresAnchor: true,
  },
  {
    kind: 'rope',
    label: 'Rope / pulley rope',
    description: 'Stiff spring rope coupling two weights — used by the pulley. Built implicitly today from pulley objects.',
    supported: false,
    requiresAnchor: true,
  },
];

const constraintsByKind = new Map<LabConstraintKind, LabConstraintDef>(
  CONSTRAINT_REGISTRY.map((c) => [c.kind, c]),
);

export function getConstraintDef(kind: LabConstraintKind): LabConstraintDef {
  const def = constraintsByKind.get(kind);
  if (!def) throw new Error(`Unknown lab constraint kind: ${kind}`);
  return def;
}

export function isConstraintSupported(kind: LabConstraintKind): boolean {
  return getConstraintDef(kind).supported;
}