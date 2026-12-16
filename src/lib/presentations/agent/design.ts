// ─── R1 Presentation Agent: design generation mode (M11) ─────────────────────
// A second way for the agent to work.
//
// Structured mode stays the reliable editing path: precise text, position,
// colour and typography changes land as validated operations on canonical
// state, and everything stays individually selectable.
//
// Design mode exists for the other kind of request — "make a premium dark
// title slide", "build a sophisticated timeline", "redesign this slide so it
// looks like a keynote" — where the quality of the finished visual is the goal
// and assembling rectangles is the wrong tool. In design mode the agent plans
// the composition, then writes the slide's HTML/CSS directly.
//
// Two rules shape this module:
//
//  1. Design quality outranks editability. The artifact is allowed to be rich,
//     layered, gradient-heavy and hand-composed. It is NOT reduced to registry
//     primitives, and it is NOT minimised for the sake of individual element
//     selection.
//
//  2. Generated markup is never a loophole in the security boundary. A design
//     artifact is the same kind of object as a custom code block: it goes
//     through the one canonical sanitizer, its CSS is scoped, and its script
//     obeys the offline policy. Design mode has no privileged path.

import { z } from 'zod';
import { SLIDE_HEIGHT, SLIDE_WIDTH } from '../schema';
import { UNBOUNDED_ANIMATION_RE, hiddenRootDeclaration, sanitizeCustomCode } from '../custom-code';
import type { CustomCode } from '../custom-code';
import { wouldReformat } from '../code-format';
import { assertNoDangerousMarkup } from './ops-schema';
import { COMPOSITION_MENU, CONTENT_SHAPE_MENU, CONTENT_SHAPES, COMPOSITIONS, normalizeCompositionId } from './composition';
import { packIntent, parseSlideCount, renderRequirementList } from './intent-spec';
import { AGENT_ICON_CATALOG_PROMPT } from '../icons';

// ─── Visual direction catalogue ──────────────────────────────────────────────
// Not a fixed house style: a menu the model chooses from, so the user's words
// decide the direction. Each entry states what the direction actually means so
// the model can apply it rather than imitate a vague adjective.

export interface VisualDirection {
  id: string;
  label: string;
  guidance: string;
}

export const VISUAL_DIRECTIONS: VisualDirection[] = [
  { id: 'editorial', label: 'Premium editorial', guidance: 'generous margins, a strong type scale, a serif or high-contrast display face, restrained accent colour, rules and whitespace doing the work' },
  { id: 'apple-minimal', label: 'Apple-inspired minimalism', guidance: 'one idea per slide, very large type, near-black on near-white or vice versa, almost no decoration, precise optical spacing' },
  { id: 'cinematic', label: 'Cinematic', guidance: 'dark cinematic base, dramatic scale contrast, a single luminous focal element, vignette and depth, generous negative space' },
  { id: 'saas', label: 'Modern SaaS', guidance: 'clean neutral surface, one confident brand accent, soft depth, crisp grid, product-style feature blocks' },
  { id: 'luxury', label: 'Luxury', guidance: 'restrained palette with one metallic or deep accent, fine letter-spacing on small caps, thin dividers, high contrast, slow confidence' },
  { id: 'academic', label: 'Academic', guidance: 'clear structure, legible body size, a conventional type pairing, visible hierarchy, a sense of citation and rigour' },
  { id: 'futuristic', label: 'Futuristic', guidance: 'deep base, luminous accent, layered gradients and glow, technical grid texture, monospaced data accents' },
  { id: 'corporate', label: 'Corporate', guidance: 'professional neutral palette, structured header/content/footer zones, data shown clearly, unembellished but polished' },
  { id: 'magazine', label: 'Magazine', guidance: 'asymmetric editorial grid, oversized headline, pull-quote or stat interruptions, strong image-or-type rhythm' },
  { id: 'data-heavy', label: 'Data-heavy analytical', guidance: 'dense but ordered, a real grid, tabular alignment, charts drawn with CSS/SVG, legends and units, colour used to encode meaning' },
  { id: 'dark-technical', label: 'Dark technical', guidance: 'dark neutral base, hairline borders, mono labels, dense data surfaces, restrained glow only where it carries meaning' },
  { id: 'educational', label: 'Clean educational', guidance: 'high legibility, generous leading, a calm palette, diagrams that explain, one concept per visual' },
];

// ─── Design brief ────────────────────────────────────────────────────────────
// The planning stage. Deliberately short and concrete: a brief full of
// abstract adjectives produces abstract output, so every field asks for a
// decision the model must actually make.
//
// The first three fields are the ones that stop the output from being a
// document. `contentShape` names what the content IS, `composition` names the
// drawing that expresses it, and `visualEvidence` states what the audience
// will SEE rather than read. A brief that cannot fill those in is not a
// design brief yet.

export const DesignPlanSchema = z.object({
  purpose: z.string().trim().min(1).max(300),
  slidePurpose: z.string().trim().min(1).max(300),
  /** What the content is: process, comparison, quantity, quote… */
  contentShape: z.enum(CONTENT_SHAPES.map((s) => s.id) as [string, ...string[]]),
  /** The visual composition chosen to express that shape. */
  composition: z.preprocess(
    normalizeCompositionId,
    z.enum(COMPOSITIONS.map((c) => c.id) as [string, ...string[]]),
  ),
  /** What is actually drawn — the visual device, in one sentence. */
  visualEvidence: z.string().trim().min(1).max(400),
  visualDirection: z.enum(VISUAL_DIRECTIONS.map((d) => d.id) as [string, ...string[]]),
  /** 2-5 colours, named, with their role. */
  palette: z.array(z.string().trim().min(1).max(40)).min(2).max(5),
  /** The type scale as concrete sizes in px, e.g. "72 / 28 / 18". */
  typeScale: z.string().trim().min(1).max(200),
  /** The layout regions, in reading order. */
  layoutStructure: z.array(z.string().trim().min(1).max(200)).min(1).max(6),
  hierarchy: z.string().trim().min(1).max(300),
  spacingSystem: z.string().trim().min(1).max(200),
  backgroundTreatment: z.string().trim().min(1).max(300),
  alignmentSystem: z.string().trim().min(1).max(200),
  dominantVisual: z.string().trim().min(1).max(300),
  informationDensity: z.string().trim().min(1).max(200),
  compositionStrategy: z.string().trim().min(1).max(300),
  /**
   * The motion decision: what moves, when, how — or an explicit refusal
   * ("static, no animation") when stillness is the choice. Empty means no
   * decision was made, which inspection treats as a missing requirement.
   */
  motion: z.string().trim().max(300).optional().default(''),
  /**
   * The sentence that must be false of this slide. Naming the default the
   * design is refusing makes it much harder to quietly ship it.
   */
  notThis: z.string().trim().min(1).max(300),
}).strict();
export type DesignPlan = z.infer<typeof DesignPlanSchema>;

// ─── Generated artifact ──────────────────────────────────────────────────────

export const DesignArtifactSchema = z.object({
  plan: DesignPlanSchema,
  design: z.object({
    html: z.string().min(1),
    css: z.preprocess((v) => (v === null ? '' : v), z.string().optional().default('')),
    js: z.preprocess((v) => (v === null ? '' : v), z.string().optional().default('')),
  }).strict(),
  summary: z.array(z.string().trim().max(200)).max(10).default([]),
}).strict();
export type DesignArtifact = z.infer<typeof DesignArtifactSchema>;

/** Strict parse; throws with a precise reason so the correction turn can use it. */
export function parseDesignArtifact(raw: unknown): DesignArtifact {
  const parsed = DesignArtifactSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(
      `Invalid design response${first ? `: ${first.path.join('.')} — ${first.message}` : ''}`,
    );
  }
  return parsed.data;
}

// ─── Intent routing ──────────────────────────────────────────────────────────
// The user should not have to know which mode runs. This is a cheap, local
// first opinion: design-heavy verbs and nouns route to design mode, precise
// edit verbs stay structured, and anything ambiguous is resolved by the model
// itself (see the generation prompt, which may also choose structured mode).

const DESIGN_STRONG = /\b(design|redesign|revamp|rethink|restyle|recompose|create|generate|build|make|produce|compose)\b[^.!?]{0,40}\b(slide|deck|presentation|keynote|look|feel|style|layout|hero|title|cover|infographic|timeline|comparison|visual)\b/i;
const DESIGN_NOUNS = /\b(premium|beautiful|gorgeous|stunning|elegant|modern|futuristic|cinematic|luxury|minimal|editorial|professional|high[- ]quality|beautiful looking|apple[- ]like|keynote[- ]like|visually|gradient|glassmorphism|aesthetic|look and feel)\b/i;
const DESIGN_ARTIFACTS = /\b(infographic|timeline|visual(isation|ization)?|diagram|comparison|matrix|hero section|cover slide|title slide|section divider|data story|dashboard|process graphic|animated)\b/i;
// "make it dark blue", "make this bigger": a property tweak, not a redesign.
const STRUCTURED_EDIT = /\b(change|set|move|resize|recolour|recolor|rename|duplicate|delete|remove|reorder|align|swap|centre|center)\b|\bmake (it|this|that)\b|\bfont (size|colour|color)\b/i;
// These words only ever mean "make a new visual", whatever they are applied
// to, so they route to design mode on their own.
const DESIGN_ONLY_VERB = /\b(redesign|revamp|restyle|recompose|rethink|beautify|elevate)\b/i;
const PRECISE_TARGET = /\b(this|that|the (title|heading|text|box|shape|image|element|paragraph|list))\b/i;

/**
 * The slide count the request states outright — "4 slides", "four slides",
 * "a 12-slide deck", "a four-slide deck". Zero when the request names no
 * count. See parseSlideCount (intent-spec.ts) for why words count too.
 *
 * Kept deliberately literal: it only reports a number the user actually wrote,
 * so nothing is ever invented from the deck that happens to exist.
 */
export function requestedSlideCount(intent: string): number {
  // One parser for the whole agent stack (see parseSlideCount): digits and
  // number words both count, anything else reports "not stated".
  return Math.min(30, parseSlideCount(intent));
}

/**
 * Cues that the request is BUILDING A DECK — new slides to author — rather
 * than editing the slide the user happens to have selected.
 */
const DECK_BUILD = /\b(slides?|decks?|presentations?|keynotes?|lectures?|briefings?|pitch(?:\s+decks?)?|chapters?|sections?|parts?)\b|بريزنتيشن|عرض\s*تقديمي|شرائح|سلايدات/i;
const EXPLICIT_SINGLE_SLIDE = /\b(this slide|current slide|one slide|1 slide|single slide|only one slide|just a slide|redesign this|restyle this|beautify this)\b|هذه الشريحة|شريحة واحدة فقط/i;
const EXPLICIT_SINGLE_SLIDE_ARCHETYPE = /\b(?:a|one|only a|just a|this|current)\s+(title slide|cover slide|hero slide|closing slide|timeline slide|comparison slide|slide)\b/i;
const STRUCTURAL_ADD_SLIDES_RE = /^\s*(?:please\s+)?add\s+(?:\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:blank\s+)?slides?(?:\s+named\b|$)/i;

const MULTI_SLIDE_PHRASE_RE =
  /\b(all slides|every slide|each slide|across (?:all )?slides|across the (?:whole |entire )?deck|entire deck|whole presentation|throughout the presentation|remaining slides|other slides|all of the slides|slides\s+\d+\s*(?:,|and|&|to|-|through)\s*\d+|redesign\s+(?:the\s+)?(?:whole\s+|entire\s+)?(?:deck|presentation))\b|(?:كل\s*الشرائح|جميع\s*الشرائح|كل\s*السلايدات|جميع\s*السلايدات|باقي\s*الشرائح|الشرائح\s*الأخرى|كامل\s*العرض)/i;
const SLIDE_NUMBER_MENTION_RE =
  /(?:\b(?:slides?|pages?)\s*(?:number|num|no\.?|#)?\s*(\d+)\b|\b(?:and|&|,)\s*(?:number|no\.?|#)?\s*(\d+)\b|(?:شريحة|الشريحة|سلايد)\s*(?:رقم\s*)?(\d+))/gi;

/**
 * True when the user is targeting multiple existing slides or the whole deck
 * for fixes/refactors ("slide number 2 is empty and number 3 has errors",
 * "fix all slides", "شريحة 2 و 3"), which must run through the structured
 * multi-slide pipeline rather than 1-slide scene replacement.
 */
export function isMultiSlideEditRequest(intent: string): boolean {
  const text = intent.trim();
  if (!text) return false;
  if (MULTI_SLIDE_PHRASE_RE.test(text)) return true;

  const numbers = new Set<string>();
  for (const m of text.matchAll(SLIDE_NUMBER_MENTION_RE)) {
    const num = m[1] ?? m[2] ?? m[3];
    if (num) numbers.add(num);
  }
  return numbers.size >= 2;
}

/**
 * A request that asks for a multi-slide deck cannot be answered by designing
 * one slide: the design path writes exactly one slide's scene and never
 * creates slides, so both counted ("4-slide presentation about X") AND
 * uncounted ("Create a presentation about X") deck requests route to the
 * multi-slide architect/builder pipeline unless explicitly scoped to a single slide.
 */
export function isMultiSlideDeckCreation(
  intent: string,
  options?: { existingSlideCount?: number; hasReferenceFiles?: boolean },
): boolean {
  const text = intent.trim();
  if (!text) return false;
  if (isMultiSlideEditRequest(text)) return false;

  const count = requestedSlideCount(text);
  if (count >= 2 && DECK_BUILD.test(text)) return true;
  if (count === 1 || EXPLICIT_SINGLE_SLIDE.test(text)) return false;

  const hasDeckCreateVerb = /\b(create|build|generate|make|produce|compose|prepare|draft|turn\s+.{1,60}\s+into)\b|أنشئ|انشئ|اعمل|اصنع|صمم|جهز|سوي/i.test(text);
  const asksForWholeDeck = /\b(presentation|deck|pitch\s+deck|keynote|slideshow|slide\s*deck|briefing\s+deck)\b|بريزنتيشن|عرض\s*تقديمي/i.test(text);
  const asksForMultipleSlides = /\b(create|build|generate|make|produce|compose|prepare|draft)\b[^.!?]{0,40}\bslides\b/i.test(text);

  // "with a cover slide and timeline slide" names multiple slide roles inside
  // a whole-deck request — do not misclassify as a 1-slide edit. Only block
  // when there is NO whole-deck ask and it explicitly names a single slide type.
  if (!asksForWholeDeck && EXPLICIT_SINGLE_SLIDE_ARCHETYPE.test(text)) {
    return false;
  }

  if (asksForMultipleSlides) return true;
  if (!options) return false;

  if (hasDeckCreateVerb && asksForWholeDeck) return true;

  if (options.hasReferenceFiles && asksForWholeDeck && !STRUCTURED_EDIT.test(text)) {
    return true;
  }
  if (
    typeof options.existingSlideCount === 'number' &&
    options.existingSlideCount === 0 &&
    !STRUCTURAL_ADD_SLIDES_RE.test(text) &&
    (hasDeckCreateVerb || asksForWholeDeck)
  ) {
    return true;
  }
  return false;
}

export interface DesignIntent {
  /** 'design' = generate visual design, 'structured' = precise edits, 'auto' = ask the model. */
  route: 'design' | 'structured' | 'auto';
  reason: string;
}

/**
 * Local first opinion on which mode fits. Deliberately conservative: a wrong
 * 'structured' guess on a design request is recoverable (the user asks
 * again), whereas forcing design mode onto a one-word colour change would be
 * destructive and slow.
 */
export function detectDesignIntent(
  intent: string,
  hasSelection = false,
  options?: { existingSlideCount?: number; hasReferenceFiles?: boolean },
): DesignIntent {
  const text = intent.trim();
  if (text.length === 0) return { route: 'auto', reason: 'empty request' };

  // A precise edit of an existing selection is structured even if it says
  // "design" — the user is pointing at something specific.
  if (hasSelection && PRECISE_TARGET.test(text) && STRUCTURED_EDIT.test(text)) {
    return { route: 'structured', reason: 'precise edit of a selected element' };
  }
  // Building a multi-slide deck OR editing multiple existing slides must always
  // go through the structured pipeline — never single-slide `design` overwrite.
  if (isMultiSlideEditRequest(text)) {
    return { route: 'structured', reason: 'multi-slide edit request — use structured multi-slide edit path' };
  }
  if (isMultiSlideDeckCreation(text, options)) {
    return { route: 'structured', reason: 'multi-slide deck creation — the structured path creates each slide' };
  }
  // A one-line change with no design language is structured.
  if (STRUCTURED_EDIT.test(text) && !DESIGN_NOUNS.test(text) && !DESIGN_ARTIFACTS.test(text)) {
    return { route: 'structured', reason: 'precise edit verbs without design intent' };
  }
  if (DESIGN_ARTIFACTS.test(text) || DESIGN_NOUNS.test(text) || DESIGN_STRONG.test(text) || DESIGN_ONLY_VERB.test(text)) {
    return { route: 'design', reason: 'design-heavy request' };
  }
  return { route: 'auto', reason: 'no clear signal — model decides' };
}

// ─── Sanitization: the security boundary ─────────────────────────────────────

export interface PreparedDesign {
  code: CustomCode;
  /** Selector the design must fill; the canvas, not a card. */
  scope: string;
  notes: string[];
}

/**
 * Models love `@import url(https://fonts.googleapis.com/…)` — but the deck
 * must never fetch external styles, so inspection rejects it and the user sees
 * "Couldn't complete… Your existing slide was left unchanged". The sanitizer
 * already drops it on the way in; this strips it BEFORE inspection so one
 * font line can't kill an otherwise good slide. The design keeps rendering
 * with system fonts.
 */
export function stripBannedCssImports(css: string): string {
  return String(css ?? '')
    .replace(/@import\s+(url\([^)]*\)|["'][^"']*["'])[^;]*;?/gi, '')
    .trim();
}

/**
 * Run a generated design through the ONE canonical sanitizer. Design mode has
 * no privileged path: the same allowlisted markup, the same block-scoped CSS
 * and the same offline script policy that protect a hand-written custom block
 * also protect generated work. Returns an error rather than a half-trusted
 * artifact.
 */
export function prepareDesign(
  design: { html: string; css?: string; js?: string },
  scope: string,
): { ok: true; value: PreparedDesign } | { ok: false; errors: string[] } {
  assertNoDangerousMarkup({ code: { html: design.html, css: design.css ?? '', js: design.js ?? '' } }, 'design.code');
  const result = sanitizeCustomCode(
    { html: design.html, css: design.css ?? '', js: design.js ?? '' },
    scope,
  );
  if (!result.ok) return { ok: false, errors: result.errors };
  if (result.value.html.trim().length === 0) {
    return { ok: false, errors: ['design produced no markup'] };
  }
  return { ok: true, value: { code: result.value, scope, notes: result.notes } };
}

// ─── Deterministic design inspection ─────────────────────────────────────────

export interface DesignCheck {
  ok: boolean;
  problems: string[];
}

/**
 * Static checks on generated HTML/CSS that are decidable without a browser.
 * These run before the artifact is allowed anywhere near a document, and again
 * after each refinement.
 */
export function inspectDesign(design: { html: string; css?: string; js?: string } | undefined | null): DesignCheck {
  const problems: string[] = [];
  // A reply that is not a design at all is a recoverable answer problem, not a
  // crash: the refinement turn gets told, and the slide keeps what it had.
  if (!design || typeof design.html !== 'string' || design.html.trim().length === 0) {
    return { ok: false, problems: ['the reply contained no design markup'] };
  }
  const html = design.html ?? '';
  const css = design.css ?? '';

  // External resources: the deck must survive being opened offline.
  if (/<(img|video|audio|source|iframe|embed|object)\b[^>]*\bsrc\s*=\s*["']https?:/i.test(html)) {
    problems.push('references an external media URL — inline the artwork as CSS/SVG or use an R1 image asset');
  }
  if (/(?:src|href)\s*=\s*["']\/\//i.test(html)) {
    problems.push('references a protocol-relative URL');
  }
  if (/@import\b/i.test(css)) problems.push('uses @import — the deck must not fetch external styles');
  if (/url\(\s*["']?(?!data:)[^)]*\)/i.test(css)) {
    problems.push('uses url() to an external resource');
  }
  // Motion that never settles. In Present mode an `infinite` iteration count
  // replays the keyframes for as long as the slide is on screen: the animation
  // reaches its final state and starts over, repeatedly, with nobody asking it
  // to. A reveal must settle — finite iterations, `forwards`/`both` to hold the
  // end state — so an unbounded loop is rejected here and the refinement turn
  // is told to fix it.
  if (UNBOUNDED_ANIMATION_RE.test(`${css}\n${html}`)) {
    problems.push('declares an unbounded animation loop (infinite) — every animation must settle: finite iteration count, and forwards/both to hold the end state');
  }
  if (/<(script|iframe|object|embed|form)\b/i.test(html)) {
    problems.push('contains an executable or embedding element');
  }
  if (/\son[a-z]+\s*=/i.test(html)) problems.push('contains an inline event handler');

  // A root that hides itself never shows the slide. A hidden root is only
  // legitimate when an animation reveals it (and the emitter then holds the
  // end state); hidden with nothing to reveal it — including a class added only
  // by the scene's script, which the editor never runs — is a blank slide.
  const hiddenRoot = hiddenRootDeclaration(css);
  if (hiddenRoot) {
    problems.push(`hides its own slide root (${hiddenRoot}) with no animation to reveal it — the slide would render blank`);
  }

  // Composition: a design that only paints a corner is not a slide. The root
  // region may be any block element — designs naturally reach for <section> or
  // <main> rather than a stack of <div>s.
  const hasRootBlock = /<(div|section|main|article)\b[^>]*\bclass\s*=\s*["'][^"']*\b(slide|scene|canvas|root|deck|design|hero|frame)\b/i.test(html);
  if (!hasRootBlock && !/(position|inset|flex|grid)\s*:/i.test(css)) {
    problems.push('no full-bleed root region — the design must occupy the whole slide');
  }
  if (html.replace(/<[^>]+>/g, ' ').trim().length === 0) {
    problems.push('has no visible content');
  }

  // Balance: unbalanced markup is a broken layout, not a style choice.
  for (const tag of ['div', 'section', 'span', 'ul', 'li', 'p', 'h1', 'h2', 'h3']) {
    const open = (html.match(new RegExp(`<${tag}\\b`, 'gi')) ?? []).length;
    const close = (html.match(new RegExp(`</${tag}>`, 'gi')) ?? []).length;
    if (open !== close) {
      problems.push(`unbalanced <${tag}> markup (${open} open, ${close} close)`);
    }
  }
  if (/{[^}]*$/.test(css.trim())) problems.push('CSS ends inside an unclosed block');

  // One-line scenes cannot be edited reliably in the Studio's code editor and
  // are hostile to every later change. Agent output is formatted before this
  // check runs, so a single-line artifact here means formatting bailed, the
  // model squeezed an oversized scene through a form it cannot sustain, or the
  // content is inline-only (an SVG artwork, a text run) where the printer
  // rightly refuses to inject whitespace. Only the first two are actionable:
  // the wouldReformat guard keeps a valid inline scene from being rejected
  // forever for a shape the formatter itself chose to preserve.
  const js = design.js ?? '';
  if (html.length > 600 && !html.includes('\n') && wouldReformat('html', html)) {
    problems.push('the HTML markup is a single unbroken line - one element per line, indented per container level');
  }
  if (css.length > 800 && !css.includes('\n') && wouldReformat('css', css)) {
    problems.push('the stylesheet is a single unbroken line - one rule per line with declarations on their own lines');
  }
  if (js.length > 400 && !js.includes('\n') && wouldReformat('js', js)) {
    problems.push('the script is a single unbroken line - one statement or function per line');
  }

  return { ok: problems.length === 0, problems };
}

// ─── DesignMode: edit-in-place vs full replacement ───────────────────────────
// "Make the headline bigger and change the accent colour" must not rebuild the
// slide: the agent should edit the existing scene's own CSS (and JS). "Redesign
// this slide" should. The distinction decides how the previous design is shown
// and which contract the user prompt states.

/** Cues that the request targets how the current design LOOKS or BEHAVES. */
const STYLE_ONLY_RE = /\b(restyl(e|ing)|recolou?r|recolor|typograph(y|ic)|typeface|font|colou?r|palette|spac(e|ing)|padding|margin|border|radius|shadow|gradient|contrast|alignment|kerning|leading|dark(er)?|light(er)?|polish|refine|improve|premium|elegant|beautif(y|ier)|look(s)? (better|cooler|nicer|cleaner|more)|make (it|this|the slide) look)\b/i;

/** Cues that the request asks for a different composition altogether. */
const NEW_COMPOSITION_RE = /\b(redesign|rebuild|recompos|rethink|reimagine|redraw|from scratch|start (over|fresh)|instead|replace|different (look|direction|design|composition|layout)|new (design|look|direction|layout)|turn (it|this|the slide) into)\b/i;

/**
 * Whether a design-mode turn should EDIT the existing scene in place (style/
 * spacing/colour/typography/motion requests) rather than fully replace it.
 * Deliberately conservative: without explicit style cues the historical
 * replacement behavior applies.
 */
export function isRestyleIntent(intent: string, hasPrevious: boolean): boolean {
  if (!hasPrevious) return false;
  const text = intent.trim();
  if (text.length === 0) return false;
  if (NEW_COMPOSITION_RE.test(text)) return false;
  return STYLE_ONLY_RE.test(text);
}

// ─── Design prompt construction ──────────────────────────────────────────────

const CANVAS = `${SLIDE_WIDTH}x${SLIDE_HEIGHT}`;

const DIRECTION_MENU = VISUAL_DIRECTIONS
  .map((d) => `  - ${d.id}: ${d.label} — ${d.guidance}`)
  .join('\n');

/** The brief alone. The planning stage never writes markup, so it never sees a design field. */
const PLAN_CONTRACT = `Reply with ONLY this JSON object, no prose, no fences:
{"plan":{"purpose":"...","slidePurpose":"...","contentShape":"<one id from CONTENT SHAPES>","composition":"<one id from COMPOSITIONS>","visualEvidence":"what is actually drawn — the device the audience sees, not a description of the text","visualDirection":"<one id from the list>","palette":["#hex","..."],"typeScale":"e.g. 88 / 30 / 18 px","layoutStructure":["region 1","region 2"],"hierarchy":"what the eye reads first, second, third","spacingSystem":"e.g. 96px margin, 24px gutters, 8px base unit","backgroundTreatment":"...","alignmentSystem":"grid or axis everything snaps to","dominantVisual":"the one element that carries the slide","informationDensity":"low / medium / high, and why","compositionStrategy":"how the regions combine","motion":"what moves, when, and how — e.g. 'headline wipes in, then markers stagger'; or 'static, no animation' when stillness is the deliberate choice","notThis":"the default this design refuses to be"}}`;

/** The brief plus the artifact. Generation always returns both together. */
const ARTIFACT_CONTRACT = `Reply with ONLY this JSON object, no prose, no fences:
{"plan":{"purpose":"...","slidePurpose":"...","contentShape":"<one id from CONTENT SHAPES>","composition":"<one id from COMPOSITIONS>","visualEvidence":"what is actually drawn","visualDirection":"<one id from the list>","palette":["#hex","..."],"typeScale":"e.g. 88 / 30 / 18 px","layoutStructure":["region 1","region 2"],"hierarchy":"what the eye reads first, second, third","spacingSystem":"e.g. 96px margin, 24px gutters, 8px base unit","backgroundTreatment":"...","alignmentSystem":"grid or axis everything snaps to","dominantVisual":"the one element that carries the slide","informationDensity":"low / medium / high, and why","compositionStrategy":"how the regions combine","motion":"what moves, when, and how — or 'static, no animation' when stillness is deliberate","notThis":"the default this design refuses to be"},"design":{"html":"...","css":"...","js":""},"summary":["one line describing the result"]}`;

const GENERATION_RULES = `CONTENT SHAPES (name what this content IS, then pick the drawing):
${CONTENT_SHAPE_MENU}

COMPOSITIONS (adapt strategy to content, never pour words into templates):
${COMPOSITION_MENU}

DESIGN RULES:
1. Design a slide, not a document: heading + stacked paragraphs (<h1>Title</h1><p>…</p>) — even inside cards/flex/grid — is still a document with styling. Pick a visual composition that expresses the content.
2. Let content dictate structure: process -> connected stages; chronology -> dated axis; comparison -> aligned lanes; metric -> oversized numeral; relationship -> nodes & edges; quote -> editorial typography. Draw something concrete that is not just sentences.
3. Strong projection scale: dominant display headline (>=64px), paired two-face typography (display + clean body), crisp <=12-word copy fragments (never prose walls).
4. Use the ${CANVAS} canvas deliberately — the design fills the slide edge-to-edge with flex/grid/absolute regions (% or px, never 100vw/100vh/fixed) and intentional whitespace.
5. Small deliberate palette (2-5 roles: bg, ink, accent, support) passing WCAG AA (4.5:1 body, 3:1 display) with soft layered depth (gradients, hairlines, inline SVG).
6. Write semantic HTML (<section>, <header>, <h1>, <ol>, <figure>, <blockquote>, <table> — no div soup) + meaningful class names + CSS custom properties.
7. Real topic content only — no "Lorem ipsum" or placeholder copy.
8. Security & portability: no <script>, no iframe, no onclick=, no external images/fonts/@import/url() (inline SVG/CSS art + system fonts only). Optional js only via DOM + r1cc helper.
9. Distinct compositions across slides; finite motion (@keyframes settling with forwards/both — NEVER infinite) or explicitly "static, no animation".
10. Zero generic AI slop ("Unlock", "Elevate", "Empower", "Dive into", "Game-changer", "Welcome to") and zero emoji icons/bullets.
11. Format editable source cleanly across multiple lines (HTML element per line, CSS rule & declaration per line, JS statement per line — never one unbroken line).`;

/** System prompt for a design-generation turn. */
export function buildDesignSystemPrompt(): string {
  return `You are the R1 Design Agent writing ${CANVAS} slides directly in HTML, CSS, and optional JS. Think like a senior designer before writing code.

WORK THIS ORDER:
  CONTENT -> PURPOSE -> SELECT THE COMPOSITION -> HIERARCHY & LAYOUT -> HTML/CSS/JS matching "plan".

VISUAL DIRECTIONS (choose one matching user tone):
${DIRECTION_MENU}

SHARED R1 AGENCY UI KIT CLASSES (.r1-stage):
.r1-scene, .r1-header-block, .r1-eyebrow, .r1-pill, .r1-split-stage, .r1-bento-grid, .r1-bento-card, .r1-kpi-grid, .r1-kpi-card, .r1-kpi-value, .r1-kpi-label, .r1-kpi-delta, .r1-compare-grid, .r1-compare-col, .r1-process-flow, .r1-process-node, .r1-step-badge, .r1-timeline-rail, .r1-timeline-step, .r1-callout-box, .r1-quote-stage, .r1-glass-card, .r1-matrix-table

${AGENT_ICON_CATALOG_PROMPT}

${GENERATION_RULES}

DECK CONSISTENCY: When a CREATIVE DIRECTION accompanies the request, obey its palette, type pair, and motion strategy while choosing a distinct composition from neighbouring slides.

${ARTIFACT_CONTRACT}`;
}

/**
 * Targeted repair guidance for measured render defects. The review measures REAL
 * pixels, so each finding needs the remedy that fits its class of defect — not a
 * uniform "make every text box smaller", which buys clipping relief on one
 * element by wrecking the hierarchy on another.
 */
export function renderProblemGuidance(problems: string[]): string[] {
  const text = problems.join('\n').toLowerCase();
  const lines: string[] = [];
  if (text.includes('cut off inside its own box') || text.includes('past the slide edge') || text.includes('boundary clips')) {
    lines.push(
      '- CLIPPING / OVERFLOW: the named element does not fit. Give it the room it needs (box width/height, padding, auto-height, a wider column) and let the text wrap; if the copy is simply too long for this composition, edit the words down. Do NOT fix this by shrinking every text size — reduce only the clipped element, and only as far as the measurement demands.',
    );
  }
  if (text.includes('overlaps other content')) {
    lines.push('- OVERLAP: two blocks claim the same pixels. Re-space the layout (grid, gaps, column widths) or move the colliding block; do not stack them or hide one behind the other.');
  }
  if (text.includes('low contrast')) {
    lines.push('- CONTRAST: the finding names the measured ratio and the required minimum. Change the actual foreground/background colours of the named element to a pair that clears the threshold while staying in the deck palette; do not paper over it with a new decorative box unless the direction already calls for one.');
  }
  if (text.includes('characters of text on one slide') || text.includes('excessively dense')) {
    lines.push(
      "- DENSITY: the slide is carrying a page, not a projected slide. Keep the core message and cut the rest to headlines and fragments; where the content is a genuine list that must survive, redistribute it across the deck rather than shrinking type. Preserve the slide's concept — never collapse it into a plain title and paragraph.",
    );
  }
  if (text.includes('no dominant element') || text.includes('below the projection floor')) {
    lines.push('- TYPE SCALE: establish one dominant element at projection size and keep every other block at or above the 12px floor; fix the hierarchy, not just the number.');
  }
  if (text.includes('nothing drawn on the slide')) {
    lines.push('- COMPOSITION: add the drawing the concept calls for (a shape, panel, rule, diagram, chart or image) so the slide is a visual rather than a page of prose. This is the one case where the fix is MORE visual content, not less.');
  }
  if (lines.length === 0) {
    lines.push('- Fix each measured finding at its source: adjust the layout, the box or the copy the measurement names.');
  }
  lines.push(
    "Preserve the deck's visual direction and THIS slide's composition. Repair the measured defect in place — do not discard the design wholesale, and do not answer with a generic title-plus-paragraph slide.",
  );
  return lines;
}

/** User prompt for a design-generation turn. */
export function buildDesignUserPrompt(args: {
  intent: string;
  /** The brief produced by the planning stage, when one exists. */
  brief?: string;
  /** Existing design being replaced, summarised. */
  previous?: string;
  /** True when the request edits how the design looks/behaves in place. */
  restyle?: boolean;
  /** Deterministic findings from a previous attempt. */
  problems?: string[];
  /**
   * Problems measured on the design AS RENDERED in the real slide, by the
   * real browser. Different in kind from `problems`: the attempt was not
   * rejected, it landed and then looked wrong.
   */
  renderProblems?: string[];
  /** The user's requirements, verbatim — nothing here may be lost. */
  requirements?: string[];
  /**
   * The deck-level Creative Direction rendered as text (creative-direction.ts).
   * It governs palette, type pairing, concept and motion — not the per-slide
   * composition decision, which still follows from this slide's content.
   */
  direction?: string;
  /**
   * Composition ids already used by neighbouring slides, so this slide does not
   * repeat the layout that sits either side of it in the deck.
   */
  neighbourCompositions?: string[];
  slideIndex?: number;
  totalSlides?: number;
  /** Attached reference-file context (bounded, cited) — additive. */
  referenceSection?: string;
}): string {
  const parts: string[] = [];
  parts.push(`DESIGN REQUEST (authoritative — every requirement it states must survive):\n${packIntent(args.intent, 10000)}`);
  if (args.referenceSection) {
    parts.push(args.referenceSection);
  }
  if (args.direction) {
    parts.push(`${args.direction}\n\nThis slide must obey the direction above while still choosing the composition its OWN content needs.`);
  }
  if (args.neighbourCompositions && args.neighbourCompositions.length > 0) {
    parts.push(`NEIGHBOURING SLIDES already use these compositions: ${[...new Set(args.neighbourCompositions)].join(', ')}. Do NOT reuse the composition of the slide immediately before or after this one — the deck must not read as one repeated template.`);
  }
  if (args.requirements && args.requirements.length > 0) {
    parts.push(`NON-NEGOTIABLE REQUIREMENTS (verbatim from the user — the design fails if any of these is missing):\n${renderRequirementList(args.requirements)}`);
  }
  if (args.slideIndex) {
    parts.push(`This is slide ${args.slideIndex}${args.totalSlides ? ` of ${args.totalSlides}` : ''}.`);
  }
  if (args.brief) parts.push(`DESIGN BRIEF (from the planning stage — design to this brief):\n${args.brief}`);
  if (args.previous) {
    if (args.restyle) {
      parts.push(
        'EDIT THE EXISTING DESIGN IN PLACE. This slide already has a design the user wants kept; the request changes how it looks or behaves. Return the SAME scene again with the change applied in the code:\n' +
        '  - keep the html structure, the text content, the ids and the class names; add or adjust classes only when the change needs a new hook;\n' +
        '  - make a style change by REWRITING the actual CSS rules that produce the current look — never append override rules at the end of the stylesheet, never leave the CSS untouched and try to fake the change in the markup, never answer with a description instead of the code;\n' +
        '  - if the request involves behaviour, edit the js accordingly and keep the window.r1cc usage as before;\n' +
        '  - keep everything the request does not mention (palette rhythm, type scale, spacing system) as it is;\n' +
        '  - keep the code formatted: one element per line indented per container, one rule and declaration per CSS line;\n' +
        `The current scene, to edit:\n${args.previous}`,
      );
    } else {
      parts.push(`You are REPLACING an existing design on this slide. The new design must fully replace it: do not keep, restyle or layer on top of the old one, and do not leave any of the previous composition visible.\nPrevious design: ${args.previous.slice(0, 600)}`);
    }
  }
  if (args.problems && args.problems.length > 0) {
    parts.push(`A previous attempt was generated and REJECTED by inspection. Fix exactly these problems and keep everything that was already good:\n${args.problems.map((p) => `  - ${p}`).join('\n')}`);
  }
  if (args.renderProblems && args.renderProblems.length > 0) {
    parts.push(
      `The previous design was applied and is now the slide, but when it was RENDERED at 1280x720 these problems were measured on the actual pixels — not guessed at:\n${args.renderProblems.map((p) => `  - ${p}`).join('\n')}\nRedesign the slide so that measurement comes back clean. Keep what worked; fix what was measured.\n${renderProblemGuidance(args.renderProblems).join('\n')}`,
    );
  }
  parts.push(`Write the design brief and the HTML/CSS now. Reply with the JSON object only.`);
  return parts.join('\n\n');
}

/** Render a brief as the compact instruction the planning stage produces. */
export function renderDesignBrief(plan: DesignPlan): string {
  const direction = VISUAL_DIRECTIONS.find((d) => d.id === plan.visualDirection);
  const shape = CONTENT_SHAPES.find((s) => s.id === plan.contentShape);
  const composition = COMPOSITIONS.find((c) => c.id === plan.composition);
  return [
    `PURPOSE: ${plan.purpose}`,
    `THIS SLIDE: ${plan.slidePurpose}`,
    `CONTENT SHAPE: ${plan.contentShape} — ${shape?.signal ?? ''}`,
    `COMPOSITION: ${plan.composition} — ${composition?.drawing ?? ''}`,
    `WHAT IS DRAWN: ${plan.visualEvidence}`,
    `STRUCTURE TO BUILD: ${composition?.structure ?? plan.compositionStrategy}`,
    `VISUAL DIRECTION: ${plan.visualDirection} (${direction?.label ?? plan.visualDirection}) — ${direction?.guidance ?? ''}`,
    `PALETTE: ${plan.palette.join(', ')}`,
    `TYPE SCALE: ${plan.typeScale}`,
    `LAYOUT (in reading order): ${plan.layoutStructure.join(' → ')}`,
    `HIERARCHY: ${plan.hierarchy}`,
    `SPACING: ${plan.spacingSystem}`,
    `BACKGROUND: ${plan.backgroundTreatment}`,
    `ALIGNMENT: ${plan.alignmentSystem}`,
    `DOMINANT VISUAL: ${plan.dominantVisual}`,
    `DENSITY: ${plan.informationDensity}`,
    `COMPOSITION STRATEGY: ${plan.compositionStrategy}`,
    `MOTION: ${plan.motion || 'no motion decision was made — decide it: author keyframes for a reveal/sequence when the request asks for motion, or state "static, no animation" when stillness is deliberate'}`,
    `NOT THIS: ${plan.notThis} — the slide must not end up as this.`,
  ].join('\n');
}

/**
 * Planning stage. Produces the brief the generator then designs to, so the
 * composition is decided before any markup is written.
 *
 * `run` is the caller's model turn (the same broker + correction-retry path
 * the rest of the agent uses), so planning has no privileged transport.
 */
export async function planDesign(
  intent: string,
  run: (args: { systemPrompt: string; userPrompt: string }) => Promise<unknown>,
  slideIndex?: number,
  totalSlides?: number,
  requirements?: string[],
  /** Deck-level creative direction, rendered as text (creative-direction.ts). */
  direction?: string,
  /** Compositions used by neighbouring slides, for variety. */
  neighbourCompositions?: string[],
): Promise<DesignPlan> {
  const raw = await run({
    systemPrompt: `You are the planning stage of a presentation design agent. You produce a design brief only — no HTML, no CSS, no markup.

Design is decided before code exists. Work the brief in this order:

  1. UNDERSTAND THE CONTENT — what is the material really about?
  2. DETERMINE THE PURPOSE of this slide — convince, orient, compare, prove, announce?
  3. SELECT THE COMPOSITION — the content's shape decides the drawing. Be specific: a process is a flow of connected stages, a chronology is an axis with dated markers, a comparison is aligned lanes, a quantity is oversized numerals.
  4. PLAN HIERARCHY AND LAYOUT — read order, regions, type scale, where whitespace and the focal point go.
  5. State WHAT IS DRAWN in "visualEvidence" — a device the audience sees, never "a paragraph explaining…".
  6. DECIDE THE MOTION in "motion" — what moves, when, and how (headline wipes in, markers stagger, numbers count up…), or "static, no animation" when stillness is the deliberate choice. If the request asked for animation, the brief must call for it.

Be concrete and decisive: vague briefs produce generic slides. Name the px sizes, the region names, the exact device. "notThis" must name the boring default you are refusing (usually a heading with stacked paragraphs).

CONTENT SHAPES — choose one id:
${CONTENT_SHAPE_MENU}

COMPOSITIONS — choose one id that honestly expresses that shape:
${COMPOSITION_MENU}

VISUAL DIRECTIONS — choose one id, letting the user's wording decide:
${DIRECTION_MENU}

Reply with ONLY this JSON object:
${PLAN_CONTRACT}`,
    userPrompt: `REQUEST (authoritative — carry every requirement it states):
${packIntent(intent, 8000)}${slideIndex ? `\nThis is slide ${slideIndex}${totalSlides ? ` of ${totalSlides}` : ''}.` : ''}${requirements && requirements.length > 0 ? `\n\nNON-NEGOTIABLE REQUIREMENTS (verbatim — the brief must honour all of them):\n${renderRequirementList(requirements)}` : ''}${direction ? `\n\n${direction}\n\nThe brief must obey this deck direction, while this slide's composition still follows from its own content.` : ''}${neighbourCompositions && neighbourCompositions.length > 0 ? `\n\nThe neighbouring slides already use: ${[...new Set(neighbourCompositions)].join(', ')}. Choose a different composition.` : ''}

Decide the design brief now. The composition must follow from what the content is, not from habit.`,
  });
  // A brief is guidance, not authority: if the plan cannot be read, the
  // generator still runs with the raw intent rather than failing the request.
  const plan = DesignPlanSchema.safeParse((raw as { plan?: unknown })?.plan ?? raw);
  if (!plan.success) throw new Error('design planning did not return a usable brief');
  return plan.data;
}
