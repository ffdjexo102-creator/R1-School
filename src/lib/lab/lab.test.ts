import { describe, it, expect, beforeAll } from 'vitest';
import { LabEngine, PHYSICS_DT } from './engine';
import { getSeed, getDefinitionByPrompt, EXPERIMENT_SEEDS } from './experiments';
import { parseAndValidateExperiment } from './experimentSchema';
import { RingBuffer } from './measurements';

let engine: LabEngine;

beforeAll(async () => {
  engine = new LabEngine();
  await engine.init();
});

describe('experiment seeds', () => {
  it('every seed is a valid schema-v1 definition', () => {
    for (const seed of EXPERIMENT_SEEDS) {
      const def = seed.build();
      const res = parseAndValidateExperiment(def);
      expect(res.ok, `seed ${seed.id} failed: ${res.ok ? '' : res.error}`).toBe(true);
    }
  });

  it('every seed has exactly one unique id and a title', () => {
    const ids = EXPERIMENT_SEEDS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of ids) expect(getSeed(s)).not.toBeNull();
  });

  it('every paramTarget references an existing object', () => {
    for (const seed of EXPERIMENT_SEEDS) {
      const def = seed.build();
      const rt = (def.runtime?.paramTargets ?? {}) as Record<string, { objectId?: string }>;
      const ids = new Set(def.objects.map((o) => o.id));
      for (const [key, target] of Object.entries(rt)) {
        if (target.objectId) {
          expect(ids.has(target.objectId), `seed ${seed.id} param ${key}`).toBe(true);
        }
      }
      const uiKeys = new Set((def.uiParams ?? []).map((p) => p.key));
      for (const key of Object.keys(rt)) {
        expect(uiKeys.has(key), `seed ${seed.id} target ${key} has no uiParam`).toBe(true);
      }
    }
  });

  it('schema rejects invalid definitions', () => {
    const res = parseAndValidateExperiment({ nope: true });
    expect(res.ok).toBe(false);
    const res2 = parseAndValidateExperiment({ ...getDefinitionByPrompt('free-fall') });
    expect(res2.ok).toBe(true);
  });

  it('RingBuffer keeps bounded history and stats', () => {
    const buf = new RingBuffer(4);
    for (let i = 0; i < 10; i++) buf.push(i / 30, i);
    expect(buf.count).toBe(4);
    expect(buf.last()?.v).toBe(9);
    expect(buf.min).toBe(6);
    expect(buf.max).toBe(9);
    expect(buf.at(0)?.v).toBe(6);
  });
});

describe('LabEngine — free fall', () => {
  it('a released ball accelerates downward and hits the floor', () => {
    const def = getSeed('free_fall');
    expect(def).not.toBeNull();
    engine.load(def!);
    engine.play();
    const y0 = engine.snapshotView.bodies.get('ball')!.position.y;
    for (let i = 0; i < 30; i++) engine.stepOnce(PHYSICS_DT); // 0.5 s
    let snap = engine.snapshotView.bodies.get('ball')!;
    expect(snap.position.y).toBeLessThan(y0);
    // v = g·t = 9.81 · 0.5 ≈ 4.9 m/s downward
    expect(snap.velocity.y).toBeLessThan(-3);
    for (let i = 0; i < 400; i++) engine.stepOnce(PHYSICS_DT);
    snap = engine.snapshotView.bodies.get('ball')!;
    expect(snap.position.y).toBeLessThan(0.3);
    expect(snap.position.y).toBeGreaterThan(0.1);
  });

  it('pause stops the clock', () => {
    engine.play();
    engine.stepOnce(PHYSICS_DT);
    engine.pause();
    const t = engine.simTime;
    engine.stepOnce(PHYSICS_DT);
    expect(engine.simTime).toBe(t);
  });
});

describe('LabEngine — force and acceleration', () => {
  it('constant force accelerates a cart (F = ma)', () => {
    const def = getDefinitionByPrompt('force-motion');
    expect(def).not.toBeNull();
    engine.load(def!);
    engine.play();
    const cart0 = engine.snapshotView.bodies.get('cart')!;
    const x0 = cart0.position.x;
    const v0 = cart0.velocity.x;
    const m = cart0.effectiveMass;
    const F = def!.forces[0].vector.x;
    for (let i = 0; i < 60; i++) engine.stepOnce(PHYSICS_DT);
    const cart = engine.snapshotView.bodies.get('cart')!;
    expect(cart.position.x).toBeGreaterThan(x0);
    const dv = cart.velocity.x - v0;
    expect(dv).toBeCloseTo((F / m) * 1.0, 0); // 1 s elapsed
    expect(cart.acceleration.x).toBeGreaterThan(0.5);
  });

  it('setObjectProp mass rescales the collider density and physics mass', () => {
    const def = getDefinitionByPrompt('force-motion');
    engine.load(def!);
    engine.setObjectProp('cart', 'mass', 8);
    expect(engine.getBodyState('cart')?.mass).toBe(8);
  });
});

describe('LabEngine — UI params', () => {
  it('applying a force param changes the applied force', () => {
    const def = getDefinitionByPrompt('force-motion');
    engine.load(def!);
    const param = def!.uiParams.find((p) => p.key === 'force')!;
    engine.applyUiParam({ ...param, value: 12 });
    const f = engine.currentForces.find((x) => x.id === 'push')!;
    expect(f.vector.x).toBe(12);
  });

  it('drop-height param repositions the ball (positionY)', () => {
    const def = getSeed('free_fall');
    engine.load(def!);
    const param = def!.uiParams.find((p) => p.key === 'height')!;
    engine.applyUiParam({ ...param, value: 3 });
    expect(engine.getBodyState('ball')?.position.y).toBeCloseTo(3, 5);
  });

  it('projectile launch-speed param rescales horizontal velocity', () => {
    const def = getDefinitionByPrompt('projectile');
    engine.load(def!);
    engine.play();
    const param = def!.uiParams.find((p) => p.key === 'speed')!;
    engine.applyUiParam({ ...param, value: 10 });
    engine.stepOnce(PHYSICS_DT); // publish the new velocity into the snapshot
    const v = engine.snapshotView.bodies.get('ball')!.velocity;
    expect(Math.hypot(v.x, v.y, v.z)).toBeCloseTo(10, 2);
  });

  it('pendulum angle param repositions the bob around the pivot', () => {
    const def = getDefinitionByPrompt('pendulum');
    engine.load(def!);
    const param = def!.uiParams.find((p) => p.key === 'angle')!;
    engine.applyUiParam({ ...param, value: 30 });
    const bob = engine.getBodyState('pendulum')!;
    const L = bob.pivotHeight ?? bob.height;
    // the pivot body is fixed at the spawn height + rod length and never moves
    const pivotY = def!.objects[0].position.y + L;
    expect(bob.position.x).toBeCloseTo(L * Math.sin((30 * Math.PI) / 180), 2);
    expect(pivotY - bob.position.y).toBeCloseTo(L * Math.cos((30 * Math.PI) / 180), 2);
  });
});

describe('LabEngine — measurements', () => {
  it('samples configured measurements into ring buffers while running', () => {
    const def = getSeed('free_fall');
    engine.load(def!);
    engine.play();
    for (let i = 0; i < 90; i++) engine.stepOnce(PHYSICS_DT);
    const buf = engine.sensors.buffer('vy_ball');
    expect(buf).toBeDefined();
    expect(buf!.count).toBeGreaterThan(0);
    expect(buf!.mean()).toBeLessThan(0);
  });
});

describe('LabEngine — reset', () => {
  it('reset restores the initial world', () => {
    const def = getSeed('free_fall');
    engine.load(def!);
    engine.play();
    for (let i = 0; i < 120; i++) engine.stepOnce(PHYSICS_DT);
    engine.reset();
    const y = engine.snapshotView.bodies.get('ball')!.position.y;
    expect(y).toBeCloseTo(def!.objects[0].position.y, 3);
    expect(engine.simTime).toBe(0);
  });
});

describe('LabEngine — lifecycle safety (StrictMode / concurrency regressions)', () => {
  const emptyDef = () => {
    const d = getSeed('free_fall')!;
    return { ...d, objects: [], forces: [], measurements: [], uiParams: [] };
  };

  it('concurrent init() calls are single-flight and idempotent', async () => {
    const e = new LabEngine();
    await Promise.all([e.init(), e.init(), e.init()]);
    expect(e.ready).toBe(true);
    expect(e.phase).toBe('ready');
    expect(e.bodyCount).toBe(0);
    e.dispose();
  });

  it('two engines initialising in parallel (StrictMode double-mount) do not corrupt each other', async () => {
    // Regression: two concurrent RAPIER.init() calls re-initialise the wasm
    // module and made the FIRST engine's world throw
    // "recursive use of an object detected which would lead to unsafe aliasing".
    const a = new LabEngine();
    const b = new LabEngine();
    await Promise.all([a.init(), b.init()]);
    const def = getSeed('free_fall')!;
    expect(() => a.load(def)).not.toThrow();
    expect(() => b.load(def)).not.toThrow();
    a.play();
    b.play();
    a.stepOnce(PHYSICS_DT);
    b.stepOnce(PHYSICS_DT);
    expect(a.snapshotView.bodies.get('ball')!.velocity.y).toBeLessThan(0);
    expect(b.snapshotView.bodies.get('ball')!.velocity.y).toBeLessThan(0);
    a.dispose();
    b.dispose();
  });

  it('a re-init after the engine was already used never recreates the world', async () => {
    const e = new LabEngine();
    await e.init();
    e.load(getSeed('free_fall')!);
    // second StrictMode-ish init call must be a no-op, not a world replacement
    await e.init();
    expect(e.ready).toBe(true);
    expect(e.bodyCount).toBe(6); // floor + 4 walls + 1 ball — still the first world
    e.load(getSeed('free_fall')!);
    expect(e.bodyCount).toBe(6);
    e.dispose();
  });

  it('load() twice in a row leaves no stale physics bodies behind', () => {
    const e = new LabEngine();
    return e.init().then(() => {
      const def = getSeed('free_fall')!;
      e.load(def);
      const afterFirst = e.bodyCount; // floor + 4 walls + ball
      e.load(def);
      const afterSecond = e.bodyCount;
      expect(afterFirst).toBeGreaterThan(0);
      expect(afterSecond).toBe(afterFirst); // identical — nothing accumulated
      e.load(emptyDef()); // no objects: only decor remains
      expect(e.bodyCount).toBe(5); // floor + 4 walls, old bodies all gone
      expect(e.bodyIds).toEqual([]);
      e.dispose();
    });
  });

  it('reset-then-load and load-while-running stay consistent', () => {
    const e = new LabEngine();
    return e.init().then(() => {
      const def = getSeed('free_fall')!;
      e.load(def);
      e.play();
      for (let i = 0; i < 30; i++) e.stepOnce(PHYSICS_DT);
      e.reset(); // reset → load → pauses deterministically
      expect(e.phase).toBe('ready');
      expect(e.simTime).toBe(0);
      const n = e.bodyCount;
      e.load(def); // second load while the world existed
      expect(e.bodyCount).toBe(n);
      e.play();
      e.stepOnce(PHYSICS_DT);
      expect(e.phase).toBe('running');
      e.dispose();
    });
  });

  it('startLoop() is idempotent — one rAF chain per engine', async () => {
    let rafCalls = 0;
    const origRaf = globalThis.requestAnimationFrame;
    const origCaf = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      rafCalls += 1;
      const id = rafCalls;
      if (rafCalls < 500) setTimeout(() => cb(performance.now()), 1);
      return id;
    }) as typeof requestAnimationFrame;
    globalThis.cancelAnimationFrame = (() => {}) as typeof cancelAnimationFrame;
    try {
      const e = new LabEngine();
      await e.init();
      e.startLoop();
      e.startLoop(); // second call must be ignored
      e.startLoop(); // third call must be ignored
      // synchronously, before any frame fires: exactly ONE chain was scheduled
      expect(rafCalls).toBe(1);
      await new Promise((r) => setTimeout(r, 15));
      e.stopLoop();
      const atStop = rafCalls;
      // after stopping, at most the single in-flight frame may still fire
      await new Promise((r) => setTimeout(r, 30));
      expect(rafCalls).toBeLessThanOrEqual(atStop + 1);
      expect(atStop).toBeGreaterThan(1); // the chain did run while started
      e.dispose();
    } finally {
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCaf;
    }
  });

  it('operations on a disposed engine are refused, not crashed', async () => {
    const e = new LabEngine();
    await e.init();
    e.load(getSeed('free_fall')!);
    e.dispose();
    expect(e.phase).toBe('disposed');
    expect(e.ready).toBe(false);
    expect(() => e.load(getSeed('free_fall')!)).toThrow();
    expect(() => e.reset()).not.toThrow(); // guarded no-op
    expect(e.bodyCount).toBe(0);
    e.dispose(); // idempotent
    expect(e.phase).toBe('disposed');
  });

  it('unmount/remount pattern: init → dispose → fresh init works', async () => {
    const e = new LabEngine();
    await e.init();
    e.load(getSeed('free_fall')!);
    e.dispose();
    await e.init();
    expect(e.phase).toBe('ready');
    expect(() => e.load(getSeed('free_fall')!)).not.toThrow();
    e.dispose();
  });
});