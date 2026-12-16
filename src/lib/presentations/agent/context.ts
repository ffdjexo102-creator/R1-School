// ─── R1 Presentation Agent: compact scoped context (M3) ──────────────────────
// Never dump the whole presentation. The model gets: presentation meta,
// per-slide inventory (kinds + counts), the CURRENT slide digest in full,
// and selection detail. Broader ops (generation) get inventory + theme.

import type { Presentation, PresentationElement, Slide } from '../schema';
import { textToPlain } from '../schema';
import { getComponentDef } from '../registry';
import { extractSemanticIds } from '../custom-code';

export interface AgentSelection {
  slideId: string | null;
  elementIds: string[];
}

export interface AgentContext {
  presentationId: string;
  title: string;
  slideSize: { w: number; h: number };
  theme: { name?: string; variant?: string; tokens?: Record<string, string> };
  slideCount: number;
  slides: {
    id: string; name: string; kinds: Record<string, number>; elements: number; hidden: boolean; hasSource: boolean;
    /** Bounded plain-text preview of a slide that is NOT the current one. */
    preview?: string;
    /** Compact scene excerpt included only for explicit multi-slide edit inspections. */
    sourceSummary?: { version: number; html: string; css: string; truncated: boolean };
  }[];
  story?: { topic?: string; audience?: string; goal?: string };
  currentSlide: null | {
    id: string;
    name: string;
    background?: string;
    source?: {
      version: number;
      bytes: number;
      semanticIds: string[];
      narrativeRole?: string;
      keyMessage?: string;
      /** Bounded excerpt of the live scene — enough to patch precisely. */
      html: string;
      css: string;
      js: string;
      jsBytes: number;
      truncated: boolean;
    };
    elements: {
      id: string; kind: string; x: number; y: number; w: number; h: number;
      rotation?: number; locked?: boolean; text?: string; group?: string;
      hasCode?: boolean; codeBytes?: number;
    }[];
    groups: { id: string; children: string[] }[];
  };
  selection: {
    elementIds: string[];
    kinds: string[];
    capabilities: string[];
    details: Record<string, unknown>[];
  };
}

function digestElement(e: PresentationElement) {
  return {
    id: e.id,
    kind: e.kind,
    x: Math.round(e.x), y: Math.round(e.y), w: Math.round(e.w), h: Math.round(e.h),
    ...(e.rotation ? { rotation: e.rotation } : {}),
    ...(e.locked ? { locked: true } : {}),
    ...(e.text ? { text: textToPlain(e.text).slice(0, 300) } : {}),
    ...(e.groupId ? { group: e.groupId } : {}),
    ...(e.kind === 'image-slot' ? { slotSubject: e.imageSlot?.subject ?? '', slotStatus: e.imageSlot?.status ?? 'missing' } : {}),
    ...(e.kind === 'html' && e.code ? { hasCode: true, codeBytes: (e.code.html?.length ?? 0) + (e.code.css?.length ?? 0) + (e.code.js?.length ?? 0) } : {}),
    ...(e.chartData ? { chart: `${e.chartData.labels.length} labels × ${e.chartData.series.length} series` } : {}),
    ...(e.timelineData ? { timelineEvents: e.timelineData.events.length } : {}),
    ...(e.diagramData ? { diagramNodes: e.diagramData.nodes.length } : {}),
  };
}

function slideInventory(slide: Slide): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of slide.elements) {
    if (e.hidden) continue;
    out[e.kind] = (out[e.kind] ?? 0) + 1;
  }
  return out;
}

const MAX_DIGEST_ELEMENTS = 60;

/** Cap on a single non-current slide's preview characters. */
const SLIDE_PREVIEW_CHARS = 260;
/** Total cap on all non-current slide previews combined — the prompt truncates ctx at 12k chars. */
const PREVIEW_BUDGET_CHARS = 2400;

function stripTags(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
}

/**
 * Bounded plain-text preview of a slide that is NOT the current one, so the
 * model can see what already exists on other slides before creating or editing
 * (the full scene of other slides is intentionally not in context). Prefers
 * visible text elements; falls back to tag-stripped source markup for scenes
 * whose copy lives in raw HTML. Full-fidelity inspection of any slide stays
 * available through the existing per-slide ops.
 */
function slidePreview(slide: Slide): string {
  const fromElements = (slide.elements ?? [])
    .filter((e) => !e.hidden && e.text)
    .map((e) => textToPlain(e.text!))
    .filter(Boolean)
    .join(' · ');
  const body = (fromElements || stripTags(slide.source?.html ?? '')
    .replace(/\s+/g, ' ')
    .trim())
    .replace(/\s+/g, ' ')
    .trim();
  if (!body) return '';
  return body.length > SLIDE_PREVIEW_CHARS
    ? `${body.slice(0, SLIDE_PREVIEW_CHARS - 1)}…`
    : body;
}

/**
 * Bounded view of a slide's canonical scene for the target slide only:
 * revision (for expectedSourceVersion), size, semantic ids, narrative role —
 * plus a capped excerpt of the live markup, styles and script so patches are
 * precise (a behaviour change is a code edit, and the agent edits the script
 * it can see). jsBytes keeps the full size in view for oversized scripts.
 */
const SOURCE_HTML_EXCERPT = 3000;
const SOURCE_CSS_EXCERPT = 4500;
const SOURCE_JS_EXCERPT = 1500;

function digestSlideSource(slide: Slide) {
  const src = slide.source;
  if (!src) throw new Error('digestSlideSource needs slide.source');
  const truncated =
    src.html.length > SOURCE_HTML_EXCERPT ||
    src.css.length > SOURCE_CSS_EXCERPT ||
    src.js.length > SOURCE_JS_EXCERPT;
  return {
    version: src.sourceVersion ?? 1,
    bytes: src.html.length + src.css.length + src.js.length,
    semanticIds: extractSemanticIds(src.html, 20),
    ...(slide.narrative?.role ? { narrativeRole: slide.narrative.role } : {}),
    ...(slide.narrative?.keyMessage ? { keyMessage: slide.narrative.keyMessage } : {}),
    html: src.html.slice(0, SOURCE_HTML_EXCERPT),
    css: src.css.slice(0, SOURCE_CSS_EXCERPT),
    // JS is shown too (bounded) — a behaviour change is a code edit, and the
    // agent must see the script it is rewriting. jsBytes stays for size.
    js: src.js.slice(0, SOURCE_JS_EXCERPT),
    jsBytes: src.js.length,
    truncated,
  };
}

export function buildAgentContext(
  doc: Presentation,
  selection: AgentSelection,
  options?: { includeSlideSources?: boolean },
): AgentContext {
  const current =
    doc.slides.find((s) => s.id === selection.slideId) ?? doc.slides[0] ?? null;
  const selected = (current?.elements ?? []).filter((e) => selection.elementIds.includes(e.id));

  const capSet = new Set<string>();
  for (const e of selected) {
    try {
      for (const c of getComponentDef(e.kind).capabilities) capSet.add(c);
    } catch { /* unknown kind — validator will reject */ }
  }

  return {
    presentationId: doc.id,
    title: doc.title,
    slideSize: {
      w: doc.settings?.size?.w ?? 1280,
      h: doc.settings?.size?.h ?? 720,
    },
    theme: {
      name: doc.theme?.name,
      variant: doc.theme?.variant,
      tokens: doc.theme?.tokens,
    },
    slideCount: doc.slides.length,
    ...(doc.story ? {
      story: {
        ...(doc.story.topic ? { topic: doc.story.topic } : {}),
        ...(doc.story.audience ? { audience: doc.story.audience } : {}),
        ...(doc.story.goal ? { goal: doc.story.goal } : {}),
      },
    } : {}),
    // currentSlide and selection come BEFORE slides in the literal: the prompt
    // serializes ctx with JSON.stringify(ctx).slice(0, 12000), which cuts the
    // END — the current-slide digest must survive truncation on a large deck.
    currentSlide: current
      ? {
          id: current.id,
          name: current.name || '(untitled)',
          background: current.background?.fill,
          ...(current.source ? { source: digestSlideSource(current) } : {}),
          elements: current.elements
            .filter((e) => !e.hidden)
            .slice(0, MAX_DIGEST_ELEMENTS)
            .map(digestElement),
          groups: (current.groups ?? []).map((g) => ({ id: g.id, children: g.children })),
        }
      : null,
    selection: {
      elementIds: selected.map((e) => e.id),
      kinds: [...new Set(selected.map((e) => e.kind))],
      capabilities: [...capSet],
      details: selected.slice(0, 10).map((e) => {
        const full: Record<string, unknown> = { ...digestElement(e) };
        if (e.text) {
          full.alignment = e.text.alignment;
          full.runs = e.text.paragraphs.flatMap((p) => p.runs.map((r) => ({
            size: r.fontSize, weight: r.weight, color: r.color,
          })));
        }
        if (e.appearance) full.appearance = e.appearance;
        return full;
      }),
    },
    slides: (() => {
      // Previews for NON-current slides under a budget; expand budget and include
      // compact source summaries when editing multiple slides simultaneously.
      const includeSources = Boolean(options?.includeSlideSources);
      let budget = includeSources ? 7200 : PREVIEW_BUDGET_CHARS;
      const perSlideCap = includeSources ? 600 : SLIDE_PREVIEW_CHARS;
      return doc.slides.map((s) => {
        let preview: string | undefined;
        if (current && s.id !== current.id) {
          const fromElements = (s.elements ?? [])
            .filter((e) => !e.hidden && e.text)
            .map((e) => textToPlain(e.text!))
            .filter(Boolean)
            .join(' · ');
          const rawBody = (fromElements || stripTags(s.source?.html ?? '').replace(/\s+/g, ' ').trim())
            .replace(/\s+/g, ' ')
            .trim();
          const body = rawBody.length > perSlideCap ? `${rawBody.slice(0, perSlideCap - 1)}…` : rawBody;
          if (body && body.length <= budget) {
            preview = body;
            budget -= body.length;
          }
        } else if (!includeSources) {
          const body = slidePreview(s);
          if (body && body.length <= budget && current && s.id !== current.id) {
            preview = body;
            budget -= body.length;
          }
        }
        const src = includeSources && s.source ? s.source : null;
        return {
          id: s.id,
          name: s.name || '(untitled)',
          kinds: slideInventory(s),
          elements: s.elements.filter((e) => !e.hidden).length,
          hidden: !!s.hidden,
          hasSource: s.source !== undefined,
          ...(preview ? { preview } : {}),
          ...(src
            ? {
                sourceSummary: {
                  version: src.sourceVersion ?? 1,
                  html: src.html.slice(0, 900),
                  css: src.css.slice(0, 700),
                  truncated: src.html.length > 900 || src.css.length > 700,
                },
              }
            : {}),
        };
      });
    })(),
  };
}

/** Rough token estimate for guardrails (chars/4). */
export function estimateContextSize(ctx: AgentContext): number {
  return Math.ceil(JSON.stringify(ctx).length / 4);
}
