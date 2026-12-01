// ─── R1 Presentation Agent: Creative Director (deck-level) ───────────────────
//
// THE PROBLEM THIS MODULE SOLVES
//
// The agent used to receive a request and go straight to "which components do
// I place". Even with the per-slide design brief (design.ts) and the execution
// spec (enhance.ts), nothing decided the deck BEFORE the slides: no narrative
// arc, no shared visual concept, no palette/type pairing owned across slides,
// no plan for how one slide differs from the next. The result was technically
// valid slides that read as a formatted document, and consecutive slides that
// reused one layout.
//
// The Creative Director is a separate, deck-level planning stage. It runs once
// per deck, before generation, and produces an internal direction that both
// generation paths consume:
//
//   structured path:  enhance → CREATIVE DIRECTION → operations
//   design path:      CREATIVE DIRECTION → per-slide brief → HTML/CSS
//
// Two hard rules shape it:
//
//  1. It enriches the brief but never invents facts. It may infer angle,
//     emphasis, structure, tone and visual concept from what the user said. It
//     may NOT add statistics, dates, names, quotations, citations or claims
//     that are not in the request or the deck. If evidence is missing, it says
//     where evidence belongs instead of making one up.
//
//  2. It decides variety up front. Every slide gets a layout class and a
//     composition, and no two neighbouring slides may share one. The direction
//     is checked by `checkDeckVariety` after generation, so variety is enforced
//     rather than hoped for.
//
// The direction is deliberately NOT part of `DesignPlanSchema` (that schema is
// strict and per-slide) and NOT part of `EnhancedSpecSchema` (enhancement must
// stay independent of a model leg that can fail). It is its own structure with
// its own schema and its own deterministic fallback.

import { z } from 'zod';
import type { Presentation } from '../schema';
import { COMPOSITION_MENU, COMPOSITIONS, normalizeCompositionId } from './composition';
import { VISUAL_DIRECTIONS } from './design';
import { synthesizeDesignSystem } from './design-system';
import { normalizeStoryTone, STORY_TONE_MAX } from './ops-schema';

// ─── Schema ──────────────────────────────────────────────────────────────────

export const CreativeDirectionSlideSchema = z.object({
  /** A working title for the slide (never invented content, just a handle). */
  title: z.string().trim().max(160).default(''),
  /** What the audience SEES on this slide — the device, not a topic. */
  visualConcept: z.string().trim().min(1).max(320),
  /** One of the composition ids when possible; free text is normalised later. */
  composition: z.string().trim().min(1).max(80),
  /** A layout family used to guarantee neighbours differ. */
  layoutClass: z.string().trim().min(1).max(80),
  /** Optional transformation & motion hints from the expanded engine. */
  transformationKind: z.string().trim().max(80).optional(),
  motionProfile: z.string().trim().max(80).optional(),
  transitionKind: z.string().trim().max(40).optional(),
}).strict();

export const CreativeDirectionSchema = z.object({
  audience: z.string().trim().min(1).max(240),
  purpose: z.string().trim().min(1).max(240),
  /** The language the deck is written in, when the request states one. */
  language: z.string().trim().max(80).default(''),
  /** The narrative arc: what the deck argues, in what order. */
  narrative: z.string().trim().min(1).max(700),
  tone: z.string().trim().min(1).max(STORY_TONE_MAX),
  /** The visual concept / design language shared by the whole deck. */
  designLanguage: z.string().trim().min(1).max(700),
  /** Optional named Art Direction system & token map. */
  artDirectionName: z.string().trim().max(120).optional(),
  visualMetaphor: z.string().trim().max(240).optional(),
  designTokens: z.record(z.string().trim().max(160)).optional(),
  /** 2–6 colours with a job each (background, ink, accent, support). */
  palette: z.array(z.string().trim().min(1).max(40)).min(2).max(6),
  typePairing: z.object({
    display: z.string().trim().min(1).max(120),
    body: z.string().trim().min(1).max(120),
  }).strict(),
  /** The shapes/lines/frames the deck may draw — a vocabulary, not a fixed set. */
  shapeVocabulary: z.array(z.string().trim().min(1).max(80)).min(1).max(8),
  /** How imagery is produced (CSS/SVG diagrams, data-viz, type-as-image...). */
  imageStrategy: z.string().trim().min(1).max(420),
  /** First-class motion: what moves, when, and how it settles. */
  motionStrategy: z.string().trim().min(1).max(420),
  /** Slide-to-slide transitions, or an explicit "none". */
  transitionStrategy: z.string().trim().max(240).default(''),
  /** How the deck avoids one generic template. */
  layoutVariety: z.string().trim().min(1).max(420),
  /** Per-slide visual concept + layout class, in deck order. */
  slides: z.array(CreativeDirectionSlideSchema).max(40).default([]),
  /**
   * Structural enrichment derived from the brief: angle, emphasis, audience
   * expectations, where evidence belongs. Never new facts.
   */
  enrichment: z.array(z.string().trim().max(320)).max(12).default([]),
}).strict();

export type CreativeDirection = z.infer<typeof CreativeDirectionSchema>;
export type CreativeDirectionSlide = z.infer<typeof CreativeDirectionSlideSchema>;

export interface CreativeDirectionResult {
  direction: CreativeDirection;
  /** 'model' when a model produced it, 'fallback' for the deterministic pass. */
  source: 'model' | 'fallback';
}

// ─── Layout variety helpers ──────────────────────────────────────────────────

/** A layout family is compared case- and punctuation-insensitively. */
function normaliseLayout(value: string): string {
  return String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export interface VarietyFinding {
  /** Index of the LAST slide in the repeating run. */
  slideIndex: number;
  layoutClass: string;
  run: number;
  message: string;
}

/**
 * Find consecutive slides that share a layout class. A run of two is already a
 * repetition the deck should avoid; a run of three is the "one generic
 * template" failure. The finding names the run so generation can break it.
 */
export function checkDeckVariety(layoutClasses: string[]): VarietyFinding[] {
  const findings: VarietyFinding[] = [];
  if (layoutClasses.length === 0) return findings;
  let run = 1;
  for (let i = 1; i <= layoutClasses.length; i += 1) {
    const same = i < layoutClasses.length
      && normaliseLayout(layoutClasses[i]) === normaliseLayout(layoutClasses[i - 1])
      && normaliseLayout(layoutClasses[i]).length > 0;
    if (same) {
      run += 1;
      continue;
    }
    const last = layoutClasses[i - 1];
    if (run >= 2 && normaliseLayout(last).length > 0) {
      const start = i - run + 1;
      const range = run === 2 ? `slides ${start}–${i}` : `slides ${start}–${i}`;
      findings.push({
        slideIndex: i - 1,
        layoutClass: last,
        run,
        message: `${run} consecutive slides share the "${last}" layout (${range}) — each slide must earn a different composition from what its content is`,
      });
    }
    run = 1;
  }
  return findings;
}

/**
 * Layout signatures a design-or-structured scene can be recognised by. Used to
 * measure real deck variety after generation; deliberately broader than the
 * composition catalogue because scenes are authored freely.
 */
const LAYOUT_PATTERNS: Array<[RegExp, string]> = [
  [/\b(cover-hero)\b/i, 'hero'],
  [/\b(divider-board|divider-?stage|r1-divider-stage|chapter-num|section-break)\b/i, 'section'],
  [/\b(quote-board|close-statement|r1-close-stage|r1-takeaway-strip|blockquote|pull-?quote)\b/i, 'quote'],
  [/\b(r1-process-flow|process-canvas|r1-process-node|steps?-rail)\b/i, 'process'],
  [/\b(r1-compare-grid|r1-compare-2|comparison-board|compare-grid|before-after|pros-cons)\b/i, 'comparison'],
  [/\b(r1-timeline-rail|timeline-board)\b/i, 'timeline'],
  [/\b(r1-kpi-grid|metric-board|r1-kpi-card)\b/i, 'metric'],
  [/\b(r1-data-stage|r1-chart-panel|data-?panel)\b/i, 'data'],
  [/\b(r1-diagram-stage|diagram-board|diagram-hub)\b/i, 'diagram'],
  [/\b(r1-infographic-grid|r1-bar-row|r1-bar-track)\b/i, 'infographic'],
  [/\b(r1-split-stage|r1-split-50|r1-media-stage|r1-media-frame|split-?screen)\b/i, 'split'],
  [/\b(r1-editorial-grid|editorial-board|r1-pull-stat)\b/i, 'editorial'],
  [/\b(r1-bento-grid|bento-board)\b/i, 'grid'],
  [/\b(hero)\b/i, 'hero'],
  [/\b(diagram|node|hub|orbit|network|hierarchy|edge)\b/i, 'diagram'],
  [/\b(timeline|chronolog|era|decade|century|roadmap)\b/i, 'timeline'],
  [/\b(process|pipeline|workflow|connector)\b/i, 'process'],
  [/\b(comparison|lane|versus|\bvs\b|matrix)\b/i, 'comparison'],
  [/\b(chart|graph|plot|axis|legend|dataset)\b/i, 'data'],
  [/\b(metric|stat|kpi|big-?number|figure-card)\b/i, 'metric'],
  [/\b(cards?|tiles?|grouped|grid)\b/i, 'grid'],
  [/\b(sequence|numbered|ordered-list)\b/i, 'sequence'],
  [/\b(statement|manifesto)\b/i, 'quote'],
  [/\b(section|divider|chapter)\b/i, 'section'],
];

const DATA_LAYOUT_FAMILY_MAP: Record<string, string> = {
  'cinematic-asymmetric-hero': 'hero',
  'editorial-poster-cover': 'hero',
  'split-60-40-diagram': 'diagram',
  'split-42-58-showcase': 'split',
  'layered-architecture-stage': 'architecture',
  'chronological-ribbon-stage': 'timeline',
  'structured-comparison-lanes': 'comparison',
  'data-story-canvas': 'data',
  'process-flow-pipeline': 'process',
  'network-constellation-stage': 'diagram',
  'spatial-atlas-composition': 'spatial',
  'asymmetric-bento-mosaic': 'grid',
  'typographic-manifesto-band': 'quote',
  'visual-metaphor-spotlight': 'metaphor',
  'chapter-monument-divider': 'section',
  'synthesis-closing-matrix': 'close',
};

/** Derive a layout family from a generated scene's markup/styles. */
export function sceneLayoutSignature(html: string, css = ''): string {
  const htmlSrc = String(html ?? '');
  const layoutAttr = /\bdata-layout\s*=\s*"([^"]+)"/i.exec(htmlSrc);
  if (layoutAttr) {
    const id = normaliseLayout(layoutAttr[1]);
    if (DATA_LAYOUT_FAMILY_MAP[id]) return DATA_LAYOUT_FAMILY_MAP[id];
    if (id.length > 0) return id;
  }
  const hay = `${htmlSrc} ${String(css ?? '')}`;
  for (const [re, id] of LAYOUT_PATTERNS) if (re.test(hay)) return id;
  return 'plain';
}

/** The canonical composition a layout family maps to ('' when unknown). */
export function compositionForLayout(layoutClass: string): string {
  return COMPOSITION_FOR_LAYOUT[normaliseLayout(layoutClass as string)] ?? '';
}

// ─── Prompts ─────────────────────────────────────────────────────────────────

const DIRECTION_MENU = VISUAL_DIRECTIONS
  .map((d) => `  - ${d.id}: ${d.label} — ${d.guidance}`)
  .join('\n');

const VARIETY_MENU = `LAYOUT FAMILIES (choose one per slide; neighbours must differ):
  - hero: a dominant statement on one axis with support offset against it
  - section: a chapter break — oversized type on a prepared field, almost nothing else
  - metric: numbers as the hero, labels and context subordinate
  - timeline: a time axis with dated markers hanging off it
  - process: connected stages moving left→right (or a cycle), links drawn
  - comparison: aligned lanes/columns the eye compares across
  - diagram: nodes and edges showing how things relate
  - data: a chart/table as the visual centre, with units and a legend
  - quote: editorial typography with real weight
  - grid: a deliberate field of equal-weight items
  - sequence: numbered beats followed in order
  - plain: intentionally minimal type-only — allowed ONCE, not as a default`;

const RULES = `CREATIVE DIRECTION RULES
1. Extract audience, purpose, language, and constraints from the brief.
2. Enrich structure and angle, never invent facts: never fabricate statistics, dates, names, quotes, or sources; mark gaps as "evidence needed: <kind>".
3. Decide one cohesive narrative arc, palette, display/body type pairing, and shape vocabulary across the deck.
4. Prefer inline SVG/CSS diagrams and real data visuals; zero external URLs or decorative filler.
5. Motion is first-class: specify settling reveals/staggers (finite, forwards/both) or explicitly "static, no animation".
6. No two neighbouring slides may share a layout family; choose the family matching each slide's content shape.
7. Text-only is an exception reserved for intentional section breaks; every other slide must show a concrete visual device, not just sentences.`;

export function buildCreativeDirectionSystemPrompt(): string {
  return `You are the Creative Director of an R1 presentation (decide argument, visual system, and per-slide layout variety without writing slide markup):

${RULES}

VISUAL DIRECTIONS:
${DIRECTION_MENU}

${VARIETY_MENU}

COMPOSITIONS:
${COMPOSITION_MENU}

Reply with ONLY this JSON object, no prose, no fences:
{"audience":"...","purpose":"...","language":"...","narrative":"2-4 sentence arc","tone":"concise 2-6 word tonal label (max 120 chars)","designLanguage":"shared concept","palette":["#hex (role)","..."],"typePairing":{"display":"font stack","body":"font stack"},"shapeVocabulary":["..."],"imageStrategy":"...","motionStrategy":"what moves, when, settles — or 'static, no animation'","transitionStrategy":"...","layoutVariety":"...","slides":[{"title":"...","visualConcept":"visual device seen","composition":"<composition id>","layoutClass":"<layout family>"}],"enrichment":["structural insight, not a new fact"]}`;
}

export interface CreativeDirectionUserPromptArgs {
  intent: string;
  /** The enhancement spec's slide plan, when one exists (structured path). */
  slidePlan?: string[];
  /** The deck being edited, when it exists. */
  doc?: Presentation | null;
  language?: string;
  requirements?: string[];
}

export function buildCreativeDirectionUserPrompt(args: CreativeDirectionUserPromptArgs): string {
  const parts: string[] = [];
  parts.push(`BRIEF (authoritative — every constraint in it must survive):\n${args.intent.slice(0, 10000)}`);
  if (args.language) parts.push(`LANGUAGE: ${args.language}`);
  if (args.slidePlan && args.slidePlan.length > 0) {
    parts.push(`SLIDE PLAN FROM THE EXECUTION SPEC (make each slide visually distinct):\n${args.slidePlan.map((s, i) => `  ${i + 1}. ${s}`).join('\n')}`);
  }
  if (args.requirements && args.requirements.length > 0) {
    parts.push(`NON-NEGOTIABLE REQUIREMENTS:\n${args.requirements.map((r) => `  - ${r}`).join('\n')}`);
  }
  if (args.doc && args.doc.slides.length > 0) {
    const inventory = args.doc.slides.slice(0, 16)
      .map((s, i) => `  ${i + 1}. ${s.name || '(untitled)'} — ${s.source ? 'authored scene' : `${s.elements.length} element(s)`}`)
      .join('\n');
    parts.push(`CURRENT DECK:\n${inventory}`);
  }
  parts.push('Decide the creative direction now. Reply with the JSON object only.');
  return parts.join('\n\n');
}

/** Render a direction as the lean governing block generation actually reads. */
export function renderCreativeDirection(direction: CreativeDirection): string {
  const slides = direction.slides.length > 0
    ? direction.slides
        .map((s, i) => `  ${i + 1}. [${s.layoutClass}${s.title ? ` · ${s.title}` : ''}] ${s.composition} — ${s.visualConcept}`)
        .join('\n')
    : '  - (follow slide plan order; give every slide a distinct layout family)';
  const enrichment = direction.enrichment.length > 0
    ? `\nENRICHMENT: ${direction.enrichment.join(' | ')}`
    : '';
  return `CREATIVE DIRECTION (governing deck system):
AUDIENCE: ${direction.audience} | PURPOSE: ${direction.purpose}${direction.language ? ` | LANGUAGE: ${direction.language}` : ''}
NARRATIVE: ${direction.narrative} | TONE: ${direction.tone}
PALETTE: ${direction.palette.join(', ')} | TYPE: display ${direction.typePairing.display} / body ${direction.typePairing.body}
SHAPES: ${direction.shapeVocabulary.join(', ')}
MOTION: ${direction.motionStrategy} | TRANSITIONS: ${direction.transitionStrategy || 'none'}
SLIDE VISUAL PLAN:
${slides}${enrichment}
DIRECTION RULES:
- No two neighbouring slides may share a layout family.
- Every slide must draw a concrete visual device that is not a sentence (type-only only for section breaks).
- Never invent statistics, names, dates, quotes, or sources; mark missing evidence.`;
}

// ─── Deterministic fallback ──────────────────────────────────────────────────

const COMPOSITION_KEYWORDS: Array<[RegExp, string]> = [
  [/\b(timeline|chronolog|history|historical|era|roadmap|over time|century|decade)\b/i, 'timeline'],
  [/\b(process|pipeline|how it works|step[- ]by[- ]step|cycle|workflow|stages?)\b/i, 'flow'],
  [/\b(compare|comparison|versus|\bvs\b|before and after|pros and cons|trade-?offs?)\b/i, 'comparison-grid'],
  [/\b(chart|graph|data|statistic|metric|kpi|numbers|percentage|results)\b/i, 'data-panel'],
  [/\b(diagram|relationship|network|hierarchy|ecosystem|connects?)\b/i, 'diagram'],
  [/\b(quote|manifesto|statement|claim|thesis)\b/i, 'editorial-quote'],
  [/\b(steps|sequence|first|then|finally|procedure|instructions)\b/i, 'sequence-steps'],
  [/\b(concept|metaphor|idea|principle|model)\b/i, 'focal-metaphor'],
  [/\b(title|cover|intro|opening|chapter|section|conclusion|summary)\b/i, 'section-break'],
];

/** A varied fallback sequence, so a model-less path still differs per slide. */
const FALLBACK_LAYOUTS = [
  'hero', 'process', 'metric', 'timeline', 'comparison', 'diagram',
  'data', 'quote', 'grid', 'sequence', 'section',
];

const COMPOSITION_FOR_LAYOUT: Record<string, string> = {
  hero: 'asymmetric-hero',
  section: 'section-break',
  metric: 'metric-stage',
  timeline: 'timeline',
  process: 'flow',
  comparison: 'comparison-grid',
  diagram: 'diagram',
  data: 'data-panel',
  quote: 'editorial-quote',
  grid: 'grouped-set',
  sequence: 'sequence-steps',
  plain: 'section-break',
};

function pickComposition(text: string): string {
  for (const [re, id] of COMPOSITION_KEYWORDS) if (re.test(text)) return id;
  return '';
}

function derivedAudience(intent: string): string {
  const m = intent.match(/\b(?:for|to)\s+((?:[a-z0-9-]+\s+){0,4}(?:students?|learners?|pupils?|teachers?|staff?|parents?|clients?|executives?|managers?|board|audience|cohort|beginners?|kids?|children|newcomers?|professionals?))\b/i);
  return m ? m[1].trim() : 'the audience the request addresses';
}

function derivedLanguage(intent: string): string {
  const m = intent.match(/\b(?:in|into)\s+(arabic|french|spanish|german|dutch|english|portuguese|italian|chinese|japanese|korean|turkish|urdu|hindi|russian)\b/i);
  return m ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : '';
}

function derivedPurpose(intent: string): string {
  if (/\b(teach|lesson|explain|educat|learn)/i.test(intent)) return 'teach the audience one clear idea at a time';
  if (/\b(pitch|sell|persuad|convinc|proposal)/i.test(intent)) return 'persuade the audience with a clear, evidenced case';
  if (/\b(report|update|review|results|status)/i.test(intent)) return 'report the state of the work clearly and honestly';
  if (/\b(announc|launch|introduc)/i.test(intent)) return 'announce the change and make it memorable';
  return 'explain the material so the audience understands and remembers it';
}

/**
 * Deterministic direction. Used when no model is available, the model call
 * fails, or the reply cannot be parsed. It never invents facts: everything
 * below is structural, and evidence gaps are named rather than filled.
 */
export function buildCreativeDirectionFallback(
  intent: string,
  options: { doc?: Presentation | null; slidePlan?: string[] } = {},
): CreativeDirection {
  const text = String(intent ?? '').slice(0, 10000);
  const requested = Math.min(12, Math.max(1, options.slidePlan?.length ?? 0));
  const baseComposition = pickComposition(text) || 'asymmetric-hero';
  const hasAuthoredDoc = Boolean(
    options.doc &&
      (options.doc.slides.length > 1 ||
        (options.doc.slides[0]?.elements.length ?? 0) > 0 ||
        Boolean(options.doc.slides[0]?.source?.html?.trim())),
  );
  const ds = synthesizeDesignSystem({
    intent: text,
    requestedThemeName: hasAuthoredDoc ? options.doc?.theme?.name : undefined,
  });
  const docTokens = hasAuthoredDoc ? (options.doc?.theme?.tokens ?? {}) : {};
  const palette = [
    String(docTokens.bg ?? ds.tokens.bg),
    String(docTokens.surface ?? ds.tokens.surface),
    String(docTokens.text ?? ds.tokens.text),
    String(docTokens.accent ?? docTokens.primary ?? ds.tokens.accent),
    String(ds.tokens.accentSecondary),
  ].filter((c) => c.trim().length > 0).slice(0, 5);
  if (palette.length < 2) palette.push('#111827', '#f8fafc');

  const count = Math.max(requested, 1);
  const slides: CreativeDirectionSlide[] = [];
  for (let i = 0; i < count; i += 1) {
    const planLine = options.slidePlan?.[i] ?? '';
    const fromPlan = pickComposition(planLine);
    const layoutClass = FALLBACK_LAYOUTS[i % FALLBACK_LAYOUTS.length];
    // Keep the requested deck's own composition family on the first slide and
    // vary from there, so the deck still reads as being about the subject.
    const composition = i === 0
      ? (fromPlan || baseComposition)
      : (fromPlan && fromPlan !== slides[i - 1]?.composition
        ? fromPlan
        : COMPOSITION_FOR_LAYOUT[layoutClass] ?? baseComposition);
    slides.push({
      title: planLine.replace(/^slide\s*\d+\s*:\s*/i, '').slice(0, 120),
      visualConcept: i === 0
        ? `Open on the single claim this deck exists to make, drawn as ${composition}; paired with ${ds.visualMotif} artwork`
        : `Carry beat ${i + 1} of the argument as ${composition}; one idea, drawn as structure rather than prose`,
      composition,
      layoutClass,
    });
  }

  // If a planned composition repeated on neighbours, shift the later one.
  for (let i = 1; i < slides.length; i += 1) {
    if (slides[i].composition === slides[i - 1].composition) {
      const alt = FALLBACK_LAYOUTS[(i + 3) % FALLBACK_LAYOUTS.length];
      slides[i].composition = COMPOSITION_FOR_LAYOUT[alt] ?? slides[i].composition;
      slides[i].layoutClass = alt;
    }
  }

  const wantsStatic = /\b(static only|no motion|no animation|disable motion)\b/i.test(text);
  const appreciates = /\b(students?|learners?|pupils?|kids?|children|teachers?)\b/i.test(text);

  return {
    audience: derivedAudience(text),
    purpose: derivedPurpose(text),
    language: derivedLanguage(text),
    narrative: 'Open with the core thesis in bold editorial proportion. Develop the mechanism, evidence, and spatial/chronological context in varied visual forms. Close with synthesized structural takeaways.',
    tone: normalizeStoryTone(appreciates ? 'clear, warm and direct — no jargon the audience has not met' : 'clear, confident and specific — authentic domain authority without generic filler'),
    designLanguage: `${ds.artDirectionName}: ${ds.rationale} Visual focus alternates intentionally across slides (${[...new Set(slides.map((s) => s.composition))].slice(0, 4).join(', ')}).`,
    artDirectionName: ds.artDirectionName,
    visualMetaphor: ds.visualMotif,
    designTokens: { ...ds.tokens },
    palette,
    typePairing: {
      display: String((hasAuthoredDoc ? options.doc?.theme?.fontPair?.display : undefined) ?? ds.fontPair.display),
      body: String((hasAuthoredDoc ? options.doc?.theme?.fontPair?.body : undefined) ?? ds.fontPair.body),
    },
    shapeVocabulary: ds.shapeVocabulary,
    imageStrategy: 'Draw domain visuals with bespoke inline SVG vector diagrams, spatial maps, conceptual metaphors, verified uploaded image assets, and calibrated quantitative SVG charts. Zero external URLs.',
    motionStrategy: wantsStatic
      ? 'Static, no animation requested.'
      : 'Purposeful finite entrance choreography: masked display headline rises first (0.1s), optical rules extend, SVG diagram strokes construct smoothly (0.26s-1.1s), cards stagger into a settled state (1x both, never infinite).',
    transitionStrategy: wantsStatic ? 'none — each slide stands on its own' : 'Coordinated fade, push, split, morph, and reveal transitions matched to narrative shifts.',
    layoutVariety: 'Each slide takes a different layout family matched to its content transformation. Neighbouring slides never share a family or focal balance.',
    slides,
    enrichment: [
      'Transform prose processes, histories, geographies, comparisons, and datasets into structural visuals before styling them.',
      'Evidence needed wherever the brief makes a claim without supplying verified figures, dates, or sources — flag the evidence gap instead of inventing one.',
    ],
  };
}

// ─── Planning ────────────────────────────────────────────────────────────────

export type DirectionRun = (args: { systemPrompt: string; userPrompt: string }) => Promise<unknown>;

/**
 * Ask the Creative Director for a deck-level direction. Throws when the reply
 * cannot be parsed so the caller can fall back deterministically; the fallback
 * is never worse than no direction at all.
 */
export async function planCreativeDirection(
  intent: string,
  run: DirectionRun,
  options: {
    doc?: Presentation | null;
    slidePlan?: string[];
    language?: string;
    requirements?: string[];
  } = {},
): Promise<CreativeDirection> {
  const raw = await run({
    systemPrompt: buildCreativeDirectionSystemPrompt(),
    userPrompt: buildCreativeDirectionUserPrompt({
      intent,
      slidePlan: options.slidePlan,
      doc: options.doc,
      language: options.language,
      requirements: options.requirements,
    }),
  });
  const rawCandidate = (raw as { direction?: unknown })?.direction ?? raw;
  const candidate =
    rawCandidate && typeof rawCandidate === 'object' && !Array.isArray(rawCandidate)
      ? {
          ...(rawCandidate as Record<string, unknown>),
          ...(typeof (rawCandidate as Record<string, unknown>).tone === 'string'
            ? { tone: normalizeStoryTone((rawCandidate as Record<string, unknown>).tone as string) }
            : {}),
        }
      : rawCandidate;
  const parsed = CreativeDirectionSchema.safeParse(candidate);
  if (!parsed.success) throw new Error('creative direction planning did not return a usable direction');
  return normaliseDirection(parsed.data, options);
}

/**
 * Resolve a direction without ever failing the request: one model leg when the
 * budget allows, otherwise the deterministic fallback. A parse failure is not
 * fatal — the deck is simply built from the fallback direction.
 */
export async function resolveCreativeDirection(args: {
  intent: string;
  run?: DirectionRun;
  doc?: Presentation | null;
  slidePlan?: string[];
  language?: string;
  requirements?: string[];
  canStartLeg?: () => boolean;
  onModelError?: (error: unknown) => void;
}): Promise<CreativeDirectionResult> {
  const fallback = (): CreativeDirectionResult => ({
    direction: buildCreativeDirectionFallback(args.intent, { doc: args.doc, slidePlan: args.slidePlan }),
    source: 'fallback',
  });
  if (!args.run) return fallback();
  if (args.canStartLeg && !args.canStartLeg()) return fallback();
  try {
    const direction = await planCreativeDirection(args.intent, args.run, {
      doc: args.doc,
      slidePlan: args.slidePlan,
      language: args.language,
      requirements: args.requirements,
    });
    return { direction, source: 'model' };
  } catch (error) {
    args.onModelError?.(error);
    return fallback();
  }
}

function normaliseDirection(
  direction: CreativeDirection,
  options: { doc?: Presentation | null; slidePlan?: string[] },
): CreativeDirection {
  // Compositions must be real catalogue ids; anything invented is mapped to the
  // layout family's canonical composition instead of being rejected outright.
  const slides = direction.slides.map((s) => {
    const candidateComp = normalizeCompositionId(s.composition);
    const known = typeof candidateComp === 'string' && COMPOSITIONS.some((c) => c.id === candidateComp);
    const composition = known
      ? (candidateComp as string)
      : (COMPOSITION_FOR_LAYOUT[normaliseLayout(s.layoutClass)] ?? 'asymmetric-hero');
    return { ...s, composition };
  });
  // Guarantee neighbour variety in the plan itself: if the model repeated a
  // layout on adjacent slides, give the later one a different family.
  for (let i = 1; i < slides.length; i += 1) {
    if (normaliseLayout(slides[i].layoutClass) === normaliseLayout(slides[i - 1].layoutClass)) {
      const used = new Set(slides.slice(0, i).map((s) => normaliseLayout(s.layoutClass)));
      const replacement = FALLBACK_LAYOUTS.find((l) => !used.has(l)) ?? 'hero';
      slides[i] = {
        ...slides[i],
        layoutClass: replacement,
        composition: COMPOSITION_FOR_LAYOUT[replacement] ?? slides[i].composition,
      };
    }
  }
  // A deck with fewer planned slides than the execution spec keeps the spec's
  // shape: the direction is guidance, not a replacement for the slide plan.
  if (slides.length === 0 && options.slidePlan && options.slidePlan.length > 0) {
    return { ...direction, slides: buildCreativeDirectionFallback('', { doc: options.doc, slidePlan: options.slidePlan }).slides };
  }
  return { ...direction, slides };
}