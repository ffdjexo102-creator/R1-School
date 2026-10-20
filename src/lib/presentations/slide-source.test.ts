// ─── Phase 2: slide-level canonical source ─────────────────────────────────
// The slide itself is HTML-first: set_slide_source commits an atomic,
// versioned, sanitized scene; renderers compose it beneath native elements;
// legacy sourceless slides behave exactly as before.
import { describe, expect, it } from 'vitest';
import { createPresentation, migratePresentation } from './schema';
import { assertNoRawMarkup } from './schema';
import { applyCommand } from './ops';
import { validatePresentation } from './validator';
import { canonicalizeDocumentCode, extractSemanticIds, slideSourceScope } from './custom-code';
import { renderSlide } from './html-mapping';
import { exportStandaloneHtml } from './export-html';
import { runPipeline } from './agent/pipeline';
import { createRefScope } from './agent/translate';
import { translateOp } from './agent/translate';
import { buildAgentContext } from './agent/context';
import type { Presentation } from './schema';

function deck() {
  let doc = createPresentation('Source deck');
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });
  return doc;
}

function slideId(doc: Presentation): string {
  return doc.slides[0].id;
}

function setSource(doc: Presentation, source: unknown, extra: Record<string, unknown> = {}) {
  return applyCommand(doc, {
    type: 'set_slide_source', label: 'source', payload: { slideId: slideId(doc), source, ...extra },
  });
}

describe('set_slide_source command', () => {
  it('commits a canonical scene as revision 1', () => {
    const doc = setSource(deck(), { html: '<h1 data-r1-id="title-main">Hi</h1>', css: '.a{color:red}', js: '' });
    const src = doc.slides[0].source;
    expect(src?.html).toBe('<h1 data-r1-id="title-main">Hi</h1>');
    expect(src?.css).toBe(`.${slideSourceScope(doc.slides[0].id)} .a{color:red}`);
    expect(src?.sourceVersion).toBe(1);
    expect(validatePresentation(doc).valid).toBe(true);
  });

  it('bumps the revision on every source change, atomically', () => {
    let doc = setSource(deck(), { html: '<p>A</p>', css: '', js: '' });
    doc = setSource(doc, { html: '<p>B</p>', css: '', js: '' });
    expect(doc.slides[0].source?.sourceVersion).toBe(2);
    expect(doc.slides[0].source?.html).toBe('<p>B</p>');
  });

  it('merges narrative without bumping the revision', () => {
    let doc = setSource(deck(), { html: '<p>A</p>', css: '', js: '' });
    doc = applyCommand(doc, {
      type: 'set_slide_source', label: 'story',
      payload: { slideId: slideId(doc), narrative: { role: 'problem', keyMessage: 'Costs rise' } },
    });
    expect(doc.slides[0].source?.sourceVersion).toBe(1);
    expect(doc.slides[0].narrative?.role).toBe('problem');
    expect(validatePresentation(doc).valid).toBe(true);
  });

  it('drops the layer when the scene goes blank (native-only again)', () => {
    let doc = setSource(deck(), { html: '<p>A</p>', css: '', js: '' });
    doc = setSource(doc, { html: '  ', css: '', js: '' });
    expect(doc.slides[0].source).toBeUndefined();
    expect(validatePresentation(doc).valid).toBe(true);
  });

  it('rejects hostile behaviour and leaves the last valid scene intact', () => {
    const doc = setSource(deck(), { html: '<p>Good</p>', css: '', js: '' });
    expect(() => setSource(doc, { html: '<p>x</p>', css: '', js: "fetch('/api/steal')" })).toThrow(/fetch/i);
    // The failed command never touched the document (applyCommand clones first).
    expect(doc.slides[0].source?.html).toBe('<p>Good</p>');
  });

  it('rejects a stale expectedSourceVersion instead of overwriting', () => {
    let doc = setSource(deck(), { html: '<p>v1</p>', css: '', js: '' });
    doc = setSource(doc, { html: '<p>v2</p>', css: '', js: '' });
    expect(() => setSource(doc, { html: '<p>stale</p>', css: '', js: '' }, { expectedSourceVersion: 1 }))
      .toThrow(/SOURCE_VERSION_CONFLICT/);
    expect(doc.slides[0].source?.html).toBe('<p>v2</p>');
    // The matching revision commits fine.
    doc = setSource(doc, { html: '<p>v3</p>', css: '', js: '' }, { expectedSourceVersion: 2 });
    expect(doc.slides[0].source?.sourceVersion).toBe(3);
  });

  it('writes deck story without touching slides', () => {
    const doc = applyCommand(deck(), {
      type: 'set_deck_story', label: 'story',
      payload: { story: { topic: 'Photosynthesis', audience: 'Grade 7' } },
    });
    expect(doc.story?.topic).toBe('Photosynthesis');
    expect(doc.slides[0].source).toBeUndefined();
    expect(validatePresentation(doc).valid).toBe(true);
  });
});

describe('slide source guards + validator', () => {
  it('lets canonical slide source through the markup guard', () => {
    const doc = setSource(deck(), { html: '<section><h1>Hi</h1></section>', css: '', js: '' });
    expect(() => assertNoRawMarkup(JSON.parse(JSON.stringify(doc)))).not.toThrow();
  });

  it('still rejects markup smuggled outside source/code', () => {
    const doc = deck();
    (doc.slides[0] as unknown as Record<string, unknown>).name = '<script>x</script>';
    expect(() => migratePresentation(JSON.parse(JSON.stringify(doc)))).toThrow(/Structured presentation data only/);
  });

  it('flags non-canonical source instead of storing it', () => {
    const doc = deck();
    const dirty = JSON.parse(JSON.stringify(doc)) as Presentation;
    (dirty.slides[0] as unknown as Record<string, unknown>).source = {
      html: '<p>Hi</p>', css: '.a{color:red}', js: '', sourceVersion: 1,
    };
    // Unscoped CSS is not canonical: repair it, then it validates.
    expect(validatePresentation(dirty).valid).toBe(false);
    expect(canonicalizeDocumentCode(dirty)).toBeGreaterThan(0);
    expect(validatePresentation(dirty).valid).toBe(true);
  });

  it('drops blank scenes arriving outside the command layer', () => {
    const doc = deck();
    const raw = JSON.parse(JSON.stringify(doc)) as Presentation;
    (raw.slides[0] as unknown as Record<string, unknown>).source = { html: ' ', css: '', js: '', sourceVersion: 1 };
    canonicalizeDocumentCode(raw);
    expect(raw.slides[0].source).toBeUndefined();
  });
});

describe('pasted documents through the command layer', () => {
  it('stores a pasted document as a fragment, without the doctype', () => {
    const doc = setSource(deck(), { html: '<!DOCTYPE html>\n<body><p>Hi</p></body>', css: '', js: '' });
    expect(doc.slides[0].source?.html).toBe('<p>Hi</p>');
    expect(validatePresentation(doc).valid).toBe(true);
  });

  it('refuses a write the allowlist emptied, leaving the scene intact', () => {
    const doc = setSource(deck(), { html: '<p>Good</p>', css: '', js: '' });
    expect(() => setSource(doc, { html: '<iframe src="https://evil.test"></iframe>', css: '', js: '' }))
      .toThrow(/None of your HTML survived sanitization/);
    expect(doc.slides[0].source?.html).toBe('<p>Good</p>');
    expect(doc.slides[0].source?.sourceVersion).toBe(1);
  });

  it('still allows the explicit clear', () => {
    const doc = setSource(deck(), { html: '<p>Good</p>', css: '', js: '' });
    const cleared = setSource(doc, { html: '', css: '', js: '' });
    expect(cleared.slides[0].source).toBeUndefined();
    expect(validatePresentation(cleared).valid).toBe(true);
  });

  it('keeps a deck carrying doctype residue valid so it can heal', () => {
    // Older builds stored `<!DOCTYPE html>` verbatim when a pasted document
    // lost everything after it. Rejecting that residue would freeze every
    // command on those decks.
    const raw = JSON.parse(JSON.stringify(deck())) as Presentation;
    (raw.slides[0] as unknown as Record<string, unknown>).source = {
      html: '<!DOCTYPE html>\n', css: '', js: '', sourceVersion: 1,
    };
    expect(validatePresentation(raw).valid).toBe(true);
  });

  it('does not use that tolerance to accept unsafe stored source', () => {
    const raw = JSON.parse(JSON.stringify(deck())) as Presentation;
    (raw.slides[0] as unknown as Record<string, unknown>).source = {
      html: '<script>alert(1)</script>', css: '', js: '', sourceVersion: 1,
    };
    expect(validatePresentation(raw).valid).toBe(false);
  });
});

describe('semantic identity registry', () => {
  it('extracts data-r1-id and id attributes, capped and deduped', () => {
    const html = '<h1 data-r1-id="title-main">A</h1><div id="hero-image"></div><p data-r1-id="title-main">dup</p>';
    expect(extractSemanticIds(html)).toEqual(['title-main', 'hero-image']);
    expect(extractSemanticIds('<i data-r1-id="a"></i><i data-r1-id="b"></i>', 1)).toEqual(['a']);
  });
});

describe('agent slide-source path', () => {
  function sourcedDeck() {
    return setSource(deck(), {
      html: '<h1 data-r1-id="title-main">Hello R1</h1><p>Body text here</p>',
      css: '.x{color:#111}',
      js: '',
    });
  }

  it('translates set_slide_source to the slide command', () => {
    const doc = sourcedDeck();
    const cmd = translateOp(doc, {
      op: 'set_slide_source', slideId: slideId(doc),
      source: { html: '<h1>New</h1>', css: '', js: '' }, expectedSourceVersion: 1,
    } as never, createRefScope(), slideId(doc));
    expect(cmd.type).toBe('set_slide_source');
  });

  it('runs the source op through the pipeline with preview forced', () => {
    const doc = sourcedDeck();
    const result = runPipeline(doc, [{
      op: 'set_slide_source', slideId: slideId(doc),
      source: { html: '<h1 data-r1-id="title-main">Edited</h1>', css: '', js: '' },
      expectedSourceVersion: 1,
    }] as never, slideId(doc), false);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.document.slides[0].source?.html).toContain('Edited');
    expect(result.document.slides[0].source?.sourceVersion).toBe(2);
    expect(result.needsPreview).toBe(true);
    expect(result.summary.sourceSlides).toBe(1);
    expect(result.summary.affectedSlides).toContain(slideId(doc));
    expect(result.summary.lines.some((l) => /slide source/i.test(l))).toBe(true);
  });

  it('fails the pipeline on a stale revision without writing', () => {
    const doc = sourcedDeck();
    const result = runPipeline(doc, [{
      op: 'set_slide_source', slideId: slideId(doc),
      source: { html: '<h1>Stale</h1>', css: '', js: '' }, expectedSourceVersion: 99,
    }] as never, slideId(doc), false);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0].message).toMatch(/SOURCE_VERSION_CONFLICT/);
  });

  it('exposes source metadata + bounded code excerpts in context', () => {
    const doc = sourcedDeck();
    const ctx = buildAgentContext(doc, { slideId: slideId(doc), elementIds: [] });
    expect(ctx.slides[0].hasSource).toBe(true);
    const meta = ctx.currentSlide?.source;
    expect(meta?.version).toBe(1);
    expect(meta?.semanticIds).toContain('title-main');
    expect(meta?.html).toContain('Hello R1');
    // Small scene: js excerpt is present but empty, size still reported.
    expect(meta?.js).toBe('');
    expect(meta?.jsBytes).toBe(0);
    // Script source travels as a bounded excerpt now — a behaviour change is a
    // code edit, and the agent edits the script it can see (the excerpt is
    // capped at SOURCE_JS_EXCERPT, and jsBytes reports the full size).
    const big = setSource(deck(), { html: `<p>${'x'.repeat(9000)}</p>`, css: '', js: 'alert(1);'.repeat(10) });
    const bigCtx = buildAgentContext(big, { slideId: slideId(big), elementIds: [] });
    expect(JSON.stringify(bigCtx).length).toBeLessThan(12000);
    expect(bigCtx.currentSlide?.source?.truncated).toBe(true);
    expect(bigCtx.currentSlide?.source?.jsBytes).toBeGreaterThan(0);
    expect(bigCtx.currentSlide?.source?.js).toContain('alert(1)');
    expect(bigCtx.currentSlide?.source?.js.length).toBeLessThanOrEqual(1500);
  });
});

describe('slide source rendering', () => {
  it('renders the scene beneath native elements with the slide scope', () => {
    let doc = sourcedDeckForRender();
    const html = renderSlide(doc.slides[0], 0);
    expect(html).toContain('data-r1-slide-source');
    expect(html).toContain('data-r1-slide-root');
    expect(html).toContain(slideSourceScope(doc.slides[0].id));
    expect(html).toContain('<h1>Scene</h1>');
    // Scene comes before native elements in the section.
    expect(html.indexOf('data-r1-slide-source')).toBeLessThan(html.indexOf('data-element-id'));
  });

  it('omits the layer for sourceless slides (legacy output unchanged)', () => {
    const html = renderSlide(deck().slides[0], 0);
    expect(html).not.toContain('data-r1-slide-source');
  });

  it('ships slide behaviour in the standalone export, scoped and guarded', () => {
    let doc = deck();
    doc = setSource(doc, { html: '<p>Hi</p>', css: '', js: 'window.r1cc.ready(()=>{});' });
    const out = exportStandaloneHtml(doc);
    expect(out).toContain('data-r1ss-for');
    expect(out).toContain('window.r1cc.ready');
    expect(out).toContain('data-r1cc-error');
  });

  function sourcedDeckForRender() {
    let doc = deck();
    doc = applyCommand(doc, {
      type: 'add_element', label: 'a',
      payload: { slideId: slideId(doc), kind: 'rect', x: 10, y: 10, w: 100, h: 100 },
    });
    return setSource(doc, { html: '<h1>Scene</h1>', css: '', js: '' });
  }
});
