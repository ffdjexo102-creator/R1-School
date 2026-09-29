// ─── M11 design artifact → the slide's CANONICAL source ───────────────────────
// A generated design is not a second representation of the slide. It is written
// through `set_slide_source`, so it lands on the exact artifact Coding Mode
// edits and the exact renderer draws. These tests hold that line: one source,
// the same security boundary a custom block gets, and the structured elements
// still on the slide left untouched underneath.
import { describe, expect, it } from 'vitest';
import { applyCommand } from './ops';
import { validatePresentation } from './validator';
import { pushHistory, undo } from './commands';
import { createRefScope, translateOp } from './agent/translate';
import { runPipeline } from './agent/pipeline';
import { createElement } from './registry';
import { createPresentation, createSlide } from './schema';
import { slideSourceScope } from './custom-code';
import type { AgentOp } from './agent/ops-schema';
import { detectDesignIntent, inspectDesign } from './agent/design';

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

/** The design mode's op — the canonical source op, not a design element. */
const opFor = (d = design) => ({ op: 'set_slide_source', source: d }) as unknown as AgentOp;

describe('design mode writes the slide canonical source', () => {
  it('stores the design as the slide source, not as an element', () => {
    const doc = deck();
    const next = applyCommand(doc, translateOp(doc, opFor(), createRefScope(), doc.slides[0].id));
    const source = next.slides[0].source;
    expect(source).toBeTruthy();
    expect(source?.html).toContain('Quantum');
    // The design is NOT smuggled in as an html element any more.
    expect(next.slides[0].elements.some((e) => e.kind === 'html')).toBe(false);
    expect((source as { sourceVersion?: number }).sourceVersion).toBe(1);
    expect(validatePresentation(next).valid).toBe(true);
  });

  it('keeps existing structured content, which renders above the source', () => {
    const doc = deck();
    const next = applyCommand(doc, translateOp(doc, opFor(), createRefScope(), doc.slides[0].id));
    expect(next.slides[0].elements.map((e) => e.id)).toContain('el-title');
  });

  it('a redesign REPLACES the source instead of stacking a second scene', () => {
    const doc = deck();
    const slideId = doc.slides[0].id;
    const first = applyCommand(doc, translateOp(doc, opFor(), createRefScope(), slideId));
    const second = applyCommand(first, translateOp(
      first,
      opFor({ ...design, html: '<section class="slide"><h1 class="hero">Redesigned</h1></section>' }),
      createRefScope(),
      slideId,
    ));
    expect(second.slides[0].source?.html).toContain('Redesigned');
    expect(second.slides[0].source?.html).not.toContain('Quantum');
    expect(validatePresentation(second).valid).toBe(true);
  });

  it('bumps the source revision on redesign, so edits stay ordered', () => {
    const doc = deck();
    const slideId = doc.slides[0].id;
    const first = applyCommand(doc, translateOp(doc, opFor(), createRefScope(), slideId));
    const second = applyCommand(first, translateOp(
      first,
      opFor({ ...design, html: '<section class="slide"><h1 class="hero">V2</h1></section>' }),
      createRefScope(),
      slideId,
    ));
    expect((second.slides[0].source as { sourceVersion?: number }).sourceVersion)
      .toBe((first.slides[0].source as { sourceVersion?: number }).sourceVersion! + 1);
  });

  it('is undoable as one step, like any other command', () => {
    const doc = deck();
    const next = applyCommand(doc, translateOp(doc, opFor(), createRefScope(), doc.slides[0].id));
    const history = pushHistory({ past: [], present: doc, future: [] }, next, 'design');
    const rolled = undo(history);
    expect(rolled.present.slides[0].source).toBeFalsy();
  });
});

describe('the security boundary is the same one custom blocks use', () => {
  // Design quality and safety are gated by the design pipeline's own inspection
  // before it emits the source op, so these are the checks that decide whether a
  // generated design may be written at all. The command layer then sanitizes
  // whatever reaches it, so the boundary is identical to a custom block's.
  it('refuses a design whose script would reach the network', () => {
    // The JS policy is the sanitizer's, not the design inspector's: a slide
    // scene stays offline and inert, so a source payload that calls out is
    // rejected outright rather than written and stripped.
    const doc = deck();
    expect(() => applyCommand(doc, {
      type: 'set_slide_source', label: 'x',
      payload: { slideId: doc.slides[0].id, source: { ...design, js: "fetch('https://evil.test')" } },
    })).toThrow(/rejected|may not use/i);
    expect(doc.slides[0].source).toBeFalsy();
  });

  it('refuses a design that points at external resources', () => {
    const check = inspectDesign({ ...design, html: '<section class="slide"><img src="https://cdn.test/a.png"/></section>' });
    expect(check.ok).toBe(false);
    expect(check.problems.join(' ')).toMatch(/external/i);
  });

  it('rejects a design with an inline handler rather than shipping it', () => {
    // A handler in generated output is a defect the refinement pass should fix,
    // not something to silently strip and present as intended.
    const check = inspectDesign({ ...design, html: '<section class="slide"><h1 class="hero" onclick="x()">Hi</h1></section>' });
    expect(check.ok).toBe(false);
    expect(check.problems.join(' ')).toMatch(/event handler/i);
  });

  it('the command layer strips anything executable that reaches the sanitizer', () => {
    // Defence in depth: even if a design bypassed inspection, the canonical
    // sanitizer removes the handler rather than storing it.
    const doc = deck();
    const next = applyCommand(doc, {
      type: 'set_slide_source', label: 'x',
      payload: {
        slideId: doc.slides[0].id,
        source: { html: '<section class="slide"><h1 class="hero" onclick="x()">Hi</h1></section>', css: '', js: '' },
      },
    });
    expect(next.slides[0].source?.html).not.toContain('onclick');
  });

  it('the command layer refuses a source payload carrying a script outright', () => {
    const doc = deck();
    expect(() => applyCommand(doc, {
      type: 'set_slide_source', label: 'x',
      payload: { slideId: doc.slides[0].id, source: { html: '<p>hi</p>', css: '', js: "fetch('https://evil.test')" } },
    })).toThrow(/rejected|may not use/i);
  });

  it('scopes the design CSS to the slide so it cannot restyle the editor', () => {
    const doc = deck();
    const slideId = doc.slides[0].id;
    const next = applyCommand(doc, translateOp(doc, opFor({ ...design, css: 'body{color:red}' }), createRefScope(), slideId));
    const scope = slideSourceScope(slideId);
    expect(next.slides[0].source?.css).toContain(scope);
    expect(next.slides[0].source?.css).not.toMatch(/(^|[,{])\s*body\s*\{/);
  });
});

describe('validator guards the source contract', () => {
  it('flags non-canonical source instead of storing it', () => {
    const doc = deck();
    const next = applyCommand(doc, translateOp(doc, opFor(), createRefScope(), doc.slides[0].id));
    const broken = JSON.parse(JSON.stringify(next));
    broken.slides[0].source.css = 'body{color:red}';
    const issues = validatePresentation(broken).issues;
    expect(issues.some((i) => /not in sanitized form/i.test(i.message))).toBe(true);
  });

  it('drops a blank scene rather than keeping an empty frame', () => {
    const doc = deck();
    const next = applyCommand(doc, {
      type: 'set_slide_source', label: 'x',
      payload: { slideId: doc.slides[0].id, source: { html: '   ', css: '', js: '' } },
    });
    expect(next.slides[0].source).toBeFalsy();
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
      expect(result.document.slides[0].source?.html).toContain('Quantum');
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
      // the design source is untouched by a structured edit
      expect(result.document.slides[0].source?.html).toContain('Quantum');
    }
  });

  it('a mixed structured + design workflow leaves both intact', () => {
    const doc = deck();
    const result = runPipeline(doc, [
      { op: 'create_slide', name: 'Designed', ref: 'designed' },
      { op: 'add_element', kind: 'rect', slideRef: 'designed', ref: 'accent', x: 900, y: 100, w: 200, h: 200 } as AgentOp,
      { op: 'set_slide_source', slideRef: 'designed', source: design } as unknown as AgentOp,
    ] as AgentOp[], doc.slides[0].id, true);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const designed = result.document.slides[result.document.slides.length - 1];
      expect(designed.source?.html).toContain('Quantum');
      // the structured accent element survives alongside the design
      expect(designed.elements.length).toBe(1);
    }
  });
});
