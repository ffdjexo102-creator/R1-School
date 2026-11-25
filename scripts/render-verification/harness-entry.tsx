// ─── Browser half of the rendered-verification regression harness ───────────
// Mounts the ACTUAL slide surface (`SlideScene` → `ScaledSlide` + `ElementView`,
// the component the Studio preview renders) in Chromium and measures it with
// the ACTUAL inspection module the app ships (`render-inspection.ts`) and the
// ACTUAL evidence→QualityReport adapter (`render-verification.ts`).
//
// Nothing here re-implements a check: if the app would call it, this calls the
// same function. The only liberty is `next/image` → a plain `<img>` shim
// (see the esbuild alias in `test-render-verification.mjs`), because the Next
// image loader is not available outside the Next runtime and asset load state
// is exactly what `<img>` reports.

import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { SlideScene } from '@/features/presentations/ide/SlideScene';
import { DeckSlidePreview } from '@/features/presentations/mobile/DeckSlidePreview';
import type { Presentation } from '@/lib/presentations/schema';
import {
  findRenderedSlideStage,
  inspectRenderedSlide,
  inspectRenderedSlideSettled,
  renderedSlideDefectLines,
  type RenderedSlideEvidence,
} from '@/lib/presentations/render-inspection';
import { buildRenderVerification, renderVerificationViolations } from '@/lib/presentations/render-verification';
import { captureSlideStage, captureSummary } from '@/features/presentations/slide-capture';
import { renderChartSvg } from '@/lib/presentations/html-mapping';
import { createElement } from '@/lib/presentations/registry';

let root: Root | null = null;

function host(): HTMLElement {
  const el = document.getElementById('r1-harness-root');
  if (!el) throw new Error('harness root is missing');
  return el;
}

/**
 * Resolve once every `<img>` has finished (loaded or failed). Inspection tests
 * `complete`/`naturalWidth`; without this the first frame after mount could
 * legitimately read "still loading" for an asset that is about to 404.
 */
function waitForImages(container: HTMLElement, timeoutMs = 5000): Promise<void> {
  const images = Array.from(container.querySelectorAll('img'));
  return Promise.all(images.map((img) => new Promise<void>((resolve) => {
    if (img.complete) return resolve();
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      img.removeEventListener('load', done);
      img.removeEventListener('error', done);
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    img.addEventListener('load', done);
    img.addEventListener('error', done);
  }))).then(() => undefined);
}

async function mount(
  deck: Presentation,
  slideId: string,
  options: { waitForFonts?: boolean; waitForImages?: boolean } = {},
) {
  const slide = deck.slides.find((s) => s.id === slideId);
  if (!slide) throw new Error(`deck has no slide ${slideId}`);
  if (!root) root = createRoot(host());
  flushSync(() => {
    root!.render(<SlideScene slide={slide} theme={deck.theme} />);
  });
  if (options.waitForFonts !== false && typeof document.fonts?.ready?.then === 'function') {
    await document.fonts.ready;
  }
  if (options.waitForImages !== false) await waitForImages(host());
  return {
    slideId,
    renderedSlideId: findRenderedSlideStage()?.getAttribute('data-slide-id') ?? null,
    stageCount: document.querySelectorAll('[data-testid="ide-preview-scene"]').length,
    pendingAnimations: findRenderedSlideStage()?.getAnimations({ subtree: true }).length ?? 0,
  };
}

/**
 * Mount the phone generator's REAL preview component and wait for its own
 * `onInspect` callback. This is the mobile code path (effect → next paint →
 * settled inspection), not a lookalike.
 */
async function mountMobile(deck: Presentation, slideId: string, timeoutMs = 8000) {
  const slide = deck.slides.find((s) => s.id === slideId);
  if (!slide) throw new Error(`deck has no slide ${slideId}`);
  if (!root) root = createRoot(host());
  const captured: { evidence: RenderedSlideEvidence | null } = { evidence: null };
  flushSync(() => {
    root!.render(
      <DeckSlidePreview
        slide={slide}
        theme={deck.theme}
        onInspect={(evidence) => {
          captured.evidence = evidence;
        }}
      />,
    );
  });
  const startedAt = Date.now();
  while (!captured.evidence && Date.now() - startedAt < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return {
    evidence: captured.evidence,
    waitedMs: Date.now() - startedAt,
    renderedSlideId: findRenderedSlideStage()?.getAttribute('data-slide-id') ?? null,
  };
}

/** Measure the settled state — the verdict the app records. */
async function inspect(options: { timeoutMs?: number; version?: number } = {}) {
  const evidence = await inspectRenderedSlideSettled(findRenderedSlideStage(), {
    ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    ...(options.version === undefined ? {} : { slideVersion: options.version }),
  });
  return { evidence, defects: renderedSlideDefectLines(evidence) };
}

/**
 * Mount one slide and measure its settled state at a known document version.
 * This is the exact pair the app performs (render → settle → inspect), kept in
 * one round trip so the repair loop's injected `inspect` can call it directly.
 */
async function inspectSlide(deck: Presentation, slideId: string, version?: number) {
  const mounted = await mount(deck, slideId);
  const measured = await inspect(version === undefined ? {} : { version });
  return { mounted, evidence: measured.evidence, defects: measured.defects };
}

/** Measure whatever is on screen right now, without waiting (early frame). */
function inspectNow() {
  return inspectRenderedSlide(findRenderedSlideStage());
}

function verify(evidence: RenderedSlideEvidence[], slideIds: string[], version?: number) {
  const result = buildRenderVerification({
    evidence,
    slideIds,
    ...(version === undefined ? {} : { version }),
  });
  if (!result) return null;
  return {
    ...result,
    violations: renderVerificationViolations(result.vision, result.verification, result.quality),
  };
}

function unmount() {
  if (root) {
    flushSync(() => root!.render(null));
    root = null;
  }
  host().innerHTML = '';
}

/**
 * Capture whatever is mounted with the app's REAL in-app capture module.
 * Playwright's `page.screenshot` is QA evidence of the harness page; this is the
 * path the editor itself would use, so the PNG dimensions, fidelity and byte
 * count are the ones a QualityReport may cite.
 */
async function capture() {
  const stage = findRenderedSlideStage();
  const result = await captureSlideStage(stage);
  return {
    ...captureSummary(result),
    hasPngDataUrl: /^data:image\/png;base64,/.test(result.dataUrl ?? ''),
    dataUrlLength: result.dataUrl?.length ?? 0,
    settle: result.settle,
    slideId: stage?.getAttribute('data-slide-id')
      ?? stage?.querySelector('[data-slide-id]')?.getAttribute('data-slide-id')
      ?? null,
  };
}

/**
 * Chart-fit check in a deliberately wrong aspect box. The chart's own
 * coordinate space is 560×320 (1.75); this box is 560×200 (2.8). Before the
 * explicit `width/height` + `preserveAspectRatio="meet"`, the SVG kept its
 * intrinsic height, overflowed the box and the axis labels were clipped.
 */
function chartFit() {
  const box = document.createElement('div');
  box.style.cssText = 'position:relative;width:560px;height:200px;overflow:hidden;';
  host().appendChild(box);
  try {
    const el = createElement('bar-chart', { id: 'harness-chart-fit' });
    el.chartData = {
      labels: ['Q1', 'Q2', 'Q3', 'Q4'],
      series: [{ name: 'Revenue', values: [10, 20, 15, 25] }],
    };
    box.innerHTML = `<div style="width:100%;height:100%">${renderChartSvg(el)}</div>`;
    const svg = box.querySelector('svg');
    if (!svg) return { found: false };
    const boxRect = box.getBoundingClientRect();
    const svgRect = svg.getBoundingClientRect();
    const labels = Array.from(svg.querySelectorAll('text')).map((t) => t.getBoundingClientRect());
    return {
      found: true,
      boxWidth: boxRect.width,
      boxHeight: boxRect.height,
      svgWidth: svgRect.width,
      svgHeight: svgRect.height,
      labels: labels.length,
      overflowBottom: Math.max(0, ...labels.map((r) => r.bottom - boxRect.bottom)),
      overflowRight: Math.max(0, ...labels.map((r) => r.right - boxRect.right)),
      widthAttr: svg.getAttribute('width'),
      heightAttr: svg.getAttribute('height'),
      preserveAspectRatio: svg.getAttribute('preserveAspectRatio'),
    };
  } finally {
    box.remove();
  }
}

const harness = { mount, mountMobile, inspect, inspectNow, inspectSlide, verify, capture, chartFit, unmount };
export type RenderHarness = typeof harness;

declare global {
  interface Window {
    __R1_RENDER_HARNESS__: RenderHarness;
  }
}

window.__R1_RENDER_HARNESS__ = harness;