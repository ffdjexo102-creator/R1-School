// ─── M10 custom code through the authority layer ────────────────────────────
// Authored code may only enter a document through the command layer, always
// sanitized, and always on an `html` element. This is the security boundary:
// structured payloads are still closed, and the custom-code path cannot be
// used to smuggle markup into any other field.
import { describe, expect, it } from 'vitest';
import { applyCommand } from './ops';
import { validatePresentation } from './validator';
import { parsePresentation } from './schema';
import { createElement, getComponentDef } from './registry';
import { customCodeScope, isCanonicalCustomCode } from './custom-code';
import { createRefScope, translateOp } from './agent/translate';
import { runPipeline } from './agent/pipeline';
import { createPresentation, createSlide } from './schema';
import type { AgentOp } from './agent/ops-schema';

function deck() {
  const slide = createSlide('S');
  const block = createElement('html', { x: 96, y: 96, w: 600, h: 400 });
  slide.elements = [block];
  return { ...createPresentation('Deck'), slides: [slide] };
}

describe('registry', () => {
  it('registers html as a real, movable, code-capable component', () => {
    const def = getComponentDef('html');
    expect(def.label).toMatch(/html/i);
    expect(def.capabilities).toContain('custom-code');
    expect(def.capabilities).toContain('move');
  });
});

describe('set_custom_code command', () => {
  it('stores sanitized, scoped code and the document stays valid', () => {
    const doc = deck();
    const id = doc.slides[0].elements[0].id;
    const next = applyCommand(doc, {
      type: 'set_custom_code',
      label: 'test',
      payload: {
        slideId: doc.slides[0].id,
        elementId: id,
        code: { html: '<div class="card"><script>alert(1)</script>ok</div>', css: '.card{color:#111}', js: 'var n=1;' },
      },
    });
    const el = next.slides[0].elements[0];
    expect(el.code?.html).toBe('<div class="card">ok</div>');
    expect(el.code?.css).toBe(`.${customCodeScope(id)} .card{color:#111}`);
    expect(validatePresentation(next).valid).toBe(true);
  });

  it('refuses a script that would reach the network or the host page', () => {
    const doc = deck();
    const id = doc.slides[0].elements[0].id;
    expect(() => applyCommand(doc, {
      type: 'set_custom_code', label: 't',
      payload: { slideId: doc.slides[0].id, elementId: id, code: { html: '<p>x</p>', css: '', js: "fetch('https://evil.test')" } },
    })).toThrow(/may not use/i);
  });

  it('refuses a syntax error rather than storing broken code', () => {
    const doc = deck();
    const id = doc.slides[0].elements[0].id;
    expect(() => applyCommand(doc, {
      type: 'set_custom_code', label: 't',
      payload: { slideId: doc.slides[0].id, elementId: id, code: { html: '<p>x</p>', css: '', js: 'function (' } },
    })).toThrow(/syntax error/i);
  });

  it('leaves the document untouched when the code is rejected', () => {
    const doc = deck();
    const before = JSON.stringify(doc);
    try {
      applyCommand(doc, { type: 'set_custom_code', label: 't', payload: { slideId: doc.slides[0].id, elementId: doc.slides[0].elements[0].id, code: { html: '', css: '', js: 'eval("1")' } } });
    } catch { /* expected */ }
    expect(JSON.stringify(doc)).toBe(before);
  });

  it('clears the block when the code is emptied', () => {
    const doc = deck();
    const id = doc.slides[0].elements[0].id;
    const withCode = applyCommand(doc, { type: 'set_custom_code', label: 't', payload: { slideId: doc.slides[0].id, elementId: id, code: { html: '<p>hi</p>', css: '', js: '' } } });
    expect(withCode.slides[0].elements[0].code).toBeTruthy();
    const cleared = applyCommand(withCode, { type: 'set_custom_code', label: 't', payload: { slideId: doc.slides[0].id, elementId: id, code: { html: '', css: '', js: '' } } });
    expect(cleared.slides[0].elements[0].code).toBeUndefined();
  });
});

describe('code is confined to html elements', () => {
  it('rejects code on any other kind', () => {
    const doc = deck();
    const rect = createElement('rect', {});
    doc.slides[0].elements = [rect];
    expect(() => applyCommand(doc, { type: 'add_element', label: 't', payload: { slideId: doc.slides[0].id, kind: 'rect', props: { code: { html: '<p>x</p>' } } } })).toThrow(/only html elements/i);
  });

  it('rejects a document that stores code on a non-html element', () => {
    const doc = deck();
    const raw = JSON.parse(JSON.stringify(doc));
    raw.slides[0].elements = [{ ...createElement('rect', {}), id: 'el-x', code: { html: '<p>x</p>', css: '', js: '' } }];
    expect(validatePresentation(raw).valid).toBe(false);
  });

  it('rejects a document whose stored code is not sanitized', () => {
    const doc = deck();
    const raw = JSON.parse(JSON.stringify(doc));
    raw.slides[0].elements[0].code = { html: '<div><script>alert(1)</script></div>', css: '', js: '' };
    const issues = validatePresentation(raw).issues;
    expect(issues.some((i) => /sanitized form/i.test(i.message))).toBe(true);
  });
});

describe('markup guard boundary', () => {
  it('still rejects raw markup anywhere outside the code field', () => {
    const raw = { ...createPresentation('Deck'), slides: [{ ...createSlide('S'), name: '<div>hi</div>' }] };
    expect(() => parsePresentation(raw)).toThrow();
  });

  it('accepts a document that carries a sanitized code block', () => {
    const doc = deck();
    const id = doc.slides[0].elements[0].id;
    const next = applyCommand(doc, { type: 'set_custom_code', label: 't', payload: { slideId: doc.slides[0].id, elementId: id, code: { html: '<div class="a">x</div>', css: '.a{color:red}', js: '' } } });
    expect(() => parsePresentation(JSON.parse(JSON.stringify(next)))).not.toThrow();
    expect(isCanonicalCustomCode(next.slides[0].elements[0].code!, customCodeScope(id))).toBe(true);
  });
});

describe('agent ops reach the same command', () => {
  it('translates set_custom_code and applies it', () => {
    const doc = deck();
    const id = doc.slides[0].elements[0].id;
    const cmd = translateOp(doc, { op: 'set_custom_code', elementId: id, code: { html: '<div class="a">x</div>', css: '.a{color:red}', js: '' } } as AgentOp, createRefScope(), doc.slides[0].id);
    expect(cmd.type).toBe('set_custom_code');
    const next = applyCommand(doc, cmd);
    expect(next.slides[0].elements[0].code?.html).toBe('<div class="a">x</div>');
  });

  it('gates the op behind the custom-code capability', () => {
    const doc = deck();
    doc.slides[0].elements = [createElement('rect', { id: 'el-rect' })];
    expect(() => translateOp(doc, { op: 'set_custom_code', elementId: 'el-rect', code: { html: '<p>x</p>', css: '', js: '' } } as AgentOp, createRefScope(), doc.slides[0].id)).toThrow(/custom-code/);
  });

  it('rejects code smuggled through add_element on a non-html kind', () => {
    const doc = deck();
    expect(() => translateOp(doc, { op: 'add_element', kind: 'rect', props: { code: { html: '<p>x</p>' } } } as unknown as AgentOp, createRefScope(), doc.slides[0].id)).toThrow(/only valid on kind=html/);
  });

  it('adds an html block through a normal agent batch', () => {
    const doc = deck();
    doc.slides[0].elements = [];
    const result = runPipeline(doc, [
      { op: 'add_element', kind: 'html', ref: 'viz', x: 96, y: 96, w: 800, h: 400, props: { code: { html: '<div class="viz"><span>42%</span></div>', css: '.viz{color:#0a0}', js: '' } } },
    ] as AgentOp[], doc.slides[0].id, false);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const el = result.document.slides[0].elements[0];
      expect(el.kind).toBe('html');
      expect(el.code?.css).toContain('.viz');
      expect(result.summary.customCodeChanged).toBe(true);
      expect(result.needsPreview).toBe(true);
    }
  });
});

describe('doctype residue stored by an older sanitizer', () => {
  it('keeps the deck valid so the block can be edited and healed', () => {
    const doc = deck();
    doc.slides[0].elements[0].code = { html: '<!DOCTYPE html>\n', css: '', js: '' };
    expect(validatePresentation(doc).valid).toBe(true);
  });

  it('still rejects a block storing markup the allowlist refuses', () => {
    const doc = deck();
    doc.slides[0].elements[0].code = { html: '<script>alert(1)</script>', css: '', js: '' };
    const check = validatePresentation(doc);
    expect(check.valid).toBe(false);
    expect(check.issues.some((i) => /not in sanitized form/.test(i.message))).toBe(true);
  });

  it('still rejects a block with nothing in it', () => {
    const doc = deck();
    doc.slides[0].elements[0].code = { html: '', css: '', js: '' };
    const check = validatePresentation(doc);
    expect(check.valid).toBe(false);
    expect(check.issues.some((i) => /no markup or script/.test(i.message))).toBe(true);
  });
});
