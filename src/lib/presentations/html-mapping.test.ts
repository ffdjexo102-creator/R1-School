import { describe, expect, it } from 'vitest';
import { applyCommand } from './ops';
import { requiresAiPreview } from './registry';
import { createPresentation } from './schema';
import { digestFromHtml, digestFromState, escapeHtml, renderElement } from './html-mapping';
import { exportStandaloneHtml } from './export-html';
import { createElement } from './registry';

describe('HTML mapping + exporter', () => {
  it('uses semantic tags per kind', () => {
    expect(renderElement(createElement('heading', { id: 'el-h1' })).includes('<h1')).toBe(true);
    expect(renderElement(createElement('subheading', { id: 'el-h2' })).includes('<h2')).toBe(true);
    expect(renderElement(createElement('list', { id: 'el-ul' })).includes('<ul')).toBe(true);
    expect(renderElement(createElement('numbered-list', { id: 'el-ol' })).includes('<ol')).toBe(true);
    expect(renderElement(createElement('image', { id: 'el-img' })).includes('<figure>')).toBe(true);
    expect(renderElement(createElement('table', { id: 'el-t' })).includes('<table>')).toBe(true);
    expect(renderElement(createElement('bar-chart', { id: 'el-c' })).includes('<svg')).toBe(true);
    expect(renderElement(createElement('arrow', { id: 'el-a' })).includes('<svg')).toBe(true);
    expect(renderElement(createElement('rect', { id: 'el-r' })).includes('r1-shape')).toBe(true);
  });

  it('preserves stable identity metadata', () => {
    const html = renderElement(createElement('paragraph', { id: 'el-stable-1' }));
    expect(html).toContain('data-element-id="el-stable-1"');
    expect(html).toContain('data-element-kind="paragraph"');
  });

  it('escapes hostile text', () => {
    expect(escapeHtml('<script>alert(1)</script>')).not.toContain('<script>');
    const el = createElement('heading', { id: 'el-x' });
    el.text = {
      paragraphs: [{ id: '', runs: [{ text: '<img src=x onerror=alert(1)>', weight: 'normal', italic: false, underline: false }] }],
      alignment: 'start', lineHeight: 1.2, letterSpacing: 0, overflow: 'visible', autoFit: false,
    };
    expect(renderElement(el)).not.toContain('<img src=x');
  });

  it('neutralizes attribute-breakout payloads in chart series colors (stored-XSS guard)', () => {
    // renderChartSvg output is injected via dangerouslySetInnerHTML: a series
    // color like `" onload="…` must not break out of the fill/stroke attribute.
    for (const kind of ['bar-chart', 'pie-chart', 'line-chart'] as const) {
      const el = createElement(kind, { id: `el-color-${kind}` });
      el.chartData = {
        labels: ['A'],
        series: [{ name: 'S', values: [3], color: '" onload="alert(1)' }],
      };
      const html = renderElement(el);
      // No raw-quote breakout: the payload must not appear with real quotes.
      expect(html).not.toContain('" onload="alert(1)');
      expect(html).not.toContain('onload="alert(1)"');
      // The leading quote is entity-encoded, so the payload stays inert text
      // inside the attribute value (no silent data loss).
      expect(html).toContain('&quot; onload=');
    }
  });

  it('round-trips state → HTML → digest losslessly', () => {
    let doc = createPresentation('Round trip');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'S1' } });
    const slideId = doc.slides[0].id;
    doc = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId, kind: 'slide-title' } });
    doc = applyCommand(doc, { type: 'add_element', label: 'b', payload: { slideId, kind: 'image-slot' } });
    doc = applyCommand(doc, { type: 'add_element', label: 'c', payload: { slideId, kind: 'bar-chart' } });
    const html = exportStandaloneHtml(doc);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<section');
    expect(html).toContain('data-slide-id');
    const fromState = digestFromState(doc);
    const fromHtml = digestFromHtml(html);
    expect(fromHtml.map((s) => s.id)).toEqual(fromState.map((s) => s.id));
    expect(fromHtml[0].elements.map((e) => e.id).sort()).toEqual(fromState[0].elements.map((e) => e.id).sort());
    expect(fromHtml[0].elements.map((e) => e.kind).sort()).toEqual(fromState[0].elements.map((e) => e.kind).sort());
  });

  it('applies the confirmed AI preview threshold', () => {
    expect(requiresAiPreview({ elementsAffected: 2, elementsDeleted: 0, slidesDeleted: 0, themeChanged: false, layoutRestructured: false, explicitDestructive: false })).toBe(false);
    expect(requiresAiPreview({ elementsAffected: 4, elementsDeleted: 0, slidesDeleted: 0, themeChanged: false, layoutRestructured: false, explicitDestructive: false })).toBe(true);
    expect(requiresAiPreview({ elementsAffected: 1, elementsDeleted: 1, slidesDeleted: 0, themeChanged: false, layoutRestructured: false, explicitDestructive: false })).toBe(true);
    expect(requiresAiPreview({ elementsAffected: 1, elementsDeleted: 0, slidesDeleted: 1, themeChanged: false, layoutRestructured: false, explicitDestructive: false })).toBe(true);
    expect(requiresAiPreview({ elementsAffected: 1, elementsDeleted: 0, slidesDeleted: 0, themeChanged: true, layoutRestructured: false, explicitDestructive: false })).toBe(true);
    expect(requiresAiPreview({ elementsAffected: 0, elementsDeleted: 0, slidesDeleted: 0, themeChanged: false, layoutRestructured: true, explicitDestructive: false })).toBe(true);
  });
});
