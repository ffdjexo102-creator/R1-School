// ─── R1 Presentation Agent: quality loop (M10) ───────────────────────────────
// PLAN → BUILD → INSPECT → REFINE → VALIDATE → FINAL
//
// The loop is bounded and fail-safe by construction:
//   • inspection is deterministic and local (no model call) — it measures the
//     document that was actually built;
//   • refinement only ever runs a fixed number of passes, each one asked to fix
//     the specific weaknesses inspection found;
//   • a refinement is applied to a CLONE, validated, and adopted only if it is
//     still a valid document. Any failure keeps the previous valid result, so
//     the deck can never get worse because a refinement went wrong.

import type { Presentation, PresentationElement } from '../schema';
import { textToPlain } from '../schema';
import { SLIDE_HEIGHT, SLIDE_WIDTH } from '../schema';
import { customCodeScope, hiddenRootDeclaration, sanitizeCustomCode } from '../custom-code';
import { auditSlideSourceContrast } from '../contrast-guard';
import { findTheme } from '../themes';
import type { AgentOp } from './ops-schema';

export type WeaknessKind =
  | 'overflow'
  | 'off-canvas'
  | 'overlap'
  | 'empty-space'
  | 'crowded'
  | 'low-contrast'
  | 'tiny-text'
  | 'thin-content'
  | 'blank-scene'
  | 'inconsistent-name'
  | 'broken-code'
  | 'uncaptioned-image';

export interface Weakness {
  kind: WeaknessKind;
  slideId: string;
  message: string;
  /** Sort key: higher runs first. */
  severity: number;
}

export interface Inspection {
  weaknesses: Weakness[];
  /** Compact, model-readable report. Empty when there is nothing to fix. */
  report: string;
}

const CONTENT_AREA = { x: 32, y: 32, w: SLIDE_WIDTH - 64, h: SLIDE_HEIGHT - 64 };

/** Visible text in authored markup, ignoring tags and their attributes. */
function sceneText(html: string): string {
  return String(html ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Whether a slide's authored scene actually draws something. The scene is the
 * canonical content of an HTML-first slide: it is a first-class layer the
 * renderer paints beneath native elements, so a slide whose content lives in
 * `slide.source` is not empty. Counting only `elements` reported every
 * generated scene as "slide has no content" and sent the refinement turn
 * chasing defects that did not exist.
 *
 * A markup wrapper with no text is not content (an empty `.scene` div is a
 * blank slide), and neither is a script on its own: the editor never executes
 * a slide's script, so it cannot paint the first frame.
 */
export function sceneHasContent(slide: Presentation['slides'][number]): boolean {
  const src = slide.source;
  if (!src || typeof src.html !== 'string' || src.html.trim().length === 0) return false;
  if (sceneText(src.html).length > 0) return true;
  if (/<(img|svg|canvas|table|picture|hr)\b/i.test(src.html)) return true;
  return /url\(\s*['"]?data:image\//i.test(src.css ?? '');
}

function overlapRatio(a: PresentationElement, b: PresentationElement): number {
  const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  if (ox <= 0 || oy <= 0) return 0;
  return (ox * oy) / Math.min(a.w * a.h, b.w * b.h);
}

function parseColor(value: unknown): { r: number; g: number; b: number } | null {
  if (typeof value !== 'string') return null;
  const hex = value.trim();
  const m3 = /^#([0-9a-f]{3})$/i.exec(hex);
  if (m3) {
    const [r, g, b] = m3[1].split('').map((c) => parseInt(c + c, 16));
    return { r, g, b };
  }
  const m6 = /^#([0-9a-f]{6})$/i.exec(hex);
  if (m6) {
    const n = parseInt(m6[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  return null;
}

/** WCAG relative luminance. */
function luminance(c: { r: number; g: number; b: number }): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}

function contrastRatio(a: string, b: string): number | null {
  const ca = parseColor(a);
  const cb = parseColor(b);
  if (!ca || !cb) return null;
  const la = luminance(ca);
  const lb = luminance(cb);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Deterministic inspection of a built deck. Finds the mechanical defects that
 * are objectively checkable from state: geometry that leaves the canvas,
 * elements that collide, regions left unintentionally empty, unreadable text,
 * low contrast, and authored code that did not survive sanitization.
 */
export function inspectPresentation(doc: Presentation): Inspection {
  const weaknesses: Weakness[] = [];
  const effectiveTokens = {
    ...(findTheme(doc.theme?.name)?.tokens ?? {}),
    ...(doc.theme?.tokens ?? {}),
  };

  for (const slide of doc.slides) {
    const visible = slide.elements.filter((e) => !e.hidden);
    const sourceContent = sceneHasContent(slide);
    const bg = slide.background?.fill ?? '#ffffff';

    for (const el of visible) {
      if (el.x < -8 || el.y < -8 || el.x + el.w > SLIDE_WIDTH + 8 || el.y + el.h > SLIDE_HEIGHT + 8) {
        weaknesses.push({
          kind: 'off-canvas',
          slideId: slide.id,
          message: `element ${el.id} (${el.kind}) extends outside the ${SLIDE_WIDTH}x${SLIDE_HEIGHT} canvas`,
          severity: 90,
        });
      }
      if (el.w > SLIDE_WIDTH + 1 || el.h > SLIDE_HEIGHT + 1) {
        weaknesses.push({
          kind: 'overflow',
          slideId: slide.id,
          message: `element ${el.id} (${el.kind}) is larger than the slide (${Math.round(el.w)}x${Math.round(el.h)})`,
          severity: 95,
        });
      }

      if (el.code) {
        const clean = sanitizeCustomCode(el.code, customCodeScope(el.id));
        if (!clean.ok) {
          weaknesses.push({
            kind: 'broken-code',
            slideId: slide.id,
            message: `custom block ${el.id} is invalid: ${clean.errors[0]}`,
            severity: 99,
          });
        } else if (clean.value.html.trim().length === 0 && clean.value.js.trim().length === 0) {
          weaknesses.push({
            kind: 'broken-code',
            slideId: slide.id,
            message: `custom block ${el.id} renders nothing (no markup and no script)`,
            severity: 88,
          });
        }
      }

      if (el.text) {
        const sizes = el.text.paragraphs.flatMap((p) => p.runs.map((r) => r.fontSize ?? 0)).filter((s) => s > 0);
        if (sizes.length > 0) {
          const min = Math.min(...sizes);
          if (min < 11) {
            weaknesses.push({
              kind: 'tiny-text',
              slideId: slide.id,
              message: `element ${el.id} has ${min}px text, unreadable when projected`,
              severity: 70,
            });
          }
        }
        const colors = el.text.paragraphs.flatMap((p) => p.runs.map((r) => r.color)).filter((c): c is string => !!c);
        for (const c of colors) {
          const ratio = contrastRatio(c, bg);
          if (ratio !== null && ratio < 3) {
            weaknesses.push({
              kind: 'low-contrast',
              slideId: slide.id,
              message: `element ${el.id} text ${c} on ${bg} has a contrast ratio of ${ratio.toFixed(2)}:1`,
              severity: 75,
            });
          }
        }
        const chars = textToPlain(el.text).trim().length;
        if (chars > 0 && el.h > 40) {
          // Rough fit check: ~0.55em average advance width at the run size.
          const lineH = Math.max(...sizes, 16) * (el.text.lineHeight ?? 1.2);
          const capacity = Math.floor((el.h / lineH) * Math.max(1, Math.floor(el.w / (Math.max(...sizes, 16) * 0.5))));
          if (capacity > 0 && chars > capacity * 1.6) {
            weaknesses.push({
              kind: 'overflow',
              slideId: slide.id,
              message: `element ${el.id} holds ~${chars} characters, likely more than fits in ${Math.round(el.w)}x${Math.round(el.h)}`,
              severity: 80,
            });
          }
        }
      }

      if (el.kind === 'image-slot' && el.imageSlot?.status !== 'filled') {
        const subject = el.imageSlot?.subject?.trim() ?? '';
        if (!subject) {
          weaknesses.push({
            kind: 'uncaptioned-image',
            slideId: slide.id,
            message: `image slot ${el.id} is missing a descriptive subject`,
            severity: 40,
          });
        }
      }
    }

    // Pairwise collisions, ignoring background-ish shapes that are meant to sit
    // behind other content.
    for (let i = 0; i < visible.length; i += 1) {
      for (let j = i + 1; j < visible.length; j += 1) {
        const a = visible[i];
        const b = visible[j];
        if (a.groupId && a.groupId === b.groupId) continue;
        const decorative = (e: PresentationElement) => e.kind === 'rect' || e.kind === 'rounded-rect' || e.kind === 'ellipse' || e.kind === 'circle';
        if (decorative(a) || decorative(b)) continue;
        const ratio = overlapRatio(a, b);
        if (ratio > 0.45) {
          weaknesses.push({
            kind: 'overlap',
            slideId: slide.id,
            message: `elements ${a.id} and ${b.id} overlap by ${Math.round(ratio * 100)}%`,
            severity: 60,
          });
        }
      }
    }

    // Space usage: a large untouched region usually means an unfinished slide.
    if (visible.length > 0) {
      const grid = 8;
      const cells = new Set<string>();
      for (const el of visible) {
        const x0 = Math.max(CONTENT_AREA.x, Math.floor(el.x / grid));
        const x1 = Math.min(CONTENT_AREA.x + CONTENT_AREA.w, Math.ceil((el.x + el.w) / grid));
        const y0 = Math.max(CONTENT_AREA.y, Math.floor(el.y / grid));
        const y1 = Math.min(CONTENT_AREA.y + CONTENT_AREA.h, Math.ceil((el.y + el.h) / grid));
        for (let gx = x0; gx < x1; gx += 1) for (let gy = y0; gy < y1; gy += 1) cells.add(`${gx}:${gy}`);
      }
      const total = (CONTENT_AREA.w / grid) * (CONTENT_AREA.h / grid);
      const used = cells.size / total;
      if (visible.length >= 2 && used < 0.12) {
        weaknesses.push({
          kind: 'empty-space',
          slideId: slide.id,
          message: `content covers only ${Math.round(used * 100)}% of the usable area — the slide reads as unfinished`,
          severity: 55,
        });
      } else if (used > 0.93 && visible.length >= 5) {
        weaknesses.push({
          kind: 'crowded',
          slideId: slide.id,
          message: `content covers ${Math.round(used * 100)}% of the usable area with no breathing room`,
          severity: 50,
        });
      }
    }

    if (visible.length === 0 && !sourceContent) {
      weaknesses.push({
        kind: 'thin-content',
        slideId: slide.id,
        message: 'slide has no content — no elements and no authored scene',
        severity: 98,
      });
    }
    // The scene may hold real markup and still paint nothing: a hidden root,
    // unbalanced HTML/CSS, or fixed oversize dimensions exceeding 1280x720.
    if (sourceContent) {
      const hidden = hiddenRootDeclaration(slide.source?.css ?? '');
      if (hidden) {
        weaknesses.push({
          kind: 'blank-scene',
          slideId: slide.id,
          message: `the authored scene hides its own root (${hidden}), so the slide renders blank`,
          severity: 95,
        });
      }
      const css = slide.source?.css ?? '';
      if (/{[^}]*$/.test(css.trim())) {
        weaknesses.push({
          kind: 'broken-code',
          slideId: slide.id,
          message: 'slide stylesheet ends inside an unclosed CSS rule',
          severity: 96,
        });
      }
      if (/\b(?:width|min-width)\s*:\s*100vw\b|\b(?:height|min-height)\s*:\s*100vh\b/i.test(css)) {
        weaknesses.push({
          kind: 'overflow',
          slideId: slide.id,
          message: 'slide source uses 100vw/100vh viewport units instead of fitting inside the 1280x720 stage',
          severity: 86,
        });
      }
      const srcLen = sceneText(slide.source?.html ?? '').length;
      if (srcLen > 1200) {
        weaknesses.push({
          kind: 'crowded',
          slideId: slide.id,
          message: `slide source holds ${srcLen} characters — condense to prevent text overflow on 1280x720`,
          severity: 78,
        });
      }
      const sourceContrast = auditSlideSourceContrast(slide.source, {
        themeTokens: effectiveTokens,
        slideBackgroundFill: bg,
      });
      for (const issue of sourceContrast.slice(0, 2)) {
        weaknesses.push({
          kind: 'low-contrast',
          slideId: slide.id,
          message: issue,
          severity: 82,
        });
      }
    }
    if (!slide.name || slide.name.trim().length === 0) {
      weaknesses.push({
        kind: 'inconsistent-name',
        slideId: slide.id,
        message: 'slide has no name',
        severity: 20,
      });
    }
  }

  weaknesses.sort((a, b) => b.severity - a.severity);
  const bySlide = new Map<string, Weakness[]>();
  for (const w of weaknesses) {
    const list = bySlide.get(w.slideId) ?? [];
    list.push(w);
    bySlide.set(w.slideId, list);
  }
  const report = [...bySlide.entries()]
    .map(([slideId, list]) => {
      const slide = doc.slides.find((s) => s.id === slideId);
      const label = slide ? `slide ${doc.slides.indexOf(slide) + 1} (${slide.name || 'untitled'})` : slideId;
      return `${label}:\n${list.slice(0, 6).map((w) => `  - ${w.message}`).join('\n')}`;
    })
    .join('\n');
  return { weaknesses, report };
}

/**
 * Slides whose canonical scene this transaction authored or rewrote.
 *
 * Ops alone are not enough: a multi-slide batch targets slides created in the
 * same batch by `slideRef`, not by `slideId`, so an op-only scan classified
 * every freshly authored scene as an older slide and told refinement not to
 * touch exactly the scenes the request had just built. The built document is
 * the authority for what changed.
 */
export function changedSourceSlideIds(before: Presentation, after: Presentation): Set<string> {
  const prior = new Map(before.slides.map((s) => [s.id, s.source]));
  const out = new Set<string>();
  for (const slide of after.slides) {
    const next = slide.source;
    if (!next) continue;
    const was = prior.get(slide.id);
    if (
      !was ||
      was.html !== next.html ||
      was.css !== next.css ||
      was.js !== next.js ||
      was.sourceVersion !== next.sourceVersion
    ) {
      out.add(slide.id);
    }
  }
  return out;
}

export interface RefinementResult {
  document: Presentation;
  /** How many refinement passes were actually adopted. */
  passes: number;
  /** Weaknesses the loop fixed. */
  resolved: number;
  /** Weaknesses still present in the final document. */
  remaining: number;
  /** Unmet-requirement / scene issues still outstanding after the loop. */
  extraRemaining: number;
  notes: string[];
}

export type Refiner = (input: {
  document: Presentation;
  report: string;
  weaknesses: Weakness[];
  round: number;
  /** Outstanding issues from `recheck` (unmet requirements, scene defects). */
  extraIssues?: string[];
}) => Promise<AgentOp[] | null>;

export interface RefineOptions {
  maxPasses?: number;
  /** Stop refining below this many outstanding weaknesses. */
  targetWeaknesses?: number;
  /**
   * Request-budget gate, checked before every pass. When it returns false the
   * loop keeps the last validated document and records why it stopped — a new
   * refinement round is never started without time to finish it.
   */
  shouldContinue?: () => boolean;  /**
   * Additional deterministic issues measured outside geometry inspection —
   * unmet user requirements, authored-scene defects. The loop keeps refining
   * while either the weaknesses or these remain above target, and a pass is
   * adopted only when it does not increase either count.
   */
  recheck?: (doc: Presentation) => string[];
  refiner: Refiner;
}

/**
 * Bounded refine pass. `apply` runs the candidate operations and returns the
 * resulting document, or null when the operations could not be applied — the
 * loop then keeps the document it already had.
 */
export async function runRefineLoop(
  seed: Presentation,
  apply: (ops: AgentOp[]) => Presentation | null,
  options: RefineOptions,
): Promise<RefinementResult> {
  const maxPasses = Math.max(0, Math.min(3, options.maxPasses ?? 2));
  const target = options.targetWeaknesses ?? 0;
  const recheck = options.recheck;
  let current = seed;
  let passes = 0;
  let resolved = 0;
  const notes: string[] = [];

  let inspection = inspectPresentation(current);
  const baseline = inspection.weaknesses.length;
  let extra = recheck ? recheck(current) : [];

  for (let round = 1; round <= maxPasses; round += 1) {
    if (inspection.weaknesses.length <= target && extra.length === 0) break;
    if (options.shouldContinue && !options.shouldContinue()) {
      notes.push('refinement stopped: execution budget exhausted — keeping the validated result');
      break;
    }
    let ops: AgentOp[] | null = null;
    try {
      ops = await options.refiner({
        document: current,
        report: inspection.report,
        weaknesses: inspection.weaknesses,
        round,
        ...(extra.length > 0 ? { extraIssues: extra } : {}),
      });
    } catch (e) {
      notes.push(`refinement pass ${round} failed: ${e instanceof Error ? e.message : 'unknown error'}`);
      break;
    }
    if (!ops || ops.length === 0) {
      notes.push(`refinement pass ${round} produced no operations`);
      break;
    }
    let candidate: Presentation | null = null;
    try {
      candidate = apply(ops);
    } catch (e) {
      notes.push(`refinement pass ${round} could not be applied: ${e instanceof Error ? e.message : 'unknown error'}`);
      break;
    }
    if (!candidate) {
      // Validation rejected it: keep the valid document we already have.
      notes.push(`refinement pass ${round} produced an invalid document and was discarded`);
      break;
    }
    const after = inspectPresentation(candidate);
    const afterExtra = recheck ? recheck(candidate) : [];
    // Adopt only if it is genuinely no worse on either axis; a regression is
    // discarded — including a pass that fixed layout by dropping a requirement.
    if (after.weaknesses.length > inspection.weaknesses.length || afterExtra.length > extra.length) {
      notes.push(`refinement pass ${round} made things worse and was discarded`);
      break;
    }
    resolved += Math.max(0, inspection.weaknesses.length - after.weaknesses.length);
    current = candidate;
    passes += 1;
    inspection = after;
    extra = afterExtra;
  }

  return {
    document: current,
    passes,
    resolved,
    remaining: inspection.weaknesses.length,
    extraRemaining: extra.length,
    notes: [...notes, ...(baseline > 0 && inspection.weaknesses.length === 0 && extra.length === 0 ? ['inspection clean'] : [])],
  };
}
