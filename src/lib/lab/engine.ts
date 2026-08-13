// ─── LabEngine — the single physics abstraction layer ─────────────────────────
// Wraps Rapier so no UI component ever touches the WASM world directly.
// Responsibilities:
//  - world lifecycle (init/dispose/load/reset)
//  - object bodies + colliders + joints (spring/pendulum/pulley couplings)
//  - constant-force application each step
//  - fixed-timestep simulation loop (rAF in browser, manual in tests)
//  - live snapshot publishing (mutable, zero-allocation per frame)
//  - measurement sampling into the SensorSet
//
// Rapier 0.20 API is used (JointData + createImpulseJoint, addForce, etc.).

import RAPIER from '@dimforge/rapier3d-compat';
import type {
  RigidBody,
  Collider,
  ImpulseJoint,
  Quaternion,
} from '@dimforge/rapier3d-compat';
import { SensorSet } from './measurements';
import { getObjectTypeDef } from './objectRegistry';
import { clamp } from './physicsUtils';
import { isConstraintSupported, type LabConstraintParams } from './constraintRegistry';
import { emptyDefinition } from './experimentSchema';
import type {
  ExperimentDefinition,
  LabObjectState,
  LabForceState,
  MeasurementConfig,
  LabUiParam,
  LabObjectTypeId,
  LiveWorldSnapshot,
  LiveBodySnapshot,
  Vec3,
  LabParamValue,
} from './types';

export const PHYSICS_DT = 1 / 60; // fixed 60 Hz simulation step

/**
 * Lifecycle of a LabEngine instance.
 *   initializing → ready → running ⇄ paused → disposing → disposed
 *                 ↘ error → (retry: initializing | self-heal via load)
 *
 * World mutations (load/spawn/remove/setProp/step) are only valid from
 * ready/running/paused; a failed mutation moves the engine to `error`.
 */
export type EnginePhase =
  | 'initializing'
  | 'ready'
  | 'running'
  | 'paused'
  | 'error'
  | 'disposing'
  | 'disposed';

export type EngineEvent =
  | { type: 'select'; id: string | null }
  | { type: 'objects' }
  | { type: 'run'; running: boolean; time: number }
  | { type: 'timeout' }
  | { type: 'landed'; id: string }
  | { type: 'error'; message: string }
  | { type: 'ui'; time: number };

/**
 * Rapier's wasm runtime must be initialised exactly ONCE per page lifetime.
 * Calling `RAPIER.init()` a second time re-runs wasm-bindgen module init,
 * which resets its object table and turns every existing World/RigidBody
 * wrapper into a stale alias — the next `world.createRigidBody()` then throws
 * "recursive use of an object detected which would lead to unsafe aliasing".
 * A cached single-flight promise guarantees a single init for concurrent
 * callers (React StrictMode double-mount, multiple engines, tests).
 */
let rapierInitPromise: Promise<void> | null = null;

function initRapierOnce(): Promise<void> {
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init().then(() => undefined);
    // allow a retry after a genuine failure (e.g. wasm fetch error)
    rapierInitPromise.catch(() => {
      rapierInitPromise = null;
    });
  }
  return rapierInitPromise;
}

type Listener = (e: EngineEvent) => void;

export interface SpringCoupling {
  anchorId: string;
  targetId: string;
  restLength: number;
  stiffness: number;
  damping: number;
  currentLength: number;
}

interface LabBody {
  state: LabObjectState;
  body: RigidBody;
  collider: Collider | null;
  joint: ImpulseJoint | null;
  anchor: RigidBody | null;
  springTargetId: string | null;
  coupling: SpringCoupling | null;
  prevVelocity: Vec3;
  prevAccel: Vec3;
  appliedForceSum: Vec3;
  /** Rigid-body position at load/spawn — origin for `range` measurement. */
  launchPosition: Vec3;
  /** Highest altitude above groundY reached since load/spawn. */
  maxHeight: number;
  trackLanding: boolean;
  landed: boolean;
}

type ParamTarget =
  | { kind: 'prop'; objectId: string; prop: string }
  | { kind: 'force'; objectId: string; axis: 'x' | 'y' | 'z'; direction?: 1 | -1 }
  | { kind: 'gravity' }
  | { kind: 'velocity'; objectId: string; component: 'speed' | 'angle' };

const eulerFromQuat = (q: Quaternion): Vec3 => {
  const x = Math.atan2(2 * (q.y * q.z + q.w * q.x), 1 - 2 * (q.x * q.x + q.y * q.y));
  const y = Math.asin(clamp(2 * (q.w * q.y - q.x * q.z), -1, 1));
  const z = Math.atan2(2 * (q.x * q.y + q.w * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
  return { x, y, z };
};

const quatFromEuler = (e: Vec3): Quaternion => {
  const cx = Math.cos(e.x / 2), sx = Math.sin(e.x / 2);
  const cy = Math.cos(e.y / 2), sy = Math.sin(e.y / 2);
  const cz = Math.cos(e.z / 2), sz = Math.sin(e.z / 2);
  return {
    x: sx * cy * cz + cx * sy * sz,
    y: cx * sy * cz - sx * cy * sz,
    z: cx * cy * sz + sx * sy * cz,
    w: cx * cy * cz - sx * sy * sz,
  };
};

const copyVec = (out: Vec3, v: { x: number; y: number; z: number }): Vec3 => {
  out.x = v.x; out.y = v.y; out.z = v.z;
  return out;
};

function volumeFor(state: LabObjectState): number {
  switch (state.type) {
    case 'ball':
    case 'sphere':
      return (4 / 3) * Math.PI * state.radius ** 3;
    case 'box':
    case 'block':
    case 'ramp':
      return state.size.x * state.size.y * state.size.z;
    case 'cylinder':
    case 'weight':
      return Math.PI * state.radius ** 2 * state.height;
    case 'pendulum':
      return (4 / 3) * Math.PI * state.radius ** 3;
    default:
      return 1;
  }
}

function geometryFor(state: LabObjectState): NonNullable<LiveBodySnapshot['geometry']> {
  switch (state.type) {
    case 'ball':
    case 'sphere':
      return { kind: 'sphere', size: state.size, radius: state.radius, height: state.height };
    case 'box':
    case 'block':
    case 'wall':
      return { kind: 'box', size: state.size, radius: state.radius, height: state.height };
    case 'ramp':
      return { kind: 'wedge', size: state.size, radius: state.radius, height: state.height };
    case 'platform':
    case 'pulley':
      return { kind: 'platform', size: state.size, radius: state.radius, height: state.height };
    case 'cylinder':
    case 'weight':
      return { kind: 'cylinder', size: state.size, radius: state.radius, height: state.height };
    case 'spring':
      return { kind: 'none', size: state.size, radius: state.radius, height: state.height };
    case 'pendulum':
      return { kind: 'rod', size: state.size, radius: state.radius, height: state.height };
    default:
      return { kind: 'box', size: state.size, radius: state.radius, height: state.height };
  }
}

export class LabEngine {
  private phaseState: EnginePhase = 'disposed';
  private lastError: string | null = null;
  private initPromise: Promise<void> | null = null;
  /** bumped on every load() — stale async completions for older worlds are ignored. */
  private loadGeneration = 0;
  private world: RAPIER.World | null = null;
  private bodies = new Map<string, LabBody>();
  private forces: LabForceState[] = [];
  private definitions: ExperimentDefinition | null = null;
  private sensorsSet = new SensorSet([]);
  private listeners = new Set<Listener>();
  private raf = 0;
  private loopStarted = false;
  private lastFrameTs = 0;
  private accumulator = 0;
  private time = 0;
  private running = false;
  private pausedByTimeout = false;
  private snapshot: LiveWorldSnapshot = { time: 0, running: false, bodies: new Map() };
  private couplings: SpringCoupling[] = [];
  private pendingSpeed = new Map<string, number>();
  private pendingAngle = new Map<string, number>();
  private paramTargets: Record<string, ParamTarget> = {};
  /** Last applied values of the experiment's parameters (setParameter/applyUiParam). */
  private uiParamValues = new Map<string, LabParamValue>();
  private decorBodies: RigidBody[] = [];

  get phase(): EnginePhase {
    return this.phaseState;
  }
  get disposed(): boolean {
    return this.phaseState === 'disposed';
  }
  get lastErrorMessage(): string | null {
    return this.lastError;
  }
  get ready(): boolean {
    return (
      this.phaseState === 'ready' ||
      this.phaseState === 'running' ||
      this.phaseState === 'paused'
    );
  }
  /** Total rigid bodies owned by the Rapier world (including floor/walls). */
  get bodyCount(): number {
    return this.world ? this.world.bodies.len() : 0;
  }
  get worldRunning(): boolean {
    return this.running;
  }  get simTime(): number {
    return this.time;
  }
  get sensors(): SensorSet {
    return this.sensorsSet;
  }
  get bodyIds(): string[] {
    return Array.from(this.bodies.keys());
  }
  /** Test/debug access to the underlying Rapier body. */
  getBody(id: string): RigidBody | undefined {
    return this.bodies.get(id)?.body;
  }
  get liveCouplings(): SpringCoupling[] {
    return this.couplings;
  }
  get snapshotView(): LiveWorldSnapshot {
    return this.snapshot;
  }
  get currentForces(): LabForceState[] {
    return this.forces;
  }

  on(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: EngineEvent): void {
    for (const fn of this.listeners) {
      try {
        fn(e);
      } catch {
        /* listeners must never break the engine */
      }
    }
  }

  /**
   * Initialise the Rapier runtime and create this engine's single world.
   * Idempotent and single-flight: concurrent/repeated calls share one promise,
   * so StrictMode double-mounts and repeated loads can never create a second
   * world or re-run RAPIER.init() (which would corrupt live wrappers).
   */
  async init(): Promise<void> {
    if (this.ready) return;
    if (this.phaseState === 'initializing' && this.initPromise) {
      return this.initPromise;
    }
    this.phaseState = 'initializing';
    const p = (async () => {
      try {
        await initRapierOnce();
        if (!this.world) {
          this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
          this.world.timestep = PHYSICS_DT;
        }
        this.lastError = null;
        this.phaseState = 'ready';
      } catch (err) {
        this.phaseState = 'error';
        this.lastError = err instanceof Error ? err.message : String(err);
        throw err;
      }
    })();
    this.initPromise = p;
    return p;
  }

  private get worldRef(): RAPIER.World {
    if (
      !this.world ||
      this.phaseState === 'disposed' ||
      this.phaseState === 'disposing' ||
      this.phaseState === 'initializing'
    ) {
      throw new Error(`LabEngine is not initialised (phase: ${this.phaseState}).`);
    }
    return this.world;
  }

  /**
   * Load an experiment definition — full world rebuild.
   * Synchronous and atomic within one JS turn (no awaits inside), so it can
   * never overlap another Rapier mutation. A load from the `error` phase
   * self-heals the engine back to `ready`.
   */
  load(def: ExperimentDefinition, runtime?: Record<string, unknown>): void {
    const canLoad =
      this.phaseState === 'ready' ||
      this.phaseState === 'running' ||
      this.phaseState === 'paused' ||
      this.phaseState === 'error';
    if (!canLoad) {
      throw new Error(`LabEngine.load() is not allowed while ${this.phaseState}.`);
    }
    const generation = ++this.loadGeneration;
    const w = this.worldRef;
    try {
      // dispose existing world bodies (objects + floor/walls from prior loads)
      for (const id of Array.from(this.bodies.keys())) this.destroyBody(id);
      for (const b of this.decorBodies) {
        try {
          w.removeRigidBody(b);
        } catch {
          /* already removed */
        }
      }
      this.decorBodies = [];
      this.couplings = [];
      const defs: ExperimentDefinition = JSON.parse(JSON.stringify(def));
      this.definitions = defs;
      this.paramTargets = {};
      this.pendingSpeed.clear();
      this.pendingAngle.clear();
      this.snapshot = { time: 0, running: false, bodies: new Map() };
      this.time = 0;
      this.pausedByTimeout = false;
      this.running = false;

    const g = defs.world.gravity;
    w.gravity.x = 0;
    w.gravity.y = -g;
    w.gravity.z = 0;

    const groundY = defs.world.groundY;
    // invisible floor (near-frictionless so experiments measure clean F = ma)
    const floorBody = w.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const floor = w.createCollider(
      RAPIER.ColliderDesc.cuboid(60, 0.05, 60)
        .setTranslation(0, groundY - 0.05, 0)
        .setFriction(0),
      floorBody,
    );
    this.decorBodies.push(floorBody);
    void floor;

    // containment walls
    const b = defs.world.bounds;
    if (b > 0) {
      const wallDesc = (x: number, y: number, z: number) =>
        RAPIER.ColliderDesc.cuboid(0.25, 12, 0.25).setTranslation(x, y, z);
      const wallBodies: RigidBody[] = [];
      for (const [x, y, z] of [
        [b + 0.25, 6, 0],
        [-b - 0.25, 6, 0],
        [0, 6, b + 0.25],
        [0, 6, -b - 0.25],
      ] as const) {
        const wb = w.createRigidBody(RAPIER.RigidBodyDesc.fixed());
        w.createCollider(wallDesc(x, y, z), wb);
        wallBodies.push(wb);
      }
      this.decorBodies.push(...wallBodies);
    }

    this.forces = JSON.parse(JSON.stringify(defs.forces || []));

    // parameter mapping from uiParams via runtime.paramTargets
    const rt = (runtime ?? defs.runtime ?? {}) as { paramTargets?: Record<string, ParamTarget> };
    if (rt.paramTargets) this.paramTargets = JSON.parse(JSON.stringify(rt.paramTargets));

    for (const o of defs.objects) this.createBody(JSON.parse(JSON.stringify(o)));

    // spring couplings: spring objects reference their target via runtime.springTargets
    const springTargets = (runtime?.springTargets ?? (defs.runtime as Record<string, unknown> | undefined)?.springTargets ?? {}) as Record<string, string>;
    for (const o of defs.objects) {
      if (o.type === 'spring' && springTargets[o.id]) {
        this.attachSpring(o, springTargets[o.id]);
      }
    }

    this.sensorsSet.setConfigs(defs.measurements || []);
      // a load always resets the sim to a deterministic paused state
      this.phaseState = 'ready';
      if (generation === this.loadGeneration) this.lastError = null;
      this.emit({ type: 'objects' });
      this.emit({ type: 'run', running: false, time: 0 });
    } catch (err) {
      this.phaseState = 'error';
      this.lastError = err instanceof Error ? err.message : String(err);
      this.emit({ type: 'error', message: this.lastError });
      throw err;
    }
  }

  /** Spawn a single object (builder). */
  spawnObject(state: LabObjectState): void {
    this.createBody(JSON.parse(JSON.stringify(state)));
    this.emit({ type: 'objects' });
  }

  /** Spawn a new object from the registry with sane default placement. */
  spawnFromRegistry(type: LabObjectTypeId, overrides?: Partial<LabObjectState>): LabObjectState {
    const def = getObjectTypeDef(type);
    const position = overrides?.position ?? { x: 0, y: 1.2, z: 0 };
    const state: LabObjectState = {
      id: overrides?.id ?? `obj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: overrides?.name ?? def.label,
      position,
      rotation: { x: 0, y: 0, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      ...def.defaults,
      ...overrides,
    };
    this.spawnObject(state);
    return state;
  }

  removeObject(id: string): void {
    this.destroyBody(id);
    this.forces = this.forces.filter((f) => f.objectId !== id);
    const def = this.definitions;
    if (def) {
      def.objects = def.objects.filter((o) => o.id !== id);
      def.measurements = def.measurements.filter((m) => m.objectId !== id);
    }
    this.emit({ type: 'objects' });
  }

  private createBody(state: LabObjectState): void {
    const w = this.worldRef;
    const typeDef = getObjectTypeDef(state.type);
    let desc = RAPIER.RigidBodyDesc.dynamic();
    if (state.fixed || typeDef.visual === 'platform' || state.type === 'ramp' || state.type === 'wall' || state.type === 'spring') {
      desc = RAPIER.RigidBodyDesc.fixed();
    }
    desc = desc.setTranslation(state.position.x, state.position.y, state.position.z);
    desc = desc.setRotation(quatFromEuler(state.rotation));
    if (!state.fixed) {
      desc = desc
        .setLinvel(state.velocity.x, state.velocity.y, state.velocity.z)
        .setLinearDamping(0.01)
        .setAngularDamping(0.05)
        .setGravityScale(state.gravityScale)
        .setCcdEnabled(state.type === 'ball' || state.type === 'sphere');
      if (state.type === 'cylinder' || state.type === 'weight') desc = desc.lockRotations();
    }
    const body = w.createRigidBody(desc);

    const record: LabBody = {
      state,
      body,
      collider: null,
      joint: null,
      anchor: null,
      springTargetId: null,
      coupling: null,
      prevVelocity: { ...state.velocity },
      prevAccel: { x: 0, y: 0, z: 0 },
      appliedForceSum: { x: 0, y: 0, z: 0 },
      launchPosition: { ...state.position },
      maxHeight: 0,
      trackLanding: false,
      landed: false,
    };

    let collider: RAPIER.ColliderDesc | null = null;
    switch (state.type) {
      case 'ball':
      case 'sphere': {
        collider = this.makeDenseCollider(RAPIER.ColliderDesc.ball(state.radius), state);
        break;
      }
      case 'box':
      case 'block':
      case 'wall': {
        collider = this.makeDenseCollider(
          RAPIER.ColliderDesc.cuboid(state.size.x / 2, state.size.y / 2, state.size.z / 2),
          state,
        );
        break;
      }
      case 'ramp': {
        // real wedge trimesh
        const hx = state.size.x / 2, hy = state.size.y, hz = state.size.z / 2;
        const verts = new Float32Array([
          -hx, 0, -hz, hx, 0, -hz, -hx, hy, -hz,
          -hx, 0, hz, hx, 0, hz, -hx, hy, hz,
        ]);
        const idx = new Uint32Array([
          0, 1, 2, 3, 4, 5, // end caps
          0, 1, 3, 1, 4, 3, // bottom
          0, 2, 3, 2, 5, 3, // back
          1, 2, 4, 2, 5, 4, // incline
        ]);
        collider = RAPIER.ColliderDesc.trimesh(verts, idx)
          .setFriction(state.friction)
          .setRestitution(state.restitution);
        break;
      }
      case 'cylinder':
      case 'weight': {
        collider = this.makeDenseCollider(
          RAPIER.ColliderDesc.cylinder(state.height / 2, state.radius),
          state,
        );
        break;
      }
      case 'platform': {
        collider = RAPIER.ColliderDesc.cuboid(state.size.x / 2, state.size.y / 2, state.size.z / 2)
          .setFriction(state.friction)
          .setRestitution(state.restitution);
        break;
      }
      case 'spring': {
        // spring is an anchor point (no collider)
        collider = null;
        break;
      }
      case 'pendulum': {
        // bob body dynamic; pivot anchor created below
        collider = this.makeDenseCollider(RAPIER.ColliderDesc.ball(state.radius), state);
        const pivotY = state.position.y + (state.pivotHeight ?? 2);
        const pivot = w.createRigidBody(
          RAPIER.RigidBodyDesc.fixed().setTranslation(state.position.x, pivotY, state.position.z),
        );
        const joint = w.createImpulseJoint(
          RAPIER.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: 0, y: state.pivotHeight ?? 2, z: 0 }, { x: 0, y: 0, z: 1 }),
          pivot,
          body,
          true,
        );
        record.anchor = pivot;
        record.joint = joint;
        break;
      }
      case 'pulley': {
        // wheel = fixed disc; two weights + stiff spring rope
        const wheelCollider = RAPIER.ColliderDesc.cylinder(state.height / 2, state.radius)
          .setFriction(0.1)
          .setRestitution(0);
        const wheel = w.createRigidBody(
          RAPIER.RigidBodyDesc.fixed().setTranslation(state.position.x, state.position.y, state.position.z),
        );
        w.createCollider(wheelCollider, wheel);
        collider = null;

        const w1 = this.makeWeight(state, { x: state.position.x - 0.8, y: state.position.y - 0.5, z: state.position.z }, 3);
        const w2 = this.makeWeight(state, { x: state.position.x + 0.8, y: state.position.y - 0.5, z: state.position.z }, 1.5);
        const rope = w.createImpulseJoint(
          RAPIER.JointData.spring(1.6, 3000, 0.8, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }),
          w1,
          w2,
          true,
        );
        record.anchor = wheel;
        record.joint = rope;
        break;
      }
      default:
        collider = null;
    }

    if (collider) {
      const c = w.createCollider(collider, body);
      record.collider = c;
    }

    this.bodies.set(state.id, record);
    this.snapshot.bodies.set(state.id, {
      id: state.id,
      type: state.type,
      position: { ...state.position },
      rotation: { ...state.rotation },
      velocity: { ...state.velocity },
      acceleration: { x: 0, y: 0, z: 0 },
      appliedForce: { x: 0, y: 0, z: 0 },
      extrema: { maxHeight: 0, range: 0 },
      effectiveMass: state.fixed ? 0 : state.mass,
      geometry: geometryFor(state),
    });
  }

  private makeDenseCollider(base: RAPIER.ColliderDesc, state: LabObjectState): RAPIER.ColliderDesc {
    const vol = volumeFor(state);
    const density = vol > 0.0001 ? state.mass / vol : 1000;
    return base
      .setDensity(density)
      .setFriction(state.friction)
      .setRestitution(state.restitution)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
  }

  private refreshGeometry(state: LabObjectState): void {
    const snap = this.snapshot.bodies.get(state.id);
    if (snap) snap.geometry = geometryFor(state);
  }

  private makeWeight(state: LabObjectState, position: Vec3, mass: number): RigidBody {
    const w = this.worldRef;
    const body = w.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(position.x, position.y, position.z)
        .setLinearDamping(0.01)
        .setAngularDamping(0.1)
        .lockRotations()
        .setCcdEnabled(true),
    );
    const vol = Math.PI * 0.18 ** 2 * 0.3;
    w.createCollider(
      RAPIER.ColliderDesc.cylinder(0.15, 0.18)
        .setDensity(mass / vol)
        .setFriction(0.6)
        .setRestitution(0),
      body,
    );
    const id = position.x > state.position.x ? 'pulley_w_r' : 'pulley_w_l';
    const weightState: LabObjectState = {
      ...state,
      id,
      name: position.x > state.position.x ? 'Right weight' : 'Left weight',
      type: 'weight',
      fixed: false,
      mass,
      radius: 0.18,
      height: 0.3,
      velocity: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
    };
    this.bodies.set(id, {
      state: weightState,
      body,
      collider: null,
      joint: null,
      anchor: null,
      springTargetId: null,
      coupling: null,
      prevVelocity: { x: 0, y: 0, z: 0 },
      prevAccel: { x: 0, y: 0, z: 0 },
      appliedForceSum: { x: 0, y: 0, z: 0 },
      launchPosition: { ...position },
      maxHeight: 0,
      trackLanding: false,
      landed: false,
    });
    this.snapshot.bodies.set(id, {
      id,
      type: 'weight',
      position: { ...position },
      rotation: { x: 0, y: 0, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      acceleration: { x: 0, y: 0, z: 0 },
      appliedForce: { x: 0, y: 0, z: 0 },
      extrema: { maxHeight: 0, range: 0 },
      effectiveMass: mass,
      geometry: geometryFor(weightState),
    });
    return body;
  }

  /** Attach a spring object (anchor) to a target dynamic body. */
  attachSpring(springState: LabObjectState, targetId: string): void {
    const w = this.worldRef;
    const spring = this.bodies.get(springState.id);
    const target = this.bodies.get(targetId);
    if (!spring || !target || !springState.spring) return;

    const s = springState.spring;
    const joint = w.createImpulseJoint(
      RAPIER.JointData.spring(s.restLength, s.stiffness, s.damping, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }),
      spring.body,
      target.body,
      true,
    );
    spring.joint = joint;
    spring.springTargetId = targetId;
    spring.coupling = {
      anchorId: springState.id,
      targetId,
      restLength: s.restLength,
      stiffness: s.stiffness,
      damping: s.damping,
      currentLength: s.restLength,
    };
    this.couplings.push(spring.coupling);
    // persist the mapping so a reload of the definition restores the coupling
    if (this.definitions) {
      const rt = (this.definitions.runtime ??= {});
      const targets = (rt.springTargets ??= {}) as Record<string, string>;
      targets[springState.id] = targetId;
    }
    this.emit({ type: 'objects' });
  }

  private destroyBody(id: string): void {
    const w = this.world; // may be null during dispose — callers guard
    const rec = this.bodies.get(id);
    if (!rec || !w) return;
    if (rec.joint) {
      try {
        w.removeImpulseJoint(rec.joint, true);
      } catch {
        /* already removed */
      }
    }
    if (rec.anchor) {
      try {
        w.removeRigidBody(rec.anchor);
      } catch {
        /* already removed */
      }
    }
    try {
      w.removeRigidBody(rec.body);
    } catch {
      /* already removed */
    }
    this.bodies.delete(id);
    this.snapshot.bodies.delete(id);
    this.couplings = this.couplings.filter((c) => c.anchorId !== id && c.targetId !== id);
  }

  // ── simulation control ──────────────────────────────────────────────────────

  play(): void {
    if (this.running) return;
    if (this.pausedByTimeout) return;
    if (!this.ready) return;
    this.running = true;
    this.phaseState = 'running';
    this.accumulator = 0;
    this.lastFrameTs = performance.now();
    this.emit({ type: 'run', running: true, time: this.time });
  }

  pause(): void {
    if (!this.running) return;
    this.running = false;
    this.phaseState = 'paused';
    this.emit({ type: 'run', running: false, time: this.time });
  }

  reset(): void {
    if (!this.ready || !this.definitions) return;
    this.load(this.definitions, undefined);
    this.time = 0;
  }

  /** Drive the loop from rAF (browser). Idempotent: one rAF chain per engine. */
  startLoop(): void {
    if (this.loopStarted || this.disposed) return;
    if (typeof requestAnimationFrame === 'undefined' || typeof cancelAnimationFrame === 'undefined') {
      return; // node/test environment
    }
    this.loopStarted = true;
    this.lastFrameTs = performance.now();
    const loop = (ts: number) => {
      if (this.disposed || !this.loopStarted) return;
      this.raf = requestAnimationFrame(loop);
      if (!this.running) return;
      let frameDt = (ts - this.lastFrameTs) / 1000;
      this.lastFrameTs = ts;
      if (frameDt <= 0 || frameDt > 0.25) frameDt = 0.016;
      this.accumulator += frameDt;
      let guard = 0;
      while (this.accumulator >= PHYSICS_DT && guard < 8) {
        this.stepOnce(PHYSICS_DT);
        this.accumulator -= PHYSICS_DT;
        guard += 1;
      }
    };
    this.raf = requestAnimationFrame(loop);
  }

  stopLoop(): void {
    this.loopStarted = false;
    if (this.raf && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.raf);
    }
    this.raf = 0;
  }

  /** One fixed physics step — public so tests can drive deterministically. */
  stepOnce(dt: number): void {
    const w = this.worldRef;
    if (!this.running) return;
    this.time += dt;

    // apply constant experiment forces
    // NOTE: Rapier's own addForce integrates over elapsed time (velocity grows
    // triangularly), so constant forces are integrated explicitly: v += F·dt/m.
    for (const f of this.forces) {
      if (!f.enabled) continue;
      const rec = this.bodies.get(f.objectId);
      if (!rec || rec.state.fixed) continue;
      rec.appliedForceSum.x += f.vector.x;
      rec.appliedForceSum.y += f.vector.y;
      rec.appliedForceSum.z += f.vector.z;
      const m = rec.body.mass();
      if (m > 1e-6) {
        const v = rec.body.linvel();
        rec.body.setLinvel(
          { x: v.x + (f.vector.x / m) * dt, y: v.y + (f.vector.y / m) * dt, z: v.z + (f.vector.z / m) * dt },
          true,
        );
      }
    }

    w.step();

    // publish live state
    for (const [id, rec] of this.bodies) {
      const snap = this.snapshot.bodies.get(id);
      if (!snap) continue;
      const t = rec.body.translation();
      const v = rec.body.linvel();
      const q = rec.body.rotation();
      copyVec(snap.position, t);
      copyVec(snap.rotation, eulerFromQuat(q));
      const ax = (v.x - rec.prevVelocity.x) / dt;
      const ay = (v.y - rec.prevVelocity.y) / dt;
      const az = (v.z - rec.prevVelocity.z) / dt;
      rec.prevAccel.x = rec.prevAccel.x * 0.5 + ax * 0.5;
      rec.prevAccel.y = rec.prevAccel.y * 0.5 + ay * 0.5;
      rec.prevAccel.z = rec.prevAccel.z * 0.5 + az * 0.5;
      copyVec(snap.acceleration, rec.prevAccel);
      copyVec(snap.velocity, v);
      copyVec(snap.appliedForce, rec.appliedForceSum);
      snap.effectiveMass = rec.state.fixed ? 0 : rec.body.mass();

      // run-derivative extrema (range / max height) tracked from real state
      const groundY = this.definitions?.world.groundY ?? 0;
      const alt = t.y - groundY;
      if (alt > rec.maxHeight) rec.maxHeight = alt;
      snap.extrema = {
        maxHeight: rec.maxHeight,
        range: Math.hypot(t.x - rec.launchPosition.x, t.z - rec.launchPosition.z),
      };

      // landing tracking (projectile)
      if (rec.trackLanding && !rec.landed) {
        const radius = rec.state.type === 'ball' || rec.state.type === 'sphere' ? rec.state.radius : 0;
        if (snap.position.y <= groundY + radius) {
          rec.landed = true;
          this.emit({ type: 'landed', id });
        }
      }
    }

    // spring couplings: length + spring force for sensors
    for (const c of this.couplings) {
      const a = this.bodies.get(c.anchorId);
      const t = this.bodies.get(c.targetId);
      if (!a || !t) continue;
      const dx = t.body.translation().x - a.body.translation().x;
      const dy = t.body.translation().y - a.body.translation().y;
      const dz = t.body.translation().z - a.body.translation().z;
      c.currentLength = Math.hypot(dx, dy, dz);
      const x = c.currentLength - c.restLength;
      const snap = this.snapshot.bodies.get(c.targetId);
      if (snap) {
        snap.springForce = Math.abs(c.stiffness * x);
        snap.springPotentialEnergy = 0.5 * c.stiffness * x * x;
      }
    }

    // measurement sampling
    const groundY = this.definitions?.world.groundY ?? 0;
    const gravity = this.definitions?.world.gravity ?? 9.81;
    this.sensorsSet.sample(this.time, this.snapshot.bodies, { gravity, groundY, time: this.time });

    // clear per-step force accumulators
    for (const rec of this.bodies.values()) {
      rec.appliedForceSum.x = 0;
      rec.appliedForceSum.y = 0;
      rec.appliedForceSum.z = 0;
    }

    // time limit
    if (this.definitions && this.definitions.timeLimit > 0 && this.time >= this.definitions.timeLimit) {
      this.running = false;
      this.pausedByTimeout = true;
      this.phaseState = 'paused';
      this.emit({ type: 'timeout' });
      this.emit({ type: 'run', running: false, time: this.time });
    }
  }

  select(id: string | null): void {
    this.emit({ type: 'select', id });
  }

  getBodyState(id: string): LabObjectState | undefined {
    const rec = this.bodies.get(id);
    return rec ? { ...rec.state, position: { ...rec.body.translation() } } : undefined;
  }

  trackLandingFor(id: string, track: boolean): void {
    const rec = this.bodies.get(id);
    if (!rec) return;
    rec.trackLanding = track;
    rec.landed = false;
  }

  // ── generic object API (future experiments use these) ───────────────────────

  /** Live state of one object (position is the current physics translation). */
  getObject(id: string): LabObjectState | undefined {
    return this.getBodyState(id);
  }

  /** Live state of every object currently in the world. */
  getObjects(): LabObjectState[] {
    return Array.from(this.bodies.values()).map((rec) => ({
      ...rec.state,
      position: { ...rec.body.translation() },
    }));
  }

  /** Create an object from a full state definition (builder + experiments). */
  createObject(state: LabObjectState): void {
    this.spawnObject(state);
  }

  /** Apply a batch of property updates to one object (mass/friction/velocity…). */
  updateObject(id: string, props: Record<string, unknown>): void {
    for (const [prop, value] of Object.entries(props)) {
      this.setObjectProp(id, prop, value);
    }
  }

  /** Apply an instantaneous impulse (N·s) to a dynamic body, waking it up. */
  applyImpulse(id: string, impulse: Vec3): void {
    const rec = this.bodies.get(id);
    if (!rec || rec.state.fixed) return;
    rec.body.applyImpulse({ x: impulse.x, y: impulse.y, z: impulse.z }, true);
  }

  // ── generic constraint API ───────────────────────────────────────────────────

  /**
   * Attach a constraint between two existing objects. Currently supported:
   * `spring` (Hooke force + damping). Other kinds are declared in the
   * CONSTRAINT_REGISTRY for future experiments and rejected explicitly.
   */
  createConstraint(spec: LabConstraintParams, anchorObjectId: string, targetObjectId: string): void {
    const w = this.worldRef;
    const anchor = this.bodies.get(anchorObjectId);
    const target = this.bodies.get(targetObjectId);
    if (!anchor || !target) {
      throw new Error(`createConstraint: unknown body (${anchorObjectId}/${targetObjectId}).`);
    }
    if (spec.kind === 'spring') {
      const { restLength, stiffness, damping } = spec.params;
      const joint = w.createImpulseJoint(
        RAPIER.JointData.spring(restLength, stiffness, damping, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }),
        anchor.body,
        target.body,
        true,
      );
      if (anchor.joint) {
        try {
          w.removeImpulseJoint(anchor.joint, true);
        } catch {
          /* already removed */
        }
      }
      anchor.joint = joint;
      anchor.springTargetId = targetObjectId;
      anchor.coupling = { anchorId: anchorObjectId, targetId: targetObjectId, restLength, stiffness, damping, currentLength: restLength };
      this.couplings = this.couplings.filter((c) => c.anchorId !== anchorObjectId);
      this.couplings.push(anchor.coupling);
      this.emit({ type: 'objects' });
      return;
    }
    if (!isConstraintSupported(spec.kind)) {
      throw new Error(`Constraint kind "${spec.kind}" is reserved but not yet supported by LabEngine (see CONSTRAINT_REGISTRY).`);
    }
  }

  /** Remove any joint owned by the anchor object (spring couple, etc.). */
  removeConstraint(anchorObjectId: string): void {
    const w = this.worldRef;
    const rec = this.bodies.get(anchorObjectId);
    if (!rec) return;
    if (rec.joint) {
      try {
        w.removeImpulseJoint(rec.joint, true);
      } catch {
        /* already removed */
      }
      rec.joint = null;
    }
    rec.springTargetId = null;
    rec.coupling = null;
    this.couplings = this.couplings.filter((c) => c.anchorId !== anchorObjectId);
    this.emit({ type: 'objects' });
  }

  // ── generic parameter API ────────────────────────────────────────────────────

  /** Set a parameter by key (number/boolean/enum) and apply it to the world. */
  setParameter(key: string, value: LabParamValue): void {
    this.uiParamValues.set(key, value);
    const param = this.definitions?.uiParams.find((p) => p.key === key);
    if (!param) return;
    this.applyUiParam({ ...param, value: typeof value === 'number' ? value : Number(value) });
  }

  /** Last value applied to a parameter, or its default from the definition. */
  getParameter(key: string): LabParamValue | undefined {
    if (this.uiParamValues.has(key)) return this.uiParamValues.get(key);
    const param = this.definitions?.uiParams.find((p) => p.key === key);
    if (!param) return undefined;
    return param.value;
  }

  // ── simulation queries ───────────────────────────────────────────────────────

  getSimulationTime(): number {
    return this.time;
  }

  getSimulationState(): LiveWorldSnapshot {
    return this.snapshot;
  }

  /** Load a declarative experiment (same as load() — kept for a stable API). */
  loadExperiment(def: ExperimentDefinition, runtime?: Record<string, unknown>): void {
    this.load(def, runtime);
  }

  /** Clear the laboratory back to an empty definition (no objects). */
  unloadExperiment(): void {
    this.load(emptyDefinition('unloaded', 'Empty Laboratory'));
  }

  // ── parameter application (UI sliders → live physics) ──────────────────────

  applyUiParam(param: LabUiParam): void {
    // remember the applied value for getParameter()
    if (param.type === 'boolean') {
      this.uiParamValues.set(param.key, param.value !== 0);
    } else {
      this.uiParamValues.set(param.key, param.value);
    }
    const target = this.paramTargets[param.key];
    if (!target) return;
    if (typeof param.value !== 'number') return; // non-numeric params have no physics target yet
    const value =
      param.min !== undefined && param.max !== undefined ? clamp(param.value, param.min, param.max) : param.value;

    if (target.kind === 'gravity') {
      this.setGravity(value);
      return;
    }
    if (target.kind === 'force') {
      this.updateForce(target.objectId, target.axis ?? 'x', value * (target.direction ?? 1));
      return;
    }
    if (target.kind === 'velocity') {
      if (target.component === 'speed') this.pendingSpeed.set(target.objectId ?? '', value);
      if (target.component === 'angle') this.pendingAngle.set(target.objectId ?? '', value);
      this.recomputeVelocity(target.objectId ?? '');
      return;
    }
    if (target.kind === 'prop' && target.objectId && target.prop) {
      this.setObjectProp(target.objectId, target.prop, value);
    }
  }

  private recomputeVelocity(objectId: string): void {
    if (!this.pendingSpeed.has(objectId) && !this.pendingAngle.has(objectId)) return;
    const rec = this.bodies.get(objectId);
    if (!rec) return;
    const current = rec.body.linvel();
    const speed = this.pendingSpeed.get(objectId);
    const angleDeg = this.pendingAngle.get(objectId);
    if (angleDeg === undefined && speed !== undefined) {
      // rescale the current direction to the target speed
      const mag = Math.hypot(current.x, current.y, current.z);
      if (mag > 1e-9) {
        const s = speed / mag;
        this.setObjectProp(objectId, 'velocity', { x: current.x * s, y: current.y * s, z: current.z * s });
      } else {
        this.setObjectProp(objectId, 'velocity', { x: speed, y: 0, z: 0 });
      }
      return;
    }
    const theta = (angleDeg ?? 0) * (Math.PI / 180);
    const s = speed ?? Math.hypot(current.x, current.y, current.z);
    this.setObjectProp(objectId, 'velocity', {
      x: s * Math.cos(theta),
      y: s * Math.sin(theta),
      z: 0,
    });
  }

  setGravity(g: number): void {
    const w = this.worldRef;
    w.gravity.y = -g;
    if (this.definitions) this.definitions.world.gravity = g;
  }

  private updateForce(objectId: string | undefined, axis: 'x' | 'y' | 'z', value: number): void {
    if (!objectId) return;
    const f = this.forces.find((x) => x.objectId === objectId);
    if (!f) return;
    f.vector[axis] = value;
  }

  setObjectProp(objectId: string, prop: string, value: unknown): void {
    const rec = this.bodies.get(objectId);
    if (!rec) return;
    const w = this.worldRef;
    const st = rec.state;
    const num = Number(value);

    switch (prop) {
      case 'mass':
        if (rec.collider && !st.fixed) {
          const vol = volumeFor(st);
          rec.collider.setDensity(vol > 0.0001 ? num / vol : 1000);
          st.mass = num;
        }
        break;
      case 'friction':
        if (rec.collider) rec.collider.setFriction(num);
        st.friction = num;
        break;
      case 'restitution':
        if (rec.collider) rec.collider.setRestitution(num);
        st.restitution = num;
        break;
      case 'gravityScale':
        rec.body.setGravityScale(num, true);
        st.gravityScale = num;
        break;
      case 'radius':
        st.radius = num;
        this.rebuildCollider(rec);
        this.refreshGeometry(st);
        break;
      case 'height':
        st.height = num;
        this.rebuildCollider(rec);
        this.refreshGeometry(st);
        break;
      case 'size':
        if (typeof value === 'object' && value !== null) {
          st.size = { ...(value as Vec3) };
          this.rebuildCollider(rec);
          this.refreshGeometry(st);
        }
        break;
      case 'position': {
        const p = value as Vec3;
        rec.body.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
        st.position = { ...p };
        break;
      }
      case 'positionY': {
        rec.body.setTranslation({ x: st.position.x, y: num, z: st.position.z }, true);
        st.position.y = num;
        break;
      }
      case 'rotation': {
        if (st.type === 'pendulum') {
          // pivot stays put; the bob moves to the requested swing angle
          const L = st.pivotHeight ?? st.height;
          const pivotY = st.position.y + L;
          const theta = (num * Math.PI) / 180;
          const px = st.position.x + L * Math.sin(theta);
          const py = pivotY - L * Math.cos(theta);
          rec.body.setTranslation({ x: px, y: py, z: st.position.z }, true);
          st.position.x = px;
          st.position.y = py;
          st.rotation.z = num;
          break;
        }
        const r = value as Vec3;
        rec.body.setRotation(quatFromEuler(r), true);
        st.rotation = { ...r };
        break;
      }
      case 'velocity': {
        const v = value as Vec3;
        rec.body.setLinvel({ x: v.x, y: v.y, z: v.z }, true);
        st.velocity = { ...v };
        rec.prevVelocity = { ...v };
        break;
      }
      case 'velocityX': {
        rec.body.setLinvel({ x: num, y: rec.body.linvel().y, z: rec.body.linvel().z }, true);
        st.velocity.x = num;
        break;
      }
      case 'velocityY': {
        rec.body.setLinvel({ x: rec.body.linvel().x, y: num, z: rec.body.linvel().z }, true);
        st.velocity.y = num;
        break;
      }
      case 'stiffness':
      case 'damping':
      case 'restLength': {
        if (!st.spring) return;
        if (prop === 'stiffness') st.spring.stiffness = num;
        if (prop === 'damping') st.spring.damping = num;
        if (prop === 'restLength') st.spring.restLength = num;
        if (rec.springTargetId) {
          // recreate the joint with new parameters
          const joint = rec.joint;
          if (joint) {
            try {
              w.removeImpulseJoint(joint, true);
            } catch {
              /* ignore */
            }
          }
          const t = this.bodies.get(rec.springTargetId);
          if (t && st.spring) {
            rec.joint = w.createImpulseJoint(
              RAPIER.JointData.spring(st.spring.restLength, st.spring.stiffness, st.spring.damping, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }),
              rec.body,
              t.body,
              true,
            );
            if (rec.coupling) {
              rec.coupling.stiffness = st.spring.stiffness;
              rec.coupling.damping = st.spring.damping;
              rec.coupling.restLength = st.spring.restLength;
            }
          }
        }
        break;
      }
      default:
        break;
    }
    this.emit({ type: 'objects' });
  }

  private rebuildCollider(rec: LabBody): void {
    const w = this.worldRef;
    if (rec.collider) {
      try {
        w.removeCollider(rec.collider, true);
      } catch {
        /* ignore */
      }
      rec.collider = null;
    }
    const st = rec.state;
    let desc: RAPIER.ColliderDesc | null = null;
    switch (st.type) {
      case 'ball':
      case 'sphere':
        desc = this.makeDenseCollider(RAPIER.ColliderDesc.ball(st.radius), st);
        break;
      case 'box':
      case 'block':
      case 'wall':
        desc = this.makeDenseCollider(RAPIER.ColliderDesc.cuboid(st.size.x / 2, st.size.y / 2, st.size.z / 2), st);
        break;
      case 'cylinder':
      case 'weight':
        desc = this.makeDenseCollider(RAPIER.ColliderDesc.cylinder(st.height / 2, st.radius), st);
        break;
      default:
        break;
    }
    if (desc) {
      rec.collider = w.createCollider(desc, rec.body);
    }
  }

  /** Configuration snapshot for saving (deep copy of loaded def). */
  getDefinition(): ExperimentDefinition | null {
    return this.definitions ? JSON.parse(JSON.stringify(this.definitions)) : null;
  }

  /**
   * Fully tear down this engine: stop the loop, remove every Rapier body from
   * the world, drop the world, and mark the engine disposed. Idempotent.
   */
  dispose(): void {
    if (this.phaseState === 'disposed' || this.phaseState === 'disposing') return;
    this.phaseState = 'disposing';
    this.stopLoop();
    this.running = false;
    const w = this.world;
    if (w) {
      for (const id of Array.from(this.bodies.keys())) this.destroyBody(id);
      for (const b of this.decorBodies) {
        try {
          w.removeRigidBody(b);
        } catch {
          /* ignore */
        }
      }
    }
    this.bodies.clear();
    this.decorBodies = [];
    this.couplings = [];
    this.forces = [];
    this.definitions = null;
    this.snapshot = { time: 0, running: false, bodies: new Map() };
    this.world = null;
    this.phaseState = 'disposed';
    this.listeners.clear();
  }
}