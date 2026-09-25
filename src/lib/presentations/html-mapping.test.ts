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

  it('embeds entrance motion deterministically with reduced-motion guards', () => {
    let doc = createPresentation('Motion export');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'S1' } });
    const slideId = doc.slides[0].id;
    doc = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId, kind: 'heading' } });
    const id = doc.slides[0].elements[0].id;
    doc = applyCommand(doc, { type: 'set_animation', label: 'mo', payload: { slideId, elementId: id, animation: { entrance: { type: 'slide-up', duration: 0.5 } } } });
    const html = exportStandaloneHtml(doc);
    expect(html).toContain('animation:r1-mo-slide-up 0.5s');
    expect(html).toContain('@keyframes r1-mo-slide-up');
    expect(html).toContain('prefers-reduced-motion');
    // Deterministic: same state, same bytes.
    expect(exportStandaloneHtml(doc)).toBe(html);
  });

  it('exports no motion CSS for static elements', () => {
    let doc = createPresentation('Static export');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'S1' } });
    doc = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId: doc.slides[0].id, kind: 'rect' } });
    expect(exportStandaloneHtml(doc)).not.toContain('animation:r1-mo-');
  });

  it('embeds speaker notes as escaped, non-visual presenter metadata', () => {
    let doc = createPresentation('Notes deck');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'S1' } });
    const slideId = doc.slides[0].id;
    doc = applyCommand(doc, { type: 'set_slide_notes', label: 'n', payload: { slideId, notes: 'Ask: why <script>alert(1)</script>?' } });
    const html = exportStandaloneHtml(doc);
    expect(html).toContain('<aside class="r1-notes" data-notes-for="1" hidden>');
    expect(html).toContain('Ask: why &lt;script&gt;alert(1)&lt;/script&gt;?');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('.r1-notes[hidden] { display: none; }');
    expect(html).toContain("@media print { .r1-notes { display: none !important; } }");
  });

  it('keeps the exported deck deterministic with notes', () => {
    let doc = createPresentation('Determinism');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'S1' } });
    doc = applyCommand(doc, { type: 'set_slide_notes', label: 'n', payload: { slideId: doc.slides[0].id, notes: 'Same every time.' } });
    expect(exportStandaloneHtml(doc)).toBe(exportStandaloneHtml(doc));
  });

  it('emits build metadata only for manual-build slides (deterministic)', () => {
    let doc = createPresentation('Build export');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'S1' } });
    const slideId = doc.slides[0].id;
    doc = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId, kind: 'heading' } });
    const first = doc.slides[0].elements[0].id;
    doc = applyCommand(doc, { type: 'add_element', label: 'b', payload: { slideId, kind: 'subheading' } });
    const second = doc.slides[0].elements[1].id;
    doc = applyCommand(doc, { type: 'set_animation', label: 'm1', payload: { slideId, elementId: first, animation: { entrance: { type: 'fade' } } } });
    doc = applyCommand(doc, { type: 'set_animation', label: 'm2', payload: { slideId, elementId: second, animation: { entrance: { type: 'zoom' } } } });

    // Auto (default): no build attributes at all — M1–M7 output is unchanged.
    const auto = exportStandaloneHtml(doc);
    expect(auto).not.toContain('data-build-steps=');
    expect(auto).not.toContain('data-build="[');
    expect(auto).toContain('function advance()');

    doc = applyCommand(doc, { type: 'set_slide_build_mode', label: 'b', payload: { slideId, mode: 'manual' } });
    const manual = exportStandaloneHtml(doc);
    expect(manual).toContain(`data-build="[&quot;${first}&quot;,&quot;${second}&quot;]"`);
    expect(manual).toContain('data-build-steps="2"');
    expect(exportStandaloneHtml(doc)).toBe(manual);
    // Print always shows every step.
    expect(manual).toContain('section[data-slide-id] [data-element-id] { display: block !important; }');
  });

  it('refuses an unknown build mode through the command layer', () => {
    let doc = createPresentation('Bad build');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'S1' } });
    const slideId = doc.slides[0].id;
    expect(() => applyCommand(doc, { type: 'set_slide_build_mode', label: 'b', payload: { slideId, mode: 'stepwise' } })).toThrow(/Unknown build mode/);
    doc = applyCommand(doc, { type: 'set_slide_build_mode', label: 'b', payload: { slideId, mode: 'manual' } });
    expect(doc.slides[0].buildMode).toBe('manual');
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
