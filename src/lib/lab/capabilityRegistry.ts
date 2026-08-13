// ─── Physics Capability Registry — what the engine currently supports ──────────
// The AI uses this to know what physics it can request. Prevents hallucinations.

// NOTE: The legacy flat list is now also loaded into the new graph‑based registry.
// This file retains the original API for compatibility while populating the graph
// defined in src/lib/lab/capabilityGraph.ts.

import { loadLegacyCapabilities } from './capabilityGraph';
import { getMasterPhysicsGraph } from '../physics/masterRegistry';

// Initialize master physics capability graph
try {
  getMasterPhysicsGraph();
} catch (e) {
  console.warn('Master physics graph initialization warning:', e);
}

export type PhysicsCapabilityId =
  | 'gravity'
  | 'rigidBodies'
  | 'collisions'
  | 'friction'
  | 'restitution'
  | 'springs'
  | 'springConstraints'
  | 'springPotentialEnergy'
  | 'ropes'
  | 'revoluteJoints'
  | 'prismaticJoints'
  | 'fixedJoints'
  | 'distanceConstraints'
  | 'angularDynamics'
  | 'torque'
  | 'angularVelocity'
  | 'angularAcceleration'
  | 'momentum'
  | 'angularMomentum'
  | 'impulse'
  | 'drag'
  | 'buoyancy'
  | 'fluidDensity'
  | 'energy'
  | 'work'
  | 'power'
  | 'kineticEnergy'
  | 'potentialEnergy'
  | 'conservationOfEnergy'
  | 'conservationOfMomentum'
  | 'centripetalForce'
  | 'periodicMotion'
  | 'airResistance'
  | 'userForces'
  | 'userTorques';

export interface PhysicsCapability {
  id: PhysicsCapabilityId;
  name: string;
  description: string;
  /** Whether the capability is fully implemented in the engine. */
  status: 'supported' | 'partial' | 'planned';
  /** Parameters the user can configure for this capability. */
  parameters: string[];
  /** Object types that can use this capability. */
  supportedObjectTypes: string[];
  /** Example values or ranges for parameters. */
  examples?: Record<string, unknown>;
}

/** The authoritative list of physics capabilities in R1_LAB. */
export const PHYSICS_CAPABILITIES: PhysicsCapability[] = [
  {
    id: 'gravity',
    name: 'Gravity',
    description: 'Uniform downward acceleration applied to all dynamic bodies.',
    status: 'supported',
    parameters: ['gravity', 'gravityScale'],
    supportedObjectTypes: ['ball', 'sphere', 'box', 'block', 'cylinder', 'weight', 'pendulum'],
    examples: { gravity: 9.81, gravityScale: 1 },
  },
  {
    id: 'rigidBodies',
    name: 'Rigid Bodies',
    description: 'Solid objects with mass, inertia, and collision geometry.',
    status: 'supported',
    parameters: ['mass', 'position', 'velocity', 'size', 'radius', 'height'],
    supportedObjectTypes: ['ball', 'sphere', 'box', 'block', 'cylinder', 'ramp', 'platform', 'weight', 'wall'],
  },
  {
    id: 'collisions',
    name: 'Collision Detection & Response',
    description: 'Bodies collide, bounce, and stack realistically.',
    status: 'supported',
    parameters: ['friction', 'restitution'],
    supportedObjectTypes: ['ball', 'sphere', 'box', 'block', 'cylinder', 'ramp', 'platform', 'weight', 'wall'],
  },
  {
    id: 'friction',
    name: 'Friction',
    description: 'Kinetic and static friction between contacting surfaces.',
    status: 'supported',
    parameters: ['friction'],
    supportedObjectTypes: ['ball', 'sphere', 'box', 'block', 'cylinder', 'ramp', 'platform', 'weight', 'wall'],
  },
  {
    id: 'restitution',
    name: 'Restitution (Bounciness)',
    description: 'Coefficient of restitution for elastic/inelastic collisions.',
    status: 'supported',
    parameters: ['restitution'],
    supportedObjectTypes: ['ball', 'sphere', 'box', 'block', 'cylinder', 'weight'],
  },
  {
    id: 'springs',
    name: 'Spring Joints (Hooke\'s Law)',
    description: 'Elastic couplings with rest length, stiffness, and damping.',
    status: 'supported',
    parameters: ['restLength', 'stiffness', 'damping'],
    supportedObjectTypes: ['spring'],
  },
  {
    id: 'revoluteJoints',
    name: 'Revolute Joints (Hinges)',
    description: 'Fixed-axis rotation — used for pendulums and wheels.',
    status: 'supported',
    parameters: ['pivotHeight'],
    supportedObjectTypes: ['pendulum', 'pulley'],
  },
  {
    id: 'springConstraints',
    name: 'Spring Constraints',
    description: 'Soft distance constraints (used in pulley rope approximation).',
    status: 'supported',
    parameters: ['restLength', 'stiffness', 'damping'],
    supportedObjectTypes: ['pulley'],
  },
  {
    id: 'angularDynamics',
    name: 'Angular Dynamics',
    description: 'Rotation with angular velocity, acceleration, and torque.',
    status: 'supported',
    parameters: ['angularDamping', 'lockRotations'],
    supportedObjectTypes: ['ball', 'sphere', 'box', 'block', 'cylinder', 'weight', 'pendulum', 'pulley'],
  },
  {
    id: 'momentum',
    name: 'Linear Momentum',
    description: 'Conserved in collisions; p = mv.',
    status: 'supported',
    parameters: ['mass', 'velocity'],
    supportedObjectTypes: ['ball', 'sphere', 'box', 'block', 'cylinder', 'weight'],
  },
  {
    id: 'angularMomentum',
    name: 'Angular Momentum',
    description: 'Conserved in rotating systems; L = Iω.',
    status: 'partial',
    parameters: [],
    supportedObjectTypes: ['ball', 'sphere', 'box', 'block', 'cylinder', 'weight'],
  },
  {
    id: 'energy',
    name: 'Mechanical Energy',
    description: 'Kinetic + potential energy tracked per body.',
    status: 'supported',
    parameters: [],
    supportedObjectTypes: ['ball', 'sphere', 'box', 'block', 'cylinder', 'weight', 'pendulum'],
  },
  {
    id: 'kineticEnergy',
    name: 'Kinetic Energy',
    description: 'KE = ½mv² for translational; ½Iω² for rotational.',
    status: 'supported',
    parameters: [],
    supportedObjectTypes: ['ball', 'sphere', 'box', 'block', 'cylinder', 'weight', 'pendulum'],
  },
  {
    id: 'potentialEnergy',
    name: 'Gravitational Potential Energy',
    description: 'PE = mgh relative to the laboratory floor.',
    status: 'supported',
    parameters: ['gravity', 'groundY'],
    supportedObjectTypes: ['ball', 'sphere', 'box', 'block', 'cylinder', 'weight', 'pendulum'],
  },
  {
    id: 'springPotentialEnergy',
    name: 'Spring Potential Energy',
    description: 'PE = ½kx² for elastic couplings.',
    status: 'supported',
    parameters: ['stiffness', 'restLength'],
    supportedObjectTypes: ['spring'],
  },
  {
    id: 'conservationOfEnergy',
    name: 'Conservation of Energy',
    description: 'Total mechanical energy conserved in frictionless systems.',
    status: 'supported',
    parameters: ['friction', 'restitution', 'damping'],
    supportedObjectTypes: ['ball', 'sphere', 'box', 'block', 'cylinder', 'weight', 'pendulum', 'spring'],
  },
  {
    id: 'conservationOfMomentum',
    name: 'Conservation of Momentum',
    description: 'Total linear momentum conserved in isolated collisions.',
    status: 'supported',
    parameters: ['friction', 'externalForces'],
    supportedObjectTypes: ['ball', 'sphere', 'box', 'block', 'cylinder', 'weight'],
  },
  {
    id: 'impulse',
    name: 'Impulse Application',
    description: 'Instantaneous momentum change: J = Δp = F·Δt.',
    status: 'supported',
    parameters: ['vector'],
    supportedObjectTypes: ['ball', 'sphere', 'box', 'block', 'cylinder', 'weight'],
  },
  {
    id: 'userForces',
    name: 'User-Defined Constant Forces',
    description: 'Persistent forces applied each step (e.g., push, thrust).',
    status: 'supported',
    parameters: ['vector', 'enabled'],
    supportedObjectTypes: ['ball', 'sphere', 'box', 'block', 'cylinder', 'weight'],
  },
  {
    id: 'drag',
    name: 'Air Resistance / Drag',
    description: 'Quadratic or linear drag opposing motion.',
    status: 'partial',
    parameters: ['dragCoefficient', 'crossSectionalArea', 'fluidDensity'],
    supportedObjectTypes: ['ball', 'sphere', 'box', 'block', 'cylinder'],
  },
  {
    id: 'airResistance',
    name: 'Air Resistance',
    description: 'Simple drag model for falling/moving objects.',
    status: 'partial',
    parameters: ['dragCoefficient'],
    supportedObjectTypes: ['ball', 'sphere', 'box', 'block', 'cylinder', 'weight'],
  },
  {
    id: 'buoyancy',
    name: 'Buoyancy',
    description: 'Upward force equal to weight of displaced fluid.',
    status: 'planned',
    parameters: ['fluidDensity', 'submergedVolume'],
    supportedObjectTypes: [],
  },
  {
    id: 'fluidDensity',
    name: 'Fluid Density',
    description: 'Density of the medium (air, water) for drag/buoyancy.',
    status: 'planned',
    parameters: ['density'],
    supportedObjectTypes: [],
  },
  {
    id: 'periodicMotion',
    name: 'Periodic Motion (Oscillations)',
    description: 'Springs and pendulums exhibit SHM for small amplitudes.',
    status: 'supported',
    parameters: ['stiffness', 'mass', 'damping', 'pivotHeight'],
    supportedObjectTypes: ['spring', 'pendulum'],
  },
  {
    id: 'centripetalForce',
    name: 'Centripetal Force',
    description: 'Force toward center for circular motion: F = mv²/r.',
    status: 'supported',
    parameters: ['mass', 'velocity', 'radius'],
    supportedObjectTypes: ['ball', 'sphere', 'box', 'block', 'cylinder', 'weight', 'pendulum'],
  },
];

// Populate the graph with the legacy capability list.
loadLegacyCapabilities(PHYSICS_CAPABILITIES);

/** Map for O(1) capability lookups. */
const capabilityMap = new Map<PhysicsCapabilityId, PhysicsCapability>(
  PHYSICS_CAPABILITIES.map((c) => [c.id, c]),
);

/** Get a capability by its ID. */
export function getCapability(id: PhysicsCapabilityId): PhysicsCapability {
  const cap = capabilityMap.get(id);
  if (!cap) throw new Error(`Unknown physics capability: ${id}`);
  return cap;
}

/** Check if a capability is fully supported. */
export function isCapabilitySupported(id: PhysicsCapabilityId): boolean {
  return getCapability(id).status === 'supported';
}

/** Get all supported capabilities. */
export function getSupportedCapabilities(): PhysicsCapability[] {
  return PHYSICS_CAPABILITIES.filter((c) => c.status === 'supported');
}

/** Get capabilities relevant to a specific object type. */
export function getCapabilitiesForObjectType(type: string): PhysicsCapability[] {
  return PHYSICS_CAPABILITIES.filter((c) =>
    c.supportedObjectTypes.includes(type),
  );
}

/** Get all capability IDs as a simple array (for AI context). */
export function getAllCapabilityIds(): PhysicsCapabilityId[] {
  return PHYSICS_CAPABILITIES.map((c) => c.id);
}