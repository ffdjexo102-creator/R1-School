import { describe, expect, it } from 'vitest';
import { buildPresenterModel, estimateNotesMinutes, formatElapsed, visibleSlides } from './presenter';
import { applyCommand } from './ops';
import { createPresentation } from './schema';

function deck() {
  let doc = createPresentation('Lecture 4');
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });
  const a = doc.slides[0].id;
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'Two' } });
  const b = doc.slides[1].id;
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'Hidden' } });
  const c = doc.slides[2].id;
  doc = applyCommand(doc, { type: 'set_slide_notes', label: 'n', payload: { slideId: a, notes: 'Welcome the cohort.  ' } });
  doc = applyCommand(doc, { type: 'set_slide_notes', label: 'n', payload: { slideId: b, notes: 'Explain the derivation.' } });
  doc = applyCommand(doc, { type: 'toggle_slide_hidden', label: 'h', payload: { slideId: c, hidden: true } });
  return { doc, a, b, c };
}

describe('presenter model', () => {
  it('never delivers hidden slides', () => {
    const { doc, c } = deck();
    expect(visibleSlides(doc).map((s) => s.id)).not.toContain(c);
    expect(visibleSlides(doc)).toHaveLength(2);
  });

  it('exposes current slide, next slide and notes for a mid-deck position', () => {
    const { doc, b } = deck();
    const m = buildPresenterModel(doc, 1);
    expect(m.slide?.id).toBe(b);
    expect(m.next).toBeNull();
    expect(m.notes).toBe('Explain the derivation.');
    expect(m.position).toBe(2);
    expect(m.total).toBe(2);
    expect(m.hiddenCount).toBe(1);
    expect(m.hasNotes).toBe(true);
  });

  it('previews the next slide and trims note whitespace', () => {
    const { doc } = deck();
    const m = buildPresenterModel(doc, 0);
    expect(m.notes).toBe('Welcome the cohort.');
    expect(m.next?.name).toBe('Two');
    expect(m.position).toBe(1);
  });

  it('clamps out-of-range indices instead of throwing', () => {
    const { doc } = deck();
    expect(buildPresenterModel(doc, 99).position).toBe(2);
    expect(buildPresenterModel(doc, -5).position).toBe(1);
  });

  it('handles an empty or fully hidden deck', () => {
    let doc = createPresentation('Empty');
    const empty = buildPresenterModel(doc, 0);
    expect(empty.slide).toBeNull();
    expect(empty.position).toBe(0);
    expect(empty.hasNotes).toBe(false);

    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'Only' } });
    doc = applyCommand(doc, { type: 'toggle_slide_hidden', label: 'h', payload: { slideId: doc.slides[0].id, hidden: true } });
    const hidden = buildPresenterModel(doc, 0);
    expect(hidden.slide).toBeNull();
    expect(hidden.total).toBe(0);
    expect(hidden.hiddenCount).toBe(1);
  });

  it('exposes build state for the presenter', () => {
    let doc = createPresentation('Build deck');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });
    const slideId = doc.slides[0].id;
    doc = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId, kind: 'heading' } });
    const elId = doc.slides[0].elements[0].id;
    doc = applyCommand(doc, { type: 'set_animation', label: 'm', payload: { slideId, elementId: elId, animation: { entrance: { type: 'fade' } } } });

    const auto = buildPresenterModel(doc, 0);
    expect(auto.build.mode).toBe('auto');
    expect(auto.build.total).toBe(0);
    expect(auto.buildLabel).toBe('');

    doc = applyCommand(doc, { type: 'set_slide_build_mode', label: 'b', payload: { slideId, mode: 'manual' } });
    const manual = buildPresenterModel(doc, 0, 5);
    expect(manual.build.mode).toBe('manual');
    expect(manual.build.total).toBe(1);
    expect(manual.buildStep).toBe(1);
    expect(manual.buildLabel).toBe('Step 1 of 1');
    // Out-of-range steps clamp instead of throwing.
    expect(buildPresenterModel(doc, 0, -4).buildStep).toBe(0);
    expect(buildPresenterModel(doc, 0, -4).buildLabel).toBe('Step 0 of 1');
  });

  it('formats elapsed time and never goes negative', () => {
    expect(formatElapsed(0)).toBe('0:00');
    expect(formatElapsed(9_000)).toBe('0:09');
    expect(formatElapsed(61_000)).toBe('1:01');
    expect(formatElapsed(3_600_000)).toBe('1:00:00');
    expect(formatElapsed(3_725_000)).toBe('1:02:05');
    expect(formatElapsed(-5_000)).toBe('0:00');
  });

  it('estimates speaking time from notes', () => {
    expect(estimateNotesMinutes('')).toBe(0);
    expect(estimateNotesMinutes('one two three')).toBe(1);
    expect(estimateNotesMinutes(Array.from({ length: 260 }, () => 'word').join(' '))).toBe(2);
  });
});
