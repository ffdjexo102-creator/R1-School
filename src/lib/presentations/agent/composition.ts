// ─── R1 Presentation Agent: composition strategy ────────────────────────────
// What the content IS decides what the slide LOOKS LIKE.
//
// The failure this module exists to prevent: a model reads a request, writes a
// title, writes three paragraphs, wraps them in containers and calls it a
// slide. That is a document with HTML around it. A presentation designer looks
// at the same content and asks a different first question — "is this a
// process? a comparison? a number that deserves to be huge?" — and that answer
// chooses the composition, which then chooses the typography and spacing.
//
// These are strategies, not templates: `flow` for a process and `timeline` for
// a chronology are genuinely different drawings, and two unrelated slides must
// not come out looking like the same card grid with different words.

// ─── What the content is ─────────────────────────────────────────────────────

export interface ContentShape {
  id: string;
  label: string;
  /** How to recognise it in a request. */
  signal: string;
  /** Compositions that actually express it, best first. */
  compositions: string[];
}

export const CONTENT_SHAPES: ContentShape[] = [
  {
    id: 'process',
    label: 'Process / flow',
    signal: 'stages that transform something, a cycle, a pipeline, "how it works"',
    compositions: ['flow', 'sequence-steps', 'diagram'],
  },
  {
    id: 'chronology',
    label: 'Chronology',
    signal: 'dates, eras, history, roadmap, "over time"',
    compositions: ['timeline', 'sequence-steps'],
  },
  {
    id: 'comparison',
    label: 'Comparison',
    signal: 'A vs B, trade-offs, options, before/after, pros and cons',
    compositions: ['comparison-grid', 'grouped-set', 'data-panel'],
  },
  {
    id: 'quantitative',
    label: 'Quantitative',
    signal: 'a few numbers that carry the message, KPIs, results, targets',
    compositions: ['metric-stage', 'data-panel', 'grouped-set'],
  },
  {
    id: 'relationship',
    label: 'Relationship',
    signal: 'parts of a whole, dependencies, hierarchy, who connects to what',
    compositions: ['diagram', 'flow'],
  },
  {
    id: 'sequence',
    label: 'Ordered steps',
    signal: 'instructions, "first/then/finally", a recipe, a procedure',
    compositions: ['sequence-steps', 'flow', 'timeline'],
  },
  {
    id: 'concept',
    label: 'Single concept',
    signal: 'one idea to make memorable: a definition, a principle, a thesis',
    compositions: ['focal-metaphor', 'asymmetric-hero', 'editorial-quote'],
  },
  {
    id: 'quote',
    label: 'Quote / statement',
    signal: 'something someone said, a manifesto line, a pull-quote',
    compositions: ['editorial-quote', 'focal-metaphor'],
  },
  {
    id: 'collection',
    label: 'Parallel ideas',
    signal: 'several short, equal-weight points, features, rules, tips',
    compositions: ['grouped-set', 'comparison-grid', 'asymmetric-hero'],
  },
  {
    id: 'narrative',
    label: 'Narrative / argument',
    signal: 'a story or a reasoned case told in sentences',
    compositions: ['asymmetric-hero', 'editorial-quote', 'section-break'],
  },
  {
    id: 'statement',
    label: 'Section divider / claim',
    signal: 'a chapter break, a headline claim, a transition',
    compositions: ['section-break', 'focal-metaphor'],
  },
];

// ─── The composition itself ──────────────────────────────────────────────────

export interface Composition {
  id: string;
  label: string;
  /** What the audience literally sees. */
  drawing: string;
  /** How the composition must be built to read as that drawing. */
  structure: string;
}

export const COMPOSITIONS: Composition[] = [
  {
    id: 'flow',
    label: 'Process / flow',
    drawing: 'connected stages moving left→right (or a cycle), with the links visible',
    structure: '3–6 nodes joined by arrows or connectors; each node carries a short label and one line of support; the connectors are drawn (inline SVG or CSS), not implied by whitespace',
  },
  {
    id: 'timeline',
    label: 'Timeline',
    drawing: 'a time axis with dated markers hanging off it',
    structure: 'one explicit axis (rule or rail) with 3–6 markers; each marker shows a date/phase label and a short event; alternate above/below or a consistent hang so the axis stays legible',
  },
  {
    id: 'comparison-grid',
    label: 'Structured comparison',
    drawing: 'aligned columns/rows that let the eye compare across',
    structure: '2–3 lanes sharing the same row structure so each attribute lines up horizontally; a header per lane; differences emphasised, not just listed',
  },
  {
    id: 'metric-stage',
    label: 'Metric stage',
    drawing: 'numbers as the hero, with labels and context subordinate to them',
    structure: 'oversized numerals (the dominant type size on the slide), a unit/label under each, and one line of interpretation; never a paragraph next to the numbers',
  },
  {
    id: 'diagram',
    label: 'Diagram',
    drawing: 'nodes and edges showing how things relate',
    structure: 'a hub/spoke, an orbit, or a hierarchy with explicit edges; labels sit on or beside nodes; inline SVG for the edges',
  },
  {
    id: 'sequence-steps',
    label: 'Numbered sequence',
    drawing: 'a progression of numbered beats the eye follows in order',
    structure: 'large step numerals as anchors, each with a short title and one supporting line; consistent vertical or horizontal rhythm',
  },
  {
    id: 'focal-metaphor',
    label: 'Focal composition',
    drawing: 'one dominant visual idea carrying the slide, content arranged around it',
    structure: 'a single large visual anchor (SVG/CSS form, oversized glyph, or shape field) plus supporting type set small and quiet against it',
  },
  {
    id: 'editorial-quote',
    label: 'Editorial quote',
    drawing: 'a typographic statement with real editorial weight',
    structure: 'large quotation mark or rule, the quote set large with controlled measure, attribution on a separate optical level',
  },
  {
    id: 'grouped-set',
    label: 'Grouped set',
    drawing: 'a deliberate field of equal-weight items',
    structure: '3–6 tiles/panels on a real grid with shared geometry; each tile is short; the count must be justified by the content — never padded to fill space',
  },
  {
    id: 'asymmetric-hero',
    label: 'Asymmetric hero',
    drawing: 'a dominant statement on one axis with support offset against it',
    structure: 'an off-centre split (e.g. 60/40) with a clear axis; the hero type is unambiguous and the support column is quiet',
  },
  {
    id: 'data-panel',
    label: 'Data stage',
    drawing: 'a chart/table as the visual centre of the slide',
    structure: 'an inline SVG chart or a real table with units and a legend; the title states the takeaway, the graphic proves it',
  },
  {
    id: 'section-break',
    label: 'Section break',
    drawing: 'oversized type on a prepared field, almost nothing else',
    structure: 'one very large line, a small eyebrow label, a rule or shape field; deliberate emptiness doing real work',
  },
];

export const CONTENT_SHAPE_MENU = CONTENT_SHAPES
  .map((s) => {
    const opts = s.compositions
      .map((id) => COMPOSITIONS.find((c) => c.id === id))
      .filter((c): c is Composition => !!c)
      .map((c) => `${c.id} (${c.drawing})`)
      .join(', ');
    return `  - ${s.id}: ${s.label} — ${s.signal}. Use: ${opts}`;
  })
  .join('\n');

export const COMPOSITION_MENU = COMPOSITIONS
  .map((c) => `  - ${c.id}: ${c.label} — ${c.drawing}. ${c.structure}`)
  .join('\n');

export function isContentShape(id: string): boolean {
  return CONTENT_SHAPES.some((s) => s.id === id);
}

export function isComposition(id: string): boolean {
  return COMPOSITIONS.some((c) => c.id === id);
}

/**
 * The compositions that honestly express a shape. Empty when the shape is
 * unknown, so callers can treat "no opinion" as "not a defect".
 */
export function compositionsFor(shapeId: string): string[] {
  return CONTENT_SHAPES.find((s) => s.id === shapeId)?.compositions ?? [];
}

export function describeComposition(id: string): string {
  const c = COMPOSITIONS.find((x) => x.id === id);
  return c ? `${c.label} — ${c.structure}` : id;
}

const BLUEPRINT_TO_CANONICAL_COMPOSITION: Record<string, string> = {
  'cinematic-asymmetric-hero': 'asymmetric-hero',
  'editorial-poster-cover': 'section-break',
  'split-60-40-diagram': 'diagram',
  'split-42-58-showcase': 'asymmetric-hero',
  'layered-architecture-stage': 'diagram',
  'chronological-ribbon-stage': 'timeline',
  'structured-comparison-lanes': 'comparison-grid',
  'data-story-canvas': 'data-panel',
  'process-flow-pipeline': 'flow',
  'network-constellation-stage': 'diagram',
  'spatial-atlas-composition': 'diagram',
  'asymmetric-bento-mosaic': 'grouped-set',
  'typographic-manifesto-band': 'editorial-quote',
  'visual-metaphor-spotlight': 'focal-metaphor',
  'chapter-monument-divider': 'section-break',
  'synthesis-closing-matrix': 'grouped-set',
};

/**
 * Normalize a composition identifier onto one of the canonical COMPOSITIONS ids
 * when it matches case-insensitively or is one of the 16 slide-composer blueprint ids.
 * Unknown strings are returned unchanged so strict schema validation rejects them.
 */
export function normalizeCompositionId(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  const key = raw.trim().toLowerCase().replace(/[\s_]+/g, '-');
  if (COMPOSITIONS.some((c) => c.id === key)) return key;
  return BLUEPRINT_TO_CANONICAL_COMPOSITION[key] ?? raw;
}
