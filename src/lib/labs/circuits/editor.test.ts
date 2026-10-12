/**
 * R1 Circuit Lab — editor behavior tests (vitest).
 * Covers id allocation, junction insertion/splitting, selection removal,
 * pin counts, and engineering-notation parsing boundaries.
 */
import { describe, expect, it } from 'vitest';
import {
  addJunction,
  nextId,
  removeSelection,
  wirePoints,
} from './editor';
import {
  componentPins,
  createComponent,
  emptyDocument,
  parseEngineering,
} from './model';
import { endpointKey, pin } from './types';
import { defaultExample } from './examples';

function twoResistorDoc() {
  const doc = emptyDocument();
  doc.components = [
    createComponent('resistor', 'R1', 0, 0),
    createComponent('resistor', 'R2', 200, 0),
  ];
  doc.wires = [{ id: 'W1', a: pin('R1', 1), b: pin('R2', 0), bends: [] }];
  return doc;
}

describe('r1-circuit-lab editor behavior', () => {
  it('nextId skips already-used ids within each prefix', () => {
    const doc = twoResistorDoc();
    expect(nextId(doc, 'R')).toBe('R3');
    expect(nextId(doc, 'W')).toBe('W2');
    expect(nextId(doc, 'J')).toBe('J1');
  });

  it('addJunction creates a junction and splits the wire beneath it', () => {
    const { doc, anchor } = addJunction(twoResistorDoc(), { x: 100, y: 0 });
    expect(anchor.kind).toBe('junction');
    expect(doc.junctions).toHaveLength(1);
    // Original W1 now ends at the junction; a continuation wire was added.
    expect(doc.wires).toHaveLength(2);
    const keys = doc.wires.map((w) => endpointKey(w.b));
    expect(keys).toContain(endpointKey(anchor));
  });

  it('addJunction at the same point is idempotent (no duplicate junction)', () => {
    const first = addJunction(twoResistorDoc(), { x: 100, y: 0 });
    const second = addJunction(first.doc, { x: 100, y: 0 });
    expect(second.doc.junctions).toHaveLength(1);
    expect(endpointKey(second.anchor)).toBe(endpointKey(first.anchor));
  });

  it('wirePoints includes endpoints and bends in order', () => {
    const doc = twoResistorDoc();
    const pts = wirePoints(doc, doc.wires[0]);
    expect(pts).toEqual([
      { x: 40, y: 0 },
      { x: 160, y: 0 },
    ]);
  });

  it('removeSelection drops the component and every wire touching it', () => {
    const next = removeSelection(defaultExample(), 'R1');
    expect(next.components.find((c) => c.id === 'R1')).toBeUndefined();
    for (const w of next.wires) {
      expect(endpointKey(w.a).startsWith('R1:')).toBe(false);
      expect(endpointKey(w.b).startsWith('R1:')).toBe(false);
    }
  });

  it('ground exposes a single pin, two-terminal parts expose two', () => {
    expect(componentPins(createComponent('ground', 'G1', 0, 0))).toHaveLength(1);
    expect(componentPins(createComponent('resistor', 'R1', 0, 0))).toHaveLength(2);
    expect(componentPins(createComponent('voltage', 'V1', 0, 0))).toHaveLength(2);
  });

  it('parseEngineering accepts SI prefixes and rejects garbage', () => {
    expect(parseEngineering('1k', 'ohm')).toBe(1000);
    expect(parseEngineering('4.7u', 'F')).toBeCloseTo(4.7e-6, 12);
    expect(() => parseEngineering('not-a-number', 'ohm')).toThrow();
    expect(() => parseEngineering('', 'ohm')).toThrow();
  });
});
