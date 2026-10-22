// ─── Multi-slide workflow: independent, editable, persistent slides ──────────
// Regression suite for the "one overwritten slide" defect. A request for N
// slides must produce N independent slides with unique ids; creating or
// editing one slide must never replace another; a deck must survive save and
// reopen; retries must not duplicate work; and legacy documents must stay
// readable. Every scenario runs through the same ops pipeline the API uses
// (runPipeline → translateOp → applyCommand, whole-batch atomic).
import { describe, expect, it } from 'vitest';
import { applyCommand } from '../ops';
import { createPresentation } from '../schema';
import type { Presentation } from '../schema';
import { parsePortableDocument } from '../portable';
import { validatePresentation } from '../validator';
import { runPipeline } from './pipeline';
import type { AgentOp } from './ops-schema';
import { inspectRequirements } from './requirements';

const textOf = (s: string) => ({
  paragraphs: [{ id: '', runs: [{ text: s, weight: 'normal' as const, italic: false, underline: false }] }],
  alignment: 'start' as const, lineHeight: 1.2, letterSpacing: 0, overflow: 'visible' as const, autoFit: false,
});

/** A starter deck: one slide carrying both native content and a scene. */
function starter(): Presentation {
  let doc = createPresentation('Deck');
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'Title' } });
  const slideId = doc.slides[0].id;
  doc = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId, kind: 'heading', x: 96, y: 96, w: 640, h: 96 } });
  doc = applyCommand(doc, {
    type: 'set_slide_source', label: 's',
    payload: { slideId, source: { html: '<section class="scene"><h1>Opening scene</h1></section>', css: '', js: '' } },
  });
  return doc;
}

/** Batch that reuses the starter slide as #1 and creates slides 2–4. */
function fourSlideBatch(): AgentOp[] {
  return [
    { op: 'create_slide', ref: 's2', name: 'Second' },
    { op: 'set_slide_source', slideRef: 's2', source: { html: '<section class="scene"><h1>Second scene</h1></section>', css: '', js: '' } },
    { op: 'create_slide', ref: 's3', name: 'Third' },
    { op: 'set_slide_source', slideRef: 's3', source: { html: '<section class="scene"><h1>Third scene</h1></section>', css: '', js: '' } },
    { op: 'create_slide', ref: 's4', name: 'Fourth' },
    { op: 'set_slide_source', slideRef: 's4', source: { html: '<section class="scene"><h1>Fourth scene</h1></section>', css: '', js: '' } },
  ];
}

function buildFour(): ReturnType<typeof runPipeline> {
  const doc = starter();
  return runPipeline(doc, fourSlideBatch(), doc.slides[0].id, false);
}

function expectOk(res: ReturnType<typeof runPipeline>): Presentation {
  expect(res.ok, res.ok ? '' : JSON.stringify(res.errors)).toBe(true);
  if (!res.ok) throw new Error('pipeline failed');
  return res.document;
}

describe('a four-slide request produces four independent slides', () => {
  it('creates four distinct slides, each keeping its own content', () => {
    const doc = expectOk(buildFour());
    expect(doc.slides).toHaveLength(4);
    // Four DISTINCT slides: unique ids, four different scenes, no overwrite.
    expect(new Set(doc.slides.map((s) => s.id)).size).toBe(4);
    const scenes = doc.slides.map((s) => s.source?.html ?? '');
    expect(new Set(scenes).size).toBe(4);
    expect(scenes[0]).toContain('Opening scene');
    expect(scenes[1]).toContain('Second scene');
    expect(scenes[2]).toContain('Third scene');
    expect(scenes[3]).toContain('Fourth scene');
    expect(validatePresentation(doc).valid).toBe(true);
  });

  it('gives every created slide a unique, valid id', () => {
    const doc = expectOk(buildFour());
    const ids = doc.slides.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]+$/);
    // The document validator also refuses duplicate ids outright.
    const dupe = { ...doc, slides: [doc.slides[0], { ...doc.slides[1], id: doc.slides[0].id }] };
    expect(validatePresentation(dupe as Presentation).valid).toBe(false);
  });

  it('does not erase slide 1 when slide 2 is created', () => {
    const base = starter();
    const before = JSON.stringify(base.slides[0]);
    const res = runPipeline(base, [
      { op: 'create_slide', ref: 's2', name: 'Second' },
      { op: 'set_slide_source', slideRef: 's2', source: { html: '<section class="scene"><h1>Second scene</h1></section>', css: '', js: '' } },
      { op: 'add_element', slideRef: 's2', kind: 'paragraph', ref: 'p2', props: { text: textOf('Body copy for slide two') } },
    ], base.slides[0].id, false);
    const doc = expectOk(res);
    expect(doc.slides).toHaveLength(2);
    // Slide 1 is byte-identical: its heading and its scene both survived.
    expect(JSON.stringify(doc.slides[0])).toBe(before);
    expect(doc.slides[1].source?.html).toContain('Second scene');
    expect(doc.slides[1].elements[0].text?.paragraphs[0].runs[0].text).toBe('Body copy for slide two');
  });

  it('leaves the other slides untouched when slide 3 is edited', () => {
    const built = expectOk(buildFour());
    const others = [0, 1, 3].map((i) => JSON.stringify(built.slides[i]));
    // Put an element on slide 3, then edit it in a separate transaction.
    const withText = expectOk(runPipeline(built, [
      { op: 'add_element', slideId: built.slides[2].id, kind: 'heading', ref: 'h3', props: { text: textOf('Original third') } },
    ], built.slides[0].id, false));
    const target = withText.slides[2].elements[0].id;
    const doc = expectOk(runPipeline(withText, [
      { op: 'update_text', slideId: withText.slides[2].id, elementId: target, text: textOf('Edited third') },
    ], withText.slides[0].id, false));
    expect(doc.slides[2].elements[0].text?.paragraphs[0].runs[0].text).toBe('Edited third');
    // Slides 1, 2 and 4 are unchanged — editing one slide never replaces another.
    expect(JSON.stringify(doc.slides[0])).toBe(others[0]);
    expect(JSON.stringify(doc.slides[1])).toBe(others[1]);
    expect(JSON.stringify(doc.slides[3])).toBe(others[2]);
  });

  it('reorders slides without touching their content', () => {
    const built = expectOk(buildFour());
    const last = built.slides[3];
    const doc = expectOk(runPipeline(built, [
      { op: 'reorder_slide', slideId: last.id, toIndex: 0 },
    ], built.slides[0].id, false));
    expect(doc.slides[0].id).toBe(last.id);
    expect(doc.slides).toHaveLength(4);
    expect(doc.slides.map((s) => s.id)).toEqual([last.id, built.slides[0].id, built.slides[1].id, built.slides[2].id]);
    // Every slide kept its scene — reorder moves slides, it never rewrites them.
    for (let i = 0; i < 4; i += 1) {
      const original = [last, built.slides[0], built.slides[1], built.slides[2]][i];
      expect(doc.slides[i].source?.html).toBe(original.source?.html);
      expect(JSON.stringify(doc.slides[i].elements)).toBe(JSON.stringify(original.elements));
    }
  });

  it('deletes one slide and preserves the rest', () => {
    const built = expectOk(buildFour());
    const doomed = built.slides[1];
    const keep = [0, 2, 3].map((i) => JSON.stringify(built.slides[i]));
    const doc = expectOk(runPipeline(built, [
      { op: 'delete_slide', slideId: doomed.id },
    ], built.slides[0].id, false));
    expect(doc.slides).toHaveLength(3);
    expect(doc.slides.some((s) => s.id === doomed.id)).toBe(false);
    [0, 1, 2].forEach((i) => expect(JSON.stringify(doc.slides[i])).toBe(keep[i]));
  });

  it('survives save and reopen with every slide intact', () => {
    const doc = expectOk(buildFour());
    // The same round trip a .r1presentation export → import performs.
    const reopened = parsePortableDocument(JSON.parse(JSON.stringify(doc)));
    expect(reopened.ok, reopened.ok ? '' : reopened.error).toBe(true);
    if (!reopened.ok) return;
    expect(reopened.doc.slides).toHaveLength(4);
    expect(reopened.doc.slides.map((s) => s.id)).toEqual(doc.slides.map((s) => s.id));
    expect(reopened.doc.slides.map((s) => s.source?.html)).toEqual(doc.slides.map((s) => s.source?.html));
    // Deep equality, not string equality: re-parsing normalises key order but
    // the content must be identical.
    expect(reopened.doc.slides.map((s) => s.elements)).toEqual(doc.slides.map((s) => s.elements));
    expect(validatePresentation(reopened.doc).valid).toBe(true);
  });

  it('verifies the requested slide count against the deck that was built', () => {
    const four = expectOk(buildFour());
    const reqs = ['Create a presentation with four slides about physics'];
    expect(inspectRequirements(four, reqs).unmet).toEqual([]);
    const three = { ...four, slides: four.slides.slice(0, 3) };
    const report = inspectRequirements(three as Presentation, reqs);
    expect(report.unmet).toHaveLength(1);
    expect(report.unmet[0]).toContain('4 slides');
    expect(report.unmet[0]).toContain('the deck has 3');
    // Digits and hyphens are read the same way.
    expect(inspectRequirements(four, ['Build a 4-slide deck']).unmet).toEqual([]);
    expect(inspectRequirements(three as Presentation, ['Build a 4-slide deck']).unmet).toHaveLength(1);
  });
});

describe('retries never duplicate slides', () => {
  it('aborts the whole batch when one op fails, leaving the deck unchanged', () => {
    const base = starter();
    const before = JSON.stringify(base);
    const res = runPipeline(base, [
      ...fourSlideBatch(),
      { op: 'set_slide_source', slideId: 'slide-does-not-exist', source: { html: '<section class="scene"><h1>x</h1></section>', css: '', js: '' } },
    ], base.slides[0].id, false);
    expect(res.ok).toBe(false);
    // No partial commit: the failed attempt created nothing.
    expect(JSON.stringify(base)).toBe(before);
    // The corrected retry then lands exactly four slides — not four plus the
    // partial batch from the failed attempt.
    const doc = expectOk(runPipeline(base, fourSlideBatch(), base.slides[0].id, false));
    expect(doc.slides).toHaveLength(4);
  });

  it('produces the same slide ids on every replay of the same batch', () => {
    const base = starter();
    const first = expectOk(runPipeline(base, fourSlideBatch(), base.slides[0].id, false));
    const second = expectOk(runPipeline(base, fourSlideBatch(), base.slides[0].id, false));
    // Replay stability is what lets the client re-validate previewed
    // operations: the same batch from the same base must resolve to the same
    // slides, so a retry cannot duplicate them.
    expect(second.slides.map((s) => s.id)).toEqual(first.slides.map((s) => s.id));
    expect(second.slides).toHaveLength(4);
  });

  it('rejects a duplicated ref inside one batch instead of merging slides', () => {
    const base = starter();
    const before = JSON.stringify(base);
    const res = runPipeline(base, [
      { op: 'create_slide', ref: 's1', name: 'A' },
      { op: 'create_slide', ref: 's1', name: 'B' },
    ], base.slides[0].id, false);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.errors[0].message).toMatch(/Duplicate slide ref/);
    // The failed batch changed nothing: the deck is exactly what it was.
    expect(JSON.stringify(base)).toBe(before);
  });

  it('creates a NEW slide when a later batch reuses an old ref (no adoption)', () => {
    const base = starter();
    const batch: AgentOp[] = [
      { op: 'create_slide', ref: 's1', name: 'First batch' },
      { op: 'set_slide_source', slideRef: 's1', source: { html: '<section class="scene"><h1>Batch one</h1></section>', css: '', js: '' } },
    ];
    const first = expectOk(runPipeline(base, batch, base.slides[0].id, false));
    const created = first.slides[1];
    // A second, independent request that happens to use the same ref must not
    // adopt (and then overwrite) the slide the first batch created.
    const retry = expectOk(runPipeline(first, [
      { op: 'create_slide', ref: 's1', name: 'Second batch' },
      { op: 'set_slide_source', slideRef: 's1', source: { html: '<section class="scene"><h1>Batch two</h1></section>', css: '', js: '' } },
    ], first.slides[0].id, false));
    expect(retry.slides).toHaveLength(3);
    // The first batch's slide keeps its identity and its scene untouched…
    expect(retry.slides[1].id).toBe(created.id);
    expect(retry.slides[1].source?.html).toContain('Batch one');
    // …and the new batch's slide gets a NEW id (disambiguated, never adopted).
    expect(retry.slides[2].id).not.toBe(created.id);
    expect(retry.slides[2].source?.html).toContain('Batch two');
  });

  it('rejects an explicit duplicate slide id at the command layer', () => {
    const base = starter();
    const taken = base.slides[0].id;
    expect(() => applyCommand(base, { type: 'create_slide', label: 'x', payload: { slideId: taken } }))
      .toThrow(/Duplicate slide id/);
    expect(base.slides).toHaveLength(1);
  });
});

describe('legacy presentations stay readable and editable', () => {
  function legacyV1(): Record<string, unknown> {
    let doc = createPresentation('Legacy deck');
    doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });
    doc = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId: doc.slides[0].id, kind: 'heading', x: 96, y: 96, w: 640, h: 96 } });
    const raw = JSON.parse(JSON.stringify(doc)) as Record<string, unknown>;
    raw.schemaVersion = 1; // pre-v3 document: no source, no narrative
    return raw;
  }

  it('opens a v1 document through the same gates as any saved file', () => {
    const res = parsePortableDocument(legacyV1());
    expect(res.ok, res.ok ? '' : res.error).toBe(true);
    if (!res.ok) return;
    expect(res.doc.schemaVersion).toBe(3);
    expect(res.doc.slides).toHaveLength(1);
    expect(res.doc.slides[0].source).toBeUndefined(); // legacy slides stay native-only
    expect(res.doc.slides[0].elements).toHaveLength(1);
    expect(validatePresentation(res.doc).valid).toBe(true);
  });

  it('accepts multi-slide agent edits on a migrated legacy deck', () => {
    const res = parsePortableDocument(legacyV1());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const legacy = res.doc;
    const legacySlide = JSON.stringify(legacy.slides[0]);
    const built = expectOk(runPipeline(legacy, [
      { op: 'create_slide', ref: 's2', name: 'New' },
      { op: 'set_slide_source', slideRef: 's2', source: { html: '<section class="scene"><h1>Added scene</h1></section>', css: '', js: '' } },
    ], legacy.slides[0].id, false));
    expect(built.slides).toHaveLength(2);
    // The legacy slide itself is untouched by the new slide's creation.
    expect(JSON.stringify(built.slides[0])).toBe(legacySlide);
    expect(built.slides[1].source?.html).toContain('Added scene');
    expect(validatePresentation(built).valid).toBe(true);
    // …and the result still round-trips through save/reopen.
    const reopened = parsePortableDocument(JSON.parse(JSON.stringify(built)));
    expect(reopened.ok).toBe(true);
  });
});
