import { describe, expect, it } from 'vitest';
import { applyCommand } from './ops';
import { requiresAiPreview } from './registry';
import { createPresentation } from './schema';
import { digestFromHtml, digestFromState, escapeHtml, renderChartSvg, renderElement } from './html-mapping';
import { exportStandaloneHtml } from './export-html';
import { createElement } from './registry';

describe('HTML mapping + exporter', () => {
  it('uses semantic tags per kind', () => {
    expect(renderElement(createElement('heading', { id: 'el-h1' })).includes('<h1')).toBe(true);
    expect(renderElement(createElement('subheading', { id: 'el-h2' })).includes('<h2')).toBe(true);
    expect(renderElement(createElement('list', { id: 'el-ul' })).includes('<ul')).toBe(true);
    expect(renderElement(createElement('numbered-list', { id: 'el-ol' })).includes('<ol')).toBe(true);
    expect(renderElement(createElement('image', { id: 'el-img' })).includes('<figure>')).toBe(true);
    expect(renderElement(createElement('table', { id: 'el-t' })).includes('<table')).toBe(true);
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

  it('sizes chart SVGs to their box so an off-aspect container cannot clip the plot', () => {
    // With only a viewBox, an SVG uses its intrinsic 560:320 ratio. In a wide,
    // short chart box it overflows vertically and the axis labels are cut off.
    // Explicit 100% × 100% + `meet` fits and centres instead.
    for (const kind of ['bar-chart', 'line-chart', 'area-chart', 'pie-chart', 'donut-chart'] as const) {
      const el = createElement(kind, { id: `el-fit-${kind}` });
      el.chartData = { labels: ['A', 'B'], series: [{ name: 'S', values: [1, 2] }] };
      const svg = renderChartSvg(el);
      expect(svg).toContain('width="100%"');
      expect(svg).toContain('height="100%"');
      expect(svg).toContain('preserveAspectRatio="xMidYMid meet"');
    }

    const empty = createElement('bar-chart', { id: 'el-fit-empty' });
    expect(renderChartSvg(empty)).toContain('preserveAspectRatio="xMidYMid meet"');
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

  it('scales the fixed 1280x720 stage with the container (native + source layers)', () => {
    let doc = createPresentation('Stage scaling');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'S1' } });
    doc = applyCommand(doc, { type: 'add_element', label: 'h', payload: { slideId: doc.slides[0].id, kind: 'heading' } });
    const html = exportStandaloneHtml(doc);
    // The section is the container, the stage is the fixed canvas that scales
    // to it, and the authored source layer sits inside that same stage — so a
    // slide looks identical at 480px and 1600px wide.
    expect(html).toContain('container-type: inline-size');
    expect(html).toContain('transform: scale(calc(100cqw / 1280px))');
    expect(html).toContain('.r1-stage');
    expect(html).toContain('section[data-slide-id] [data-r1-slide-source]');
  });

  it('keeps the exported deck deterministic with notes', () => {
    let doc = createPresentation('Determinism');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'S1' } });
    doc = applyCommand(doc, { type: 'set_slide_notes', label: 'n', payload: { slideId: doc.slides[0].id, notes: 'Same every time.' } });
    expect(exportStandaloneHtml(doc)).toBe(exportStandaloneHtml(doc));
  });

  it('excludes hidden slides from the exported deck by default (M9 parity)', () => {
    let doc = createPresentation('Hidden parity');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'Shown' } });
    const shown = doc.slides[0].id;
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'Hidden' } });
    const hidden = doc.slides[1].id;
    doc = applyCommand(doc, { type: 'set_slide_notes', label: 'n', payload: { slideId: hidden, notes: 'Private scaffolding note' } });
    doc = applyCommand(doc, { type: 'toggle_slide_hidden', label: 'h', payload: { slideId: hidden, hidden: true } });

    const deck = exportStandaloneHtml(doc);
    expect(deck).toContain(`data-slide-id="${shown}"`);
    expect(deck).not.toContain(`data-slide-id="${hidden}"`);
    expect(deck).not.toContain('Private scaffolding note');
    expect(deck.match(/<section/g) ?? []).toHaveLength(1);
    // Deterministic, and the opt-in path still works.
    expect(exportStandaloneHtml(doc)).toBe(deck);
    const withHidden = exportStandaloneHtml(doc, { includeHidden: true });
    expect(withHidden).toContain(`data-slide-id="${hidden}"`);
    expect(withHidden).toContain('Private scaffolding note');
  });

  it('produces a print-ready page per slide (M9)', () => {
    let doc = createPresentation('Print pass');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });
    const html = exportStandaloneHtml(doc);
    expect(html).toContain('@page { size: 1280px 720px; margin: 0; }');
    expect(html).toContain('width: 1280px; height: 720px;');
    expect(html).toContain('break-after: page; page-break-after: always;');
    expect(html).toContain('print-color-adjust: exact');
    // Motion resolves to its final visual state on paper; notes never print.
    expect(html).toContain('section[data-slide-id] [data-element-id] { display: block !important; animation: none !important; }');
    expect(html).toContain('.r1-notes { display: none !important; }');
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
    // Print always shows every step (M9 print pass).
    expect(manual).toContain('section[data-slide-id] [data-element-id] { display: block !important; animation: none !important; }');
  });

  it('refuses an unknown build mode through the command layer', () => {
    let doc = createPresentation('Bad build');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'S1' } });
    const slideId = doc.slides[0].id;
    expect(() => applyCommand(doc, { type: 'set_slide_build_mode', label: 'b', payload: { slideId, mode: 'stepwise' } })).toThrow(/Unknown build mode/);
    doc = applyCommand(doc, { type: 'set_slide_build_mode', label: 'b', payload: { slideId, mode: 'manual' } });
    expect(doc.slides[0].buildMode).toBe('manual');
  });

  it('exports table colours and per-cell overrides with escaping', () => {
    const el = createElement('table', {
      id: 'el-t2',
      tableData: {
        headers: ['A<B'], rows: [['1']],
        style: { background: '#fff', headerBackground: '#eee', borderColor: '#000', borderWidth: 2, fontSize: 16 },
        cells: { '1:0': { color: '#f00' } },
      },
    });
    const html = renderElement(el);
    expect(html).toContain('background:#eee');
    expect(html).toContain('2px solid #000');
    expect(html).toContain('font-size:16px');
    expect(html).toContain('color:#f00');
    expect(html).toContain('A&lt;B');
    expect(html).not.toContain('<B');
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
