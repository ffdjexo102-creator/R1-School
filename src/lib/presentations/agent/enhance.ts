// ─── R1 Presentation Agent: prompt enhancement layer (M10) ───────────────────
// Every request passes through here before the agent sees it. The layer's job
// is to turn a short, vague request into an execution specification a designer
// can actually build from — structure, hierarchy, visual system, interaction,
// motion, technical approach, quality bar — WITHOUT changing what the user
// asked for. It is an optimiser, never an author: the user's topic, audience,
// emphasis and outcome are preserved verbatim in `intent`.
//
// Two rules shape the design:
//   1. It is never a single point of failure. The model writes the rich spec;
//      if the model is missing, blocked, slow or returns nonsense, a
//      deterministic pass still produces a usable specification and the
//      request proceeds.
//   2. It is bounded. One short model call, a hard cap on the result, and no
//      extra round-trips — it must not cost more than the work it improves.

import { z } from 'zod';
import type { Presentation } from '../schema';
import { textToPlain } from '../schema';
import { generateJson } from '@/lib/lessons/llm';
import { resolveAiKey } from '@/lib/ai/resolve-key';
import { assertNoDangerousMarkup } from './ops-schema';
import { INTENT_MAX, clampIntent, extractRequirements, packIntent, parseSlideCount } from './intent-spec';

export const EnhancedSpecSchema = z.object({
  /** The request, restated for execution. Never a different presentation. */
  intent: z.string().trim().min(1).max(INTENT_MAX),
  presentationType: z.string().trim().min(1).max(120).default('presentation'),
  audience: z.string().trim().min(1).max(200).default('the stated audience'),
  explicitRequirements: z.array(z.string().trim().min(1).max(600)).max(48).default([]),
  inferredRequirements: z.array(z.string().trim().min(1).max(600)).max(24).default([]),
  slidePlan: z.array(z.string().trim().min(1).max(300)).max(40).default([]),
  visualSystem: z.string().trim().max(1200).default(''),
  technicalNotes: z.string().trim().max(1200).default(''),
  /** Where authored HTML/CSS/JS is the better implementation. */
  customCodeOpportunities: z.array(z.string().trim().min(1).max(300)).max(10).default([]),
  qualityBar: z.array(z.string().trim().min(1).max(300)).max(10).default([]),
}).strict();

export type EnhancedSpec = z.infer<typeof EnhancedSpecSchema>;

export interface EnhanceResult {
  spec: EnhancedSpec;
  /** True when the model wrote the spec, false when the fallback did. */
  enhanced: boolean;
}

const ENHANCE_SCHEMA_HINT = `{"intent":"<the user's request, preserved>","presentationType":"...","audience":"...","explicitRequirements":["..."],"inferredRequirements":["..."],"slidePlan":["slide 1: ...","slide 2: ..."],"visualSystem":"typography, colour, spacing, hierarchy","technicalNotes":"implementation guidance, including where authored HTML/CSS/JS beats a component","customCodeOpportunities":["..."],"qualityBar":["..."]}`;

const ENHANCE_CONTRACT = `You turn a user's presentation request into an execution specification for a senior presentation designer.

You IMPROVE the instruction; you never replace it. The presentation the user asked for is the presentation that gets built: keep their topic, subject, audience, emphasis, tone and outcome. Add the structure, hierarchy, visual system, interaction, motion and technical detail a professional would apply. If the request is vague, choose the most reasonable reading and state it — do not ask questions and do not swap in a topic you prefer.

Reply with ONLY this JSON object, no prose, no fences:
${ENHANCE_SCHEMA_HINT}

Field guidance:
- intent: the user's request, kept intact and made specific enough to execute.
- explicitRequirements: what the user literally asked for. Extract EVERY literal constraint the request states — slide counts, audience, must-include content, must-not content, motion, layout and style directives — one per item, up to 48 items. Never summarise requirements away or merge them into one line: anything you drop here is a requirement the builder never sees.
- inferredRequirements: what a professional would add (structure, tone, an opening/closing, source attribution, pacing).
- slidePlan: one line per slide, in order, each naming what that slide must achieve.
- visualSystem: typography scale, colour, spacing rhythm, alignment, contrast. Name real decisions, not "use good design".
- technicalNotes: how to build it, and explicitly where authored HTML/CSS/JS is the better implementation than a component.
- customCodeOpportunities: concrete visuals better built in code (bespoke diagram, simulation, custom animation, data-driven visual, interactive object).
- qualityBar: what "done" means for this deck (no overflow, no clipping, deliberate whitespace, consistent system).`;

/** Heuristic signals from the raw request — used by the model prompt and the fallback. */
function readSignals(intent: string): {
  slideCount: number;
  audience: string | null;
  isQuestion: boolean;
  wantsInteraction: boolean;
  wantsAnimation: boolean;
  wantsData: boolean;
  isEdit: boolean;
} {
  // One parser for the whole agent stack: "4 slides", "four slides",
  // "a four-slide deck" — whatever form the user wrote.
  const slideCount = parseSlideCount(intent);
  const audience = intent.match(/\b(for|to)\s+((?:[a-z0-9-]+\s+){0,4}(?:students?|learners?|pupils?|teachers?|staff?|parents?|clients?|executives?|managers?|board|audience|cohort|beginners?|kids?|children))\b/i);
  return {
    slideCount: Math.min(30, slideCount),
    audience: audience ? audience[2].trim() : null,
    isQuestion: /\?\s*$/.test(intent.trim()),
    wantsInteraction: /\b(interactive|interactive|click|explore|simulat|quiz|hotspot|hover|drag|play with|learn by doing)\b/i.test(intent),
    wantsAnimation: /\b(animat|motion|transition|build|reveal|sequence)\w*/i.test(intent),
    wantsData: /\b(chart|graph|data|statistic|metric|numbers|table|compare\w*|breakdown)\b/i.test(intent),
    isEdit: /\b(this slide|the slide|make it|change|tweak|adjust|instead|redo|rewrite)\b/i.test(intent),
  };
}

const SLIDE_SIZE = '1280x720';

/**
 * Deterministic specification. Runs when there is no AI key, when the model
 * call fails, or when its answer does not parse. It is deliberately simple and
 * honest: it never invents content the user did not ask for.
 */
export function buildFallbackSpec(intent: string, doc: Presentation | null): EnhancedSpec {
  // Total function: never throws, whatever length or shape the request has.
  const safeIntent = clampIntent(intent);
  const s = readSignals(safeIntent);
  const requirements = extractRequirements(safeIntent);
  const existing = doc ? `${doc.slides.length} slide${doc.slides.length === 1 ? '' : 's'} exist already; edit them in place unless the request clearly calls for a new deck.` : 'This is a new presentation.';
  const plan: string[] = [];
  if (s.slideCount > 0) {
    plan.push(`slide 1: open with the single idea the request is about — one strong headline, nothing else competing`);
    for (let i = 2; i <= Math.min(s.slideCount, 12); i += 1) {
      const role = i === s.slideCount ? 'close: the takeaway or call to action' : `slide ${i}: develop the next part of the request (one idea per slide)`;
      plan.push(role);
    }
  } else {
    plan.push(
      'slide 1: open with the core idea — one strong headline',
      'slides 2..n: one idea per slide, each with a visual that carries it',
      'final slide: the takeaway or call to action',
    );
  }
  return EnhancedSpecSchema.parse({
    intent: safeIntent,
    presentationType: 'presentation',
    audience: s.audience ?? (s.isEdit ? 'the presenter editing an existing deck' : 'a general professional audience'),
    explicitRequirements: (requirements.length > 0 ? requirements : [safeIntent]).slice(0, 48),
    inferredRequirements: [
      existing,
      'One idea per slide, with a clear visual hierarchy: headline, supporting content, breathing room.',
      'Consistent design system across the deck: one type scale, one spacing rhythm, a small deliberate palette.',
      s.isEdit ? 'Change only what the request asks for; leave everything else exactly as it is.' : 'A deliberate close that matches the opening.',
    ],
    slidePlan: plan,
    visualSystem: `Canvas is ${SLIDE_SIZE}. Keep a ~96px margin on every edge and ~1088px of usable content width. One display size for headlines and one for body, high contrast, no more than two accent colours.`,
    technicalNotes: [
      'Prefer a real R1 component when it fits the content (text, image slot, table, chart, timeline, flowchart).',
      'Use kind:"html" with props.code for anything the components do not cover: bespoke diagrams, advanced layouts, custom animation, simulations, data-driven visuals, interactive learning objects, SVG or canvas artwork.',
      'Authored code is sanitized: semantic markup, block-scoped CSS, no network calls, no external assets, no eval, no frame access. Scripts run in a sandboxed runtime (present mode + export).',
    ].join(' '),
    customCodeOpportunities: [
      s.wantsData ? 'A bespoke chart or data-driven visual when the built-in chart types do not fit the data.' : '',
      s.wantsInteraction ? 'An interactive object: hotspot diagram, step-through process, or draggable concept.' : '',
      s.wantsAnimation ? 'Custom motion or a slide-to-slide transition beyond the standard set.' : '',
      'A complex multi-region layout that would be fragile when composed from fixed components.',
    ].filter((x) => x.length > 0),
    qualityBar: [
      'Nothing overflows its region and nothing is clipped.',
      'Every region of the canvas is used deliberately; no accidental empty space.',
      'Consistent alignment and spacing across slides.',
      'Readable contrast at presentation distance.',
    ],
  });
}

/**
 * Render the specification the agent actually reads. `creativeDirection` is the
 * deck-level direction from the Creative Director stage (creative-direction.ts);
 * it is appended as governing context so generation cannot treat it as optional
 * advice that sits above the concrete instructions.
 */
export function renderExecutionSpec(spec: EnhancedSpec, creativeDirection?: string): string {
  const list = (items: string[]) => (items.length > 0 ? items.map((i) => `  - ${i}`).join('\n') : '  - (none stated)');
  const body = `ENHANCED EXECUTION SPECIFICATION (derived from the user's request — build exactly this presentation):

SUBJECT / INTENT (authoritative, do not change):
${spec.intent}

PRESENTATION TYPE: ${spec.presentationType}
AUDIENCE: ${spec.audience}

EXPLICIT REQUIREMENTS:
${list(spec.explicitRequirements)}

INFERRED REQUIREMENTS (what a professional adds):
${list(spec.inferredRequirements)}

SLIDE PLAN (structure and order):
${list(spec.slidePlan)}

VISUAL SYSTEM:
${spec.visualSystem || 'Choose a deliberate, consistent system: type scale, palette, spacing rhythm, alignment.'}

TECHNICAL NOTES (how to build it):
${spec.technicalNotes || 'Use a component when it fits; author HTML/CSS/JS when it does not.'}

WHERE AUTHORED HTML/CSS/JS IS THE RIGHT TOOL:
${list(spec.customCodeOpportunities)}

QUALITY BAR (check before you finish):
${list(spec.qualityBar)}`;
  return creativeDirection ? `${body}\n\n${creativeDirection}` : body;
}

export interface EnhanceOptions {
  transport?: typeof generateJson;
  /** Slide inventory, so the spec can respect an existing deck. */
  doc?: Presentation | null;
  maxTokens?: number;
  /** The model the user picked, forwarded to the transport. */
  model?: string;
  /** Per-call ceiling, clamped to the remaining request budget by the caller. */
  timeoutMs?: number;
  /** Request-level cancellation; aborts the enhancement call. */
  signal?: AbortSignal;
}

/**
 * Produce the execution specification. Never throws: a failed enhancement
 * degrades to the deterministic specification rather than blocking the request.
 */
export async function enhancePrompt(
  intent: string,
  options: EnhanceOptions = {},
): Promise<EnhanceResult> {
  const safeIntent = clampIntent(intent);
  // Last line of defence: even a bug in the fallback itself must not fail the
  // request — the minimal spec has defaults for every field but intent.
  const fallback = (): EnhanceResult => {
    try {
      return { spec: buildFallbackSpec(safeIntent, options.doc ?? null), enhanced: false };
    } catch {
      return { spec: EnhancedSpecSchema.parse({ intent: safeIntent.trim() || 'Build a presentation from this request.' }), enhanced: false };
    }
  };
  const transport = options.transport ?? generateJson;
  try {
    // No budget left (or already cancelled): skip the model call entirely and
    // use the deterministic spec — enhancement is advisory, never required.
    if (options.signal?.aborted) return fallback();
    const apiKey = await resolveAiKey();
    if (!apiKey) return fallback();
    const inventory = options.doc
      ? options.doc.slides
          .slice(0, 12)
          .map((s, i) => `${i + 1}. ${s.name || '(untitled)'} — ${s.elements.length} element(s)${s.hidden ? ' [hidden]' : ''}`)
          .join('\n')
      : 'This is a new presentation (no slides yet).';
    const signals = readSignals(intent);
    const raw = await transport<unknown>({
      systemPrompt: ENHANCE_CONTRACT,
      userPrompt: `USER REQUEST (every requirement in it must be extracted, not summarised):
${packIntent(safeIntent, 8000)}

REQUEST SIGNALS (detected, may be empty — trust the request text over these):
- explicit slide count: ${signals.slideCount || 'not stated'}
- audience: ${signals.audience ?? 'not stated'}
- asks for interaction: ${signals.wantsInteraction}
- asks for animation/motion: ${signals.wantsAnimation}
- involves data: ${signals.wantsData}
- is an edit to existing work: ${signals.isEdit}

CURRENT DECK:
${inventory}

Return the JSON specification now.`,
      apiKey,
      temperature: 0.4,
      maxTokens: options.maxTokens ?? 2000,
      timeoutMs: options.timeoutMs ?? 60000,
      ...(options.signal ? { signal: options.signal } : {}),
      // The user's model pick applies to the enhancement turn too, so the whole
      // request is served by the model they chose.
      ...(options.model ? { model: options.model } : {}),
    });
    const parsed = EnhancedSpecSchema.safeParse(raw);
    if (!parsed.success) return fallback();
    // The model must not smuggle markup into the spec, and must not have
    // replaced the subject: the original request always stays authoritative.
    assertNoDangerousMarkup(parsed.data, 'spec');
    if (parsed.data.intent.trim().length === 0) return fallback();
    return { spec: { ...parsed.data, intent: safeIntent }, enhanced: true };
  } catch {
    return fallback();
  }
}

/** Plain-text one-liner describing the deck, for the agent context. */
export function describeDeck(doc: Presentation): string {
  return doc.slides
    .slice(0, 6)
    .map((s) => `${s.name || 'untitled'}: ${s.elements.slice(0, 4).map((e) => e.text ? textToPlain(e.text).slice(0, 40) : e.kind).join(' | ')}`)
    .join(' / ');
}
