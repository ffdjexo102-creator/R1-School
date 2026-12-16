// ─── Rendered-slide inspection (Architecture v2.3, Phase 7) ──────────────────
//
// The server can read markup; it cannot lay it out. "Is this slide actually
// visible, the right shape, unclipped, with its assets loaded and its reveal
// finished?" can only be answered against a real stage in a real browser. This
// module is the framework-free DOM core that does it, so the same code runs in
// the editor preview, the phone preview and a Playwright fixture.
//
// Rules that keep the answer honest:
//   • nothing is inferred from markup — every fact below is measured from a
//     laid-out box, and an unlaid-out stage reports `available: false` instead
//     of "looks fine";
//   • hidden, detached and fully off-screen nodes are never counted as visible
//     content (a `display:none` reveal start is not content yet, and neither is
//     a node parked outside the frame);
//   • HTML-authored scenes and structured elements are both measured — an
//     authored scene with text/media is never "empty" just because the slide
//     has no native elements;
//   • animation is judged on the SETTLED state: completion signals are awaited
//     with a bounded timeout, and a timeout is reported as an explicit
//     incomplete status rather than a pass;
//   • no scores are produced here. The output is evidence.
//
// Intentionally imports nothing: this file is bundled for Playwright as-is.

export const STAGE_WIDTH = 1280;
export const STAGE_HEIGHT = 720;

/** Every surface that renders a canonical slide, in priority order. */
export const SLIDE_STAGE_SELECTORS = [
  '[data-testid="ide-preview-scene"]',
  'main[data-testid="workspace-canvas"] [data-surface]',
  '[data-testid="pgen-preview-scene"]',
] as const;

/** Find the live slide stage, or null when no slide is on screen. */
export function findRenderedSlideStage(doc?: Document | null): HTMLElement | null {
  const d = doc === undefined ? (typeof document === 'undefined' ? null : document) : doc;
  if (!d) return null;
  for (const selector of SLIDE_STAGE_SELECTORS) {
    const found = d.querySelector<HTMLElement>(selector);
    if (found) return found;
  }
  return null;
}

// ─── evidence shape ──────────────────────────────────────────────────────────

export type RenderDefectKind =
  | 'missing-slide'
  | 'not-laid-out'
  | 'invalid-dimensions'
  | 'aspect-ratio'
  | 'blank'
  | 'content-outside-viewport'
  | 'clipped'
  | 'overlap'
  | 'asset-missing'
  | 'animation-incomplete'
  /**
   * The slide rendered cleanly but is visually empty: type with nothing drawn
   * on the field (no shape, panel, rule, diagram, chart or image), or an
   * authored scene with no type scale at all. Measured by the deterministic
   * composition pass, not by a vision model, and attached to the rendered
   * evidence so the slide is flagged rather than silently passed.
   */
  | 'visually-empty'
  | 'low-contrast';

export interface RenderDefect {
  kind: RenderDefectKind;
  detail: string;
}

export type SlideAuthoring = 'source' | 'structured' | 'both' | 'none';

export interface RenderedContentSummary {
  /** Visible elements that carry their own text. */
  textBlocks: number;
  /** Visible media: img / svg / canvas / video / picture / table / hr. */
  mediaBlocks: number;
  /** Visible, painted non-background shapes. */
  paintedShapes: number;
  characters: number;
  /** Elements the CSS/`hidden` attribute suppressed. */
  hiddenElements: number;
  /** Elements no longer attached to the document. */
  detachedElements: number;
  /** Laid-out elements with no intersection with the stage box. */
  offscreenElements: number;
}

export interface RenderedAssetSummary {
  /** Every img/video found inside the stage. */
  total: number;
  loaded: number;
  /** Sources that finished loading and produced no pixels. */
  failed: string[];
  /** Sources still loading when inspection ran. */
  pending: string[];
  /** CSS background-image layers found (load state is not synchronously knowable). */
  backgroundImages: number;
}

export type AnimationSettleStatus = 'settled' | 'timeout' | 'unsupported' | 'reduced-motion';

export interface AnimationSettleResult {
  status: AnimationSettleStatus;
  /** Animations that had not finished when we looked. */
  pending: number;
  total: number;
  /** Whether the settled state is trustworthy for verification. */
  settled: boolean;
  waitedMs: number;
}

export interface RenderedSlideEvidence {
  slideId: string | null;
  /** The stage element existed. */
  present: boolean;
  /** The browser produced a real box (false in jsdom / hidden panels). */
  laidOut: boolean;
  /** False means no measurement exists; callers must not treat it as a pass. */
  available: boolean;
  width: number;
  height: number;
  aspectRatio: number;
  aspectOk: boolean;
  authoring: SlideAuthoring;
  content: RenderedContentSummary;
  hasMeaningfulContent: boolean;
  /** A non-white fill or a background image covers the stage. */
  hasVisibleBackground: boolean;
  assets: RenderedAssetSummary;
  animation: AnimationSettleResult;
  defects: RenderDefect[];
  /** True only when every required check passed on a real, settled layout. */
  ok: boolean;
  /** Caller-supplied document version the evidence belongs to (for staleness). */
  slideVersion?: number;
}

export interface InspectOptions {
  /** Overrides the `data-slide-id` attribute when the stage carries none. */
  slideId?: string | null;
  /** Animation result measured by `settleRenderedAnimations` beforehand. */
  animation?: AnimationSettleResult;
  /** Set when the caller knows which document version was rendered. */
  slideVersion?: number;
}

// ─── animation settlement ────────────────────────────────────────────────────

const DEFAULT_SETTLE_TIMEOUT_MS = 4000;

function supportsAnimations(el: Element): el is Element & {
  getAnimations(options?: { subtree?: boolean }): Animation[];
} {
  return typeof (el as { getAnimations?: unknown }).getAnimations === 'function';
}

function prefersReducedMotion(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * Wait for every animation under `root` to reach its finished state, bounded by
 * a timeout. Never force-finishes anything: an animation that does not settle
 * (an unbounded loop, a paused reveal) is reported as `timeout` — an explicit
 * "not verified", which is the only honest answer.
 */
export async function settleRenderedAnimations(
  root: HTMLElement,
  options: { timeoutMs?: number } = {},
): Promise<AnimationSettleResult> {
  const timeoutMs = Math.max(1, options.timeoutMs ?? DEFAULT_SETTLE_TIMEOUT_MS);
  const reduced = prefersReducedMotion();
  if (!supportsAnimations(root)) {
    return { status: 'unsupported', pending: 0, total: 0, settled: false, waitedMs: 0 };
  }

  let animations: Animation[] = [];
  try {
    animations = root.getAnimations({ subtree: true });
  } catch {
    return { status: 'unsupported', pending: 0, total: 0, settled: false, waitedMs: 0 };
  }

  const pending = animations.filter((a) => a.playState !== 'finished');
  const total = animations.length;
  if (pending.length === 0) {
    return {
      status: reduced ? 'reduced-motion' : 'settled',
      pending: 0,
      total,
      settled: true,
      waitedMs: 0,
    };
  }

  const startedAt = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  // `finished` rejects when an animation is cancelled; a cancellation is not a
  // reason to hang, and the post-race playState check below decides the truth.
  const allFinished = Promise.all(
    pending.map((a) => a.finished.then(() => true, () => true)),
  ).then(() => true);

  let finished = false;
  try {
    finished = await Promise.race([allFinished, timedOut]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }

  const stillPending = animations.filter((a) => a.playState !== 'finished').length;
  const settled = finished && stillPending === 0;
  return {
    status: settled ? (reduced ? 'reduced-motion' : 'settled') : 'timeout',
    pending: stillPending,
    total,
    settled,
    waitedMs: Date.now() - startedAt,
  };
}

// ─── visibility ──────────────────────────────────────────────────────────────

const SKIP_TAGS = new Set([
  'style', 'script', 'noscript', 'template', 'head', 'meta', 'link',
  'defs', 'marker', 'clippath', 'mask', 'pattern', 'lineargradient',
  'radialgradient', 'filter', 'title', 'desc', 'symbol',
]);

const MEDIA_TAGS = new Set(['img', 'svg', 'canvas', 'video', 'picture', 'table', 'hr']);

function tagOf(el: Element): string {
  return el.tagName.toLowerCase();
}

function computed(el: Element): CSSStyleDeclaration | null {
  try {
    return getComputedStyle(el as HTMLElement);
  } catch {
    return null;
  }
}

/** Suppressed by its own or an ancestor's `hidden`/CSS, up to the stage. */
function isSuppressed(el: HTMLElement, root: HTMLElement): boolean {
  let node: HTMLElement | null = el;
  while (node) {
    if (node.hidden) return true;
    const cs = computed(node);
    if (cs) {
      if (cs.display === 'none') return true;
      if (cs.visibility === 'hidden' || cs.visibility === 'collapse') return true;
      if (parseFloat(cs.opacity || '1') === 0) return true;
    }
    if (node === root) break;
    node = node.parentElement;
  }
  return false;
}

function isDetached(el: Element, root: HTMLElement): boolean {
  // A stage that is itself detached (an offscreen fixture host) cannot answer
  // connectedness; in that case relative containment is all we have.
  if (!root.isConnected) return false;
  return !el.isConnected;
}

function rectOf(el: Element): DOMRect | null {
  try {
    return el.getBoundingClientRect();
  } catch {
    return null;
  }
}

function intersects(a: DOMRect, b: DOMRect): boolean {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 1 && h > 1;
}

function ownText(el: Element): string {
  let out = '';
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === 3) out += node.textContent ?? '';
  }
  return out.replace(/\s+/g, ' ').trim();
}

function parseAlpha(value: string): number {
  const v = value.trim().toLowerCase();
  if (!v || v === 'transparent') return 0;
  const rgba = v.match(/^rgba?\(\s*[\d.]+[,\s]+[\d.]+[,\s]+[\d.]+(?:[,\s/]+([\d.]+))?/);
  if (rgba) return rgba[1] === undefined ? 1 : Number(rgba[1]);
  const hex = v.match(/^#([0-9a-f]{3,8})$/);
  if (hex) {
    const h = hex[1];
    if (h.length === 4) return parseInt(h[3] + h[3], 16) / 255;
    if (h.length === 8) return parseInt(h.slice(6, 8), 16) / 255;
    return 1;
  }
  return 0;
}

function rgbOf(value: string): [number, number, number] | null {
  const v = value.trim().toLowerCase();
  const rgb = v.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  const hex = v.match(/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/);
  if (!hex) return null;
  const h = hex[1];
  const full = h.length <= 4 ? h.split('').map((c) => c + c).join('') : h;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

/** Pure white (and only pure white) is "no visible background". */
function isWhite(color: [number, number, number]): boolean {
  return color[0] >= 252 && color[1] >= 252 && color[2] >= 252;
}

function paintsBackground(cs: CSSStyleDeclaration): boolean {
  if (parseAlpha(cs.backgroundColor) > 0.05) return true;
  return Boolean(cs.backgroundImage) && cs.backgroundImage !== 'none';
}

function inspectionRgbaOf(value: string): [number, number, number, number] | null {
  const v = value.trim().toLowerCase();
  if (!v) return null;
  if (v === 'transparent') return [0, 0, 0, 0];
  if (v === 'white') return [255, 255, 255, 1];
  if (v === 'black') return [0, 0, 0, 1];
  const rgb = rgbOf(v);
  if (!rgb) return null;
  return [rgb[0], rgb[1], rgb[2], parseAlpha(v)];
}

function blendRgb(
  fg: readonly [number, number, number],
  bg: readonly [number, number, number],
  alpha: number,
): [number, number, number] {
  const a = Math.max(0, Math.min(1, alpha));
  return [
    Math.round(fg[0] * a + bg[0] * (1 - a)),
    Math.round(fg[1] * a + bg[1] * (1 - a)),
    Math.round(fg[2] * a + bg[2] * (1 - a)),
  ];
}

function srgbChannel(n: number): number {
  const c = n / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function wcagContrast(
  fg: readonly [number, number, number],
  bg: readonly [number, number, number],
): number {
  const lum = (c: readonly [number, number, number]) =>
    0.2126 * srgbChannel(c[0]) + 0.7152 * srgbChannel(c[1]) + 0.0722 * srgbChannel(c[2]);
  const a = lum(fg);
  const b = lum(bg);
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return (hi + 0.05) / (lo + 0.05);
}

function effectiveNodeOpacity(el: HTMLElement, stop: HTMLElement): number {
  let acc = 1;
  let node: HTMLElement | null = el;
  while (node) {
    const raw = computed(node)?.opacity;
    if (raw) {
      const n = Number.parseFloat(raw);
      if (Number.isFinite(n)) acc *= Math.max(0, Math.min(1, n));
    }
    if (node === stop) break;
    node = node.parentElement;
  }
  return acc;
}

function effectiveStageBg(el: HTMLElement, stop: HTMLElement): [number, number, number] | null {
  const layers: [number, number, number, number][] = [];
  let node: HTMLElement | null = el;
  while (node) {
    const ncs = computed(node);
    if (ncs) {
      const bg = inspectionRgbaOf(ncs.backgroundColor);
      if (bg && bg[3] > 0.01) {
        layers.push(bg);
        if (bg[3] >= 0.99) break;
      }
      if (ncs.backgroundImage && ncs.backgroundImage !== 'none') {
        return null;
      }
    }
    if (node === stop) break;
    node = node.parentElement;
  }
  if (layers.length === 0) return null;
  const outermost = layers[layers.length - 1];
  if (outermost[3] < 0.5) return null;
  let acc: [number, number, number] = [outermost[0], outermost[1], outermost[2]];
  for (let i = layers.length - 2; i >= 0; i -= 1) {
    const layer = layers[i];
    acc = blendRgb([layer[0], layer[1], layer[2]], acc, layer[3]);
  }
  return acc;
}

function hasNonWhitePaint(cs: CSSStyleDeclaration): boolean {
  if (parseAlpha(cs.backgroundColor) > 0.05) {
    const rgb = rgbOf(cs.backgroundColor);
    if (!rgb || !isWhite(rgb)) return true;
  }
  return Boolean(cs.backgroundImage) && cs.backgroundImage !== 'none';
}

function addsBorder(cs: CSSStyleDeclaration): boolean {
  const width = parseFloat(cs.borderTopWidth || '0') + parseFloat(cs.borderRightWidth || '0')
    + parseFloat(cs.borderBottomWidth || '0') + parseFloat(cs.borderLeftWidth || '0');
  return width > 0 && cs.borderTopStyle !== 'none';
}

const CLIPPING_OVERFLOW = new Set(['hidden', 'clip', 'auto', 'scroll']);

/**
 * Is any descendant visually scaled down? `ScaledSlide` wraps a real 1280×720
 * stage in an `overflow: hidden` box and scales it with a transform. The
 * wrapper's `scrollHeight` is therefore 720 while its `clientHeight` is the
 * rendered box — a unit mismatch, not a clipped word. Only skip in that case;
 * a plain `overflow: hidden` text box still reports its real clip.
 */
function hasScaledDescendant(el: HTMLElement): boolean {
  const nodes = el.querySelectorAll<HTMLElement>('*');
  for (const node of nodes) {
    const transform = computed(node)?.transform;
    if (!transform || transform === 'none') continue;
    const m2 = transform.match(/^matrix\(\s*([-\d.]+)[,\s]+([-\d.]+)[,\s]+([-\d.]+)[,\s]+([-\d.]+)/);
    if (m2) {
      const sx = Math.hypot(Number(m2[1]), Number(m2[2]));
      const sy = Math.hypot(Number(m2[3]), Number(m2[4]));
      if (sx < 0.98 || sy < 0.98) return true;
      continue;
    }
    const m3 = transform.match(/^matrix3d\(\s*([-\d.]+)[,\s]+([-\d.]+)[,\s]+([-\d.]+)[,\s]+[-\d.]+[,\s]+([-\d.]+)[,\s]+([-\d.]+)[,\s]+([-\d.]+)/);
    if (m3) {
      const sx = Math.hypot(Number(m3[1]), Number(m3[2]), Number(m3[3]));
      const sy = Math.hypot(Number(m3[4]), Number(m3[5]), Number(m3[6]));
      if (sx < 0.98 || sy < 0.98) return true;
    }
  }
  return false;
}

/**
 * First declared non-`visible` axis. A real browser always reports the
 * longhands; jsdom may leave them at `visible` while the inline shorthand is
 * set, so the same question is asked of both.
 */
function declaredAxis(...values: Array<string | undefined>): string {
  for (const value of values) {
    const v = (value || '').trim().toLowerCase();
    if (v && v !== 'visible') return v;
  }
  return 'visible';
}

/** Text a reader could see (never `<style>`/`<script>` payloads). */
function hasVisibleText(el: HTMLElement): boolean {
  const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (parent && SKIP_TAGS.has(tagOf(parent))) continue;
    if ((node.nodeValue ?? '').trim().length > 0) return true;
  }
  return false;
}

/**
 * A scene wrapper crops by design: the slide-source/block containers clip their
 * own canvas so a scene can never bleed into the Studio. Text escaping the
 * SLIDE edge is still reported by the viewport check; calling the wrapper
 * "clipped text" would blame the frame for the author's layout.
 */
function isSceneContainer(el: HTMLElement): boolean {
  if (el.hasAttribute('data-r1-slide-source')) return true;
  if (el.hasAttribute('data-r1cc') || el.hasAttribute('data-r1cc-editor')) return true;
  return false;
}

/**
 * Measure rendered ink bounds for elements with text children so overflow
 * past 1280x720 caused by unbreakable glyphs or large spans is caught.
 */
function textOrBoxRect(el: HTMLElement, fallback: DOMRect, doc: Document | null): DOMRect {
  if (!doc || typeof doc.createRange !== 'function') return fallback;
  try {
    let minL = Number.POSITIVE_INFINITY;
    let minT = Number.POSITIVE_INFINITY;
    let maxR = Number.NEGATIVE_INFINITY;
    let maxB = Number.NEGATIVE_INFINITY;
    let hasInk = false;
    for (const child of el.childNodes) {
      if (child.nodeType !== 3 || !(child.nodeValue ?? '').trim()) continue;
      const range = doc.createRange();
      range.selectNodeContents(child);
      const rr = range.getBoundingClientRect();
      if (rr && rr.width > 1 && rr.height > 1) {
        hasInk = true;
        minL = Math.min(minL, rr.left);
        minT = Math.min(minT, rr.top);
        maxR = Math.max(maxR, rr.right);
        maxB = Math.max(maxB, rr.bottom);
      }
    }
    if (!hasInk) return fallback;
    const left = Math.min(fallback.left, minL);
    const top = Math.min(fallback.top, minT);
    const right = Math.max(fallback.right, maxR);
    const bottom = Math.max(fallback.bottom, maxB);
    return {
      x: left,
      y: top,
      left,
      top,
      right,
      bottom,
      width: Math.max(0, right - left),
      height: Math.max(0, bottom - top),
      toJSON: () => ({}),
    } as DOMRect;
  } catch {
    return fallback;
  }
}

/**
 * A box that suppresses content larger than itself. `overflow: visible` is not
 * clipping — that text is still painted, just outside its box — so only a
 * hidden/clip/auto/scroll axis counts.
 */
function clipsOverflow(el: HTMLElement, cs: CSSStyleDeclaration): boolean {
  const oy = declaredAxis(cs.overflowY, el.style.overflowY, cs.overflow, el.style.overflow);
  const ox = declaredAxis(cs.overflowX, el.style.overflowX, cs.overflow, el.style.overflow);
  const clippedY = CLIPPING_OVERFLOW.has(oy) && el.clientHeight > 0 && el.scrollHeight > el.clientHeight + 2;
  const clippedX = CLIPPING_OVERFLOW.has(ox) && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2;
  if (!clippedY && !clippedX) return false;
  return !hasScaledDescendant(el);
}

// ─── inspection ──────────────────────────────────────────────────────────────

const MAX_ELEMENTS = 1200;

function unavailable(slideId: string | null, animation: AnimationSettleResult, defect: RenderDefect): RenderedSlideEvidence {
  return {
    slideId,
    present: defect.kind !== 'missing-slide',
    laidOut: false,
    available: false,
    width: 0,
    height: 0,
    aspectRatio: 0,
    aspectOk: false,
    authoring: 'none',
    content: {
      textBlocks: 0, mediaBlocks: 0, paintedShapes: 0, characters: 0,
      hiddenElements: 0, detachedElements: 0, offscreenElements: 0,
    },
    hasMeaningfulContent: false,
    hasVisibleBackground: false,
    assets: { total: 0, loaded: 0, failed: [], pending: [], backgroundImages: 0 },
    animation,
    defects: [defect],
    ok: false,
  };
}

/**
 * Measure a rendered slide. Synchronous and never throws; an unmeasurable
 * stage reports `available: false` plus the reason.
 */
export function inspectRenderedSlide(
  root: HTMLElement | null | undefined,
  options: InspectOptions = {},
): RenderedSlideEvidence {
  const animation = options.animation ?? {
    status: 'unsupported' as const, pending: 0, total: 0, settled: false, waitedMs: 0,
  };
  const idFromDom = root?.getAttribute('data-slide-id') ?? null;
  const slideId = options.slideId !== undefined ? options.slideId : idFromDom;

  if (!root) return unavailable(slideId, animation, { kind: 'missing-slide', detail: 'no slide stage is mounted' });

  const stageRect = rectOf(root);
  if (!stageRect || !Number.isFinite(stageRect.width) || !Number.isFinite(stageRect.height)) {
    return unavailable(slideId, animation, { kind: 'invalid-dimensions', detail: 'the stage has no measurable box' });
  }
  if (stageRect.width < 10 || stageRect.height < 10) {
    return unavailable(slideId, animation, {
      kind: 'not-laid-out',
      detail: `the stage is ${Math.round(stageRect.width)}×${Math.round(stageRect.height)}px — the browser has not laid it out`,
    });
  }

  const width = stageRect.width;
  const height = stageRect.height;
  const scale = width / STAGE_WIDTH;
  const aspectRatio = width / height;
  const aspectOk = Math.abs(aspectRatio - STAGE_WIDTH / STAGE_HEIGHT) <= 0.02;

  const defects: RenderDefect[] = [];
  if (!aspectOk) {
    defects.push({
      kind: 'aspect-ratio',
      detail: `the stage is ${aspectRatio.toFixed(3)}:1, not the 16:9 (1.778:1) slide target`,
    });
  }

  const content: RenderedContentSummary = {
    textBlocks: 0, mediaBlocks: 0, paintedShapes: 0, characters: 0,
    hiddenElements: 0, detachedElements: 0, offscreenElements: 0,
  };
  const assets: RenderedAssetSummary = {
    total: 0, loaded: 0, failed: [], pending: [], backgroundImages: 0,
  };

  let escapedCount = 0;
  let worstEscape = 0;
  const escapedLabels: string[] = [];
  let clippedCount = 0;
  const clippedLabels: string[] = [];
  let lowContrastCount = 0;
  const lowContrastLabels: string[] = [];
  let fullBleedNonWhite = false;
  const overlapTextBoxes: Array<{ el: HTMLElement; rect: DOMRect; text: string }> = [];
  const overlapGraphicBoxes: Array<{ el: HTMLElement; rect: DOMRect }> = [];

  const nodes = Array.from(root.querySelectorAll<HTMLElement>('*')).slice(0, MAX_ELEMENTS);
  // The stage itself participates only when it IS the slide surface (canvas).
  if (root.hasAttribute('data-surface') || tagOf(root) === 'section') nodes.unshift(root);

  for (const el of nodes) {
    const tag = tagOf(el);
    if (SKIP_TAGS.has(tag)) continue;
    const cs = computed(el);
    if (!cs) continue;

    if (isSuppressed(el, root)) {
      content.hiddenElements += 1;
      continue;
    }
    if (isDetached(el, root)) {
      content.detachedElements += 1;
      continue;
    }
    const r = rectOf(el);
    if (!r) continue;
    if (!intersects(r, stageRect)) {
      content.offscreenElements += 1;
      continue;
    }

    const area = r.width * r.height;
    const stageArea = width * height;

    // Media + assets.
    if (MEDIA_TAGS.has(tag)) content.mediaBlocks += 1;
    if (tag === 'img') {
      assets.total += 1;
      const src = el.getAttribute('src') ?? '';
      const complete = (el as HTMLImageElement).complete;
      const naturalWidth = (el as HTMLImageElement).naturalWidth;
      if (complete && naturalWidth > 0) assets.loaded += 1;
      else if (complete) assets.failed.push(src || '(empty src)');
      else assets.pending.push(src || '(empty src)');
    } else if (tag === 'video') {
      assets.total += 1;
      const ready = (el as HTMLVideoElement).readyState;
      if (ready >= 2) assets.loaded += 1;
      else if (ready === 0) assets.failed.push(el.getAttribute('src') ?? '(inline video)');
      else assets.pending.push(el.getAttribute('src') ?? '(inline video)');
    }

    // Paint + background classification.
    if (paintsBackground(cs) || addsBorder(cs)) {
      if (cs.backgroundImage && cs.backgroundImage !== 'none') assets.backgroundImages += 1;
      if (stageArea > 0 && area / stageArea >= 0.8) {
        if (hasNonWhitePaint(cs)) fullBleedNonWhite = true;
      } else {
        content.paintedShapes += 1;
      }
    }

    // Track graphic primitives (SVGs, rules, timeline bars/dots) for overlap checks.
    const own = ownText(el);
    if (!own && el !== root && el.clientWidth !== undefined) {
      const cls = typeof el.className === 'string' ? el.className : '';
      const isGraphicTag = tag === 'svg' || tag === 'hr';
      const isTimelineGraphic = /\b(?:tl-bar|tl-dot|r1-timeline-axis-line|r1-anim-rule|r1-anim-bar-grow)\b/.test(cls);
      const isThinPaintedRule =
        paintsBackground(cs) &&
        area / Math.max(stageArea, 1) < 0.8 &&
        (r.height <= 14 || r.width <= 14);
      if ((isGraphicTag || isTimelineGraphic || isThinPaintedRule) && overlapGraphicBoxes.length < 60) {
        overlapGraphicBoxes.push({ el, rect: r });
      }
    }

    // Text + overflow + clipping.
    const text = own;
    if (text.length > 0) {
      content.textBlocks += 1;
      content.characters += text.length;
      if (overlapTextBoxes.length < 80) {
        overlapTextBoxes.push({ el, rect: r, text });
      }

      const inkRect = textOrBoxRect(el, r, root.ownerDocument);
      const out = Math.max(
        stageRect.left - inkRect.left,
        inkRect.right - stageRect.right,
        stageRect.top - inkRect.top,
        inkRect.bottom - stageRect.bottom,
        0,
      );
      if (out / Math.max(scale, 0.0001) > 4) {
        escapedCount += 1;
        worstEscape = Math.max(worstEscape, out);
        if (escapedLabels.length < 3) {
          escapedLabels.push(`<${tag}> "${text.slice(0, 32)}"`);
        }
      }
      if (el !== root && clipsOverflow(el, cs)) {
        clippedCount += 1;
        if (clippedLabels.length < 3) clippedLabels.push(`<${tag}> "${text.slice(0, 32)}"`);
      }
      const stageBg = effectiveStageBg(el, root);
      if (stageBg) {
        const fg = inspectionRgbaOf(cs.color);
        if (fg) {
          const fgAlpha = fg[3] * effectiveNodeOpacity(el, root);
          const renderedFg =
            fgAlpha >= 0.99
              ? ([fg[0], fg[1], fg[2]] as const)
              : blendRgb([fg[0], fg[1], fg[2]], stageBg, fgAlpha);
          const fontSize = parseFloat(cs.fontSize) || 16;
          const bold = parseFloat(cs.fontWeight) >= 700 || cs.fontWeight === 'bold';
          const isLarge = fontSize >= 24 || (fontSize >= 18.66 && bold);
          const requiredRatio = isLarge ? 3 : 4.5;
          const ratio = wcagContrast(renderedFg, stageBg);
          if (ratio < requiredRatio) {
            lowContrastCount += 1;
            if (lowContrastLabels.length < 3) {
              lowContrastLabels.push(
                `<${tag}> "${text.slice(0, 28)}" (${ratio.toFixed(1)}:1, needs ${requiredRatio}:1)`,
              );
            }
          }
        }
      }
    } else if (el !== root && !isSceneContainer(el) && hasVisibleText(el) && clipsOverflow(el, cs)) {
      // A text box whose own text lives in child spans (`TextView` puts every
      // run in a span) still clips — the box itself is the one with the fixed
      // height and `overflow: hidden`. Judge it only when it really has text
      // and a hidden/auto/scroll axis, never on a purely decorative wrapper.
      //
      // The stage itself is excluded: it lives in scaled space, so its
      // `scrollHeight` (1280×720 layout) and `clientHeight` (the scaled box)
      // are different unit spaces and the comparison would always "clip".
      clippedCount += 1;
      if (clippedLabels.length < 3) clippedLabels.push(`<${tag}> "${(el.textContent ?? '').trim().slice(0, 32)}"`);
    }
  }

  const overlapLabels: string[] = [];
  for (let i = 0; i < overlapTextBoxes.length && overlapLabels.length < 3; i += 1) {
    for (let j = i + 1; j < overlapTextBoxes.length && overlapLabels.length < 3; j += 1) {
      const a = overlapTextBoxes[i];
      const b = overlapTextBoxes[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const w = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
      const h = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
      if (w <= 2 || h <= 2) continue;
      const smaller = Math.min(a.rect.width * a.rect.height, b.rect.width * b.rect.height);
      if (smaller > 0 && (w * h) / smaller > 0.12) {
        overlapLabels.push(`"${a.text.slice(0, 24)}" ↔ "${b.text.slice(0, 24)}"`);
      }
    }
  }
  for (let i = 0; i < overlapTextBoxes.length && overlapLabels.length < 3; i += 1) {
    const a = overlapTextBoxes[i];
    const textArea = a.rect.width * a.rect.height;
    if (textArea <= 0) continue;
    for (let j = 0; j < overlapGraphicBoxes.length && overlapLabels.length < 3; j += 1) {
      const g = overlapGraphicBoxes[j];
      if (a.el.contains(g.el) || g.el.contains(a.el)) continue;
      const w = Math.min(a.rect.right, g.rect.right) - Math.max(a.rect.left, g.rect.left);
      const h = Math.min(a.rect.bottom, g.rect.bottom) - Math.max(a.rect.top, g.rect.top);
      if (w <= 2 || h <= 1) continue;
      const slicesAcross = w >= Math.min(a.rect.width * 0.45, 24);
      if ((w * h) / textArea > 0.12 || (h >= 2 && slicesAcross)) {
        overlapLabels.push(`"${a.text.slice(0, 24)}" ↔ <${tagOf(g.el)}>`);
      }
    }
  }

  const stageCs = computed(root);
  const stagePaint = stageCs ? (paintsBackground(stageCs) ? (hasNonWhitePaint(stageCs) ? 'non-white' : 'white') : 'none') : 'none';
  const hasVisibleBackground = fullBleedNonWhite || stagePaint === 'non-white';

  const hasMeaningfulContent =
    content.characters > 0 || content.mediaBlocks > 0 || content.paintedShapes > 0;

  if (!hasMeaningfulContent && !hasVisibleBackground) {
    defects.push({
      kind: 'blank',
      detail: 'nothing visible was painted: no text, media, shapes or background',
    });
  }
  if (content.offscreenElements > 0 && hasMeaningfulContent) {
    defects.push({
      kind: 'content-outside-viewport',
      detail: `${content.offscreenElements} element${content.offscreenElements === 1 ? ' is' : 's are'} positioned completely outside the 1280×720 stage`,
    });
  }
  if (escapedCount > 0) {
    defects.push({
      kind: 'content-outside-viewport',
      detail: `${escapedCount} text element${escapedCount === 1 ? '' : 's'} extend past the slide edge (worst ${Math.round(worstEscape / Math.max(scale, 0.0001))}px in the 1280x720 design): ${escapedLabels.join(', ')}`,
    });
  }
  if (clippedCount > 0) {
    defects.push({
      kind: 'clipped',
      detail: `text is cut off inside its own box: ${clippedLabels.join(', ')}`,
    });
  }
  if (overlapLabels.length > 0) {
    defects.push({
      kind: 'overlap',
      detail: `text overlaps other content: ${overlapLabels.join('; ')}`,
    });
  }
  if (lowContrastCount > 0) {
    defects.push({
      kind: 'low-contrast',
      detail: `${lowContrastCount} text element${lowContrastCount === 1 ? '' : 's'} fail WCAG contrast: ${lowContrastLabels.join('; ')}`,
    });
  }
  if (assets.failed.length > 0 || assets.pending.length > 0) {
    const parts: string[] = [];
    if (assets.failed.length > 0) parts.push(`failed: ${assets.failed.slice(0, 4).join(', ')}`);
    if (assets.pending.length > 0) parts.push(`still loading: ${assets.pending.slice(0, 4).join(', ')}`);
    defects.push({ kind: 'asset-missing', detail: `required assets did not load (${parts.join('; ')})` });
  }
  if (!animation.settled && animation.status !== 'reduced-motion') {
    defects.push({
      kind: 'animation-incomplete',
      detail: animation.status === 'timeout'
        ? `${animation.pending} animation${animation.pending === 1 ? '' : 's'} had not finished after ${animation.waitedMs}ms`
        : 'the browser cannot report animation completion, so the settled state is unverified',
    });
  }

  return {
    slideId,
    present: true,
    laidOut: true,
    available: true,
    width,
    height,
    aspectRatio,
    aspectOk,
    authoring: detectAuthoring(root),
    content,
    hasMeaningfulContent,
    hasVisibleBackground,
    assets,
    animation,
    defects,
    ok: defects.length === 0,
    ...(options.slideVersion !== undefined ? { slideVersion: options.slideVersion } : {}),
  };
}

function detectAuthoring(root: HTMLElement): SlideAuthoring {
  const source = root.querySelector('[data-r1-slide-source]') !== null;
  const structured =
    root.querySelector('[data-preview-element], [data-id], [data-r1cc-editor]') !== null;
  if (source && structured) return 'both';
  if (source) return 'source';
  if (structured) return 'structured';
  return 'none';
}

/**
 * Wait for the reveal to finish, then measure. This is the entry point every
 * runtime should use: judging an arbitrary early frame is how a slide that
 * *would* settle correctly gets mislabelled as blank.
 */
export async function inspectRenderedSlideSettled(
  root: HTMLElement | null | undefined,
  options: InspectOptions & { timeoutMs?: number } = {},
): Promise<RenderedSlideEvidence> {
  if (!root) {
    return inspectRenderedSlide(null, options);
  }
  const animation = await settleRenderedAnimations(root, { timeoutMs: options.timeoutMs });
  return inspectRenderedSlide(root, { ...options, animation });
}

/** Human-readable defect lines, precise enough to act on. */
export function renderedSlideDefectLines(evidence: RenderedSlideEvidence): string[] {
  return evidence.defects.map((d) => d.detail);
}