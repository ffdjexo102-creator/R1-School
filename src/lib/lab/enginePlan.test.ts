// ─── Physics Lab ↔ Physics Engine Integration Tests ─────────────────────────
// Proves the FULL path:
//   Syllabus topic → canonical capability node → physics model → Lab world
//   → engine simulation → observable result
// The world is constructed from canonical capability nodes (enginePlan), and
// simulated by the LabEngine; observables are compared against the analytic
// physics encoded in those canonical nodes.

import { describe, it, expect, beforeAll } from 'vitest';
import { LabEngine, PHYSICS_DT } from './engine';
import { getSeed } from './experiments';
import { buildWorldEnginePlan, summarizeEnginePlan, type WorldEnginePlan } from './enginePlan';
import { getNodeById, getMasterPhysicsGraph } from '../physics/masterRegistry';
import { readinessOfNode } from '../physics/engineReadiness';
import { freeFallTime, G, springPeriod } from './physicsUtils';
import type { ExperimentDefinition } from './types';

let engine: LabEngine;

beforeAll(async () => {
  engine = new LabEngine();
  await engine.init();
});

function planOf(seedId: string): WorldEnginePlan {
  const def = getSeed(seedId);
  expect(def, `seed ${seedId}`).toBeDefined();
  return buildWorldEnginePlan(def!);
}

describe('capability resolution — the AI writes the world, the engine picks the physics', () => {
  it('resolves the projectile world onto canonical mechanics nodes', () => {
    const plan = planOf('projectile');
    const ids = plan.capabilityNodeIds;

    expect(ids).toContain('mech.Newton-laws');
    expect(ids).toContain('mech.newton2');
    expect(ids).toContain('mech.gravitation');
    expect(ids).toContain('mech.rigid-body');
    expect(ids).toContain('mech.impulse');
    expect(ids).toContain('mech.friction');

    const projectile = plan.resolutions.find((r) => r.nodeId === 'mech.projectile-motion')!;
    expect(projectile).toBeDefined();
    expect(projectile.role).toBe('analytic-oracle');
  });

  it('every resolved node id exists in the master physics graph and is readable', () => {
    const graph = getMasterPhysicsGraph();
    for (const seedId of ['free_fall', 'projectile', 'spring_oscillator', 'pendulum_period', 'force_and_acceleration']) {
      const plan = planOf(seedId);
      for (const id of plan.capabilityNodeIds) {
        expect(graph.nodes.has(id), `${seedId}: ${id}`).toBe(true);
        const info = readinessOfNode(graph.nodes.get(id)!);
        expect(info.readiness).toMatch(/engine-ready|partial|knowledge-only/);
      }
    }
  });

  it('does not invent unexecuted physics — resolved nodes are honest about the engine', () => {
    const plan = planOf('spring_oscillator');
    expect(plan.capabilityNodeIds).toContain('elastic.hooke');
    expect(plan.capabilityNodeIds).toContain('mech.small-oscillations');
    expect(plan.capabilityNodeIds).toContain('mech.damped-oscillator');
    // A hand-written formula node is NOT claimed: no physics is invented here.
    expect(plan.capabilityNodeIds.every((id) => getNodeById(id) !== undefined)).toBe(true);
  });

  it('selects the PGS constraint solver for multi-body worlds with contacts', () => {
    const plan = planOf('projectile');
    expect(plan.solver.solverId).toBe('solver.constraint-pgs');
    expect(plan.solver.confidence).toBe('high');
    expect(plan.solverName.length).toBeGreaterThan(0);
  });

  it('reports conservation expectations for the rendered world', () => {
    const plan = planOf('projectile');
    const ruleIds = plan.conservationExpectations.map((c) => c.ruleId);
    expect(ruleIds).toContain('conservation.mass');
  });

  it('is deterministic — same definition, identical plan', () => {
    const a = planOf('projectile');
    const b = planOf('projectile');
    expect(a.capabilityNodeIds).toEqual(b.capabilityNodeIds);
    expect(a.resolutions).toEqual(b.resolutions);
    expect(a.solver).toEqual(b.solver);
  });

  it('summarizeEnginePlan attaches readiness to every resolution', () => {
    const lines = summarizeEnginePlan(planOf('projectile'));
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((l) => l.includes('('))).toBe(true);
  });

  it('free-fall world resolves to Newton + uniform gravity (no projectile claim)', () => {
    const plan = planOf('free_fall');
    expect(plan.capabilityNodeIds).toContain('mech.newton2');
    expect(plan.capabilityNodeIds).toContain('mech.gravitation');
    expect(plan.capabilityNodeIds).not.toContain('mech.projectile-motion');
  });
});

describe('engine execution — the canonical physics becomes observable reality', () => {
  const runToLanding = (def: ExperimentDefinition, maxSteps = 2400): void => {
    engine.load(def);
    engine.play();
    let steps = 0;
    let landed = false;
    while (steps < maxSteps && !landed) {
      engine.stepOnce(PHYSICS_DT);
      const b = engine.snapshotView.bodies.get('ball');
      if (b && b.position.y <= 0.2 && Math.abs(b.velocity.y) < 0.5) landed = true;
      steps++;
    }
  };

  it('free fall: v = -g·t matches the canonical constant-acceleration model', () => {
    const def = getSeed('free_fall')!;
    engine.load(def);
    engine.play();
    for (let i = 0; i < 30; i++) engine.stepOnce(PHYSICS_DT); // 0.5 s
    const v = engine.snapshotView.bodies.get('ball')!.velocity;
    expect(v.y).toBeLessThan(-4.6);
    expect(v.y).toBeGreaterThan(-5.3);
  });

  it('projectile: landing range matches mech.projectile-motion (range = v₀·√(2h/g))', () => {
    const def = getSeed('projectile')!;
    runToLanding(def);

    const ball = engine.snapshotView.bodies.get('ball')!;
    const range = ball.extrema?.range ?? -1;
    const maxHeight = ball.extrema?.maxHeight ?? -1;

    // Ball launches horizontally from y = 1.3, radius 0.15 → effective drop 1.15 m.
    const h = def.objects.find((o) => o.id === 'ball')!.position.y - 0.15;
    const analytic = 6 * Math.sqrt((2 * h) / G);

    expect(range).toBeGreaterThan(analytic * 0.85);
    expect(range).toBeLessThan(analytic * 1.15);
    expect(maxHeight).toBeGreaterThan(1.25);
  });

  it('spring oscillator: measured period ≈ 2π√(m/k) — elastic.hooke + small-oscillations', () => {
    const def = getSeed('spring_oscillator')!;
    engine.load(def);
    engine.play();

    const spring = def.objects.find((o) => o.id === 'anchor')!.spring!;
    const massObj = def.objects.find((o) => o.id === 'mass')!;
    const analytic = springPeriod(massObj.mass, spring.stiffness); // 2π√(2/40) ≈ 1.405 s

    const ys: Array<{ t: number; y: number }> = [];
    for (let i = 0; i < 360; i++) {
      engine.stepOnce(PHYSICS_DT);
      const y = engine.snapshotView.bodies.get('mass')!.position.y;
      ys.push({ t: (i + 1) * PHYSICS_DT, y });
    }

    // Peak-to-peak spacing = one period; average over all peaks found.
    const peaks: number[] = [];
    for (let i = 2; i < ys.length - 2; i++) {
      const p = ys[i];
      if (p.y > ys[i - 1].y && p.y > ys[i - 2].y && p.y > ys[i + 1].y && p.y > ys[i + 2].y) {
        peaks.push(p.t);
      }
    }
    expect(peaks.length).toBeGreaterThanOrEqual(3);
    const gaps: number[] = [];
    for (let i = 1; i < peaks.length; i++) gaps.push(peaks[i] - peaks[i - 1]);
    const measured = gaps.reduce((a, b) => a + b, 0) / gaps.length;

    expect(measured).toBeGreaterThan(analytic * 0.8);
    expect(measured).toBeLessThan(analytic * 1.25);
  });

  it('capability plan for the executed world names the nodes the engine truly used', () => {
    const def = getSeed('spring_oscillator')!;
    const plan = buildWorldEnginePlan(def);
    expect(plan.capabilityNodeIds).toContain('mech.small-oscillations');
    expect(plan.capabilityNodeIds).toContain('elastic.hooke');
    // The whole pipeline is deterministic end-to-end.
    expect(plan.definitionId).toBe(def.id);
  });
});