// ─── Render-verification fixtures: real decks, built by the real pipeline ───
// Every slide below is produced by `runPipeline` — the same validate →
// translate → apply path the agent route and the client `apply` action use —
// so the harness inspects the documents R1 actually builds, not hand-made DOM.
//
// The deck is deliberately mixed: authored HTML scenes, structured elements,
// a finite reveal, a blank slide, a missing asset, overflow, clipping, a theme
// background and several `slideRef`-created slides. One run of the browser
// harness then has to tell the good slides from the broken ones.

import { createPresentation, textFromString, type Presentation, type TextContent } from '@/lib/presentations/schema';
import type { AgentOp } from '@/lib/presentations/agent/ops-schema';
import { runPipeline } from '@/lib/presentations/agent/pipeline';

export type Expectation = 'ok' | 'blank' | 'asset-missing' | 'content-outside-viewport' | 'clipped';

export interface Scenario {
  key: string;
  /** Slide name set by the build, used to find the generated id. */
  name: string;
  expect: Expectation;
  note: string;
}

/** Rich text with a real font size — the pipeline only carries a text patch. */
function text(value: string, fontSize: number, overflow: 'visible' | 'hidden' = 'visible'): TextContent {
  const base = textFromString(value);
  return {
    ...base,
    overflow,
    paragraphs: base.paragraphs.map((p) => ({
      ...p,
      runs: p.runs.map((r) => ({ ...r, fontSize })),
    })),
  };
}

export const SCENARIOS: Scenario[] = [
  { key: 'opening', name: 'Opening', expect: 'ok', note: 'structured heading on a white slide' },
  { key: 'hero', name: 'HTML hero', expect: 'ok', note: 'authored scene with a finite reveal' },
  { key: 'structured', name: 'Structured slide', expect: 'ok', note: 'heading, body and a painted shape' },
  { key: 'empty', name: 'Intentionally empty', expect: 'blank', note: 'no text, media, shapes or background' },
  { key: 'missing', name: 'Missing asset', expect: 'asset-missing', note: 'authored <img> that 404s' },
  { key: 'overflow', name: 'Overflow', expect: 'content-outside-viewport', note: 'heading past the right edge' },
  { key: 'clipped', name: 'Clipped', expect: 'clipped', note: 'fixed-height box with overflow hidden' },
  { key: 'theme', name: 'Theme background', expect: 'ok', note: 'deliberately empty content, painted theme' },
  { key: 'multi-a', name: 'Section A', expect: 'ok', note: 'slideRef-created, structured' },
  { key: 'multi-b', name: 'Section B', expect: 'ok', note: 'slideRef-created, authored' },
];

const HERO_HTML = [
  '<div class="hero">',
  '  <p class="eyebrow">R1 · rendered verification</p>',
  '  <h1>Authored scene</h1>',
  '  <p class="lede">This sentence is invisible at t=0 and opaque once the reveal finishes.</p>',
  '</div>',
].join('\n');

const HERO_CSS = [
  '.hero { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center;',
  '  gap: 18px; padding: 96px; background: #101828; color: #ffffff; opacity: 0;',
  '  animation: heroReveal 900ms ease-out 0ms 1 forwards; }',
  '.hero .eyebrow { margin: 0; font-size: 22px; letter-spacing: 0.18em; text-transform: uppercase; color: #93c5fd; }',
  '.hero h1 { margin: 0; font-size: 76px; line-height: 1.05; }',
  '.hero .lede { margin: 0; font-size: 28px; line-height: 1.4; color: #cbd5e1; max-width: 880px; }',
  '@keyframes heroReveal { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: none; } }',
].join('\n');

const MISSING_HTML = '<img class="missing" src="/media/does-not-exist.png" alt="">';
const MISSING_CSS = '.missing { width: 520px; height: 300px; margin: 96px; object-fit: cover; }';

const SECTION_B_HTML = [
  '<div class="b">',
  '  <h2>Section B</h2>',
  '  <p>Second slide created from a slideRef in the same batch.</p>',
  '</div>',
].join('\n');

const SECTION_B_CSS = [
  '.b { position: absolute; inset: 0; padding: 96px; display: flex; flex-direction: column; gap: 16px;',
  '  background: #f8fafc; color: #0f172a; }',
  '.b h2 { margin: 0; font-size: 64px; }',
  '.b p { margin: 0; font-size: 28px; color: #334155; }',
].join('\n');

export const BUILD_OPS: AgentOp[] = [
  // ── 1. structured opening ──
  { op: 'create_slide', ref: 'opening', name: 'Opening' },
  {
    op: 'add_element', slideRef: 'opening', kind: 'heading', ref: 'opening-title',
    x: 96, y: 140, w: 1000, h: 160,
    props: { text: text('Rendered verification', 64) },
  },
  // ── 2. authored scene with a finite reveal ──
  { op: 'create_slide', ref: 'hero', name: 'HTML hero' },
  {
    op: 'set_slide_source', slideRef: 'hero',
    source: { html: HERO_HTML, css: HERO_CSS, js: '' },
    narrative: { purpose: 'Prove a settled reveal is inspected, not an early frame' },
  },
  // ── 3. structured slide ──
  { op: 'create_slide', ref: 'structured', name: 'Structured slide' },
  {
    op: 'add_element', slideRef: 'structured', kind: 'heading', ref: 'structured-title',
    x: 96, y: 96, w: 900, h: 130,
    props: { text: text('Structured heading', 56) },
  },
  {
    op: 'add_element', slideRef: 'structured', kind: 'paragraph', ref: 'structured-body',
    x: 96, y: 250, w: 760, h: 120,
    props: { text: text('Native elements, measured on a real 1280x720 stage.', 28) },
  },
  {
    op: 'add_element', slideRef: 'structured', kind: 'rounded-rect', ref: 'structured-shape',
    x: 880, y: 96, w: 300, h: 220,
    props: { appearance: { fill: '#0f766e' } },
  },
  // ── 4. intentionally empty ──
  { op: 'create_slide', ref: 'empty', name: 'Intentionally empty' },
  // ── 5. missing asset ──
  { op: 'create_slide', ref: 'missing', name: 'Missing asset' },
  {
    op: 'set_slide_source', slideRef: 'missing',
    source: { html: MISSING_HTML, css: MISSING_CSS, js: '' },
  },
  // ── 6. overflow past the right edge ──
  { op: 'create_slide', ref: 'overflow', name: 'Overflow' },
  {
    op: 'add_element', slideRef: 'overflow', kind: 'heading', ref: 'overflow-title',
    x: 1120, y: 260, w: 760, h: 150,
    props: { text: text('This headline runs past the right edge', 48) },
  },
  // ── 7. clipped inside a fixed-height box ──
  { op: 'create_slide', ref: 'clipped', name: 'Clipped' },
  {
    op: 'add_element', slideRef: 'clipped', kind: 'heading', ref: 'clipped-title',
    x: 96, y: 96, w: 520, h: 70,
    props: { text: text('A long headline that cannot possibly fit inside a seventy pixel tall box with overflow hidden', 40, 'hidden') },
  },
  // ── 8. theme background, no content ──
  { op: 'create_slide', ref: 'theme', name: 'Theme background' },
  // The op only carries `slideId`; in-batch refs resolve through the same
  // scope, exactly as a model echoing a context id would.
  { op: 'set_slide_background', slideId: 'theme', fill: '#0b1020' },
  // ── 9-10. more slideRef-created slides ──
  { op: 'create_slide', ref: 'multi-a', name: 'Section A' },
  {
    op: 'add_element', slideRef: 'multi-a', kind: 'heading', ref: 'multi-a-title',
    x: 96, y: 96, w: 900, h: 140,
    props: { text: text('Section A', 60) },
  },
  {
    op: 'add_element', slideRef: 'multi-a', kind: 'paragraph', ref: 'multi-a-body',
    x: 96, y: 270, w: 820, h: 120,
    props: { text: text('Created from a slideRef in the same batch.', 28) },
  },
  { op: 'create_slide', ref: 'multi-b', name: 'Section B' },
  {
    op: 'set_slide_source', slideRef: 'multi-b',
    source: { html: SECTION_B_HTML, css: SECTION_B_CSS, js: '' },
  },
];

export interface BuiltDeck {
  deck: Presentation;
  operations: AgentOp[];
  /** Scenario key → generated slide id. */
  slideIds: Record<string, string>;
  order: string[];
}

/** Build the fixture deck through the pipeline that ships presentations. */
export function buildDeck(): BuiltDeck {
  const empty = createPresentation('Render verification harness');
  const result = runPipeline(empty, BUILD_OPS, '');
  if (!result.ok) {
    throw new Error(`fixture build failed: ${JSON.stringify(result.errors)}`);
  }
  const deck = result.document;
  const slideIds: Record<string, string> = {};
  for (const scenario of SCENARIOS) {
    const slide = deck.slides.find((s) => s.name === scenario.name);
    if (!slide) throw new Error(`fixture slide "${scenario.name}" was not created`);
    slideIds[scenario.key] = slide.id;
  }
  return { deck, operations: BUILD_OPS, slideIds, order: deck.slides.map((s) => s.id) };
}