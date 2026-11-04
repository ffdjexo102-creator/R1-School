import { describe, expect, it } from 'vitest';
import { AgentOpSchema, AgentResponseSchema, assertNoDangerousMarkup, parseAgentResponse } from './ops-schema';

describe('agent operation schema', () => {
  it('accepts valid ops', () => {
    expect(AgentOpSchema.safeParse({ op: 'update_text', elementId: 'el-1', text: { paragraphs: [{ runs: [{ text: 'Hi' }] }] } }).success).toBe(true);
    expect(AgentOpSchema.safeParse({ op: 'add_element', kind: 'heading', ref: 't1' }).success).toBe(true);
    expect(AgentOpSchema.safeParse({ op: 'align', elementIds: ['a', 'b'], alignOp: 'left' }).success).toBe(true);
    expect(AgentOpSchema.safeParse({ op: 'apply_theme', theme: 'R1 Editorial' }).success).toBe(true);
  });

  it('accepts slideRef (batch ref) or neither for slide-level ops', () => {
    for (const op of [
      { op: 'rename_slide', name: 'x' },
      { op: 'set_slide_background', fill: '#fff', slideRef: 's2' },
      { op: 'delete_slide', slideRef: 's2' },
      { op: 'toggle_slide_hidden', hidden: true },
      { op: 'set_slide_notes', notes: 'n', slideRef: 's2' },
      { op: 'reorder_slide', toIndex: 0, slideRef: 's2' },
      { op: 'duplicate_slide', slideRef: 's2' },
      { op: 'set_slide_transition', transition: 'fade', slideRef: 's2' },
    ]) {
      expect(AgentOpSchema.safeParse(op).success, JSON.stringify(op)).toBe(true);
    }
    // The reported failure: a slide op with no id and no ref must not hard-fail.
    expect(AgentOpSchema.safeParse({ op: 'rename_slide', slideRef: 's2', name: 'x' }).success).toBe(true);
  });

  it('rejects unknown operations (strict union)', () => {
    expect(AgentOpSchema.safeParse({ op: 'teleport_element', elementId: 'x' }).success).toBe(false);
    expect(AgentOpSchema.safeParse({ op: 'exec_js', code: 'alert(1)' }).success).toBe(false);
  });

  it('rejects unknown component kinds', () => {
    expect(AgentOpSchema.safeParse({ op: 'add_element', kind: 'marquee-3d' }).success).toBe(false);
  });

  it('rejects unknown properties (strict objects)', () => {
    expect(AgentOpSchema.safeParse({ op: 'update_text', elementId: 'a', text: { paragraphs: [{ runs: [{ text: 'x' }] }] }, css: 'color:red' }).success).toBe(false);
    expect(AgentOpSchema.safeParse({ op: 'move_element', moves: { a: { x: 1, y: 2, z: 3 } } }).success).toBe(false);
  });

  it('rejects invalid geometry', () => {
    expect(AgentOpSchema.safeParse({ op: 'resize_element', elementId: 'a', w: -5, h: 10 }).success).toBe(false);
    expect(AgentOpSchema.safeParse({ op: 'rotate_element', elementId: 'a', rotation: 500 }).success).toBe(false);
    expect(AgentOpSchema.safeParse({ op: 'add_element', kind: 'rect', w: 99999, h: 10 }).success).toBe(false);
  });

  it('rejects model-provided URLs anywhere', () => {
    expect(() => assertNoDangerousMarkup({ imageUrl: 'https://x/y.png' }, '$')).toThrow(/forbidden/i);
    expect(() => assertNoDangerousMarkup({ props: { src: 'data:x' } }, '$')).toThrow(/forbidden/i);
    expect(() => assertNoDangerousMarkup({ subject: 'Eiffel Tower photo' }, '$')).not.toThrow();
  });

  it('rejects scripts, iframes, event handlers', () => {
    expect(() => assertNoDangerousMarkup({ text: '<script>alert(1)</script>' }, '$')).toThrow(/dangerous/i);
    expect(() => assertNoDangerousMarkup({ t: '<iframe src="x">' }, '$')).toThrow(/dangerous/i);
    expect(() => assertNoDangerousMarkup({ t: '<div onclick="x()">' }, '$')).toThrow(/dangerous/i);
    expect(() => assertNoDangerousMarkup({ t: 'a < b and c > d' }, '$')).not.toThrow();
  });

  it('bounds the envelope', () => {
    expect(() => parseAgentResponse({ plan: [], operations: [], summary: [] })).toThrow();
    const ops = Array.from({ length: 121 }, (_, i) => ({ op: 'rename_slide', slideId: 's', name: `n${i}` }));
    expect(() => parseAgentResponse({ plan: [], operations: ops, summary: [] })).toThrow(/at most 120|max|too many/i);
    const ok = parseAgentResponse({ plan: ['p'], operations: [{ op: 'update_title', title: 'T' }], summary: ['Rename'], destructive: false });
    expect(ok.operations).toHaveLength(1);
  });
});
