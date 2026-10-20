// ─── R1 Presentation Agent: composition review ───────────────────────────────
//
// `inspectDesign` answers "is this safe and structurally valid". This module
// answers the harder question: does it LOOK like a designed slide, or like a
// text document with CSS wrapped around it?
//
// Everything here is decidable from the markup alone — no browser, no layout
// engine — which is deliberate: it runs inside the generation request, it
// never fails, and it costs nothing. It cannot see the rendered geometry, so
// it errs toward wording advice rather than verdicts.
//
// Findings are `critiques`, not `problems`: they steer refinement, but an
// artifact that is otherwise valid is still shipped on the final attempt. A
// heuristic must never be able to take a slide away.

import { CONTENT_SHAPES, COMPOSITIONS, compositionsFor } from './composition';
import { wouldReformat } from '../code-format';
import type { DesignPlan } from './design';

export interface CompositionReview {
  /** Actionable wording for the refinement turn. Empty when the slide holds up. */
  critiques: string[];
}

interface Signals {
  html: string;
  css: string;
  js: string;
  text: string;
  textLength: number;
  paragraphCount: number;
  paragraphChars: number;
  hasSvg: boolean;
  hasList: boolean;
  hasTable: boolean;
  hasQuote: boolean;
  hasFigure: boolean;
  usesLayout: boolean;
  classNames: Map<string, number>;
  fontSizes: number[];
}

const SEMANTIC_RE = /<(section|header|footer|main|article|nav|figure|figcaption|blockquote|table|dl|ol|ul)\b/i;

function visibleText(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function countTag(html: string, tag: string): number {
  return (html.match(new RegExp(`<${tag}\\b`, 'gi')) ?? []).length;
}

function tagChars(html: string, tag: string): number {
  const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'gi');
  let total = 0;
  for (const m of html.match(re) ?? []) {
    total += visibleText(m.replace(new RegExp(`^<${tag}\\b[^>]*>`, 'i'), '').replace(/<\/[a-z0-9]+>$/i, '')).length;
  }
  return total;
}

function classCounts(html: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const m of html.match(/class\s*=\s*["']([^"']+)["']/gi) ?? []) {
    const value = (m.match(/["']([^"']+)["']/) ?? [])[1] ?? '';
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

/** Only px sizes count: em/%/rem cannot be compared against a projected slide. */
function pxFontSizes(css: string): number[] {
  const sizes: number[] = [];
  const re = /font-size\s*:\s*(\d+(?:\.\d+)?)px/gi;
  for (const m of css.matchAll(re)) {
    const n = Number(m[1]);
    if (Number.isFinite(n)) sizes.push(n);
  }
  return sizes;
}

function readSignals(design: { html: string; css?: string; js?: string }): Signals {
  const html = design.html ?? '';
  const css = design.css ?? '';
  const js = design.js ?? '';
  const paragraphCount = countTag(html, 'p');
  return {
    html,
    css,
    js,
    text: visibleText(html),
    textLength: visibleText(html).length,
    paragraphCount,
    paragraphChars: tagChars(html, 'p'),
    hasSvg: /<svg\b/i.test(html),
    hasList: /<(ul|ol|dl)\b/i.test(html),
    hasTable: /<table\b/i.test(html),
    hasQuote: /<blockquote\b/i.test(html),
    hasFigure: /<(figure|picture|img|video)\b/i.test(html),
    usesLayout: /(display\s*:\s*(flex|grid)|position\s*:\s*(absolute|fixed|relative))/i.test(css),
    classNames: classCounts(html),
    fontSizes: pxFontSizes(css),
  };
}

/** WCAG relative luminance / contrast, for the two-colour case only. */
function parseColor(value: string): [number, number, number] | null {
  const hex = value.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const h = hex[1];
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    return [
      parseInt(full.slice(0, 2), 16),
      parseInt(full.slice(2, 4), 16),
      parseInt(full.slice(4, 6), 16),
    ];
  }
  const rgb = value.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  const named: Record<string, string> = { white: '#ffffff', black: '#000000' };
  const key = value.trim().toLowerCase();
  return named[key] ? parseColor(named[key]) : null;
}

function luminance([r, g, b]: [number, number, number]): number {
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrastRatio(a: [number, number, number], b: [number, number, number]): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

function findLowContrast(css: string): string | null {
  for (const block of css.split('}')) {
    const open = block.lastIndexOf('{');
    if (open < 0) continue;
    const decls = block.slice(open + 1);
    const color = decls.match(/(?:^|[;\s])color\s*:\s*([^;]+)/i);
    const bg = decls.match(/(?:^|[;\s])background(?:-color)?\s*:\s*([^;]+)/i);
    if (!color || !bg) continue;
    if (/gradient|inherit|initial|var\(/i.test(color[1]) || /gradient|inherit|initial|var\(/i.test(bg[1])) continue;
    const fg = parseColor(color[1]);
    const back = parseColor(bg[1]);
    if (!fg || !back) continue;
    const ratio = contrastRatio(fg, back);
    if (ratio < 3) return `text at ${ratio.toFixed(1)}:1 contrast against its background in “${block.slice(0, open).trim().slice(0, 60)}”`;
  }
  return null;
}

const hasAnyClass = (s: Signals, re: RegExp): boolean => {
  for (const key of s.classNames.keys()) if (re.test(key)) return true;
  return false;
};

const maxClassUse = (s: Signals): number => Math.max(0, ...s.classNames.values());

/**
 * Does the markup actually contain the device the brief promised? A plan that
 * says "timeline" and is followed by a heading and three paragraphs is the
 * exact failure this whole module exists to catch.
 *
 * Note what is NOT a signal here: `display:flex` and a `<section>` wrapper.
 * Almost every attempt has those, and none of them draw a process.
 */
function checkPlanAdherence(s: Signals, plan: DesignPlan, critiques: string[]): void {
  const structureRe = /step|node|stage|arrow|connector|marker|lane|beat|axis|timeline|rail|flow/i;
  const hasConnectedStructure =
    s.hasSvg ||
    s.hasList ||
    hasAnyClass(s, structureRe) ||
    structureRe.test(`${s.html} ${s.css}`);

  switch (plan.composition) {
    case 'flow':
    case 'sequence-steps':
    case 'timeline':
      if (!hasConnectedStructure) {
        critiques.push(
          `the plan is a “${plan.composition}” but no connected or ordered structure is drawn — draw the ${plan.composition === 'timeline' ? 'time axis with dated markers' : 'stages and their links'} themselves, not a heading over paragraphs`,
        );
      }
      break;
    case 'diagram':
      if (!s.hasSvg && !hasAnyClass(s, /(node|hub|orbit|diagram|edge|ring|graph)/i)) {
        critiques.push('the plan is a “diagram” but no nodes and edges are drawn — add the diagram as inline SVG or an explicit node structure');
      }
      break;
    case 'metric-stage':
    case 'data-panel':
      if (!s.hasSvg && !hasAnyClass(s, /(metric|stat|kpi|chart|figure|data|value|number)/i) && !s.fontSizes.some((n) => n >= 72)) {
        critiques.push(`the plan is a “${plan.composition}” but no oversized figure or chart carries the slide — the number must be the largest thing on the slide`);
      }
      break;
    case 'comparison-grid':
    case 'grouped-set':
      if (!s.usesLayout && maxClassUse(s) < 3) {
        critiques.push(`the plan is a “${plan.composition}” but there are no aligned lanes or repeated items — the comparison/set must be drawn as geometry`);
      }
      break;
    case 'editorial-quote':
      if (!s.hasQuote && !hasAnyClass(s, /quote|pull|statement/i)) {
        critiques.push('the plan is an editorial quote but no quotation structure is present — use <blockquote> and set it large');
      }
      break;
    case 'section-break':
    case 'focal-metaphor':
      if (!s.hasSvg && !s.fontSizes.some((n) => n >= 64)) {
        critiques.push(`the plan is a “${plan.composition}” but nothing is oversized — a section break needs one dominant element at display size`);
      }
      break;
    default:
      break;
  }

  const allowed = compositionsFor(plan.contentShape);
  if (allowed.length > 0 && !allowed.includes(plan.composition)) {
    const shape = CONTENT_SHAPES.find((x) => x.id === plan.contentShape);
    const comp = COMPOSITIONS.find((x) => x.id === plan.composition);
    critiques.push(
      `the plan pairs a ${shape?.label ?? plan.contentShape} with a ${comp?.label ?? plan.composition}, which does not express it — choose one of: ${allowed.join(', ')}`,
    );
  }
}

/** The brief declared stillness — motion checks do not apply. */
const STATIC_MOTION_RE = /\b(no animation|no motion|none|static|still|do not animate|without motion|motionless)\b/i;

/**
 * The brief made a motion decision; did the design implement it? CSS-only
 * motion on a slide is `@keyframes`/`animation` — a plan that promises a
 * reveal and ships no keyframes is a missing requirement, not a style choice.
 * Runs only when a plan exists: without a brief there is nothing to honour.
 */
function checkMotion(s: Signals, plan: DesignPlan, critiques: string[]): void {
  const declared = (plan.motion ?? '').trim();
  if (!declared) {
    critiques.push(
      'the brief makes no motion decision — state what moves and when (e.g. "headline wipes in, then markers stagger") or "static, no animation" if the slide is deliberately still',
    );
    return;
  }
  if (STATIC_MOTION_RE.test(declared)) return;
  const animated = /@keyframes|\banimation\s*:/i.test(`${s.css}\n${s.js}`)
    || /\banimation\w*\s*\(|\brun\w*\s*\(|requestAnimationFrame|classList\.(add|toggle)/i.test(s.js);
  if (!animated) {
    critiques.push(
      `the brief calls for motion ("${declared.slice(0, 140)}") but the design contains no @keyframes, animation or transition — author the motion in CSS (or the tiny js field)`,
    );
  }
}

/** Boilerplate every deck could ship — the tell of unconsidered copy. */
const CLICHE_RE = /\b(unlock|elevate|empower|dive into|the art of|in today'?s fast-paced world|game-changer|welcome to|take it to the next level|seamless(?:ly)? (?:(?:power(?:ful|ed)|effortless)|solutions?)|revolutioni[sz]e)\b/i;
const PLACEHOLDER_RE = /\b(lorem ipsum|title goes here|your (?:text|title|headline|subtitle) here|feature 1|slide title|headline goes here|subtitle text)\b/i;
const SANTIONED_CARD_COMPOSITIONS = new Set(['grouped-set', 'comparison-grid']);

/**
 * Generic AI slop: boilerplate copy, emoji-as-icons, placeholder text, and the
 * default three-card row. The card check needs a plan (a comparison grid IS
 * cards); copy and emoji checks always apply.
 */
function checkSlop(s: Signals, plan: DesignPlan | null | undefined, critiques: string[]): void {
  const cliches = s.text.match(new RegExp(CLICHE_RE.source, 'gi')) ?? [];
  if (cliches.length > 0) {
    critiques.push(`generic boilerplate copy (${[...new Set(cliches.map((c) => c.toLowerCase()))].slice(0, 3).join(', ')}) — replace it with this slide's concrete nouns, numbers and specifics`);
  }
  if (PLACEHOLDER_RE.test(s.text)) {
    critiques.push('contains placeholder text — write the slide\'s real content');
  }
  const emoji = s.text.match(/\p{Extended_Pictographic}/gu) ?? [];
  if (emoji.length >= 3) {
    critiques.push(`${emoji.length} emoji in the copy — emoji are not icons or bullets; draw real shapes or drop them`);
  }
  if (plan && !SANTIONED_CARD_COMPOSITIONS.has(plan.composition)) {
    let cardBlocks = 0;
    for (const [cls, count] of s.classNames) {
      if (count >= 3 && /\b(cards?|feature|tile)s?\b/i.test(cls)) cardBlocks = Math.max(cardBlocks, count);
    }
    if (cardBlocks >= 3) {
      critiques.push(`${cardBlocks} near-identical "${cardBlocks}-up" card blocks — this is the default card grid, not a composition; draw what the content actually is`);
    }
  }
}

/**
 * Static review of a generated design against the criteria the generation
 * prompt states. Never throws, never rejects: it only produces wording for
 * the next refinement turn.
 */
export function inspectDesignComposition(
  design: { html: string; css?: string; js?: string } | undefined | null,
  plan?: DesignPlan | null,
): CompositionReview {
  const critiques: string[] = [];
  if (!design || typeof design.html !== 'string' || design.html.trim().length === 0) {
    return { critiques };
  }
  const s = readSignals(design);

  // 1. Document-likeness: prose paragraphs, no structure, no layout. This is
  //    the headline failure — styled documents, not slides.
  if (
    s.paragraphCount >= 3 &&
    s.paragraphChars >= 320 &&
    !s.hasSvg &&
    !s.hasList &&
    !s.hasTable &&
    !s.hasFigure &&
    !s.hasQuote &&
    !s.usesLayout
  ) {
    critiques.push(
      `reads as a document, not a slide: ${s.paragraphCount} paragraphs totalling ${s.paragraphChars} characters with no visual structure or layout — pick a composition and draw it`,
    );
  } else if (s.paragraphCount >= 3 && s.usesLayout && s.paragraphChars >= 520) {
    critiques.push(
      `${s.paragraphCount} paragraphs in card/grid containers are still a document — replace the prose with headline, labels, numbers and one drawn structure`,
    );
  }

  // 2. Text volume: a projected slide carries fragments, not prose.
  if (s.textLength > 760) {
    critiques.push(`${s.textLength} characters of visible text is too much for one slide — cut to a headline plus fragments, or move the rest to another slide`);
  }

  // 3. Hierarchy: one unmistakable dominant size, and nothing unreadably small.
  const sizes = [...s.fontSizes].sort((a, b) => a - b);
  if (sizes.length === 0) {
    critiques.push('declares no font sizes at all — a slide needs an explicit type scale with a dominant display size');
  } else {
    const max = sizes[sizes.length - 1];
    const median = sizes[Math.floor(sizes.length / 2)];
    if (max < 56) {
      critiques.push(`the largest type on the slide is ${max}px — set a dominant headline at 64px or more so it reads from the back of the room`);
    } else if (sizes.length >= 3 && median > 0 && max / median < 1.7) {
      critiques.push(`the type scale is flat (largest ${max}px against a median of ${median}px) — separate the headline level from the body level`);
    }
    const tiny = sizes.filter((n) => n > 0 && n < 12);
    if (tiny.length > 0) {
      critiques.push(`uses ${Math.min(...tiny)}px type — nothing on a projected slide may be smaller than 12px`);
    }
  }

  // 4. Repetition: five or more identical blocks is a template, not a design.
  const repeats = maxClassUse(s);
  const sanctionedRepeat = plan && (plan.composition === 'grouped-set' || plan.composition === 'comparison-grid');
  if (repeats >= 5 && !sanctionedRepeat) {
    critiques.push(`${repeats} identical blocks share one class — the composition repeats itself; vary the rhythm or choose a different composition`);
  }

  // 5. Contrast: only two literal colours can be judged without rendering.
  const lowContrast = findLowContrast(s.css);
  if (lowContrast) critiques.push(`poor contrast: ${lowContrast}`);

  // 6. Semantic markup: a wall of divs is a tell that nothing was modelled.
  if (!SEMANTIC_RE.test(s.html) && s.usesLayout) {
    critiques.push('the markup is a wall of <div>s — model the content with <section>/<header>/<ol>/<figure>/<blockquote> so the structure is real');
  }

  // 7. Source layout: a scene stored as one unbroken line is nearly impossible
  //    to edit later and cannot be diffed reliably. Agent output is formatted
  //    before storage, so a one-line scene here means formatting could not
  //    read it - repair that instead of layering more code on top. The
  //    wouldReformat guard exempts inline-only content (an SVG artwork, a
  //    text run): inserting whitespace there would change the render, so
  //    there is nothing for the model to fix.
  if (s.html.length > 600 && !s.html.includes('\n') && wouldReformat('html', s.html)) {
    critiques.push('the whole markup block is on a single line - submit it as one element per line (indented per container) with the same content');
  }
  if (s.css.length > 800 && !s.css.includes('\n') && wouldReformat('css', s.css)) {
    critiques.push('the whole stylesheet is on a single line - submit it as one rule per line with declarations on their own lines');
  }
  if (s.js.length > 400 && !s.js.includes('\n') && wouldReformat('js', s.js)) {
    critiques.push('the whole script is on a single line - submit it as one statement or function per line');
  }

  if (plan) checkPlanAdherence(s, plan, critiques);
  if (plan) checkMotion(s, plan, critiques);
  checkSlop(s, plan, critiques);

  return { critiques };
}
