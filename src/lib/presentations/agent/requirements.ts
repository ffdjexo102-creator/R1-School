// ─── R1 Presentation Agent: requirement verification ────────────────────────
//
// The generation stages are prompted to preserve the user's requirements;
// this module is the check that they survived. It runs AFTER a build, on the
// document that was actually produced, and reports requirements that are not
// evidently satisfied.
//
// Decidability is the design constraint: everything here is measurable from
// document state with no browser and no model call, so it is cheap, bounded
// and never wrong about what it measures. Requirements that are only
// judgeable by eye (colour mood, tone, elegance) are deliberately NOT judged
// here — a false "requirement unmet" would send refinement chasing phantoms.
// Findings steer refinement; they never reject a document.

import type { Presentation } from '../schema';
import { textToPlain } from '../schema';
import { parseSlideCount } from './intent-spec';

export interface RequirementReport {
  /** How many requirements were checked. */
  checked: number;
  /** Requirements with no evidence in the document, each a refiner-ready line. */
  unmet: string[];
}

/** Requirements whose satisfaction is visually decidable, not textually. */
const STYLE_ONLY_RE = /\b(colou?rs?|palette|fonts?|typograph\w*|siz(?:e|es|ing)|spac\w*|layout|dark|light|bright|backgrounds?|styles?|styling|tone|aesthet\w*|elegant\w*|modern\w*|minimal\w*|professional\w*|vibe|moods?|contrast|bold|italic|uppercas\w*|lowercas\w*|align\w*|centred|centered|air[iy]?|premium|sleek)\b/i;

/** Requirement verbs/filler that carry no verifiable content of their own. */
const STOP_WORDS = new Set([
  'about', 'above', 'after', 'again', 'against', 'also', 'because', 'before', 'being',
  'below', 'between', 'both', 'cannot', 'could', 'deck', 'does', 'each', 'either', 'else',
  'every', 'explain', 'from', 'have', 'include', 'includes', 'including', 'into', 'itself',
  'least', 'like', 'make', 'more', 'most', 'must', 'need', 'only', 'other', 'over',
  'presentation', 'please', 'read', 'same', 'should', 'show', 'slide', 'slides', 'some',
  'such', 'than', 'that', 'their', 'them', 'then', 'there', 'these', 'they', 'this',
  'those', 'through', 'under', 'until', 'very', 'want', 'what', 'when', 'where', 'which',
  'while', 'will', 'with', 'would', 'your',
]);

function normalizeWord(w: string): string {
  const low = w.toLowerCase();
  return low.length > 4 ? low.replace(/s$/, '') : low;
}

function hasMotionEvidence(doc: Presentation): boolean {
  for (const slide of doc.slides) {
    if (slide.source && /@keyframes|animation\s*:/i.test(slide.source.css + slide.source.js)) return true;
    for (const el of slide.elements) {
      if (el.animation && (el.animation.entrance || el.animation.emphasis || el.animation.exit)) return true;
      if (el.code && /@keyframes|animation\s*:/i.test(el.code.css + el.code.js)) return true;
    }
  }
  return false;
}

function hasTransitionEvidence(doc: Presentation): boolean {
  return doc.slides.some((s) => s.transition && s.transition !== 'none');
}

/** Asks about what motion IS rather than requesting it — not a buildable ask. */
const MOTION_DISCUSSION_RE = /\b(explain|describe|definition|meaning|history|what|why|how|does|difference)\b/i;

interface Corpus {
  /** Lower-cased haystack of every visible word in the deck. */
  text: string;
  /** Normalised tokens of the same text, for O(1) membership tests. */
  tokens: Set<string>;
  hasChart: boolean;
  hasTable: boolean;
  hasImageSlot: boolean;
  hasSvg: boolean;
  hasTableMarkup: boolean;
}

function buildCorpus(doc: Presentation): Corpus {
  const parts: string[] = [];
  let hasChart = false;
  let hasTable = false;
  let hasImageSlot = false;
  let hasSvg = false;
  let hasTableMarkup = false;

  const eat = (raw: string) => { if (raw) parts.push(raw); };

  for (const slide of doc.slides) {
    eat(slide.name ?? '');
    eat(slide.notes ?? '');
    const n = slide.narrative;
    if (n) eat([n.purpose, n.keyMessage, n.role, n.visualFocus, n.transitionIntent].filter(Boolean).join(' '));
    for (const el of slide.elements) {
      if (el.hidden) continue;
      if (el.text) eat(textToPlain(el.text));
      if (el.imageSlot) hasImageSlot = true;
      if (el.chartData) {
        hasChart = true;
        eat(el.chartData.labels.join(' '));
        eat(el.chartData.series.map((s) => s.name).join(' '));
      }
      if (el.tableData) {
        hasTable = true;
        eat(el.tableData.headers.join(' '));
      }
      if (el.timelineData) {
        eat(el.timelineData.title ?? '');
        eat(el.timelineData.events.map((e) => `${e.label} ${e.date ?? ''}`).join(' '));
      }
      if (el.diagramData) {
        eat(el.diagramData.title ?? '');
        eat(el.diagramData.nodes.map((nd) => nd.label).join(' '));
      }
      if (el.code) {
        const visible = el.code.html.replace(/<[^>]+>/g, ' ');
        eat(visible);
        if (/<svg\b/i.test(el.code.html)) hasSvg = true;
        if (/<table\b/i.test(el.code.html)) hasTableMarkup = true;
      }
    }
    if (slide.source) {
      eat(slide.source.html.replace(/<[^>]+>/g, ' '));
      if (/<svg\b/i.test(slide.source.html)) hasSvg = true;
      if (/<table\b/i.test(slide.source.html)) hasTableMarkup = true;
    }
  }

  const text = parts.join(' ').toLowerCase();
  const tokens = new Set<string>();
  for (const w of text.match(/[a-z0-9']{3,}/g) ?? []) tokens.add(normalizeWord(w));
  return { text, tokens, hasChart, hasTable, hasImageSlot, hasSvg, hasTableMarkup };
}

function contentWords(requirement: string): string[] {
  const words = requirement.toLowerCase().match(/[a-z0-9']{4,}/g) ?? [];
  return [...new Set(words.map(normalizeWord).filter((w) => !STOP_WORDS.has(w)))];
}

/**
 * Verify the user's requirements against the built document. Conservative by
 * construction: a requirement only reports when its absence is decidable from
 * state (slide count, motion, chart/table/imagery, topic anchors).
 *
 * `options.structuralOnly` limits checks to the structural dimensions — used
 * by the design path, which authors one slide out of the deck and must not
 * retry over a topic-anchor judgement about slides it never touched.
 */
export function inspectRequirements(
  doc: Presentation,
  requirements: string[],
  options: { structuralOnly?: boolean } = {},
): RequirementReport {
  if (requirements.length === 0) return { checked: 0, unmet: [] };
  const corpus = buildCorpus(doc);
  const unmet: string[] = [];

  for (const req of requirements) {
    // A structural dimension that applies to this requirement (slide count,
    // motion, chart, table, imagery) decides it end-to-end. The textual check
    // below only runs for requirements no structural dimension covers.
    let structuralChecked = false;

    // 1. Slide count: exact and decidable. The request may write it either
    //    way — "4 slides" or "a 4-slide deck" — and either as digits or as a
    //    number word ("four slides", "a four-slide deck"), so all forms are
    //    read by the shared parser.
    const wanted = parseSlideCount(req);
    if (wanted > 0) {
      structuralChecked = true;
      if (wanted !== doc.slides.length) {
        unmet.push(`requirement not satisfied: "${req}" — the request asks for ${wanted} slides, the deck has ${doc.slides.length}`);
      }
    }

    // 2. Motion: asked for, but nothing in the deck can move. Slide
    //    transitions and element motion are checked separately because the
    //    schema defaults every slide to a 'fade' transition — that ambient
    //    default is not evidence that motion was deliberately authored.
    const asksTransition = /\btransitions?\s+(?:between|on|for|from)\b/i.test(req);
    if (asksTransition) {
      structuralChecked = true;
      if (!hasTransitionEvidence(doc)) {
        unmet.push(`requirement not satisfied: "${req}" — no slide in the deck has a transition (all are set to "none")`);
      }
    }
    const asksMotion =
      /\b(animat\w*|motion|build[- ]?in|stagger\w*|keyframes?|entrance|reveal\w*)/i.test(req)
      && !MOTION_DISCUSSION_RE.test(req);
    if (asksMotion) {
      structuralChecked = true;
      if (!hasMotionEvidence(doc)) {
        unmet.push(`requirement not satisfied: "${req}" — nothing in the deck animates (no element animation and no CSS keyframes)`);
      }
    }

    // 3. Chart / table / imagery: the structure was requested but does not exist.
    if (/\b(charts?|graphs?)\b/i.test(req)) {
      structuralChecked = true;
      if (!corpus.hasChart && !corpus.hasSvg) {
        unmet.push(`requirement not satisfied: "${req}" — the deck contains no chart (no chart data element and no drawn SVG graphic)`);
      }
    }
    if (/\btables?\b/i.test(req)) {
      structuralChecked = true;
      if (!corpus.hasTable && !corpus.hasTableMarkup) {
        unmet.push(`requirement not satisfied: "${req}" — the deck contains no table`);
      }
    }
    if (/\b(photos?|pictures?|images?)\b/i.test(req)) {
      structuralChecked = true;
      if (!corpus.hasImageSlot) {
        unmet.push(`requirement not satisfied: "${req}" — the deck has no image slot for the requested imagery (the user pastes the picture)`);
      }
    }

    // 4. Topic anchors: a requirement about content the deck never mentions.
    //    Only for requirements no structural dimension already decided, and
    //    only when the caller wants textual judgement at all.
    if (!structuralChecked && !options.structuralOnly && !STYLE_ONLY_RE.test(req)) {
      const words = contentWords(req);
      if (words.length >= 2) {
        const present = words.filter((w) => corpus.tokens.has(w));
        if (present.length === 0) {
          unmet.push(`requirement not satisfied: "${req}" — none of its subject words (${words.slice(0, 6).join(', ')}) appear anywhere in the deck`);
        }
      }
    }
  }

  return { checked: requirements.length, unmet };
}
