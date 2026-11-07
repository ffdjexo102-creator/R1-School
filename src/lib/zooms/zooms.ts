// ─── Zoom navigation (Phase 10) ──────────────────────────────────────────────
// Navigation features, not transitions: summary / section / slide zooms.
// Links reference targets by stable slide id (never by index), so slide
// reordering never breaks them; deletion is reported as broken, never
// silently retargeted.

export type ZoomType = 'summary' | 'section' | 'slide';

export interface ZoomLink {
  id: string;
  presentationId: string;
  sourceSlideId: string;
  type: ZoomType;
  /** Slide id (slide/section) or presentation id (summary). */
  targetId: string;
  sectionTitle?: string;
  createdAt: string;
}

export interface ResolvedZoom {
  link: ZoomLink;
  /** Target slide when resolvable; null when broken. */
  targetSlideId: string | null;
  broken: boolean;
  reason: string | null;
}

/** Validate a new zoom link. Target existence is NOT required (broken refs surface in resolution). */
export function validateZoomLink(input: { presentationId: string; sourceSlideId: string; targetId: string; type: ZoomType; sectionTitle?: string }): { ok: boolean; error?: string } {
  if (!input.presentationId.trim()) return { ok: false, error: 'presentationId is required.' };
  if (!input.sourceSlideId.trim()) return { ok: false, error: 'sourceSlideId is required.' };
  if (!input.targetId.trim()) return { ok: false, error: 'targetId is required.' };
  if (!['summary', 'section', 'slide'].includes(input.type)) return { ok: false, error: 'type must be summary, section, or slide.' };
  return { ok: true };
}

/**
 * Resolve links against live slide ids. Broken links stay visible with a
 * reason (deletion-aware) instead of breaking navigation.
 */
export function resolveZooms(links: ZoomLink[], slideIds: string[]): ResolvedZoom[] {
  const known = new Set(slideIds);
  return links.map((link) => {
    if (link.type === 'summary') {
      const own = link.targetId === link.presentationId || link.targetId === '';
      return {
        link,
        targetSlideId: own ? (slideIds[0] ?? null) : (known.has(link.targetId) ? link.targetId : null),
        broken: own ? slideIds.length === 0 : !known.has(link.targetId),
        reason: own ? null : 'Target slide no longer exists.',
      };
    }
    const ok = known.has(link.targetId);
    return {
      link,
      targetSlideId: ok ? link.targetId : null,
      broken: !ok,
      reason: ok ? null : 'Target slide no longer exists.',
    };
  });
}

export interface SummaryCard {
  title: string;
  slideIds: string[];
  thumbSlideId: string | null;
}

/**
 * Summary zoom overview: grouped target cards. Slides that are targets of
 * section/slide zooms become cards; the overview itself is the entry point.
 */
export function buildSummaryOverview(links: ZoomLink[], slideNames: { id: string; name: string }[]): SummaryCard[] {
  const byId = new Map(slideNames.map((s) => [s.id, s.name]));
  const cards = new Map<string, SummaryCard>();
  for (const link of links) {
    if (link.type === 'summary') continue;
    if (!byId.has(link.targetId)) continue;
    const title = link.type === 'section' ? (link.sectionTitle ?? byId.get(link.targetId) ?? link.targetId) : (byId.get(link.targetId) ?? link.targetId);
    const card = cards.get(title);
    if (card) {
      if (!card.slideIds.includes(link.targetId)) card.slideIds.push(link.targetId);
    } else {
      cards.set(title, { title, slideIds: [link.targetId], thumbSlideId: link.targetId });
    }
  }
  return [...cards.values()];
}
