// ─── M10 canonical operation enums ───────────────────────────────────────────
// Regression cover for the reported production failure:
//   "operations.6.direction — Invalid enum value. Expected 'row' | 'column',
//    received 'vertical'"
// which failed an entire batch over one axis word. Aliases are now folded at the
// boundary, so the same reply is accepted while the canonical internal value
// stays row|column.
import { describe, expect, it } from 'vitest';
import { AgentOpSchema, parseAgentResponse } from './ops-schema';
import { normalizeEnum, STACK_DIRECTIONS, DISTRIBUTE_ORIENTATIONS, ALIGN_OPS } from './enums';
import { runPipeline } from './pipeline';
import { createElement } from '../registry';
import { createPresentation, createSlide, newId } from '../schema';
import type { AgentOp } from './ops-schema';

const stack = (direction: unknown) => ({
  op: 'stack',
  elementIds: ['a', 'b'],
  direction,
});

describe('normalizeEnum', () => {
  it('keeps canonical values and folds aliases', () => {
    expect(normalizeEnum('row', STACK_DIRECTIONS, { vertical: 'column' })).toBe('row');
    expect(normalizeEnum('vertical', STACK_DIRECTIONS, { vertical: 'column' })).toBe('column');
    expect(normalizeEnum('  VERTICAL ', STACK_DIRECTIONS, { vertical: 'column' })).toBe('column');
    expect(normalizeEnum('horizontal', DISTRIBUTE_ORIENTATIONS, { row: 'horizontal' })).toBe('horizontal');
    expect(normalizeEnum('middle', ALIGN_OPS, { middle: 'center-h' })).toBe('center-h');
    expect(normalizeEnum('sideways', STACK_DIRECTIONS, {})).toBeNull();
    expect(normalizeEnum(7, STACK_DIRECTIONS, {})).toBeNull();
  });
});

describe('axis enums accept the other axis\'s words', () => {
  it('folds horizontal/vertical for stack', () => {
    for (const direction of ['row', 'column', 'horizontal', 'vertical', 'h', 'v']) {
      const parsed = AgentOpSchema.safeParse(stack(direction));
      expect(parsed.success, `${direction} should be accepted`).toBe(true);
      if (parsed.success) expect(STACK_DIRECTIONS).toContain((parsed.data as { direction: string }).direction);
    }
  });

  it('folds row/column for distribute', () => {
    for (const orientation of ['horizontal', 'vertical', 'row', 'column']) {
      const parsed = AgentOpSchema.safeParse({ op: 'distribute', elementIds: ['a', 'b', 'c'], orientation });
      expect(parsed.success, `${orientation} should be accepted`).toBe(true);
      if (parsed.success) expect(DISTRIBUTE_ORIENTATIONS).toContain((parsed.data as { orientation: string }).orientation);
    }
  });

  it('folds middle/centre for align', () => {
    for (const alignOp of ['center-h', 'center-v', 'middle', 'centre', 'center', 'middle-v']) {
      const parsed = AgentOpSchema.safeParse({ op: 'align', elementIds: ['a', 'b'], alignOp });
      expect(parsed.success, `${alignOp} should be accepted`).toBe(true);
      if (parsed.success) expect(ALIGN_OPS).toContain((parsed.data as { alignOp: string }).alignOp);
    }
  });

  it('still rejects a genuinely unknown value, naming the canonical set', () => {
    const parsed = AgentOpSchema.safeParse(stack('sideways'));
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const message = parsed.error.issues.map((i) => i.message).join(' ');
      expect(message).toContain('row');
      expect(message).toContain('column');
    }
  });
});

describe('the reported batch now survives', () => {
  it('accepts a mixed batch that previously failed on direction', () => {
    const ops: unknown[] = [
      { op: 'create_slide', name: 'One' },
      { op: 'add_element', kind: 'rect', ref: 'a' },
      { op: 'add_element', kind: 'rect', ref: 'b' },
      { op: 'stack', elementIds: ['a', 'b'], direction: 'vertical' },
    ];
    const response = parseAgentResponse({ plan: [], operations: ops, summary: [], destructive: false });
    const stackOp = response.operations.find((o) => o.op === 'stack');
    expect(stackOp).toBeDefined();
    if (stackOp?.op === 'stack') expect(stackOp.direction).toBe('column');

    // …and it actually applies.
    const doc = { ...createPresentation('Deck'), slides: [createSlide('S')] };
    const result = runPipeline(doc, response.operations as AgentOp[], doc.slides[0].id, false);
    expect(result.ok).toBe(true);
  });

  it('folds aliases in slide transitions, layer ops and animation types', () => {
    const response = parseAgentResponse({
      plan: [],
      operations: [
        { op: 'create_slide', name: 'S' },
        { op: 'add_element', kind: 'rect', ref: 'r' },
        { op: 'set_layer', elementId: 'r', layerOp: 'bring-to-front' },
        { op: 'set_slide_transition', slideId: 'x', transition: 'dissolve' },
        { op: 'set_animation', elementId: 'r', animation: { entrance: { type: 'slide-in-up' } } },
      ],
      summary: [],
      destructive: false,
    });
    const layer = response.operations.find((o) => o.op === 'set_layer');
    const transition = response.operations.find((o) => o.op === 'set_slide_transition');
    const anim = response.operations.find((o) => o.op === 'set_animation');
    if (layer?.op === 'set_layer') expect(layer.layerOp).toBe('front');
    if (transition?.op === 'set_slide_transition') expect(transition.transition).toBe('fade');
    if (anim?.op === 'set_animation') expect(anim.animation?.entrance?.type).toBe('slide-up');
  });

  it('rejects an unimplemented animation type instead of silently doing nothing', () => {
    const parsed = AgentOpSchema.safeParse({
      op: 'set_animation',
      elementId: 'r',
      animation: { entrance: { type: 'explode' } },
    });
    expect(parsed.success).toBe(false);
  });
});

describe('batch-created element ids are deterministic', () => {
  const doc = () => {
    const slide = createSlide('S');
    slide.elements = [createElement('rect', { id: newId('el') })];
    return { ...createPresentation('Deck'), slides: [slide] };
  };

  it('produces the same id for the same op, so a batch can be replayed', () => {
    // Build once to learn the id the batch creates…
    const base = doc();
    const probe = runPipeline(base, [{ op: 'add_element', kind: 'rect', ref: 'hero' }], base.slides[0].id, false);
    expect(probe.ok).toBe(true);
    if (!probe.ok) return;
    const created = probe.document.slides[0].elements[1].id;

    // …then replay create + a follow-up edit that references it. This is the
    // shape a quality-loop refinement takes, and the shape preview → apply takes.
    const batch: AgentOp[] = [
      { op: 'add_element', kind: 'rect', ref: 'hero' },
      { op: 'resize_element', elementId: created, w: 320, h: 240 },
    ];
    const a = doc();
    const b = doc();
    const first = runPipeline(a, batch, a.slides[0].id, false);
    const second = runPipeline(b, batch, b.slides[0].id, false);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (first.ok && second.ok) {
      // The element created from ref 'hero' must land on the same id in both
      // runs, and the follow-up edit must have applied in each.
      const made = (r: typeof first) => (r.ok ? r.document.slides[0].elements[1] : null);
      const one = made(first);
      const two = made(second);
      expect(one?.id).toBe(created);
      expect(two?.id).toBe(created);
      expect(one?.w).toBe(320);
      expect(two?.h).toBe(240);
    }
  });

  it('still gives anonymous creates unique ids', () => {
    const d = doc();
    const result = runPipeline(d, [{ op: 'add_element', kind: 'rect' }, { op: 'add_element', kind: 'rect' }], d.slides[0].id, false);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const [a, b] = result.document.slides[0].elements.slice(1);
      expect(a.id).not.toBe(b.id);
    }
  });
});
