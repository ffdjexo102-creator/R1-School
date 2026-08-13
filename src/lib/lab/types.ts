// ─── R1_LAB core types ────────────────────────────────────────────────────────
// Shared by the Lab Engine, the experiment system, the UI and the API layer.

export type LabObjectTypeId =
  | 'ball'
  | 'sphere'
  | 'box'
  | 'block'
  | 'cylinder'
  | 'ramp'
  | 'platform'
  | 'spring'
  | 'pendulum'
  | 'pulley'
  | 'weight'
  | 'wall';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Live physics state of one body (meters, m/s, radians). */
export interface LabObjectState {
  id: string;
  type: LabObjectTypeId;
  name: string;
  position: Vec3;
  rotation: Vec3; // euler radians
  /** Size for volume-based objects (box-like). */
  size: Vec3;
  /** Radius for sphere/cylinder-like objects. */
  radius: number;
  /** Height for cylinders/springs/pendulums. */
  height: number;
  mass: number; // kg
  velocity: Vec3;
  friction: number;
  restitution: number;
  gravityScale: number;
  /** Fixed bodies (walls, platforms, anchors) do not move. */
  fixed: boolean;
  color: string;
  /** Spring-only: joint parameters. */
  spring?: {
    restLength: number;
    stiffness: number; // N/m (Hooke constant k)
    damping: number; // N·s/m
  };
  /** Pendulum-only: anchor pivot height above the bob hinge. */
  pivotHeight?: number;
  /** Builder-only: whether the object may be deleted / edited by the student. */
  locked?: boolean;
}

export interface LabForceState {
  id: string;
  objectId: string;
  label: string;
  vector: Vec3; // newtons
  enabled: boolean;
  color: string;
}

export type MeasurementKind =
  | 'position'
  | 'velocity'
  | 'acceleration'
  | 'force'
  | 'momentum'
  | 'energy'
  | 'time'
  | 'range'
  | 'maxHeight';

export type MeasurementAxis = 'x' | 'y' | 'z' | 'magnitude';

export interface MeasurementConfig {
  id: string;
  kind: MeasurementKind;
  objectId: string;
  axis: MeasurementAxis;
  label: string;
  unit: string;
}

/** One UI-adjustable parameter of an experiment.
 *  `type: 'number'` (default) uses min/max/step; `boolean` toggles value 0/1;
 *  `enum` picks one of `options` by its numeric value index. */
export type LabParamType = 'number' | 'boolean' | 'enum';

export interface LabParamOption {
  label: string;
  value: number;
}

export interface LabUiParam {
  key: string;
  label: string;
  type?: LabParamType;
  /** number params: bounds + step + current value */
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  /** value is numeric everywhere (boolean params store 0/1, enum stores the index). */
  value: number;
  /** enum params: ordered choices (value = index of the option). */
  options?: LabParamOption[];
}

/** A value that a parameter can hold. */
export type LabParamValue = number | boolean | string;

export interface ExperimentWorldConfig {
  /** Gravity magnitude in m/s² (applied along -Y). */
  gravity: number;
  /** Y of the laboratory floor. */
  groundY: number;
  /** Half-extent of the invisible containment walls (x/z). */
  bounds: number;
}

/** One series drawn on a graph — pulled live from a measurement's ring buffer. */
export interface GraphSeriesConfig {
  id: string;
  label: string;
  unit: string;
  /** Measurement id whose samples are plotted. */
  measurementId: string;
  color?: string;
}

/** A generic line graph declared by an experiment definition. */
export interface GraphConfig {
  id: string;
  title: string;
  /** Label for the X axis (usually "Time (s)"). */
  xAxis: string;
  yAxis: string;
  series: GraphSeriesConfig[];
}

/** Pure, serializable, data-driven experiment definition. */
export interface ExperimentDefinition {
  schemaVersion: 1;
  id: string;
  title: string;
  subject: 'Physics';
  description: string;
  difficulty: 1 | 2 | 3;
  objectives: string[];
  hypothesis: string;
  world: ExperimentWorldConfig;
  objects: LabObjectState[];
  forces: LabForceState[];
  measurements: MeasurementConfig[];
  /** Seconds until the simulation auto-stops (resource limit; 0 = none). */
  timeLimit: number;
  /** UI parameter descriptors (sliders bound to object/spring/gravity values). */
  uiParams: LabUiParam[];
  /** Optional generic charts over the declared measurements. */
  graphs?: GraphConfig[];
  /** Per-experiment runtime mapping (only recognised keys are applied). */
  runtime?: Record<string, unknown>;
}

/** One sampled data point of a measurement. */
export interface SensorSample {
  t: number; // simulation seconds
  v: number; // value in the measurement's unit
}

export interface MeasurementReading {
  config: MeasurementConfig;
  latest: SensorSample | null;
  min: number;
  max: number;
  mean: number;
  count: number;
}

/** Lightweight per-body snapshot shared with renderers without React churn. */
export interface LiveBodySnapshot {
  id: string;
  type: LabObjectTypeId;
  position: Vec3;
  rotation: Vec3;
  velocity: Vec3;
  acceleration: Vec3;
  /** Sum of externally applied forces this step (N). */
  appliedForce: Vec3;
  /** Spring force magnitude (N) for spring-coupled bodies. */
  springForce?: number;
  /** Spring potential energy (J) stored in the coupling (engine-computed). */
  springPotentialEnergy?: number;
  /**
   * Run-derivatives tracked by the engine from the launch position:
   * maxHeight = highest altitude reached above the floor since load/reset,
   * range = horizontal distance from the launch position.
   */
  extrema?: { maxHeight: number; range: number };
  effectiveMass: number;
  /** Renderer hint: shape + dimensions for drawing. */
  geometry?: {
    kind: 'sphere' | 'box' | 'cylinder' | 'wedge' | 'platform' | 'none' | 'rod';
    size: Vec3;
    radius: number;
    height: number;
  };
}

export interface LiveWorldSnapshot {
  time: number;
  running: boolean;
  bodies: Map<string, LiveBodySnapshot>;
}

/** Result of an experiment run (extracted from real measurements). */
export interface ExperimentResult {
  label: string;
  value: string;
  unit: string;
}

export interface LabReport {
  experimentId: string;
  hypothesis: string;
  observations: string;
  results: ExperimentResult[];
  conclusion: string;
  savedAt?: string;
}

export const LAB_DAILY_FREE_SECONDS = 50 * 60; // 50 active minutes / day
export const PREMIUM_PRICE_DH = 20; // MAD per month

export type LabPlan = 'free' | 'premium' | 'teacher';

export interface LabEntitlement {
  plan: LabPlan;
  /** null = unlimited. */
  limitSeconds: number | null;
  usedSeconds: number;
  remainingSeconds: number | null;
  exceeded: boolean;
}