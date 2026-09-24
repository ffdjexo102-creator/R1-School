// ─── R1 Presentation Agent: compact scoped context (M3) ──────────────────────
// Never dump the whole presentation. The model gets: presentation meta,
// per-slide inventory (kinds + counts), the CURRENT slide digest in full,
// and selection detail. Broader ops (generation) get inventory + theme.

import type { Presentation, PresentationElement, Slide } from '../schema';
import { textToPlain } from '../schema';
import { getComponentDef } from '../registry';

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
  slides: { id: string; name: string; kinds: Record<string, number>; elements: number; hidden: boolean }[];
  currentSlide: null | {
    id: string;
    name: string;
    background?: string;
    elements: {
      id: string; kind: string; x: number; y: number; w: number; h: number;
      rotation?: number; locked?: boolean; text?: string; group?: string;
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

export function buildAgentContext(
  doc: Presentation,
  selection: AgentSelection,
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
    slides: doc.slides.map((s) => ({
      id: s.id,
      name: s.name || '(untitled)',
      kinds: slideInventory(s),
      elements: s.elements.filter((e) => !e.hidden).length,
      hidden: !!s.hidden,
    })),
    currentSlide: current
      ? {
          id: current.id,
          name: current.name || '(untitled)',
          background: current.background?.fill,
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
  };
}

/** Rough token estimate for guardrails (chars/4). */
export function estimateContextSize(ctx: AgentContext): number {
  return Math.ceil(JSON.stringify(ctx).length / 4);
}
