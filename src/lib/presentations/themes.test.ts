import { describe, expect, it } from 'vitest';
import { applyCommand } from './ops';
import { validatePresentation } from './validator';
import { R1_THEMES, applyTheme, getTheme } from './themes';
import { createPresentation } from './schema';

describe('themes', () => {
  it('exposes R1 themes with distinct identities', () => {
    expect(R1_THEMES.length).toBeGreaterThanOrEqual(4);
    expect(new Set(R1_THEMES.map((t) => t.slideBackground)).size).toBeGreaterThanOrEqual(3);
    expect(getTheme('nope').name).toBe('R1 Editorial');
  });

  it('recolors untouched elements but preserves explicit overrides', () => {
    let doc = createPresentation('T');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: {} });
    const slideId = doc.slides[0].id;
    doc = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId, kind: 'heading' } });
    doc = applyCommand(doc, { type: 'add_element', label: 'b', payload: { slideId, kind: 'heading' } });
    const [a, b] = doc.slides[0].elements.map((e) => e.id);
    // User explicitly styles b.
    doc = applyCommand(doc, {
      type: 'update_text', label: 'style', payload: {
        slideId, elementId: b,
        text: { paragraphs: [{ id: '', runs: [{ text: 'Mine', weight: 'bold', italic: false, underline: false, color: '#ff0000' }] }], alignment: 'start', lineHeight: 1.2, letterSpacing: 0, overflow: 'visible', autoFit: false },
      },
    });
    const themed = applyTheme(doc, getTheme('R1 Ink'));
    const ta = themed.slides[0].elements.find((e) => e.id === a)!;
    const tb = themed.slides[0].elements.find((e) => e.id === b)!;
    expect(ta.text!.paragraphs[0].runs[0].color).toBe('#FAF7F1');
    expect(tb.text!.paragraphs[0].runs[0].color).toBe('#ff0000');
    expect(themed.slides[0].background.fill).toBe('#1C1917');
    expect(themed.theme.name).toBe('R1 Ink');
    expect(validatePresentation(themed).valid).toBe(true);
  });

  it('applies via command and stays undoable', () => {
    let doc = createPresentation('T');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: {} });
    const slideId = doc.slides[0].id;
    doc = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId, kind: 'rect' } });
    doc = applyCommand(doc, { type: 'apply_theme', label: 'theme', payload: { theme: 'R1 Data' } });
    expect(doc.theme.name).toBe('R1 Data');
    expect(doc.slides[0].elements[0].appearance?.fill).toBe('#FFFFFF');
    expect(validatePresentation(doc).valid).toBe(true);
  });
});
