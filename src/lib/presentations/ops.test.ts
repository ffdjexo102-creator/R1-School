import { describe, expect, it } from 'vitest';
import { createHistory, pushHistory, redo, undo } from './commands';
import { applyCommand } from './ops';
import { validatePresentation } from './validator';
import { COMPONENT_KINDS, createPresentation } from './schema';

function docWithSlide() {
  let doc = createPresentation('Test');
  doc = applyCommand(doc, { type: 'create_slide', label: 'add', payload: { name: 'S1' } });
  return doc;
}

describe('commands + history', () => {
  it('adds, moves, resizes, rotates an element', () => {
    let doc = docWithSlide();
    const slideId = doc.slides[0].id;
    doc = applyCommand(doc, { type: 'add_element', label: 'add', payload: { slideId, kind: 'heading', x: 100, y: 100 } });
    const id = doc.slides[0].elements[0].id;
    doc = applyCommand(doc, { type: 'move_element', label: 'move', payload: { slideId, moves: { [id]: { x: 200, y: 250 } } } });
    expect(doc.slides[0].elements[0].x).toBe(200);
    doc = applyCommand(doc, { type: 'resize_element', label: 'resize', payload: { slideId, elementId: id, w: 400, h: 120 } });
    expect(doc.slides[0].elements[0].w).toBe(400);
    doc = applyCommand(doc, { type: 'rotate_element', label: 'rotate', payload: { slideId, elementId: id, rotation: 45 } });
    expect(doc.slides[0].elements[0].rotation).toBe(45);
    expect(validatePresentation(doc).valid).toBe(true);
  });

  it('supports undo/redo', () => {
    const doc = docWithSlide();
    const h0 = createHistory(doc);
    const moved = applyCommand(doc, { type: 'rename_slide', label: 'rename', payload: { slideId: doc.slides[0].id, name: 'New' } });
    const h1 = pushHistory(h0, moved, 'rename');
    expect(h1.present.slides[0].name).toBe('New');
    const h2 = undo(h1);
    expect(h2.present.slides[0].name).toBe('S1');
    expect(redo(h2).present.slides[0].name).toBe('New');
  });

  it('groups AI transactions as one undoable step', () => {
    const doc = docWithSlide();
    const h0 = createHistory(doc);
    const slideId = doc.slides[0].id;
    const txn = applyCommand(doc, {
      type: 'apply_transaction', label: 'AI: timeline slide',
      payload: {
        slideId,
        ops: [
          { type: 'add_element', label: 't', payload: { slideId, kind: 'slide-title', x: 96, y: 64 } },
          { type: 'add_element', label: 't', payload: { slideId, kind: 'timeline', x: 96, y: 200 } },
        ],
      },
    });
    expect(txn.slides[0].elements).toHaveLength(2);
    const h1 = pushHistory(h0, txn, 'AI: timeline slide');
    expect(undo(h1).present.slides[0].elements).toHaveLength(0);
  });

  it('groups/ungroups and copies/pastes', () => {
    let doc = docWithSlide();
    const slideId = doc.slides[0].id;
    doc = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId, kind: 'rect' } });
    doc = applyCommand(doc, { type: 'add_element', label: 'b', payload: { slideId, kind: 'rect' } });
    const [a, b] = doc.slides[0].elements.map((e) => e.id);
    doc = applyCommand(doc, { type: 'group', label: 'group', payload: { slideId, elementIds: [a, b] } });
    expect(doc.slides[0].groups).toHaveLength(1);
    expect(validatePresentation(doc).valid).toBe(true);
    doc = applyCommand(doc, { type: 'duplicate_element', label: 'dup', payload: { slideId, elementIds: [a] } });
    expect(doc.slides[0].elements).toHaveLength(3);
    const gid = doc.slides[0].groups[0].id;
    doc = applyCommand(doc, { type: 'ungroup', label: 'ungroup', payload: { slideId, groupId: gid } });
    expect(doc.slides[0].groups).toHaveLength(0);
  });

  it('fills image slots and replaces images', () => {
    let doc = docWithSlide();
    const slideId = doc.slides[0].id;
    doc = applyCommand(doc, { type: 'add_element', label: 'slot', payload: { slideId, kind: 'image-slot', props: { imageSlot: { subject: 'Ottoman map', aspect: '16:9', status: 'missing', fit: 'fill', focalX: 0.5, focalY: 0.5 } } } });
    const id = doc.slides[0].elements[0].id;
    doc = applyCommand(doc, { type: 'fill_image_slot', label: 'fill', payload: { slideId, elementId: id, imageUrl: 'data:image/png;base64,xx' } });
    expect(doc.slides[0].elements[0].imageSlot?.status).toBe('filled');
    expect(validatePresentation(doc).valid).toBe(true);
  });

  it('aligns and re-layers', () => {
    let doc = docWithSlide();
    const slideId = doc.slides[0].id;
    doc = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId, kind: 'rect', x: 0, y: 0 } });
    doc = applyCommand(doc, { type: 'add_element', label: 'b', payload: { slideId, kind: 'rect', x: 500, y: 300 } });
    const [a, b] = doc.slides[0].elements.map((e) => e.id);
    doc = applyCommand(doc, { type: 'align', label: 'align', payload: { slideId, elementIds: [a, b], op: 'left' } });
    expect(doc.slides[0].elements[1].x).toBe(doc.slides[0].elements[0].x);
    doc = applyCommand(doc, { type: 'set_layer', label: 'front', payload: { slideId, elementId: a, op: 'front' } });
    expect(doc.slides[0].elements.find((e) => e.id === a)?.layerIndex).toBe(1);
  });

  it('rejects broken group references in validation', () => {
    const doc = docWithSlide();
    const slideId = doc.slides[0].id;
    const bad = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId, kind: 'rect' } });
    bad.slides[0].elements[0].groupId = 'grp-missing';
    expect(validatePresentation(bad).valid).toBe(false);
  });

  it('scales text runs when a corner resize carries scaleText', () => {
    let doc = docWithSlide();
    const slideId = doc.slides[0].id;
    doc = applyCommand(doc, { type: 'add_element', label: 'add', payload: { slideId, kind: 'paragraph', x: 100, y: 100, w: 200, h: 100 } });
    const id = doc.slides[0].elements[0].id;
    // Doubling the box doubles the 20px default run size in the same command.
    doc = applyCommand(doc, { type: 'resize_element', label: 'resize', payload: { slideId, elementId: id, w: 400, h: 200, scaleText: 2 } });
    expect(doc.slides[0].elements[0].w).toBe(400);
    expect(doc.slides[0].elements[0].text?.paragraphs[0]?.runs[0]?.fontSize).toBe(40);
    // Without scaleText the type is untouched (edge drag / numeric W/H).
    doc = applyCommand(doc, { type: 'resize_element', label: 'resize', payload: { slideId, elementId: id, w: 500, h: 200 } });
    expect(doc.slides[0].elements[0].text?.paragraphs[0]?.runs[0]?.fontSize).toBe(40);
    // Factors clamp to the 1–800 run range instead of rejecting.
    doc = applyCommand(doc, { type: 'resize_element', label: 'resize', payload: { slideId, elementId: id, w: 500, h: 200, scaleText: 100 } });
    expect(doc.slides[0].elements[0].text?.paragraphs[0]?.runs[0]?.fontSize).toBe(800);
    expect(validatePresentation(doc).valid).toBe(true);
  });

  it('inserts every shape kind with usable geometry and visible defaults', () => {
    let doc = docWithSlide();
    const slideId = doc.slides[0].id;
    const kinds = ['rect', 'rounded-rect', 'circle', 'ellipse', 'line', 'arrow', 'polygon', 'divider'] as const;
    for (const kind of kinds) {
      doc = applyCommand(doc, { type: 'add_element', label: `insert ${kind}`, payload: { slideId, kind } });
    }
    const els = doc.slides[0].elements;
    expect(els).toHaveLength(kinds.length);
    for (const el of els) {
      expect(el.w).toBeGreaterThan(0);
      expect(el.h).toBeGreaterThan(0);
      const a = el.appearance ?? {};
      expect(a.opacity).toBe(1);
      if (el.kind === 'line' || el.kind === 'arrow' || el.kind === 'divider') {
        expect(a.stroke).toBe('#3b82f6');
      } else {
        expect(a.fill).toBe('#3b82f6');
      }
    }
    expect(validatePresentation(doc).valid).toBe(true);
  });

  it('inserts every registered component kind as valid state', () => {
    let doc = docWithSlide();
    const slideId = doc.slides[0].id;
    for (const kind of COMPONENT_KINDS) {
      doc = applyCommand(doc, { type: 'add_element', label: `insert ${kind}`, payload: { slideId, kind } });
    }
    expect(doc.slides[0].elements).toHaveLength(COMPONENT_KINDS.length);
    const v = validatePresentation(doc);
    expect(v.issues).toEqual([]);
    expect(v.valid).toBe(true);
  });

  it('adds and removes deck comments with caps', () => {
    let doc = docWithSlide();
    doc = applyCommand(doc, { type: 'add_comment', label: 'c', payload: { comment: { id: 'c-1', author: 'Sam', body: 'Nice' } } });
    expect(doc.comments).toHaveLength(1);
    expect(doc.comments[0]?.author).toBe('Sam');
    // Re-adding the same id replaces instead of duplicating.
    doc = applyCommand(doc, { type: 'add_comment', label: 'c', payload: { comment: { id: 'c-1', author: 'Sam', body: 'Nicer' } } });
    expect(doc.comments).toHaveLength(1);
    expect(doc.comments[0]?.body).toBe('Nicer');
    expect(() => applyCommand(doc, { type: 'add_comment', label: 'c', payload: { comment: { id: 'c-2', author: '', body: 'x' } } })).toThrow();
    doc = applyCommand(doc, { type: 'remove_comment', label: 'c', payload: { commentId: 'c-1' } });
    expect(doc.comments).toHaveLength(0);
    expect(validatePresentation(doc).valid).toBe(true);
  });

  it('configures slide transitions with duration and easing', () => {
    let doc = docWithSlide();
    const slideId = doc.slides[0].id;
    doc = applyCommand(doc, { type: 'set_slide_transition', label: 't', payload: { slideId, transition: 'push', duration: 0.8 } });
    expect(doc.slides[0].transition).toBe('push');
    expect(doc.slides[0].transitionDuration).toBe(0.8);
    // Unknown transition names are ignored, never stored.
    doc = applyCommand(doc, { type: 'set_slide_transition', label: 't', payload: { slideId, transition: 'spin' } });
    expect(doc.slides[0].transition).toBe('push');
    expect(validatePresentation(doc).valid).toBe(true);
  });
});
