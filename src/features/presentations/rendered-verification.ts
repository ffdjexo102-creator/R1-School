// ─── In-app verification pass (Phase 7 continuation) ────────────────────────
// The browser is the only place a slide can be measured, and the only place a
// slide image can be captured without uploading it. This module drives one
// bounded pass over the changed slides of a deck:
//
//   sync versions → mount slide → settle + inspect (Layer 0) → capture PNG
//   → record (hash-guarded) → build QualityReport
//
// Everything that touches the DOM is injected, so the pass is testable without
// a layout engine and the desktop wiring cannot silently diverge from the test:
//
//   • unchanged slides are never re-captured (their record is still valid);
//   • a capture that lands after the document changed is DISCARDED;
//   • the pass stops on a slide/time budget and says so (`stoppedBy`);
//   • the user's slide selection is restored even when a capture fails;
//   • no image is uploaded here. The critic decision is passed in, and in this
//     build it is always "unavailable".

import type { Presentation } from '@/lib/presentations/schema';
import type { RenderedSlideEvidence } from '@/lib/presentations/render-inspection';
import type { VisionStoppedBy } from '@/lib/presentations/quality-contract';
import type { VisualQualityReport } from '@/lib/presentations/agent/visual-quality';
import {
  buildInAppQualityReport,
  RenderedDeckSession,
  type CriticAvailabilityNote,
  type InAppQualityReport,
} from '@/lib/presentations/agent/rendered-quality';
import type { SlideCaptureResult } from './slide-capture';

export interface RenderedDeckPassOptions {
  doc: Presentation;
  session: RenderedDeckSession;
  /** The currently mounted slide surface, or null. */
  stage: () => HTMLElement | null;
  inspect: (root: HTMLElement | null, version: number) => Promise<RenderedSlideEvidence>;
  capture: (root: HTMLElement | null) => Promise<SlideCaptureResult>;
  /** Mount a slide. Omitted in tests that provide the stage directly. */
  select?: (selection: { slideId: string; elementIds: string[] }) => void;
  /** Resolves after the selected slide has committed and painted. */
  waitForPaint?: () => Promise<void>;
  /**
   * The slide mounted in the stage right now. Supplied by the editor (its refs
   * know the truth); the pass falls back to a `data-slide-id` lookup so it can
   * also run against a page that has no React wiring.
   */
  mountedSlideId?: () => string | null;
  critic: CriticAvailabilityNote;
  /** Hard bounds; the pass stops honestly when either is reached. */
  maxSlides?: number;
  budgetMs?: number;
  now?: () => number;
  onProgress?: (done: number, total: number) => void;
}

export interface RenderedDeckPassResult {
  /** The in-app report: §10 blocks plus the `visual` and `capture` blocks. */
  report: InAppQualityReport | null;
  final: boolean;
  visualQuality: VisualQualityReport | null;
  /** Slides inspected in this pass (changed slides only). */
  captured: number;
  /** Slides the pass intended to capture. */
  total: number;
  stoppedBy: VisionStoppedBy;
  durationMs: number;
  /** Why a slide could not be captured, for the report and the UI. */
  captureFailures: Record<string, { reason: string; detail?: string }>;
}

const DEFAULT_MAX_SLIDES = 20;
const DEFAULT_BUDGET_MS = 20_000;

/** Resolve after two paints: React commit + the browser actually painting. */
export function nextPaint(doc: Document = document): Promise<void> {
  const view = doc.defaultView;
  if (!view || typeof view.requestAnimationFrame !== 'function') {
    return new Promise((resolve) => setTimeout(resolve, 32));
  }
  return new Promise((resolve) => {
    view.requestAnimationFrame(() => {
      view.requestAnimationFrame(() => setTimeout(resolve, 16));
    });
  });
}

export async function runRenderedDeckPass(
  options: RenderedDeckPassOptions,
): Promise<RenderedDeckPassResult> {
  const {
    doc,
    session,
    stage,
    inspect,
    capture,
    select,
    waitForPaint,
    mountedSlideId,
    critic,
    maxSlides = DEFAULT_MAX_SLIDES,
    budgetMs = DEFAULT_BUDGET_MS,
    now = () => Date.now(),
    onProgress,
  } = options;

  const startedAt = now();
  const deadline = startedAt + Math.max(1, budgetMs);
  const sync = session.sync(doc.slides.map((slide) => ({ id: slide.id, content: slide })));
  const targets = sync.changed.slice(0, Math.max(0, maxSlides));
  const captureFailures: Record<string, { reason: string; detail?: string }> = {};
  let captured = 0;
  let stoppedBy: VisionStoppedBy = null;
  const idOf = (el: HTMLElement | null): string | null =>
    mountedSlideId ? mountedSlideId() : slideIdOf(el);

  // Remember the slide the user was looking at before the pass moves the view.
  const before = select ? slideIdOf(typeof document === 'undefined' ? null : mountedStage()) : null;

  for (const slideId of targets) {
    if (now() >= deadline) {
      stoppedBy = 'wall_clock';
      break;
    }
    const expectedHash = session.hashOf(slideId);
    if (!expectedHash) continue;

    if (select && waitForPaint) {
      select({ slideId, elementIds: [] });
      await waitForPaint();
    }

    const mounted = stage();
    const mountedId = idOf(mounted);
    // When the pass controls the selection it must prove the stage is the slide
    // it asked for; attributing pixels to the wrong slide would be a false pass.
    if (!mounted || (select && mountedId !== slideId)) {
      captureFailures[slideId] = {
        reason: 'not-laid-out',
        detail: 'the editor did not mount this slide for measurement',
      };
      continue;
    }

    const version = session.versionOf(slideId);
    const evidence = await inspect(mounted, version);
    const image = await capture(mounted);
    if (!image.available) {
      captureFailures[slideId] = {
        reason: image.reason ?? 'unsupported',
        ...(image.detail ? { detail: image.detail } : {}),
      };
    }
    const stored = session.record(slideId, { evidence, capture: image }, expectedHash);
    if (stored) captured += 1;
    onProgress?.(captured, targets.length);
  }

  // Restore the user's view, even if the pass stopped early.
  const after = select ? slideIdOf(typeof document === 'undefined' ? null : mountedStage()) : null;
  if (select && waitForPaint && before && before !== after) {
    select({ slideId: before, elementIds: [] });
    await waitForPaint();
  }

  const result = buildInAppQualityReport({
    doc,
    session,
    ...(stoppedBy === null ? {} : { stoppedBy }),
    critic,
    captureFailures,
  });

  return {
    report: result?.report ?? null,
    final: result?.final ?? false,
    visualQuality: result?.visualQuality ?? null,
    captured,
    total: targets.length,
    stoppedBy,
    durationMs: now() - startedAt,
    captureFailures,
  };
}

/**
 * The slide stage mounted in the document right now. The main canvas is
 * preferred over navigator thumbnails: only it carries `data-surface`.
 */
function mountedStage(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.querySelector<HTMLElement>('[data-surface] [data-slide-stage]')
    ?? document.querySelector<HTMLElement>('[data-slide-stage]');
}

/** The slide id owning an element, via the nearest `data-slide-id` ancestor. */
function slideIdOf(el: HTMLElement | null): string | null {
  if (!el) return null;
  return el.getAttribute('data-slide-id') ?? el.closest('[data-slide-id]')?.getAttribute('data-slide-id') ?? null;
}