// ─── M11 design artifact through the authority layer ─────────────────────────
// A generated design must be indistinguishable from any other content the
// studio stores: it arrives as a command, is sanitized on the way in, is
// validated as a whole document, and is reversible through history like
// everything else.
import { describe, expect, it } from 'vitest';
import { applyCommand } from './ops';
import { validatePresentation } from './validator';
import { pushHistory, undo } from './commands';
import { createRefScope, translateOp } from './agent/translate';
import { runPipeline } from './agent/pipeline';
import { createElement } from './registry';
import { createPresentation, createSlide } from './schema';
import { customCodeScope } from './custom-code';
import type { AgentOp } from './agent/ops-schema';
import { detectDesignIntent } from './agent/design';

const design = {
  html: '<section class="slide"><header class="kicker">LAUNCH</header><h1 class="hero">Quantum</h1><p class="sub">A designed slide</p></section>',
  css: '.slide{min-height:100%;display:flex;flex-direction:column;padding:96px;background:linear-gradient(135deg,#0b1020,#1e293b)}.hero{font-size:88px;margin:0}',
  js: '',
};

function deck() {
  const slide = createSlide('S1');
  slide.elements = [createElement('heading', { id: 'el-title', x: 96, y: 96, w: 600, h: 120 })];
  return { ...createPresentation('Deck'), slides: [slide] };
}

const opFor = (d = design) => ({ op: 'set_slide_design', design: d }) as unknown as AgentOp;

describe('set_slide_design command', () => {
  it('stores a full-bleed design element that fills the slide', () => {
    const doc = deck();
    const slideId = doc.slides[0].id;
    const cmd = translateOp(doc, opFor(), createRefScope(), slideId);
    const next = applyCommand(doc, cmd);
    const designEl = next.slides[0].elements.find((e) => e.metadata?.r1Design === true);
    expect(designEl).toBeTruthy();
    expect(designEl?.kind).toBe('html');
    expect(designEl?.x).toBe(0);
    expect(designEl?.y).toBe(0);
    expect(designEl?.w).toBe(1280);
    expect(designEl?.h).toBe(720);
    expect(validatePresentation(next).valid).toBe(true);
  });

  it('keeps existing structured content and renders the design beneath it', () => {
    const doc = deck();
    const next = applyCommand(doc, translateOp(doc, opFor(), createRefScope(), doc.slides[0].id));
    const ids = next.slides[0].elements.map((e) => e.id);
    expect(ids).toContain('el-title');
    const designEl = next.slides[0].elements.find((e) => e.metadata?.r1Design === true);
    expect(next.slides[0].elements.indexOf(designEl!)).toBe(0);
    expect(designEl!.layerIndex).toBeLessThan(
      next.slides[0].elements.find((e) => e.id === 'el-title')!.layerIndex,
    );
  });

  it('a redesign REPLACES the previous design instead of stacking a second one', () => {
    const doc = deck();
    const slideId = doc.slides[0].id;
    const first = applyCommand(doc, translateOp(doc, opFor(), createRefScope(), slideId));
    const second = applyCommand(first, translateOp(first, opFor({ ...design, html: '<section class="slide"><h1 class="hero">Redesigned</h1></section>' }), createRefScope(), slideId));
    const designs = second.slides[0].elements.filter((e) => e.metadata?.r1Design === true);
    expect(designs).toHaveLength(1);
    expect(designs[0].code?.html).toContain('Redesigned');
    expect(second.slides[0].elements[0].code?.html).not.toContain('Quantum');
    expect(validatePresentation(second).valid).toBe(true);
  });

  it('keeps the design element id stable across regenerations', () => {
    const doc = deck();
    const slideId = doc.slides[0].id;
    const a = applyCommand(doc, translateOp(doc, opFor(), createRefScope(), slideId));
    const b = applyCommand(a, translateOp(a, opFor({ ...design, html: '<section class="slide"><h1 class="hero">V2</h1></section>' }), createRefScope(), slideId));
    const idOf = (d: typeof a) => d.slides[0].elements.find((e) => e.metadata?.r1Design === true)!.id;
    expect(idOf(a)).toBe(idOf(b));
    // …and therefore the CSS scope is stable too.
    expect(b.slides[0].elements.find((e) => e.metadata?.r1Design === true)!.code!.css).toContain(customCodeScope(idOf(b)));
  });

  it('paints the slide background from the design palette', () => {
    const doc = deck();
    const cmd = { ...translateOp(doc, opFor(), createRefScope(), doc.slides[0].id), payload: { ...translateOp(doc, opFor(), createRefScope(), doc.slides[0].id).payload, backgroundFill: '#0b1020' } };
    const next = applyCommand(doc, cmd);
    expect(next.slides[0].background?.fill).toBe('#0b1020');
  });

  it('is undoable as one step, like any other command', () => {
    const doc = deck();
    const next = applyCommand(doc, translateOp(doc, opFor(), createRefScope(), doc.slides[0].id));
    const history = pushHistory(createHistorySafe(doc), next, 'design');
    const rolled = undo(history);
    expect(rolled.present.slides[0].elements.some((e) => e.metadata?.r1Design === true)).toBe(false);
  });
});

function createHistorySafe(doc: ReturnType<typeof deck>) {
  return { past: [], present: doc, future: [] };
}

describe('the security boundary is the same one custom blocks use', () => {
  it('refuses a design carrying a script', () => {
    const doc = deck();
    expect(() => translateOp(doc, opFor({ ...design, js: "fetch('https://evil.test')" }), createRefScope(), doc.slides[0].id))
      .toThrow(/Generated design rejected|may not use/i);
  });

  it('refuses a design that points at external resources', () => {
    const doc = deck();
    expect(() => translateOp(doc, opFor({ ...design, html: '<section class="slide"><img src="https://cdn.test/a.png"/></section>' }), createRefScope(), doc.slides[0].id))
      .toThrow(/external/i);
  });

  it('rejects a design with an inline handler rather than shipping it', () => {
    // A handler in generated output is a defect the refinement pass should fix,
    // not something to silently strip and present as intended.
    const doc = deck();
    expect(() => translateOp(doc, opFor({ ...design, html: '<section class="slide"><h1 class="hero" onclick="x()">Hi</h1></section>' }), createRefScope(), doc.slides[0].id))
      .toThrow(/event handler/i);
  });

  it('still strips anything executable that reaches the sanitizer', () => {
    // Defence in depth: if a design ever bypasses inspection, the canonical
    // sanitizer removes the handler rather than storing it.
    const doc = deck();
    const next = applyCommand(doc, {
      type: 'set_slide_design', label: 'x',
      payload: { slideId: doc.slides[0].id, design: { html: '<section class="slide"><h1 class="hero" onclick="x()">Hi</h1></section>', css: '', js: '' } },
    });
    const designEl = next.slides[0].elements.find((e) => e.metadata?.r1Design === true);
    expect(designEl?.code?.html).not.toContain('onclick');
  });

  it('scopes the design CSS so it cannot restyle the editor', () => {
    const doc = deck();
    const next = applyCommand(doc, translateOp(doc, opFor({ ...design, css: 'body{color:red}' }), createRefScope(), doc.slides[0].id));
    const designEl = next.slides[0].elements.find((e) => e.metadata?.r1Design === true);
    const scope = customCodeScope(designEl!.id);
    expect(designEl!.code!.css).toBe(`.${scope} *{color:red}`);
  });
});

describe('validator guards the design contract', () => {
  it('rejects a design that does not fill the slide', () => {
    const doc = deck();
    const next = applyCommand(doc, translateOp(doc, opFor(), createRefScope(), doc.slides[0].id));
    const broken = JSON.parse(JSON.stringify(next));
    const el = broken.slides[0].elements.find((e: { metadata?: { r1Design?: boolean } }) => e.metadata?.r1Design === true);
    el.w = 400;
    el.h = 200;
    const issues = validatePresentation(broken).issues;
    expect(issues.some((i) => /must fill the slide/i.test(i.message))).toBe(true);
  });

  it('rejects two designs on one slide', () => {
    const doc = deck();
    const next = applyCommand(doc, translateOp(doc, opFor(), createRefScope(), doc.slides[0].id));
    const doubled = JSON.parse(JSON.stringify(next));
    const el = doubled.slides[0].elements[0];
    doubled.slides[0].elements.push({ ...el, id: 'el-copy' });
    const issues = validatePresentation(doubled).issues;
    expect(issues.some((i) => /at most 1/i.test(i.message))).toBe(true);
  });
});

describe('agent behaviour', () => {
  it('design requests route to design mode, edits stay structured', () => {
    expect(detectDesignIntent('Design a cinematic title slide').route).toBe('design');
    expect(detectDesignIntent('change the title text').route).toBe('structured');
  });

  it('a design batch applies through the normal pipeline and previews', () => {
    const doc = deck();
    const result = runPipeline(doc, [opFor()], doc.slides[0].id, true);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.document.slides[0].elements.some((e) => e.metadata?.r1Design === true)).toBe(true);
      expect(result.needsPreview).toBe(true);
    }
  });

  it('structured operations still work on a slide that has a design', () => {
    const doc = deck();
    const withDesign = applyCommand(doc, translateOp(doc, opFor(), createRefScope(), doc.slides[0].id));
    const result = runPipeline(withDesign, [
      { op: 'update_title', title: 'Quantum computing' },
      { op: 'update_text', elementId: 'el-title', text: { paragraphs: [{ id: '', runs: [{ text: 'Edited heading' }] }] } },
    ] as AgentOp[], withDesign.slides[0].id, false);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.document.title).toBe('Quantum computing');
      expect(result.document.slides[0].elements.some((e) => e.metadata?.r1Design === true)).toBe(true);
    }
  });

  it('a mixed structured + design workflow leaves both intact', () => {
    const doc = deck();
    const result = runPipeline(doc, [
      { op: 'create_slide', name: 'Designed', ref: 'designed' },
      { op: 'add_element', kind: 'rect', slideRef: 'designed', ref: 'accent', x: 900, y: 100, w: 200, h: 200 } as AgentOp,
      { op: 'set_slide_design', slideRef: 'designed', design } as unknown as AgentOp,
    ] as AgentOp[], doc.slides[0].id, true);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const designed = result.document.slides[result.document.slides.length - 1];
      expect(designed.elements.some((e) => e.metadata?.r1Design === true)).toBe(true);
      // the structured accent element survives alongside the design
      expect(designed.elements.length).toBe(2);
    }
  });
});
