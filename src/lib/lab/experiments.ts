// ─── Default experiments produced by the Experiment Generator ─────────────────
// Each definition is a valid ExperimentDefinition (schema v1) and doubles as the
// canonical example of what the AI generator emits for that prompt pattern.
// Every seed is registered in the Experiment Registry at import time, so the
// lab UI, the context and the API layer all resolve experiments declaratively.

import type { ExperimentDefinition } from './types';
import { registerExperiment, getExperiment } from './experimentRegistry';

interface ExperimentSeed {
  id: string;
  /** The generator prompt pattern this seed implements. */
  pattern: 'free-fall' | 'projectile' | 'force-motion' | 'spring-oscillation' | 'pendulum' | 'friction';
  build: () => ExperimentDefinition;
}

export const EXPERIMENT_SEEDS: ExperimentSeed[] = [
  {
    id: 'free_fall',
    pattern: 'free-fall',
    build: () => ({
      schemaVersion: 1,
      id: 'free_fall',
      title: 'Free Fall & Time',
      subject: 'Physics',
      description:
        'A ball is released from rest at height 5.0 m above the laboratory floor. Measure how its position, velocity and mechanical energy evolve, and how long it takes to land.',
      difficulty: 1,
      objectives: [
        'Measure the time of fall from rest at a known height',
        'Confirm the motion is uniformly accelerated at g',
        'Observe that mechanical energy is conserved during the fall',
      ],
      hypothesis:
        'A body released from rest falls with constant acceleration g ≈ 9.81 m/s², taking t = √(2h/g) to reach the floor, and its total mechanical energy stays constant.',
      world: { gravity: 9.81, groundY: 0, bounds: 6 },
      objects: [
        {
          id: 'ball',
          type: 'ball',
          name: 'Test ball',
          position: { x: 0, y: 5.0, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          size: { x: 0, y: 0, z: 0 },
          radius: 0.2,
          height: 0,
          mass: 1,
          velocity: { x: 0, y: 0, z: 0 },
          friction: 0.4,
          restitution: 0,
          gravityScale: 1,
          fixed: false,
          color: '#3b82f6',
          locked: true,
        },
      ],
      forces: [],
      measurements: [
        { id: 'y_ball', kind: 'position', objectId: 'ball', axis: 'y', label: 'Height of ball', unit: 'm' },
        { id: 'vy_ball', kind: 'velocity', objectId: 'ball', axis: 'y', label: 'Vertical velocity', unit: 'm/s' },
        { id: 'e_ball', kind: 'energy', objectId: 'ball', axis: 'y', label: 'Mechanical energy', unit: 'J' },
        { id: 't_clock', kind: 'time', objectId: 'ball', axis: 'y', label: 'Time', unit: 's' },
      ],
      timeLimit: 15,
      uiParams: [
        { key: 'height', label: 'Drop height', min: 0.5, max: 8, step: 0.1, unit: 'm', value: 5.0 },
      ],
      runtime: {
        paramTargets: {
          height: { kind: 'prop', objectId: 'ball', prop: 'positionY' },
        },
      },
    }),
  },
  {
    id: 'projectile',
    pattern: 'projectile',
    build: () => ({
      schemaVersion: 1,
      id: 'projectile',
      title: 'Projectile Motion & Range',
      subject: 'Physics',
      description:
        'A ball is launched horizontally from a raised platform. Tune the launch speed and observe the parabolic trajectory, flight time and range.',
      difficulty: 2,
      objectives: [
        'Measure time of flight for a horizontal launch',
        'Measure horizontal range vs. launch speed',
        'Check that horizontal motion is uniform while vertical motion is accelerated',
      ],
      hypothesis:
        'For a horizontal launch from height h with speed v₀, the flight time only depends on h and the range equals v₀·√(2h/g).',
      world: { gravity: 9.81, groundY: 0, bounds: 12 },
      objects: [
        {
          id: 'platform',
          type: 'platform',
          name: 'Launch platform',
          position: { x: -2, y: 1.25, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          size: { x: 3, y: 0.1, z: 2 },
          radius: 0,
          height: 0,
          mass: 0,
          velocity: { x: 0, y: 0, z: 0 },
          friction: 0.5,
          restitution: 0,
          gravityScale: 1,
          fixed: true,
          color: '#64748b',
          locked: true,
        },
        {
          id: 'ball',
          type: 'ball',
          name: 'Projectile',
          position: { x: -0.45, y: 1.3, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          size: { x: 0, y: 0, z: 0 },
          radius: 0.15,
          height: 0,
          mass: 0.5,
          velocity: { x: 6, y: 0, z: 0 },
          friction: 0.4,
          restitution: 0,
          gravityScale: 1,
          fixed: false,
          color: '#ef4444',
          locked: true,
        },
      ],
      forces: [],
      measurements: [
        { id: 'x_ball', kind: 'position', objectId: 'ball', axis: 'x', label: 'Horizontal position', unit: 'm' },
        { id: 'y_ball', kind: 'position', objectId: 'ball', axis: 'y', label: 'Height', unit: 'm' },
        { id: 'vx_ball', kind: 'velocity', objectId: 'ball', axis: 'x', label: 'Horizontal velocity', unit: 'm/s' },
        { id: 'vy_ball', kind: 'velocity', objectId: 'ball', axis: 'y', label: 'Vertical velocity', unit: 'm/s' },
        { id: 'range_ball', kind: 'range', objectId: 'ball', axis: 'x', label: 'Range from launch', unit: 'm' },
        { id: 'hmax_ball', kind: 'maxHeight', objectId: 'ball', axis: 'y', label: 'Maximum height', unit: 'm' },
        { id: 't_clock', kind: 'time', objectId: 'ball', axis: 'y', label: 'Time', unit: 's' },
      ],
      timeLimit: 20,
      uiParams: [
        { key: 'speed', label: 'Launch speed', min: 1, max: 15, step: 0.5, unit: 'm/s', value: 6 },
      ],
      graphs: [
        {
          id: 'g_pos',
          title: 'Position vs Time',
          xAxis: 'Time (s)',
          yAxis: 'Position (m)',
          series: [
            { id: 's_x', label: 'Horizontal position', unit: 'm', measurementId: 'x_ball', color: '#3b82f6' },
            { id: 's_y', label: 'Height', unit: 'm', measurementId: 'y_ball', color: '#ef4444' },
          ],
        },
        {
          id: 'g_vel',
          title: 'Velocity vs Time',
          xAxis: 'Time (s)',
          yAxis: 'Velocity (m/s)',
          series: [
            { id: 's_vx', label: 'Horizontal velocity', unit: 'm/s', measurementId: 'vx_ball', color: '#3b82f6' },
            { id: 's_vy', label: 'Vertical velocity', unit: 'm/s', measurementId: 'vy_ball', color: '#ef4444' },
          ],
        },
        {
          id: 'g_height',
          title: 'Height & Range vs Time',
          xAxis: 'Time (s)',
          yAxis: 'Distance (m)',
          series: [
            { id: 's_range', label: 'Range from launch', unit: 'm', measurementId: 'range_ball', color: '#22c55e' },
            { id: 's_hmax', label: 'Maximum height', unit: 'm', measurementId: 'hmax_ball', color: '#eab308' },
          ],
        },
      ],
      runtime: {
        paramTargets: {
          speed: { kind: 'velocity', objectId: 'ball', component: 'speed' },
        },
      },
    }),
  },
  {
    id: 'force_and_acceleration',
    pattern: 'force-motion',
    build: () => ({
      schemaVersion: 1,
      id: 'force_and_acceleration',
      title: 'Force, Mass & Acceleration',
      subject: 'Physics',
      description:
        'A cart on the floor is pushed by a user-controlled horizontal force. Change the force or the cart mass and see how acceleration responds (F = ma).',
      difficulty: 2,
      objectives: [
        'Show that acceleration is proportional to net force',
        'Show that acceleration is inversely proportional to mass',
        'Measure applied force and compare with m·a',
      ],
      hypothesis:
        'Under a constant net force, a body of mass m accelerates with a = F/m.',
      world: { gravity: 9.81, groundY: 0, bounds: 10 },
      objects: [
        {
          id: 'cart',
          type: 'box',
          name: 'Cart',
          position: { x: -3, y: 0.25, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          size: { x: 0.8, y: 0.5, z: 0.6 },
          radius: 0,
          height: 0,
          mass: 2,
          velocity: { x: 0, y: 0, z: 0 },
          friction: 0.01,
          restitution: 0,
          gravityScale: 1,
          fixed: false,
          color: '#0ea5e9',
          locked: true,
        },
      ],
      forces: [
        {
          id: 'push',
          objectId: 'cart',
          label: 'Applied push',
          vector: { x: 5, y: 0, z: 0 },
          enabled: true,
          color: '#22c55e',
        },
      ],
      measurements: [
        { id: 'x_cart', kind: 'position', objectId: 'cart', axis: 'x', label: 'Position', unit: 'm' },
        { id: 'ax_cart', kind: 'acceleration', objectId: 'cart', axis: 'x', label: 'Acceleration', unit: 'm/s²' },
        { id: 'f_cart', kind: 'force', objectId: 'cart', axis: 'x', label: 'Applied force', unit: 'N' },
        { id: 't_clock', kind: 'time', objectId: 'cart', axis: 'y', label: 'Time', unit: 's' },
      ],
      timeLimit: 30,
      uiParams: [
        { key: 'force', label: 'Push force', min: 0, max: 40, step: 1, unit: 'N', value: 5 },
        { key: 'mass', label: 'Cart mass', min: 0.5, max: 12, step: 0.5, unit: 'kg', value: 2 },
      ],
      runtime: {
        paramTargets: {
          force: { kind: 'force', objectId: 'cart', axis: 'x' },
          mass: { kind: 'prop', objectId: 'cart', prop: 'mass' },
        },
      },
    }),
  },
  {
    id: 'spring_oscillator',
    pattern: 'spring-oscillation',
    build: () => ({
      schemaVersion: 1,
      id: 'spring_oscillator',
      title: 'Mass on a Spring',
      subject: 'Physics',
      description:
        'A mass hangs from a spring anchored above. Measure the oscillation period and spring force for different masses and stiffnesses.',
      difficulty: 2,
      objectives: [
        'Measure the period of free oscillation',
        'Verify T = 2π√(m/k) for the ideal spring',
        'Measure spring force and potential energy over a cycle',
      ],
      hypothesis:
        'The period of a mass-spring system is T = 2π√(m/k), independent of amplitude.',
      world: { gravity: 9.81, groundY: 0, bounds: 5 },
      objects: [
        {
          id: 'anchor',
          type: 'spring',
          name: 'Spring',
          position: { x: 0, y: 3.2, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          size: { x: 0, y: 0, z: 0 },
          radius: 0.18,
          height: 0,
          mass: 0,
          velocity: { x: 0, y: 0, z: 0 },
          friction: 0.5,
          restitution: 0,
          gravityScale: 1,
          fixed: true,
          color: '#eab308',
          spring: { restLength: 1.6, stiffness: 40, damping: 0.15 },
          locked: true,
        },
        {
          id: 'mass',
          type: 'sphere',
          name: 'Hanging mass',
          position: { x: 0, y: 1.6, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          size: { x: 0, y: 0, z: 0 },
          radius: 0.25,
          height: 0,
          mass: 2,
          velocity: { x: 0, y: 0, z: 0 },
          friction: 0.4,
          restitution: 0,
          gravityScale: 1,
          fixed: false,
          color: '#8b5cf6',
          locked: true,
        },
      ],
      forces: [],
      measurements: [
        { id: 'y_mass', kind: 'position', objectId: 'mass', axis: 'y', label: 'Mass height', unit: 'm' },
        { id: 'f_spring', kind: 'force', objectId: 'mass', axis: 'y', label: 'Spring force', unit: 'N' },
        { id: 'e_mass', kind: 'energy', objectId: 'mass', axis: 'y', label: 'Mechanical energy', unit: 'J' },
        { id: 't_clock', kind: 'time', objectId: 'mass', axis: 'y', label: 'Time', unit: 's' },
      ],
      timeLimit: 30,
      uiParams: [
        { key: 'stiffness', label: 'Spring stiffness', min: 5, max: 300, step: 5, unit: 'N/m', value: 40 },
        { key: 'mass', label: 'Mass', min: 0.5, max: 10, step: 0.5, unit: 'kg', value: 2 },
      ],
      runtime: {
        paramTargets: {
          stiffness: { kind: 'prop', objectId: 'anchor', prop: 'stiffness' },
          mass: { kind: 'prop', objectId: 'mass', prop: 'mass' },
        },
        springTargets: { anchor: 'mass' },
      },
    }),
  },
  {
    id: 'pendulum_period',
    pattern: 'pendulum',
    build: () => ({
      schemaVersion: 1,
      id: 'pendulum_period',
      title: 'Pendulum Period',
      subject: 'Physics',
      description:
        'A bob swings on a rigid rod about a fixed pivot. Change the rod length and measure the period of small oscillations.',
      difficulty: 1,
      objectives: [
        'Measure the period of small-angle oscillations',
        'Show T = 2π√(L/g) depends on length, not on bob mass',
        'Observe energy conversion between kinetic and potential',
      ],
      hypothesis:
        'The period of a small-amplitude pendulum is T = 2π√(L/g), independent of the bob mass.',
      world: { gravity: 9.81, groundY: 0, bounds: 6 },
      objects: [
        {
          id: 'pendulum',
          type: 'pendulum',
          name: 'Pendulum',
          position: { x: 0, y: 1.8, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          size: { x: 0, y: 0, z: 0 },
          radius: 0.18,
          height: 1.8,
          mass: 2,
          velocity: { x: 0, y: 0, z: 0 },
          friction: 0.05,
          restitution: 0,
          gravityScale: 1,
          fixed: false,
          color: '#f59e0b',
          pivotHeight: 1.8,
          locked: true,
        },
      ],
      forces: [],
      measurements: [
        { id: 'x_bob', kind: 'position', objectId: 'pendulum', axis: 'x', label: 'Bob horizontal offset', unit: 'm' },
        { id: 'v_bob', kind: 'velocity', objectId: 'pendulum', axis: 'magnitude', label: 'Bob speed', unit: 'm/s' },
        { id: 'e_bob', kind: 'energy', objectId: 'pendulum', axis: 'y', label: 'Mechanical energy', unit: 'J' },
        { id: 't_clock', kind: 'time', objectId: 'pendulum', axis: 'y', label: 'Time', unit: 's' },
      ],
      timeLimit: 30,
      uiParams: [
        { key: 'length', label: 'Rod length', min: 0.5, max: 4, step: 0.1, unit: 'm', value: 1.8 },
        { key: 'angle', label: 'Initial angle', min: 0, max: 45, step: 1, unit: '°', value: 20 },
      ],
      runtime: {
        paramTargets: {
          length: { kind: 'prop', objectId: 'pendulum', prop: 'height' },
          angle: { kind: 'prop', objectId: 'pendulum', prop: 'rotation' },
        },
      },
    }),
  },
  {
    id: 'friction_lab',
    pattern: 'friction',
    build: () => ({
      schemaVersion: 1,
      id: 'friction_lab',
      title: 'Friction & Deceleration',
      subject: 'Physics',
      description:
        'A block slides across a track with adjustable friction. Measure the deceleration caused by kinetic friction for different friction coefficients and initial speeds.',
      difficulty: 2,
      objectives: [
        'Measure the deceleration caused by kinetic friction',
        'Show that deceleration grows with the friction coefficient',
        'Observe that the stopping distance grows with initial speed squared',
      ],
      hypothesis:
        'Kinetic friction creates a nearly constant deceleration a = μ·g, so the block stops after distance d = v₀² / (2·μ·g).',
      world: { gravity: 9.81, groundY: 0, bounds: 12 },
      objects: [
        {
          id: 'track',
          type: 'platform',
          name: 'Track',
          position: { x: 0, y: 0.4, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          size: { x: 12, y: 0.1, z: 2 },
          radius: 0,
          height: 0,
          mass: 0,
          velocity: { x: 0, y: 0, z: 0 },
          friction: 0,
          restitution: 0,
          gravityScale: 1,
          fixed: true,
          color: '#334155',
          locked: true,
        },
        {
          id: 'block',
          type: 'box',
          name: 'Sliding block',
          position: { x: -4, y: 0.8, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          size: { x: 0.6, y: 0.6, z: 0.6 },
          radius: 0,
          height: 0,
          mass: 2,
          velocity: { x: 6, y: 0, z: 0 },
          friction: 0.35,
          restitution: 0,
          gravityScale: 1,
          fixed: false,
          color: '#f97316',
          locked: true,
        },
      ],
      forces: [],
      measurements: [
        { id: 'x_block', kind: 'position', objectId: 'block', axis: 'x', label: 'Position', unit: 'm' },
        { id: 'vx_block', kind: 'velocity', objectId: 'block', axis: 'x', label: 'Speed', unit: 'm/s' },
        { id: 'ax_block', kind: 'acceleration', objectId: 'block', axis: 'x', label: 'Deceleration', unit: 'm/s²' },
        { id: 't_clock', kind: 'time', objectId: 'block', axis: 'y', label: 'Time', unit: 's' },
      ],
      timeLimit: 30,
      uiParams: [
        { key: 'friction', label: 'Friction coefficient', min: 0, max: 1, step: 0.05, unit: '', value: 0.35 },
        { key: 'speed', label: 'Initial speed', min: 1, max: 12, step: 0.5, unit: 'm/s', value: 6 },
      ],
      graphs: [
        {
          id: 'g_motion',
          title: 'Position & Speed vs Time',
          xAxis: 'Time (s)',
          yAxis: 'Value',
          series: [
            { id: 's_pos', label: 'Position', unit: 'm', measurementId: 'x_block', color: '#3b82f6' },
            { id: 's_spd', label: 'Speed', unit: 'm/s', measurementId: 'vx_block', color: '#ef4444' },
          ],
        },
      ],
      runtime: {
        paramTargets: {
          friction: { kind: 'prop', objectId: 'block', prop: 'friction' },
          speed: { kind: 'velocity', objectId: 'block', component: 'speed' },
        },
      },
    }),
  },
];

// ── registry wiring — every seed becomes a registered experiment ──────────────

for (const seed of EXPERIMENT_SEEDS) {
  const def = seed.build();
  registerExperiment({
    id: seed.id,
    title: def.title,
    difficulty: def.difficulty,
    description: def.description,
    build: seed.build,
  });
}

/** Lookup a built definition by experiment id (registry-backed). */
export function getSeed(id: string): ExperimentDefinition | null {
  return getExperiment(id);
}

export function getDefinitionByPrompt(pattern: string): ExperimentDefinition | null {
  const seed = EXPERIMENT_SEEDS.find((s) => s.pattern === pattern);
  return seed ? seed.build() : null;
}