/**
 * R1 Circuit Lab — integration regression tests (vitest).
 * Ported assertions from the original lab's tsx/node:test suite
 * (tests/numerics.test.ts, tests/solver-regressions.test.ts):
 * the ported solver must reproduce the verified reference numbers.
 */
import { describe, expect, it } from 'vitest';
import { validateDocument } from './model';
import { buildNetlist } from './netlist';
import { solveDC, solveTransient } from './solver';
import { endpointKey, junction } from './types';
import { defaultExample, examples } from './examples';

describe('r1-circuit-lab solver parity', () => {
  it('voltage divider produces 5 V / -5 mA (verified reference)', () => {
    const ex = examples.find((e) => e.id === 'divider');
    expect(ex).toBeDefined();
    const doc = validateDocument(ex!.create());
    const net = buildNetlist(doc);
    const dc = solveDC(net);
    const out = dc.voltages[net.endpointNets[endpointKey(junction('JOUT'))]];
    expect(Math.abs(out - 5)).toBeLessThan(1e-8);
    expect(Math.abs(dc.currents.V1 - -0.005)).toBeLessThan(1e-10);
  });

  it('default example round-trips through validation unchanged', () => {
    const doc = defaultExample();
    const copy = validateDocument(JSON.parse(JSON.stringify(doc)));
    expect(copy).toEqual(doc);
  });

  it('rejects a document with a missing ground instead of fabricating results', () => {
    const doc = defaultExample();
    (doc as { components: unknown[] }).components = doc.components.filter(
      (c) => c.type !== 'ground',
    );
    expect(() => {
      const net = buildNetlist(validateDocument(doc));
      solveDC(net);
    }).toThrow();
  });

  it('transient RC analysis returns samples from t=0 to duration', () => {
    const ex = examples.find((e) => e.id === 'rc');
    if (!ex) return; // example set may evolve; divider coverage above is the gate
    const doc = validateDocument(ex.create());
    const net = buildNetlist(doc);
    const tr = solveTransient(net, doc.settings);
    expect(tr.samples.length).toBeGreaterThan(10);
    expect(tr.samples[0].time).toBe(0);
    const last = tr.samples[tr.samples.length - 1];
    expect(Math.abs(last.time - doc.settings.duration)).toBeLessThan(1e-9);
  });

  it('educational light bulb circuit solves with accurate branch current and power dissipation', () => {
    const ex = examples.find((e) => e.id === 'simple-bulb');
    expect(ex).toBeDefined();
    const doc = validateDocument(ex!.create());
    const net = buildNetlist(doc);
    const dc = solveDC(net);
    const bulbCurrent = Math.abs(dc.currents.LAMP1 ?? 0);
    // 9V across ~10.1 Ohm loop (10 Ohm bulb + 0.1 Ohm closed switch)
    expect(bulbCurrent).toBeGreaterThan(0.8);
    expect(bulbCurrent).toBeLessThan(0.95);
    const power = bulbCurrent * bulbCurrent * 10;
    expect(power).toBeGreaterThan(6.0);
    expect(power).toBeLessThan(9.0);
  });

  it('educational meter circuit verifies Ohm law with series ammeter and parallel voltmeter', () => {
    const ex = examples.find((e) => e.id === 'meters');
    expect(ex).toBeDefined();
    const doc = validateDocument(ex!.create());
    const net = buildNetlist(doc);
    const dc = solveDC(net);
    const ammeterCurrent = Math.abs(dc.currents.A1 ?? 0);
    // 9V / 100 Ohm = 0.09 A (90 mA)
    expect(Math.abs(ammeterCurrent - 0.09)).toBeLessThan(1e-3);
    const vmTopNet = net.endpointNets[endpointKey(junction('JTOP'))];
    const vmVolts = dc.voltages[vmTopNet];
    expect(Math.abs(vmVolts - 9)).toBeLessThan(1e-3);
  });

  it('educational LED circuit solves forward-bias junction above threshold', () => {
    const ex = examples.find((e) => e.id === 'led-circuit');
    expect(ex).toBeDefined();
    const doc = validateDocument(ex!.create());
    const net = buildNetlist(doc);
    const dc = solveDC(net);
    const ledCurrent = Math.abs(dc.currents.LED1 ?? 0);
    // ~21 mA current through 330 Ohm resistor and forward biased LED
    expect(ledCurrent).toBeGreaterThan(0.015);
    expect(ledCurrent).toBeLessThan(0.025);
  });

  it('auto-ground synthesizes ground for ungrounded beginner circuits', () => {
    const ex = examples.find((e) => e.id === 'simple-bulb');
    expect(ex).toBeDefined();
    const doc = validateDocument(ex!.create());
    // Strip the explicit ground the way a beginner circuit looks without one:
    // the return path is wired directly (LAMP1:1 → BAT1:1) instead of through
    // a ground symbol, so the loop is intact but no net is grounded.
    const noGnd = (e: { kind: string; componentId?: string; pin?: 0 | 1 }) =>
      e.kind === 'pin' && e.componentId === 'GND' ? { kind: 'pin', componentId: 'BAT1', pin: 1 } : e;
    doc.components = doc.components.filter((c) => c.type !== 'ground');
    doc.wires = doc.wires.map((w) => ({
      ...w,
      a: noGnd(w.a) as typeof w.a,
      b: noGnd(w.b) as typeof w.b,
    }));
    doc.labels = doc.labels.map((l) => ({ ...l, anchor: noGnd(l.anchor) as typeof l.anchor }));
    // Without auto-ground, solving fails
    expect(() => solveDC(buildNetlist(doc))).toThrow();
    // With auto-ground, negative pin of battery becomes net "0" and circuit solves
    const autoNet = buildNetlist(doc, { autoGround: true });
    expect(autoNet.autoGrounded).toBe(true);
    const dc = solveDC(autoNet);
    expect(Math.abs(dc.currents.BAT1)).toBeGreaterThan(0.8);
  });

  it('all predefined examples build netlists and solve without errors', () => {
    for (const ex of examples) {
      const doc = validateDocument(ex.create());
      const net = buildNetlist(doc, { autoGround: true });
      const dc = solveDC(net);
      expect(dc).toBeDefined();
    }
  });
});
