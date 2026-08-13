// ─── Measurement system: ring buffers + derivation of derived quantities ─────
// Values are pushed by the Lab Engine from REAL simulation state at a fixed
// sample rate. All buffers are bounded so long experiments never grow memory.

import type {
  MeasurementConfig,
  MeasurementReading,
  SensorSample,
  Vec3,
  LiveBodySnapshot,
} from './types';

export const SAMPLE_HZ = 30; // measurement samples per simulated second
export const BUFFER_CAPACITY = 1800; // ~60 s of samples per measurement

export class RingBuffer {
  private buf: Float64Array;
  private ts: Float64Array;
  private head = 0;
  private size = 0;
  min = Infinity;
  max = -Infinity;
  private sum = 0;

  constructor(capacity = BUFFER_CAPACITY) {
    this.buf = new Float64Array(capacity);
    this.ts = new Float64Array(capacity);
  }

  push(t: number, v: number): void {
    const i = this.head;
    const evicted = this.size >= this.buf.length ? this.buf[i] : NaN;
    this.buf[i] = v;
    this.ts[i] = t;
    if (this.size < this.buf.length) {
      this.size += 1;
    }
    this.head = (this.head + 1) % this.buf.length;
    if (v < this.min) this.min = v;
    if (v > this.max) this.max = v;
    this.sum += v - (Number.isFinite(evicted) ? evicted : 0);
    // cheap running stats: recompute min/max only when an extrema was evicted
    if (Number.isFinite(evicted) && (evicted === this.min || evicted === this.max)) {
      let mn = Infinity;
      let mx = -Infinity;
      for (let k = 0; k < this.size; k++) {
        const x = this.buf[(this.head - this.size + k + this.buf.length) % this.buf.length];
        if (x < mn) mn = x;
        if (x > mx) mx = x;
      }
      this.min = mn;
      this.max = mx;
    }
  }

  get count(): number {
    return this.size;
  }

  /** Sample at (or just before) index (0 = oldest at position head-size). */
  at(i: number): SensorSample | null {
    if (i < 0 || i >= this.size) return null;
    const idx = (this.head - this.size + i + this.buf.length) % this.buf.length;
    return { t: this.ts[idx], v: this.buf[idx] };
  }

  last(): SensorSample | null {
    if (this.size === 0) return null;
    const idx = (this.head - 1 + this.buf.length) % this.buf.length;
    return { t: this.ts[idx], v: this.buf[idx] };
  }

  mean(): number {
    if (this.size === 0) return 0;
    return this.sum / this.size;
  }

  reset(): void {
    this.head = 0;
    this.size = 0;
    this.min = Infinity;
    this.max = -Infinity;
    this.sum = 0;
  }
}

/** Collects every configured measurement into its own ring buffer. */
export class SensorSet {
  private buffers = new Map<string, RingBuffer>();
  lastSampleTime = -Infinity;
  sampleEveryT = 1 / SAMPLE_HZ;

  constructor(public configs: MeasurementConfig[]) {
    for (const c of configs) this.buffers.set(c.id, new RingBuffer());
  }

  /** (Re)configure sensors — buffers and stats are reset. */
  setConfigs(configs: MeasurementConfig[]): void {
    this.configs = configs;
    this.buffers.clear();
    for (const c of configs) this.buffers.set(c.id, new RingBuffer());
    this.lastSampleTime = -Infinity;
  }

  get configMap(): Map<string, MeasurementConfig> {
    return new Map(this.configs.map((c) => [c.id, c]));
  }

  buffer(id: string): RingBuffer | undefined {
    return this.buffers.get(id);
  }

  /**
   * Sample all configured measurements from the given live body snapshots.
   * Called by the engine at fixed intervals — only when t - last >= sampleEveryT.
   */
  sample(t: number, bodies: Map<string, LiveBodySnapshot>, world: { gravity: number; groundY: number; time: number }): void {
    if (t - this.lastSampleTime < this.sampleEveryT) return;
    this.lastSampleTime = t;
    for (const cfg of this.configs) {
      const buf = this.buffers.get(cfg.id);
      const body = bodies.get(cfg.objectId);
      if (!buf || !body) continue;
      const v = this.computeValue(cfg, body, world);
      if (Number.isFinite(v)) buf.push(t, v);
    }
  }

  computeValue(cfg: MeasurementConfig, body: LiveBodySnapshot, world: { gravity: number; groundY: number; time: number }): number {
    switch (cfg.kind) {
      case 'position':
        return physicalAxisValue(body.position, cfg.axis, body.type);
      case 'velocity':
        return physicalAxisValue(body.velocity, cfg.axis, body.type);
      case 'acceleration':
        return physicalAxisValue(body.acceleration, cfg.axis, body.type);
      case 'force':
        if (cfg.objectId && body.springForce !== undefined) {
          return Math.abs(body.springForce);
        }
        return physicalAxisValue(body.appliedForce, cfg.axis, body.type);
      case 'momentum':
        return physicalAxisValue(body.velocity, cfg.axis, body.type) * body.effectiveMass;
      case 'range':
        return body.extrema?.range ?? 0;
      case 'maxHeight':
        return body.extrema?.maxHeight ?? Math.max(0, body.position.y - world.groundY);
      case 'energy': {
        // total mechanical energy vs. the laboratory floor
        const speed = Math.hypot(body.velocity.x, body.velocity.y, body.velocity.z);
        const ke = 0.5 * body.effectiveMass * speed * speed;
        const h = Math.max(0, body.position.y - world.groundY);
        const pe = body.effectiveMass * world.gravity * h;
        return ke + pe + (body.springPotentialEnergy ?? 0);
      }
      case 'time':
        return world.time;
      default:
        return 0;
    }
  }

  reading(cfg: MeasurementConfig): MeasurementReading {
    const buf = this.buffers.get(cfg.id);
    return {
      config: cfg,
      latest: buf?.last() ?? null,
      min: buf && buf.count > 0 ? buf.min : 0,
      max: buf && buf.count > 0 ? buf.max : 0,
      mean: buf?.mean() ?? 0,
      count: buf?.count ?? 0,
    };
  }

  reset(): void {
    for (const b of this.buffers.values()) b.reset();
    this.lastSampleTime = -Infinity;
  }
}

export function physicalAxisValue(v: Vec3, axis: 'x' | 'y' | 'z' | 'magnitude', _type?: string): number {
  if (axis === 'magnitude') return Math.hypot(v.x, v.y, v.z);
  return v[axis];
}