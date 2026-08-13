// ─── Object Registry ──────────────────────────────────────────────────────────
// The single source of truth for what a student can place in the lab, the
// default properties of every object type, which properties are editable in
// the UI, and how visuals map to physics. Adding a new object type = one entry.

import type { LabObjectState, LabObjectTypeId, Vec3 } from './types';
import { resolveAssetForType, type LabVisualKind } from './assetRegistry';

export type EditablePropKey =
  | 'mass'
  | 'position'
  | 'rotation'
  | 'velocity'
  | 'friction'
  | 'restitution'
  | 'gravityScale'
  | 'radius'
  | 'height'
  | 'size'
  | 'stiffness'
  | 'restLength'
  | 'damping'
  | 'color';

export interface LabObjectTypeDef {
  id: LabObjectTypeId;
  label: string;
  category: 'Mechanics' | 'Laboratory' | 'Future';
  /** Physically-oblivious visual key resolved through the Asset Registry. */
  visual: LabVisualKind;
  /** Canonical asset id (see assetRegistry.ts). */
  assetId: string;
  description: string;
  /** Whether students may spawn this type in the builder. */
  spawnable: boolean;
  /** Which properties the Properties panel exposes. */
  editable: EditablePropKey[];
  defaults: Omit<LabObjectState, 'id' | 'name' | 'position' | 'rotation' | 'velocity'>;
  defaultColor: string;
  /** Volume estimate (m³) used to derive mass→density for Rapier. */
  volumeAtDefaults: number;
}

const ZERO: Vec3 = { x: 0, y: 0, z: 0 };

type LabObjectTypeDefBase = Omit<LabObjectTypeDef, 'assetId'>;

const OBJECT_TYPE_BASE: LabObjectTypeDefBase[] = [
  {
    id: 'ball',
    label: 'Ball',
    category: 'Mechanics',
    visual: 'sphere',
    description: 'Solid sphere (smooth, bouncy).',
    spawnable: true,
    editable: ['mass', 'position', 'rotation', 'velocity', 'friction', 'restitution', 'gravityScale', 'radius', 'color'],
    defaults: { type: 'ball', size: ZERO, radius: 0.25, height: 0, mass: 1, friction: 0.4, restitution: 0.3, gravityScale: 1, fixed: false, color: '#3b82f6' },
    defaultColor: '#3b82f6',
    volumeAtDefaults: (4 / 3) * Math.PI * 0.25 ** 3,
  },
  {
    id: 'sphere',
    label: 'Sphere',
    category: 'Mechanics',
    visual: 'sphere',
    description: 'Heavy steel sphere.',
    spawnable: true,
    editable: ['mass', 'position', 'rotation', 'velocity', 'friction', 'restitution', 'gravityScale', 'radius', 'color'],
    defaults: { type: 'sphere', size: ZERO, radius: 0.3, height: 0, mass: 5, friction: 0.2, restitution: 0.1, gravityScale: 1, fixed: false, color: '#94a3b8' },
    defaultColor: '#94a3b8',
    volumeAtDefaults: (4 / 3) * Math.PI * 0.3 ** 3,
  },
  {
    id: 'box',
    label: 'Box',
    category: 'Mechanics',
    visual: 'box',
    description: 'Rectangular wooden block.',
    spawnable: true,
    editable: ['mass', 'position', 'rotation', 'velocity', 'friction', 'restitution', 'gravityScale', 'size', 'color'],
    defaults: { type: 'box', size: { x: 0.5, y: 0.5, z: 0.5 }, radius: 0, height: 0, mass: 2, friction: 0.5, restitution: 0.05, gravityScale: 1, fixed: false, color: '#d97706' },
    defaultColor: '#d97706',
    volumeAtDefaults: 0.125,
  },
  {
    id: 'block',
    label: 'Block',
    category: 'Mechanics',
    visual: 'box',
    description: 'Compact dense block.',
    spawnable: true,
    editable: ['mass', 'position', 'rotation', 'velocity', 'friction', 'restitution', 'gravityScale', 'size', 'color'],
    defaults: { type: 'block', size: { x: 0.4, y: 0.3, z: 0.4 }, radius: 0, height: 0, mass: 2, friction: 0.6, restitution: 0.02, gravityScale: 1, fixed: false, color: '#7c3aed' },
    defaultColor: '#7c3aed',
    volumeAtDefaults: 0.048,
  },
  {
    id: 'cylinder',
    label: 'Cylinder',
    category: 'Mechanics',
    visual: 'cylinder',
    description: 'Cylindrical roller.',
    spawnable: true,
    editable: ['mass', 'position', 'rotation', 'velocity', 'friction', 'restitution', 'gravityScale', 'radius', 'height', 'color'],
    defaults: { type: 'cylinder', size: ZERO, radius: 0.2, height: 0.6, mass: 1.5, friction: 0.4, restitution: 0.1, gravityScale: 1, fixed: false, color: '#0ea5e9' },
    defaultColor: '#0ea5e9',
    volumeAtDefaults: Math.PI * 0.2 ** 2 * 0.6,
  },
  {
    id: 'ramp',
    label: 'Ramp',
    category: 'Mechanics',
    visual: 'wedge',
    description: 'Inclined plane (rigid).',
    spawnable: true,
    editable: ['position', 'rotation', 'friction', 'restitution', 'size', 'color'],
    defaults: { type: 'ramp', size: { x: 2, y: 0.5, z: 1 }, radius: 0, height: 0, mass: 0, friction: 0.5, restitution: 0.0, gravityScale: 1, fixed: true, color: '#8b5e34' },
    defaultColor: '#8b5e34',
    volumeAtDefaults: 0.5,
  },
  {
    id: 'platform',
    label: 'Platform',
    category: 'Laboratory',
    visual: 'platform',
    description: 'Long flat table surface (rigid).',
    spawnable: true,
    editable: ['position', 'rotation', 'friction', 'restitution', 'size', 'color'],
    defaults: { type: 'platform', size: { x: 8, y: 0.1, z: 3 }, radius: 0, height: 0, mass: 0, friction: 0.5, restitution: 0.0, gravityScale: 1, fixed: true, color: '#64748b' },
    defaultColor: '#64748b',
    volumeAtDefaults: 2.4,
  },
  {
    id: 'weight',
    label: 'Weight',
    category: 'Mechanics',
    visual: 'cylinder',
    description: 'Dense calibrated weight.',
    spawnable: true,
    editable: ['mass', 'position', 'rotation', 'velocity', 'friction', 'restitution', 'gravityScale', 'radius', 'height', 'color'],
    defaults: { type: 'weight', size: ZERO, radius: 0.18, height: 0.35, mass: 5, friction: 0.6, restitution: 0.01, gravityScale: 1, fixed: false, color: '#1e293b' },
    defaultColor: '#1e293b',
    volumeAtDefaults: Math.PI * 0.18 ** 2 * 0.35,
  },
  {
    id: 'spring',
    label: 'Spring',
    category: 'Mechanics',
    visual: 'coil',
    description: 'Helical spring — requires an anchor; couples to the selected object.',
    spawnable: true,
    editable: ['position', 'stiffness', 'restLength', 'damping', 'color'],
    defaults: { type: 'spring', size: ZERO, radius: 0.18, height: 0, mass: 0, friction: 0.5, restitution: 0, gravityScale: 1, fixed: true, color: '#eab308', spring: { restLength: 1.2, stiffness: 60, damping: 0.8 } },
    defaultColor: '#eab308',
    volumeAtDefaults: 0,
  },
  {
    id: 'pendulum',
    label: 'Pendulum',
    category: 'Mechanics',
    visual: 'pendulum',
    description: 'Bob on a rigid rod (revolute pivot).',
    spawnable: true,
    editable: ['position', 'mass', 'friction', 'restitution', 'height', 'color'],
    defaults: { type: 'pendulum', size: ZERO, radius: 0.2, height: 1.6, mass: 2, friction: 0.1, restitution: 0, gravityScale: 1, fixed: false, color: '#f59e0b', pivotHeight: 2.2 },
    defaultColor: '#f59e0b',
    volumeAtDefaults: (4 / 3) * Math.PI * 0.2 ** 3,
  },
  {
    id: 'pulley',
    label: 'Pulley',
    category: 'Future',
    visual: 'pulley',
    description: 'Wheel with spring-rope coupled weights (spring approx).',
    spawnable: true,
    editable: ['position', 'color'],
    defaults: { type: 'pulley', size: ZERO, radius: 0.3, height: 0.1, mass: 0, friction: 0.1, restitution: 0, gravityScale: 1, fixed: true, color: '#14b8a6' },
    defaultColor: '#14b8a6',
    volumeAtDefaults: 0,
  },
  {
    id: 'wall',
    label: 'Wall',
    category: 'Laboratory',
    visual: 'wall',
    description: 'Rigid barrier.',
    spawnable: true,
    editable: ['position', 'rotation', 'size', 'color'],
    defaults: { type: 'wall', size: { x: 3, y: 2, z: 0.15 }, radius: 0, height: 0, mass: 0, friction: 0.4, restitution: 0.1, gravityScale: 1, fixed: true, color: '#475569' },
    defaultColor: '#475569',
    volumeAtDefaults: 0.9,
  },
];

/** Registered object type defs, each with its canonical asset id attached. */
export const OBJECT_REGISTRY: LabObjectTypeDef[] = OBJECT_TYPE_BASE.map((d) => ({
  ...d,
  // lab.<typeId>.standard matches the ids in assetRegistry.ts.
  assetId: `lab.${d.id}.standard`,
}));

const registryMap = new Map<LabObjectTypeId, LabObjectTypeDef>(
  OBJECT_REGISTRY.map((d) => [d.id, d]),
);

export function getObjectTypeDef(id: LabObjectTypeId): LabObjectTypeDef {
  const def = registryMap.get(id);
  if (!def) throw new Error(`Unknown lab object type: ${id}`);
  return def;
}

export function isSpawnableType(id: LabObjectTypeId): boolean {
  return getObjectTypeDef(id).spawnable;
}

let counter = 0;
export function nextObjectId(prefix = 'obj'): string {
  counter += 1;
  return `${prefix}_${Date.now().toString(36)}_${counter}_${Math.random().toString(36).slice(2, 6)}`;
}