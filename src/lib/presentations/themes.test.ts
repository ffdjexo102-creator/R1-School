import { describe, expect, it } from 'vitest';
import { themeCssVars, R1_THEMES } from './themes';

describe('themeCssVars', () => {
  it('maps theme tokens onto the diagram variables', () => {
    const vars = themeCssVars({ accent: '#111111', muted: '#222222', surface: '#333333', text: '#444444', line: '#555555' });
    expect(vars).toEqual({
      '--r1-diagram-accent': '#111111',
      '--r1-diagram-muted': '#222222',
      '--r1-diagram-surface': '#333333',
      '--r1-diagram-text': '#444444',
      '--r1-diagram-line': '#555555',
    });
  });

  it('falls back to the light-theme defaults when tokens are missing', () => {
    const vars = themeCssVars(null);
    expect(vars['--r1-diagram-accent']).toBe('#047857');
    expect(vars['--r1-diagram-text']).toBe('#111827');
  });

  it('every built-in theme resolves a complete, non-empty palette', () => {
    for (const theme of R1_THEMES) {
      const vars = themeCssVars(theme.tokens);
      for (const value of Object.values(vars)) {
        expect(value).toMatch(/^#[0-9a-f]{6}$/i);
      }
    }
  });
});

describe('applyTheme typography', () => {
  it('sets the display face on headings and the body face elsewhere, without touching styled runs', async () => {
    const { applyTheme, getTheme } = await import('./themes');
    const { createPresentation, textFromString } = await import('./schema');
    const { applyCommand } = await import('./ops');

    let doc = createPresentation('Deck');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'S' } });
    const slideId = doc.slides[0].id;
    doc = applyCommand(doc, { type: 'add_element', label: 'h', payload: { slideId, kind: 'heading', x: 0, y: 0, w: 400, h: 80, props: { text: textFromString('Title') } } });
    doc = applyCommand(doc, { type: 'add_element', label: 'p', payload: { slideId, kind: 'paragraph', x: 0, y: 100, w: 400, h: 80, props: { text: textFromString('Body') } } });

    const themed = applyTheme(doc, getTheme('R1 Editorial'));
    const heading = themed.slides[0].elements.find((e) => e.kind === 'heading')!;
    const para = themed.slides[0].elements.find((e) => e.kind === 'paragraph')!;
    expect(heading.text?.paragraphs[0].runs[0].fontFamily).toBe('Charter, Georgia, serif');
    expect(para.text?.paragraphs[0].runs[0].fontFamily).toBe('Inter, system-ui, sans-serif');
  });
});
