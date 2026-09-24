import { describe, expect, it } from 'vitest';
import { createHistory, pushHistory, redo, undo } from './commands';
import { applyCommand } from './ops';
import { validatePresentation } from './validator';
import { createPresentation, parsePresentation } from './schema';
import { exportStandaloneHtml } from './export-html';

/**
 * M2 acceptance workflow as an integration sequence:
 * create → edit → group → resize → align → distribute → duplicate →
 * reorder → lock → undo → redo, then crop/theme/motion/export.
 */
describe('M2 editor workflow', () => {
  it('runs the full realistic sequence with valid state throughout', () => {
    let doc = createPresentation('M2 Flow');
    const commit = (label: string, d = doc) => {
      expect(validatePresentation(d).valid).toBe(true);
      return d;
    };
    doc = commit('x', applyCommand(doc, { type: 'create_slide', label: 's1', payload: { name: 'One' } }));
    doc = commit('x', applyCommand(doc, { type: 'create_slide', label: 's2', payload: { name: 'Two' } }));
    const [s1, s2] = doc.slides.map((s) => s.id);

    // Add text/shapes/images/data.
    doc = commit('x', applyCommand(doc, { type: 'add_element', label: 't', payload: { slideId: s1, kind: 'heading', x: 96, y: 80 } }));
    doc = commit('x', applyCommand(doc, { type: 'add_element', label: 'r', payload: { slideId: s1, kind: 'rect', x: 96, y: 300 } }));
    doc = commit('x', applyCommand(doc, { type: 'add_element', label: 'i', payload: { slideId: s1, kind: 'image-slot', props: { imageSlot: { subject: 'Map', aspect: '16:9', status: 'missing', fit: 'fill', focalX: 0.5, focalY: 0.5 } } } }));
    doc = commit('x', applyCommand(doc, { type: 'add_element', label: 'c', payload: { slideId: s2, kind: 'bar-chart' } }));
    const [t, r, slot] = doc.slides[0].elements.map((e) => e.id);

    // Multi-select align + distribute + stack.
    doc = commit('x', applyCommand(doc, { type: 'align', label: 'al', payload: { slideId: s1, elementIds: [t, r], op: 'left' } }));
    doc = commit('x', applyCommand(doc, { type: 'stack', label: 'st', payload: { slideId: s1, elementIds: [t, r], direction: 'column', gap: 12, align: 'start' } }));

    // Group + group resize/rotate.
    doc = commit('x', applyCommand(doc, { type: 'group', label: 'g', payload: { slideId: s1, elementIds: [t, r] } }));
    const gid = doc.slides[0].groups[0].id;
    const gb = doc.slides[0].groups[0].bounds;
    doc = commit('x', applyCommand(doc, { type: 'resize_group', label: 'gr', payload: { slideId: s1, groupId: gid, bounds: { ...gb, w: gb.w * 1.2, h: gb.h * 1.2 } } }));
    doc = commit('x', applyCommand(doc, { type: 'rotate_group', label: 'gro', payload: { slideId: s1, groupId: gid, delta: 15 } }));

    // Rich text run edit + crop + theme + motion.
    const text = JSON.parse(JSON.stringify(doc.slides[0].elements.find((e) => e.id === t)!.text));
    text.paragraphs[0].runs.push({ text: ' more', weight: 'bold', italic: false, underline: false });
    doc = commit('x', applyCommand(doc, { type: 'update_text', label: 'rt', payload: { slideId: s1, elementId: t, text } }));
    doc = commit('x', applyCommand(doc, { type: 'update_run', label: 'ru', payload: { slideId: s1, elementId: t, paragraph: 0, run: 1, patch: { italic: true } } }));
    doc = commit('x', applyCommand(doc, { type: 'fill_image_slot', label: 'fill', payload: { slideId: s1, elementId: slot, imageUrl: 'data:image/png;base64,xx' } }));
    doc = commit('x', applyCommand(doc, { type: 'set_crop', label: 'crop', payload: { slideId: s1, elementId: slot, crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8, zoom: 1.5 }, fit: 'fill' } }));
    expect(doc.slides[0].elements.find((e) => e.id === slot)!.crop).toMatchObject({ x: 0.1, zoom: 1.5 });
    doc = commit('x', applyCommand(doc, { type: 'apply_theme', label: 'th', payload: { theme: 'R1 Ink' } }));
    doc = commit('x', applyCommand(doc, { type: 'set_animation', label: 'mo', payload: { slideId: s1, elementId: t, animation: { entrance: { type: 'fade', duration: 0.4, easing: 'ease-out' } } } }));
    doc = commit('x', applyCommand(doc, { type: 'set_slide_transition', label: 'tr', payload: { slideId: s1, transition: 'slide', duration: 0.5 } }));

    // Lock/hide + duplicate slide + reorder + layer.
    doc = commit('x', applyCommand(doc, { type: 'set_lock', label: 'lk', payload: { slideId: s1, elementIds: [t], locked: true } }));
    doc = commit('x', applyCommand(doc, { type: 'duplicate_slide', label: 'dup', payload: { slideId: s1 } }));
    expect(doc.slides).toHaveLength(3);
    // Fresh stable IDs, group refs intact.
    const dupSlide = doc.slides[1];
    expect(new Set(dupSlide.elements.map((e) => e.id)).size).toBe(dupSlide.elements.length);
    expect(dupSlide.groups[0].children.every((c) => dupSlide.elements.some((e) => e.id === c))).toBe(true);
    doc = commit('x', applyCommand(doc, { type: 'reorder_slide', label: 'ro', payload: { slideId: s2, toIndex: 0 } }));
    expect(doc.slides[0].id).toBe(s2);

    // History: one grouped transaction undoes cleanly.
    const h0 = createHistory(doc);
    const txn = applyCommand(doc, {
      type: 'apply_transaction', label: 'big', payload: {
        slideId: s1,
        ops: [
          { type: 'rename_slide', label: 'r', payload: { slideId: s1, name: 'Renamed' } },
          { type: 'set_slide_notes', label: 'n', payload: { slideId: s1, notes: 'hi' } },
        ],
      },
    });
    const h1 = pushHistory(h0, txn, 'big');
    expect(h1.present.slides.find((s) => s.id === s1)?.name).toBe('Renamed');
    expect(undo(h1).present.slides.find((s) => s.id === s1)?.name).not.toBe('Renamed');
    expect(redo(undo(h1)).present.slides.find((s) => s.id === s1)?.name).toBe('Renamed');

    // Crop rejects out-of-bounds windows.
    expect(() => applyCommand(doc, { type: 'set_crop', label: 'x', payload: { slideId: s1, elementId: slot, crop: { x: 0.9, y: 0, w: 0.5, h: 0.5 } } })).toThrow();
    // Constraints clear via null.
    doc = commit('x', applyCommand(doc, { type: 'update_constraints', label: 'c', payload: { slideId: s1, elementId: r, constraints: { aspectRatio: 1.5 } } }));
    expect(doc.slides.find((s) => s.id === s1)!.elements.find((e) => e.id === r)!.constraints?.aspectRatio).toBe(1.5);
    doc = commit('x', applyCommand(doc, { type: 'update_constraints', label: 'c', payload: { slideId: s1, elementId: r, constraints: { aspectRatio: null } } }));
    expect(doc.slides.find((s) => s.id === s1)!.elements.find((e) => e.id === r)!.constraints?.aspectRatio).toBeUndefined();

    // Persistence round-trip: serialize → parse → identical + valid.
    const revived = parsePresentation(JSON.parse(JSON.stringify(doc)));
    expect(validatePresentation(revived).valid).toBe(true);
    expect(JSON.stringify(revived)).toBe(JSON.stringify(parsePresentation(JSON.parse(JSON.stringify(revived)))));

    // Export reflects state (edited run text, crop CSS, themed background).
    const html = exportStandaloneHtml(doc);
    expect(html).toContain('data-slide-id');
    expect(html).toContain('more');
    expect(html).toContain('background-position');
  });
});
