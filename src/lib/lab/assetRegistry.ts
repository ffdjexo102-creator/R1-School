// ─── Asset Registry — declarative 3D asset ids for lab objects ────────────────
// Experiment definitions can reference assets by id ("lab.ball.standard") so
// the renderer (or future glTF pipeline) resolves the visual from a registry
// instead of hard-coding shapes in experiment components. Object types map to
// a default asset; the asset carries the visual hint + a sensible default tint.

import type { LabObjectTypeId, LabObjectState } from './types';

/** Categorised visual hint consumed by the R3F layer (labObjects.tsx). */
export type LabVisualKind =
  | 'sphere'
  | 'box'
  | 'cylinder'
  | 'wedge'
  | 'platform'
  | 'coil'
  | 'pendulum'
  | 'pulley'
  | 'wall';

export interface LabAssetDef {
  id: string;
  label: string;
  /** Which object type this asset is the default representation of. */
  objectType: LabObjectTypeId;
  visual: LabVisualKind;
  /** Presentation-only defaults; physics comes from the object definition. */
  defaultColor: string;
  description: string;
}

export const ASSET_REGISTRY: LabAssetDef[] = [
  { id: 'lab.ball.standard', label: 'Standard ball', objectType: 'ball', visual: 'sphere', defaultColor: '#3b82f6', description: 'Smooth solid sphere.' },
  { id: 'lab.sphere.standard', label: 'Steel sphere', objectType: 'sphere', visual: 'sphere', defaultColor: '#94a3b8', description: 'Heavy metallic sphere.' },
  { id: 'lab.box.standard', label: 'Wooden box', objectType: 'box', visual: 'box', defaultColor: '#d97706', description: 'Rectangular wooden box.' },
  { id: 'lab.block.standard', label: 'Dense block', objectType: 'block', visual: 'box', defaultColor: '#7c3aed', description: 'Compact dense block.' },
  { id: 'lab.cylinder.standard', label: 'Roller cylinder', objectType: 'cylinder', visual: 'cylinder', defaultColor: '#0ea5e9', description: 'Cylindrical roller.' },
  { id: 'lab.ramp.standard', label: 'Incline ramp', objectType: 'ramp', visual: 'wedge', defaultColor: '#8b5e34', description: 'Rigid inclined plane.' },
  { id: 'lab.platform.standard', label: 'Table platform', objectType: 'platform', visual: 'platform', defaultColor: '#64748b', description: 'Flat rigid table surface.' },
  { id: 'lab.spring.standard', label: 'Helical spring', objectType: 'spring', visual: 'coil', defaultColor: '#eab308', description: 'Helical spring couple.' },
  { id: 'lab.pendulum.standard', label: 'Pendulum rig', objectType: 'pendulum', visual: 'pendulum', defaultColor: '#f59e0b', description: 'Bob on a rigid rod.' },
  { id: 'lab.pulley.standard', label: 'Pulley wheel', objectType: 'pulley', visual: 'pulley', defaultColor: '#14b8a6', description: 'Fixed wheel with coupled weights.' },
  { id: 'lab.weight.standard', label: 'Calibrated weight', objectType: 'weight', visual: 'cylinder', defaultColor: '#1e293b', description: 'Dense calibrated weight.' },
  { id: 'lab.wall.standard', label: 'Laboratory wall', objectType: 'wall', visual: 'wall', defaultColor: '#475569', description: 'Rigid barrier.' },
];

const assetsByType = new Map<LabObjectTypeId, LabAssetDef>(
  ASSET_REGISTRY.map((a) => [a.objectType, a]),
);

export function getAsset(id: string): LabAssetDef {
  const a = ASSET_REGISTRY.find((x) => x.id === id);
  if (!a) throw new Error(`Unknown lab asset: ${id}`);
  return a;
}

/** Default asset for an object type (definitions may reference `assetId`). */
export function resolveAssetForType(type: LabObjectTypeId): LabAssetDef {
  const a = assetsByType.get(type);
  if (!a) throw new Error(`No asset registered for object type: ${type}`);
  return a;
}