// ─── Generated-code formatting: regression scenarios A–G ────────────────────
// Deterministic fixtures only (no model calls): agent operations play the role
// of the model response; the pipeline, inspection and export checks are the
// verified behavior.
//
//   A. Generation: a compact agent payload lands as readable, multiline,
//      sanitized, validated source — never a one-line blob.
//   B. CSS-only edit: ONE declaration changes; everything not named survives
//      byte-for-byte; the stored CSS stays formatted.
//   C. JS-only edit: script changes land without touching html/css; a compact
//      long script is reflowed, a short one stays byte-exact.
//   D. Combined edit: html + css + js revised together, ids preserved.
//   E. Save/reopen: the stored formatting survives serialize → parse →
//      migrate → validate byte-exact.
//   F. Export/render regression: newlines in the stored scene reach the
//      exported html and the rendered slide verbatim.
//   G. Error handling: malformed/dangerous code can never damage the document,
//      legitimately short code is never rejected, and design inspection
//      rejects an oversized one-line artifact while accepting the formatted one.
import { describe, expect, it } from 'vitest';
import { createPresentation, migratePresentation } from '../schema';
import type { Presentation } from '../schema';
import { applyCommand } from '../ops';
import { validatePresentation } from '../validator';
import { exportStandaloneHtml } from '../export-html';
import { renderSlide } from '../html-mapping';
import { customCodeScope, slideSourceScope, SLIDE_SOURCE_LIMITS } from '../custom-code';
import { AgentOpSchema } from './ops-schema';
import { runPipeline } from './pipeline';
import type { PipelineSuccess } from './pipeline';
import { buildAgentContext } from './context';
import {
  buildDesignUserPrompt,
  inspectDesign,
  isRestyleIntent,
  parseDesignArtifact,
} from './design';
import { formatCodeWithinLimits, formatHtmlBlock } from '../code-format';

function deck(): Presentation {
  let doc = createPresentation('Formatter regression');
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });
  return doc;
}

function pipeline(doc: Presentation, ops: unknown[]): PipelineSuccess {
  const result = runPipeline(
    doc,
    ops.map((o) => AgentOpSchema.parse(o)),
    doc.slides[0].id,
    false,
  );
  if (!result.ok) throw new Error(`pipeline failed: ${result.errors[0]?.message}`);
  return result;
}

// The fixture as a model would emit it: compact JSON strings, no line breaks.
const GENERATED_HTML =
  '<section class="scene"><h1 data-r1-id="title-main" class="headline">Quarter 3</h1>' +
  '<ul class="kpis"><li class="kpi">Sales 4.2M</li><li class="kpi">Margin 31%</li></ul></section>';
const GENERATED_CSS =
  '.scene{position:absolute;inset:0;display:flex;flex-direction:column;gap:24px;padding:96px}' +
  '.headline{font-size:88px;font-weight:700}' +
  '.kpi{font-size:32px;color:#334}';
const GENERATED_JS = '';

const SOURCE_A = { html: GENERATED_HTML, css: GENERATED_CSS, js: GENERATED_JS };

function baseSceneDoc(): { base: Presentation; slideId: string } {
  const base = deck();
  const slideId = base.slides[0].id;
  const res = pipeline(base, [{ op: 'set_slide_source', slideId, source: SOURCE_A }]);
  return { base: res.document, slideId };
}

describe('A — generation lands formatted, sanitized and valid', () => {
  it('stores the compact payload as readable multiline source', () => {
    const { base } = baseSceneDoc();
    const src = base.slides[0].source;
    expect(src).toBeTruthy();
    const html = src?.html ?? '';
    const css = src?.css ?? '';
    // One element per line with indentation between block tags.
    expect(html).toContain('<section class="scene">\n  <h1 data-r1-id="title-main" class="headline">Quarter 3</h1>');
    expect(html).toContain('\n  <ul class="kpis">\n    <li class="kpi">Sales 4.2M</li>\n    <li class="kpi">Margin 31%</li>\n  </ul>\n');
    expect(html).toContain('\n</section>');
    // One declaration per line; the scoped sheet keeps the printed structure.
    const scope = slideSourceScope(base.slides[0].id);
    expect(css).toContain(`.${scope} .scene {\n  position: absolute;\n  inset: 0;\n  display: flex;\n  flex-direction: column;\n  gap: 24px;\n  padding: 96px;\n}`);
    expect(css).toContain('.headline {\n  font-size: 88px;\n  font-weight: 700;\n}');
    expect(css).toContain('.kpi {\n  font-size: 32px;\n  color: #334;\n}');
    // Nothing collapsed onto one line.
    expect((html.match(/\n/g) ?? []).length).toBeGreaterThan(4);
    expect((css.match(/\n/g) ?? []).length).toBeGreaterThan(12);
    // Still exactly one scope prefix per selector.
    expect(css.match(new RegExp(`\\.${scope}`, 'g'))?.length).toBe(3);
    expect(validatePresentation(base).valid).toBe(true);
  });

  it('requires preview and documents the change', () => {
    const base = deck();
    const res = pipeline(base, [{ op: 'set_slide_source', slideId: base.slides[0].id, source: SOURCE_A }]);
    expect(res.needsPreview).toBe(true);
    expect(res.summary.slideSourceChanged).toBe(true);
    expect(res.summary.lines.join('\n')).toMatch(/slide|source/i);
  });

  it('keeps legitimately compact code byte-exact (no formatter overreach)', () => {
    const base = deck();
    const short = pipeline(base, [{
      op: 'set_slide_source', slideId: base.slides[0].id,
      source: { html: '<p>notes</p>', css: '.p{color:red}', js: 'let ok=1;' },
    }]);
    const src = short.document.slides[0].source;
    expect(src?.html).toBe('<p>notes</p>');
    expect(src?.css).toBe(`.${slideSourceScope(base.slides[0].id)} .p {\n  color: red;\n}`);
    expect(src?.js).toBe('let ok=1;');
  });

  it('is replay-stable: re-applying the preview yields identical bytes', () => {
    const { base, slideId } = baseSceneDoc();
    const stored = base.slides[0].source;
    const replay = pipeline(base, [{
      op: 'set_slide_source', slideId,
      source: { html: stored?.html ?? '', css: stored?.css ?? '', js: stored?.js ?? '' },
    }]);
    const again = replay.document.slides[0].source;
    expect(again?.html).toBe(stored?.html);
    expect(again?.css).toBe(stored?.css);
    expect(validatePresentation(replay.document).valid).toBe(true);
  });
});

describe('B — CSS-only edit preserves everything not named', () => {
  it('rewrites the changed declaration, leaves html and js byte-exact', () => {
    const { base, slideId } = baseSceneDoc();
    const before = base.slides[0].source;
    const res = pipeline(base, [{
      op: 'set_slide_source', slideId,
      source: {
        html: GENERATED_HTML,
        css: GENERATED_CSS.replace('font-size:88px', 'font-size:112px'),
        js: GENERATED_JS,
      },
    }]);
    const after = res.document.slides[0].source;
    expect(after?.html).toBe(before?.html);
    expect(after?.js).toBe(before?.js);
    expect(after?.css).toContain('font-size: 112px');
    expect(after?.css).not.toContain('font-size: 88px');
    expect(after?.css).toContain('font-size: 32px');  // sibling rule intact
    expect(after?.css).toContain('padding: 96px');
    expect(validatePresentation(res.document).valid).toBe(true);
  });
});

describe('C — JS-only edit is a first-class code change', () => {
  it('changes script behavior with html and css byte-exact', () => {
    const { base, slideId } = baseSceneDoc();
    const before = base.slides[0].source;
    const js = 'document.querySelectorAll(".kpi").forEach(function (el) { el.classList.add("seen"); });';
    const res = pipeline(base, [{ op: 'set_slide_source', slideId, source: { html: GENERATED_HTML, css: GENERATED_CSS, js } }]);
    const after = res.document.slides[0].source;
    expect(after?.html).toBe(before?.html);
    expect(after?.css).toBe(before?.css);
    expect(after?.js).toBe(js);
    expect(validatePresentation(res.document).valid).toBe(true);
  });

  it('reflows a compact long script onto separate lines without breaking it', () => {
    const { base, slideId } = baseSceneDoc();
    const compact =
      'let step=0;const parts=document.querySelectorAll(".kpi");' +
      'function advance(){step++;if(step>parts.length){step=0;}for(let i=0;i<parts.length;i++){parts[i].classList.toggle("seen",i<step);}}' +
      'document.addEventListener("keydown",function(e){if(e.key==="ArrowRight"){advance();}});';
    expect(compact.length).toBeGreaterThan(240);
    const res = pipeline(base, [{ op: 'set_slide_source', slideId, source: { html: GENERATED_HTML, css: GENERATED_CSS, js: compact } }]);
    const js = res.document.slides[0].source?.js ?? '';
    expect(js).toContain('\n');
    expect(js).toContain('function advance() {');
    expect(js).toContain('for(let i=0;i<parts.length;i++) {');
    expect(validatePresentation(res.document).valid).toBe(true);
  });
});

describe('authored code blocks format identically (set_custom_code / add_element)', () => {
  function blockDeck(): { doc: Presentation; elementId: string } {
    const base = deck();
    const created = pipeline(base, [{
      op: 'add_element', slideId: base.slides[0].id, kind: 'html', ref: 'blk',
      props: { code: { html: '<div class="grid"><h3 class="t">Revenue</h3><p class="d">FY 25</p></div>', css: '.grid{display:flex;gap:8px}.t{font-size:64px}', js: '' } },
    }]);
    const id = created.document.slides[0].elements.find((e) => e.kind === 'html')?.id ?? '';
    return { doc: created.document, elementId: id };
  }

  it('add_element html stores formatted, scoped multiline code', () => {
    const { doc, elementId } = blockDeck();
    const el = doc.slides[0].elements.find((e) => e.id === elementId);
    const html = el?.code?.html ?? '';
    const css = el?.code?.css ?? '';
    // Same canonical form as slide source: one block element per line.
    expect(html).toBe('<div class="grid">\n  <h3 class="t">Revenue</h3>\n  <p class="d">FY 25</p>\n</div>');
    const scope = customCodeScope(elementId);
    expect(css).toContain(`.${scope} .grid {\n  display: flex;\n  gap: 8px;\n}`);
    expect(css).toContain('.t {\n  font-size: 64px;\n}');
    expect(validatePresentation(doc).valid).toBe(true);
  });

  it('set_custom_code rewrite is byte-stable and replayable', () => {
    const { doc, elementId } = blockDeck();
    const first = pipeline(doc, [{
      op: 'set_custom_code', elementId,
      code: { html: '<div class="grid"><b class="k">5.1M</b><p class="d">FY 25</p></div>', css: '.grid{display:flex;gap:8px}.k{font-size:96px}', js: '' },
    }]);
    const el = first.document.slides[0].elements.find((e) => e.id === elementId);
    // Inline content stays byte-exact; a following block sibling always
    // starts its own line (render-neutral: blocks break anyway).
    expect(el?.code?.html).toBe('<div class="grid"><b class="k">5.1M</b>\n  <p class="d">FY 25</p>\n</div>');
    const replay = pipeline(first.document, [{
      op: 'set_custom_code', elementId,
      code: { html: el?.code?.html ?? '', css: el?.code?.css ?? '', js: el?.code?.js ?? '' },
    }]);
    const again = replay.document.slides[0].elements.find((e) => e.id === elementId);
    expect(again?.code?.html).toBe(el?.code?.html);
    expect(again?.code?.css).toBe(el?.code?.css);
    expect(validatePresentation(replay.document).valid).toBe(true);
  });
});

describe('D — combined edit keeps ids and formatting', () => {
  it('rewrites html + css + js together in one batch', () => {
    const { base, slideId } = baseSceneDoc();
    const html =
      '<section class="scene"><h1 data-r1-id="title-main" class="headline">Quarter 3 + 4</h1>' +
      '<footer class="foot">Board summary</footer></section>';
    const res = pipeline(base, [{
      op: 'set_slide_source', slideId,
      source: {
        html,
        css: `${GENERATED_CSS}.foot{position:absolute;bottom:48px;left:96px;font-size:20px}`,
        js: GENERATED_JS,
      },
      narrative: { role: 'overview', keyMessage: 'Record year' },
    }]);
    const src = res.document.slides[0].source;
    expect(src?.html).toContain('data-r1-id="title-main"');
    expect(src?.html).toContain('\n  <footer class="foot">Board summary</footer>\n');
    expect(src?.css).toContain('.foot {\n  position: absolute;\n  bottom: 48px;');
    expect(res.document.slides[0].narrative?.role).toBe('overview');
    expect(src?.sourceVersion).toBe(2);
    expect(validatePresentation(res.document).valid).toBe(true);
  });

  it('shows the scene excerpts in the next turn context', () => {
    const { base } = baseSceneDoc();
    const ctx = buildAgentContext(base, { slideId: base.slides[0].id, elementIds: [] });
    const meta = ctx.currentSlide?.source;
    expect(meta?.css).toContain('padding: 96px');
    expect(meta?.html).toContain('<li class="kpi">Sales 4.2M</li>');
    expect(meta?.truncated).toBe(false);
  });
});

describe('E — save/reopen keeps the formatting byte-exact', () => {
  it('survives JSON serialize → parse → migrate → validate unchanged', () => {
    const { base } = baseSceneDoc();
    const reopened = migratePresentation(JSON.parse(JSON.stringify(base)) as Presentation);
    const source = reopened.slides[0].source;
    const orig = base.slides[0].source;
    expect(source?.html).toBe(orig?.html);
    expect(source?.css).toBe(orig?.css);
    expect(source?.js).toBe(orig?.js);
    expect(source?.sourceVersion).toBe(orig?.sourceVersion);
    expect(validatePresentation(reopened).valid).toBe(true);
  });
});

describe('F — export and render regressions', () => {
  it('the exported standalone html carries the formatted scene verbatim', () => {
    const { base } = baseSceneDoc();
    const exported = exportStandaloneHtml(base);
    expect(exported).toContain('<section class="scene">');
    expect(exported).toContain('\n    <li class="kpi">Sales 4.2M</li>');
    expect(exported).toContain('font-size: 88px');
  });

  it('the rendered slide includes the formatted, scoped scene', () => {
    const { base } = baseSceneDoc();
    const html = renderSlide(base.slides[0], 0);
    const scope = slideSourceScope(base.slides[0].id);
    expect(html).toContain(`.${scope} .headline {\n  font-size: 88px;`);
    expect(html).toContain('\n    <li class="kpi">Sales 4.2M</li>');
  });
});

describe('G — error handling and inspection boundaries', () => {
  it('a script that is not syntax-clean aborts the batch with the doc unchanged', () => {
    const { base, slideId } = baseSceneDoc();
    const before = JSON.stringify(base);
    const res = runPipeline(base, [
      AgentOpSchema.parse({ op: 'set_slide_source', slideId, source: { html: '<p>skip</p>', css: '', js: ' function (' } }),
    ], slideId, false) as { ok: false; errors: { message: string }[] };
    expect(res.ok).toBe(false);
    expect(res.errors[0]?.message).toMatch(/syntax error/i);
    expect(JSON.stringify(base)).toBe(before);
  });

  it('the script policy fails through the pipeline, not just the command', () => {
    const { base, slideId } = baseSceneDoc();
    const res = runPipeline(base, [
      AgentOpSchema.parse({ op: 'set_slide_source', slideId, source: { html: '<p>x</p>', css: '', js: "fetch('https://evil.test')" } }),
    ], slideId, false) as { ok: false; errors: { message: string }[] };
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors[0].message).toMatch(/may not use/i);
  });

  it('non-code fields are rejected before they reach a document', () => {
    expect(() => AgentOpSchema.parse({
      op: 'set_slide_source', slideId: 'x',
      source: { html: '<p>x</p>', css: '', js: 'x()', smuggled: '<script>' },
    })).toThrow();
  });

  it('legitimately short code is never rejected by the one-line heuristics', () => {
    const problems = inspectDesign({
      html: '<div class="scene">x</div>',
      css: '.s{position:absolute;inset:0}',
      js: 'let a=1;',
    });
    expect(problems.ok).toBe(true);
  });

  it('a large one-line design artifact is refused; the formatted one passes', () => {
    const compactHtml =
      '<section class="scene">' +
      Array.from({ length: 14 }, (_, i) => `<div class="card"><h3 class="t">Label ${i}</h3><p class="d">Detail for card ${i} is one fragment</p></div>`).join('') +
      '</section>';
    const compactCss =
      '.scene{position:absolute;inset:0;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:16px;padding:96px;color:#111;background:#fafafa}' +
      Array.from({ length: 14 }, (_, i) => `.card${i}{padding:16px;border:1px solid #dddddd;border-radius:12px;background:#ffffff;font-size:24px;color:#333333;}`).join('');
    expect(compactHtml.length).toBeGreaterThan(600);
    expect(compactCss.length).toBeGreaterThan(800);
    expect(compactHtml.includes('\n')).toBe(false);

    const artifact = parseDesignArtifact({
      plan: {
        purpose: 'report Q3 numbers', slidePurpose: 'orient the board',
        contentShape: 'quantitative', composition: 'asymmetric-hero',
        visualEvidence: 'one oversized numeral anchored left',
        visualDirection: 'editorial', palette: ['#111111', '#f5f5f5'],
        typeScale: '96 / 24 / 16 px', layoutStructure: ['numeral left', 'numbers right'],
        hierarchy: 'numeral, numbers', spacingSystem: '96px margins',
        backgroundTreatment: 'flat paper', alignmentSystem: 'left axis only',
        dominantVisual: 'the oversized numeral', informationDensity: 'low',
        compositionStrategy: 'numeral anchors the read', motion: 'static, no animation',
        notThis: 'not a bullet list',
      },
      design: { html: compactHtml, css: compactCss, js: '' },
      summary: ['one line'],
    });
    const formatted = formatCodeWithinLimits(artifact.design, SLIDE_SOURCE_LIMITS);
    expect(inspectDesign(formatted).ok).toBe(true);
    // The same artifact kept on one line must be refused.
    const refused = inspectDesign({ html: compactHtml, css: compactCss, js: '' });
    expect(refused.ok).toBe(false);
    expect(refused.problems.join('\n')).toMatch(/single (unbroken )?line/);
  });

  it('a long inline-only SVG scene is not refused for being one line', () => {
    // Inline artwork legitimately stays on one line: inserting whitespace
    // between inline nodes would change the render. The formatter preserves
    // it, so the inspection must not demand a reflow that cannot happen.
    const scene =
      '<section class="scene"><svg viewBox="0 0 1280 720" xmlns="http://www.w3.org/2000/svg">' +
      Array.from({ length: 40 }, (_, i) => `<path d="M${i * 12} 620 L${i * 12} ${500 - i}" stroke="#047857" fill="none"/>`).join('') +
      '<text x="96" y="120" font-size="64" fill="#1c1917">Revenue by region</text></svg></section>';
    expect(scene.length).toBeGreaterThan(600);
    expect(scene.includes('\n')).toBe(false);
    expect(formatHtmlBlock(scene)).toBe(scene); // nothing safe to reflow
    expect(inspectDesign({ html: scene, css: '', js: '' }).ok).toBe(true);
  });

  it('a style-flavoured design request edits in place; a redesign replaces', () => {
    expect(isRestyleIntent('make the headline bigger and change the accent colour', true)).toBe(true);
    expect(isRestyleIntent('improve the spacing and typography on this slide', true)).toBe(true);
    expect(isRestyleIntent('redesign this slide as an infographic', true)).toBe(false);
    expect(isRestyleIntent('give me a different layout', true)).toBe(false);
    expect(isRestyleIntent('make the headline bigger', false)).toBe(false);
    const prompt = buildDesignUserPrompt({
      intent: 'improve the spacing', previous: 'current html:\n<section>…</section>', restyle: true,
    });
    expect(prompt).toMatch(/EDIT THE EXISTING DESIGN IN PLACE/);
    expect(prompt).toMatch(/never append override rules/);
    const redesign = buildDesignUserPrompt({
      intent: 'redesign this slide', previous: 'current html:\n<section>…</section>',
    });
    expect(redesign).toMatch(/REPLACING/);
    expect(redesign).toMatch(/Previous design: current html:\n<section>…<\/section>/);
  });

  it('formatting respects the slide-source limits deterministically', () => {
    // Formatting can only grow a document. When the formatted form would
    // exceed a field limit, the RAW value ships unchanged — no crash, no
    // silent truncation, and the op stays within the schema bounds.
    const raw = `<section class="scene">${'<p>x</p>'.repeat(12000)}</section>`;
    expect(raw.length).toBeGreaterThan(SLIDE_SOURCE_LIMITS.html / 2);
    expect(raw.length).toBeLessThanOrEqual(SLIDE_SOURCE_LIMITS.html);
    const out = formatCodeWithinLimits({ html: raw, css: '', js: '' }, SLIDE_SOURCE_LIMITS);
    expect(out.html).toBe(raw); // fell back to the validated raw value
  });
});
