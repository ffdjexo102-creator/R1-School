// ─── In-app rendered-slide capture (Phase 7 continuation) ────────────────────
// Phase 7's vision half needs a *real image* of a slide. The regression harness
// used Playwright screenshots, which are QA evidence, not what the user's
// browser produced. This module is the in-app capture path: it takes the actual
// canonical 1280×720 stage out of the live DOM, serialises it to an SVG
// `foreignObject`, rasterises it in a canvas, and returns a PNG data URL.
//
// It deliberately adds no dependency. The repository has no browser capture
// library, and a screenshot dependency would be a large new surface for one
// bounded need. What that costs is fidelity, and the cost is made explicit:
//
//   • styles are flattened to computed inline styles, so the image matches the
//     browser's laid-out result rather than re-resolving the app's CSS;
//   • web fonts are embedded as base64 `@font-face` rules when the sheet allows
//     it; if a used family cannot be embedded the capture is marked
//     `fidelity: 'approximate'` instead of pretending to be exact;
//   • every image/background-image URL is inlined as a data URL. A cross-origin
//     or unreadable asset makes the capture unavailable — a screenshot with a
//     missing photograph is not evidence of the slide that shipped;
//   • the stage must be settled (fonts, images, animations) within a bounded
//     time. A timeout is an explicit unavailable outcome, never a "looks fine".
//
// Nothing is uploaded. The caller may hand the data URL to a vision critic only
// when a genuine provider is available; otherwise the image never leaves the
// browser and the report says the visual verdict was not assessed.

import {
  settleRenderedAnimations,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  type AnimationSettleResult,
} from '@/lib/presentations/render-inspection';
import type { SlideCaptureEvidence } from '@/lib/presentations/agent/rendered-quality';

export type CaptureUnavailableReason =
  | 'no-stage'
  | 'not-laid-out'
  | 'unsupported'
  | 'timeout'
  | 'asset-unavailable'
  | 'cross-origin'
  | 'tainted'
  | 'decode-failed'
  | 'encode-failed';

/** Metadata safe to store in a QualityReport (never the image itself). */
export type SlideCaptureSummary = SlideCaptureEvidence;

export interface SlideCaptureResult extends SlideCaptureSummary {
  /** Present only when `available`; never persisted by this module. */
  dataUrl?: string;
  settle: AnimationSettleResult;
}

/**
 * Properties copied from `getComputedStyle` onto the cloned tree. Layout,
 * paint and type are all present because a slide is positioned in pixels and
 * its look is decided by those values, not by the app's stylesheet cascade.
 */
const STYLE_PROPERTIES = [
  'display', 'position', 'top', 'right', 'bottom', 'left',
  'width', 'height', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight',
  'marginTop', 'marginRight', 'marginBottom', 'marginLeft',
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'boxSizing', 'zIndex', 'order', 'flexDirection', 'flexWrap', 'flexGrow',
  'flexShrink', 'flexBasis', 'alignItems', 'alignSelf', 'justifyContent',
  'gap', 'rowGap', 'columnGap',
  'color', 'backgroundColor', 'backgroundImage', 'backgroundSize',
  'backgroundPosition', 'backgroundRepeat', 'backgroundClip',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'borderTopStyle', 'borderRightStyle', 'borderBottomStyle', 'borderLeftStyle',
  'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor',
  'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius',
  'borderBottomLeftRadius', 'boxShadow', 'opacity', 'filter', 'mixBlendMode',
  'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight',
  'letterSpacing', 'wordSpacing', 'textAlign', 'textDecorationLine',
  'textDecorationColor', 'textTransform', 'whiteSpace', 'wordBreak',
  'overflowWrap', 'direction', 'textIndent', 'verticalAlign',
  'transform', 'transformOrigin', 'objectFit', 'objectPosition',
  'listStyleType', 'listStylePosition', 'aspectRatio',
] as const;

const FONT_TIMEOUT_MS = 1500;
const IMAGE_TIMEOUT_MS = 1500;
const ANIMATION_TIMEOUT_MS = 1500;
const DECODE_TIMEOUT_MS = 5000;
const MAX_FONT_FACES = 24;
const MAX_FONT_BYTES = 4 * 1024 * 1024;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Locate the canonical 1280×720 stage inside the mounted slide surface. */
export function findSlideStage(root: HTMLElement | null | undefined): HTMLElement | null {
  if (!root) return null;
  // The canvas hands us the stage itself, not a wrapper around it.
  if (root.hasAttribute('data-slide-stage')) return root;
  const marked = root.querySelector<HTMLElement>('[data-slide-stage]');
  if (marked) return marked;
  // Older/custom surfaces may not carry the hook; accept the root only when it
  // already has the canonical box, so a wrapper is never captured by accident.
  try {
    const rect = root.getBoundingClientRect();
    if (Math.abs(rect.width - STAGE_WIDTH) <= 1 && Math.abs(rect.height - STAGE_HEIGHT) <= 1) return root;
  } catch {
    // no layout
  }
  return null;
}

function emptyResult(
  reason: CaptureUnavailableReason,
  detail: string,
  settle: AnimationSettleResult,
  extra: Partial<SlideCaptureResult> = {},
): SlideCaptureResult {
  return {
    available: false,
    reason,
    detail,
    width: STAGE_WIDTH,
    height: STAGE_HEIGHT,
    warnings: [],
    settle,
    ...extra,
  };
}

const NO_SETTLE: AnimationSettleResult = {
  status: 'unsupported', pending: 0, total: 0, settled: false, waitedMs: 0,
};

function canvasSupported(doc: Document): boolean {
  try {
    const canvas = doc.createElement('canvas');
    return Boolean(canvas.getContext && canvas.getContext('2d'));
  } catch {
    return false;
  }
}

function firstFamily(value: string): string {
  return (value.split(',')[0] ?? '').replace(/["']/g, '').trim().toLowerCase();
}

const GENERIC_FAMILIES = new Set([
  'serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui',
  'ui-sans-serif', 'ui-serif', 'ui-monospace', 'ui-rounded', 'emoji', 'math',
  'fangsong', '-apple-system', 'blinkmacsystemfont',
]);

function isDataUrl(url: string): boolean {
  return /^data:/i.test(url.trim());
}

function absolutise(url: string, base: string): string {
  try {
    return new URL(url, base).href;
  } catch {
    return url;
  }
}

function cssUrls(value: string): string[] {
  const out: string[] = [];
  const re = /url\((['"]?)([^'")]+)\1\)/g;
  for (let m = re.exec(value); m; m = re.exec(value)) {
    const url = (m[2] ?? '').trim();
    if (url) out.push(url);
  }
  return out;
}

interface FontBundle {
  css: string;
  /** Families whose `@font-face` sources could not be inlined. */
  missing: Set<string>;
}

function matchesUsedFontFamily(family: string, usedFamilies?: Set<string>): boolean {
  if (!usedFamilies || usedFamilies.size === 0) return true;
  if (usedFamilies.has(family)) return true;
  if (family.startsWith('katex_')) {
    for (const used of usedFamilies) {
      if (used.startsWith('katex_')) return true;
    }
  }
  return false;
}

/**
 * Read same-origin `@font-face` rules and inline their sources as data URLs.
 * Resolves relative URLs against `sheet.href` (matching CSS URL resolution)
 * rather than `doc.baseURI`, preventing `/media/KaTeX_...` 404s on nested routes.
 */
async function collectFontFaces(doc: Document, usedFamilies?: Set<string>): Promise<FontBundle> {
  const rules: string[] = [];
  const missing = new Set<string>();
  let faces = 0;
  const sheets = Array.from(doc.styleSheets ?? []);
  for (const sheet of sheets) {
    if (faces >= MAX_FONT_FACES) break;
    let cssRules: CSSRuleList;
    try {
      cssRules = sheet.cssRules;
    } catch {
      continue;
    }
    const baseHref = sheet.href || doc.baseURI;
    for (const rule of Array.from(cssRules ?? [])) {
      if (faces >= MAX_FONT_FACES) break;
      // CSSFontFaceRule is not reliably constructible in jsdom; duck-type it.
      const face = rule as CSSRule & { style?: CSSStyleDeclaration };
      if (!face.style || typeof face.style.getPropertyValue !== 'function') continue;
      const family = firstFamily(face.style.getPropertyValue('font-family'));
      const src = face.style.getPropertyValue('src');
      if (!family || !src) continue;
      if (!matchesUsedFontFamily(family, usedFamilies)) continue;
      const urls = cssUrls(src).filter((u) => !isDataUrl(u));
      if (urls.length === 0) continue;

      // Prefer modern woff2 source first so legacy .woff/.ttf fallbacks are not fetched needlessly.
      const woff2Url = urls.find((u) => /\.woff2(\?|#|$)/i.test(u));
      if (woff2Url) {
        const absoluteWoff2 = absolutise(woff2Url, baseHref);
        const woff2Data = await fetchAsDataUrl(absoluteWoff2);
        if (woff2Data) {
          const rewritten = face.cssText.replace(
            /src\s*:[^;]+;?/i,
            `src: url("${woff2Data}") format("woff2");`,
          );
          rules.push(rewritten);
          faces += 1;
          continue;
        }
      }

      let next = face.cssText;
      let ok = true;
      for (const url of urls) {
        const absolute = absolutise(url, baseHref);
        const dataUrl = await fetchAsDataUrl(absolute);
        if (!dataUrl) {
          ok = false;
          continue;
        }
        next = next.split(url).join(dataUrl);
        next = next.split(absolute).join(dataUrl);
      }
      if (!ok) missing.add(family);
      else {
        rules.push(next);
        faces += 1;
      }
    }
  }
  return { css: rules.join('\n'), missing };
}

const dataUrlCache = new Map<string, string | null>();

async function fetchAsDataUrl(url: string): Promise<string | null> {
  if (isDataUrl(url)) return url;
  if (dataUrlCache.has(url)) return dataUrlCache.get(url) ?? null;
  try {
    const res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) throw new Error(String(res.status));
    const blob = await res.blob();
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    dataUrlCache.set(url, dataUrl);
    return dataUrl;
  } catch {
    dataUrlCache.set(url, null);
    return null;
  }
}

interface CloneResult {
  clone: HTMLElement;
  missingAssets: string[];
  crossOrigin: string[];
  usedFamilies: Set<string>;
  sloppyStylesheets: boolean;
}

/**
 * Deep-clone the stage and flatten computed styles onto it. The clone is what
 * the image will show, so every measurement below is taken from the live tree
 * before the clone is detached from layout.
 */
async function cloneWithInlineStyles(stage: HTMLElement, doc: Document): Promise<CloneResult> {
  const clone = stage.cloneNode(true) as HTMLElement;
  const originals = [stage, ...Array.from(stage.querySelectorAll<HTMLElement>('*'))];
  const clones = [clone, ...Array.from(clone.querySelectorAll<HTMLElement>('*'))];
  const missingAssets: string[] = [];
  const crossOrigin: string[] = [];
  const usedFamilies = new Set<string>();
  const backgroundTasks: Array<{ el: HTMLElement; value: string; urls: string[] }> = [];
  let sloppyStylesheets = false;

  const count = Math.min(originals.length, clones.length);
  for (let i = 0; i < count; i += 1) {
    const original = originals[i];
    const target = clones[i];
    if (!original || !target) continue;
    const cs = doc.defaultView?.getComputedStyle(original);
    if (!cs) continue;

    for (const prop of STYLE_PROPERTIES) {
      const value = cs.getPropertyValue(prop);
      if (value && value !== 'normal' && value !== 'auto' && value !== 'none' && value !== '0px') {
        target.style.setProperty(prop, value);
      }
    }
    // Scrollable boxes are captured at their visible state: keeping `auto`
    // would draw scrollbars and could shift the content.
    if (cs.overflowX === 'auto' || cs.overflowX === 'scroll') target.style.setProperty('overflow-x', 'hidden');
    if (cs.overflowY === 'auto' || cs.overflowY === 'scroll') target.style.setProperty('overflow-y', 'hidden');
    // Animations/transitions must not re-run inside the image.
    target.style.setProperty('animation', 'none');
    target.style.setProperty('transition', 'none');

    const family = firstFamily(cs.fontFamily || '');
    if (family) usedFamilies.add(family);

    const bg = cs.backgroundImage;
    if (bg && bg !== 'none') {
      const urls = cssUrls(bg).filter((u) => !isDataUrl(u));
      if (urls.length > 0) backgroundTasks.push({ el: target, value: bg, urls });
    }

    if (target instanceof doc.defaultView!.HTMLImageElement) {
      const src = target.getAttribute('src') ?? '';
      if (src && !isDataUrl(src)) {
        const absolute = absolutise(src, doc.baseURI);
        const dataUrl = await fetchAsDataUrl(absolute);
        if (dataUrl) target.setAttribute('src', dataUrl);
        else if (new URL(absolute, doc.baseURI).origin !== new URL(doc.baseURI).origin) crossOrigin.push(src);
        else missingAssets.push(src);
        target.removeAttribute('srcset');
        target.removeAttribute('loading');
      }
    }

    if (target.tagName.toLowerCase() === 'style') sloppyStylesheets = true;
  }

  // Background images: rewritten in place on the clone's inline style.
  for (const task of backgroundTasks) {
    let value = task.value;
    for (const url of task.urls) {
      const absolute = absolutise(url, doc.baseURI);
      const dataUrl = await fetchAsDataUrl(absolute);
      if (dataUrl) value = value.split(url).join(dataUrl).split(absolute).join(dataUrl);
      else if (new URL(absolute, doc.baseURI).origin !== new URL(doc.baseURI).origin) crossOrigin.push(url);
      else missingAssets.push(url);
    }
    task.el.style.setProperty('background-image', value);
  }

  // The stage itself is drawn at document scale, never through its transform.
  clone.style.setProperty('transform', 'none');
  clone.style.setProperty('transform-origin', 'top left');
  clone.style.setProperty('width', `${STAGE_WIDTH}px`);
  clone.style.setProperty('height', `${STAGE_HEIGHT}px`);
  clone.style.setProperty('position', 'relative');
  clone.style.setProperty('margin', '0');

  return { clone, missingAssets, crossOrigin, usedFamilies, sloppyStylesheets };
}

function serializeSvg(clone: HTMLElement, fontCss: string): string {
  const serialized = new XMLSerializer().serializeToString(clone);
  const fonts = fontCss ? `<style><![CDATA[${fontCss}]]></style>` : '';
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${STAGE_WIDTH}" height="${STAGE_HEIGHT}" viewBox="0 0 ${STAGE_WIDTH} ${STAGE_HEIGHT}">`,
    `<foreignObject x="0" y="0" width="${STAGE_WIDTH}" height="${STAGE_HEIGHT}">`,
    fonts,
    serialized,
    '</foreignObject></svg>',
  ].join('');
}

async function rasterise(svg: string, doc: Document): Promise<{ dataUrl: string; bytes: number } | null> {
  const view = doc.defaultView;
  if (!view) return null;
  const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  const image = new view.Image();
  image.decoding = 'sync';
  const loaded = new Promise<boolean>((resolve) => {
    image.onload = () => resolve(true);
    image.onerror = () => resolve(false);
  });
  image.src = encoded;
  const ok = await Promise.race([loaded, delay(DECODE_TIMEOUT_MS).then(() => false)]);
  if (!ok) return null;

  const canvas = doc.createElement('canvas');
  canvas.width = STAGE_WIDTH;
  canvas.height = STAGE_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, STAGE_WIDTH, STAGE_HEIGHT);
  const dataUrl = canvas.toDataURL('image/png');
  if (!/^data:image\/png;base64,/.test(dataUrl)) return null;
  // Exact byte count from the base64 payload (padding excluded).
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  const bytes = Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
  return { dataUrl, bytes };
}

/**
 * Capture the mounted slide stage as a 1280×720 PNG data URL.
 *
 * Failure is always explicit: a missing stage, an unlaid-out panel, an
 * unsupported canvas, an unreadable/cross-origin asset, an unsettled animation
 * or a timeout produce `available: false` with the reason. Nothing here throws.
 */
export async function captureSlideStage(
  root: HTMLElement | null | undefined,
  options: { timeoutMs?: number } = {},
): Promise<SlideCaptureResult> {
  const startedAt = Date.now();
  const timeoutMs = Math.max(1, options.timeoutMs ?? 12_000);
  const budgetLeft = () => Math.max(0, timeoutMs - (Date.now() - startedAt));

  const stage = findSlideStage(root);
  if (!stage) {
    return emptyResult('no-stage', 'no canonical 1280x720 slide stage is mounted', NO_SETTLE);
  }
  const doc = stage.ownerDocument;
  const view = doc.defaultView;
  if (!view) return emptyResult('unsupported', 'the slide has no browser window', NO_SETTLE);

  try {
    const rect = stage.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) {
      return emptyResult(
        'not-laid-out',
        `the slide stage is ${Math.round(rect.width)}×${Math.round(rect.height)}px — the browser has not laid it out`,
        NO_SETTLE,
      );
    }
  } catch {
    return emptyResult('not-laid-out', 'the stage has no measurable box', NO_SETTLE);
  }

  if (!canvasSupported(doc)) {
    return emptyResult('unsupported', 'this browser cannot rasterise a slide (no 2D canvas)', NO_SETTLE);
  }

  // Wait for fonts and images, but never longer than the caller's budget.
  if (view.document.fonts && typeof view.document.fonts.ready?.then === 'function') {
    await Promise.race([view.document.fonts.ready.then(() => undefined), delay(Math.min(FONT_TIMEOUT_MS, budgetLeft()))]);
  }
  const images = Array.from(stage.querySelectorAll('img'));
  if (images.length > 0) {
    await Promise.race([
      Promise.all(images.map((img) => new Promise<void>((resolve) => {
        if (img.complete) return resolve();
        const done = () => resolve();
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
      }))).then(() => undefined),
      delay(Math.min(IMAGE_TIMEOUT_MS, budgetLeft())),
    ]);
  }

  const animation = await settleRenderedAnimations(stage, {
    timeoutMs: Math.min(ANIMATION_TIMEOUT_MS, Math.max(1, budgetLeft())),
  });
  if (animation.status === 'unsupported') {
    return emptyResult('unsupported', 'the browser cannot report animation completion', animation);
  }
  if (!animation.settled && animation.status !== 'reduced-motion') {
    return emptyResult(
      'timeout',
      `${animation.pending} animation${animation.pending === 1 ? '' : 's'} had not settled after ${animation.waitedMs}ms`,
      animation,
    );
  }

  if (budgetLeft() <= 0) {
    return emptyResult('timeout', `capture exceeded its ${timeoutMs}ms budget`, animation);
  }

  try {
    const cloned = await cloneWithInlineStyles(stage, doc);
    const fonts = await collectFontFaces(doc, cloned.usedFamilies);
    // A font bundle that large is not representable in the SVG image; drop it
    // and let the fidelity flag report that text may use fallback metrics.
    const fontsTruncated = fonts.css.length > MAX_FONT_BYTES;
    if (fontsTruncated) fonts.css = '';
    if (cloned.missingAssets.length > 0) {
      return emptyResult(
        'asset-unavailable',
        `the slide references assets that could not be inlined: ${cloned.missingAssets.slice(0, 3).join(', ')}`,
        animation,
      );
    }
    if (cloned.crossOrigin.length > 0) {
      return emptyResult(
        'cross-origin',
        `cross-origin assets cannot be captured safely: ${cloned.crossOrigin.slice(0, 3).join(', ')}`,
        animation,
      );
    }

    const used = [...cloned.usedFamilies].filter((f) => !GENERIC_FAMILIES.has(f));
    const exact = !fontsTruncated && used.every((family) => !fonts.missing.has(family));
    const warnings: string[] = [];
    if (!exact) {
      warnings.push('some web fonts could not be embedded; text metrics may differ from the live page');
    }
    if (cloned.sloppyStylesheets) {
      warnings.push('authored stylesheets are flattened to computed styles; pseudo-element decoration may be missing');
    }

    const svg = serializeSvg(cloned.clone, fonts.css);
    const raster = await rasterise(svg, doc);
    if (!raster) {
      return emptyResult('decode-failed', 'the browser could not render the captured slide', animation);
    }

    return {
      available: true,
      width: STAGE_WIDTH,
      height: STAGE_HEIGHT,
      bytes: raster.bytes,
      fidelity: exact ? 'exact' : 'approximate',
      warnings,
      capturedAt: new Date().toISOString(),
      dataUrl: raster.dataUrl,
      settle: animation,
    };
  } catch (e) {
    const message = e instanceof Error ? e.message : 'capture failed';
    const tainted = /taint|security|insecure/i.test(message);
    return emptyResult(tainted ? 'tainted' : 'encode-failed', message, animation);
  }
}

/** Strip the image so only safe metadata is ever persisted. */
export function captureSummary(result: SlideCaptureResult): SlideCaptureSummary {
  const { dataUrl: _image, settle: _settle, ...summary } = result;
  void _image;
  void _settle;
  return summary;
}