import { describe, expect, it } from 'vitest';
import { applyCommand } from '../ops';
import { createPresentation } from '../schema';
import { buildAgentContext, estimateContextSize } from './context';

describe('agent context', () => {
  it('scopes selection detail and truncates long text', () => {
    let doc = createPresentation('Ctx');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });
    const slideId = doc.slides[0].id;
    doc = applyCommand(doc, {
      type: 'add_element', label: 't', payload: {
        slideId, kind: 'paragraph',
        props: { text: { paragraphs: [{ id: '', runs: [{ text: 'x'.repeat(2000) }] }], alignment: 'start', lineHeight: 1.2, letterSpacing: 0, overflow: 'visible', autoFit: false } },
      },
    });
    const elId = doc.slides[0].elements[0].id;
    const ctx = buildAgentContext(doc, { slideId, elementIds: [elId] });
    expect(ctx.selection.elementIds).toEqual([elId]);
    expect(ctx.selection.kinds).toEqual(['paragraph']);
    expect(ctx.selection.capabilities).toContain('typography');
    const digest = ctx.currentSlide!.elements[0].text!;
    expect(digest.length).toBeLessThanOrEqual(300);
    expect(estimateContextSize(ctx)).toBeLessThan(8000);
  });

  it('summarizes all slides as inventory, not full content', () => {
    let doc = createPresentation('Ctx');
    doc = applyCommand(doc, { type: 'create_slide', label: 'a', payload: { name: 'A' } });
    doc = applyCommand(doc, { type: 'create_slide', label: 'b', payload: { name: 'B' } });
    const ctx = buildAgentContext(doc, { slideId: null, elementIds: [] });
    expect(ctx.slideCount).toBe(2);
    expect(ctx.slides).toHaveLength(2);
    expect(ctx.selection.elementIds).toEqual([]);
    // No selection → current slide falls back to first.
    expect(ctx.currentSlide).not.toBeNull();
  });

  it('exposes theme tokens and slide size', () => {
    const doc = createPresentation('Ctx');
    const ctx = buildAgentContext(doc, { slideId: null, elementIds: [] });
    expect(ctx.slideSize).toEqual({ w: 1280, h: 720 });
    expect(ctx.theme.name).toBe('R1 Editorial');
  });
});
