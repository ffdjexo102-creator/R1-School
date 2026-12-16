// ─── Rendered-slide review ───────────────────────────────────────────────────
//
// The server can read markup; it cannot measure it. Nothing in this stack runs
// a layout engine except the user's browser, so "how does the slide actually
// look?" has to be answered here, against the real 1280x720 stage, after the
// design has committed and painted.
//
// The output is not a score — it is wording precise enough for the design
// agent to act on: which element, how far, how many. Those findings go back to
// `/api/presentations/agent` as `renderProblems` and the slide is redrawn.

import { findRenderedSlideStage } from '@/lib/presentations/render-inspection';

export const SLIDE_W = 1280;
export const SLIDE_H = 720;

/**
 * Find the live slide stage: coding-mode preview first, then the canvas, then
 * the phone preview. One selector list serves both the review loop and the
 * Phase 7 render inspection so the two can never disagree about what "the
 * slide on screen" is.
 */
export function findRenderedSlide(): HTMLElement | null {
  return findRenderedSlideStage();
}

// ─── colour ──────────────────────────────────────────────────────────────────

export function parseCssColor(value: string): [number, number, number, number] | null {
  const v = value.trim().toLowerCase();
  if (!v || v === 'transparent' || v === 'inherit' || v === 'initial' || v === 'unset') return null;
  const rgb = v.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), rgb[4] === undefined ? 1 : Number(rgb[4])];
  const hex = v.match(/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/);
  if (hex) {
    const h = hex[1];
    const full = h.length <= 4 ? h.split('').map((c) => c + c).join('') : h;
    return [
      parseInt(full.slice(0, 2), 16),
      parseInt(full.slice(2, 4), 16),
      parseInt(full.slice(4, 6), 16),
      full.length === 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1,
    ];
  }
  const named: Record<string, string> = { white: '#ffffff', black: '#000000' };
  return named[v] ? parseCssColor(named[v]) : null;
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function contrastRatio(
  fg: [number, number, number],
  bg: [number, number, number],
): number {
  const lum = (rgb: [number, number, number]) =>
    0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
  const a = lum(fg);
  const b = lum(bg);
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

function blendOver(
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

function effectiveOpacity(el: HTMLElement, stop: Element): number {
  let acc = 1;
  let node: Element | null = el;
  while (node) {
    const raw = getComputedStyle(node as HTMLElement).opacity;
    if (raw) {
      const n = Number.parseFloat(raw);
      if (Number.isFinite(n)) acc *= Math.max(0, Math.min(1, n));
    }
    if (node === stop) break;
    node = node.parentElement;
  }
  return acc;
}

/** Nearest ancestor that actually paints a background, compositing translucent layers. Null means "we don't know" — never guessed. */
function effectiveBackground(el: HTMLElement, stop: Element): [number, number, number] | null {
  const layers: [number, number, number, number][] = [];
  let node: Element | null = el;
  while (node) {
    const bg = parseCssColor(getComputedStyle(node as HTMLElement).backgroundColor);
    if (bg && bg[3] > 0.01) {
      layers.push(bg);
      if (bg[3] >= 0.99) break;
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
    acc = blendOver([layer[0], layer[1], layer[2]], acc, layer[3]);
  }
  return acc;
}

// ─── collection ──────────────────────────────────────────────────────────────

function ownText(el: Element): string {
  if (['style', 'script', 'noscript', 'template'].includes(el.tagName.toLowerCase())) return '';
  let out = '';
  for (const node of el.childNodes) {
    if (node.nodeType === 3) out += node.textContent ?? '';
  }
  return out.replace(/\s+/g, ' ').trim();
}

function visibleStageText(stage: HTMLElement): string {
  const clone = stage.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('style, script, noscript, template').forEach((n) => n.remove());
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function isRendered(el: HTMLElement): boolean {
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  if (parseFloat(cs.opacity || '1') === 0) return false;
  const r = el.getBoundingClientRect();
  return r.width > 1 && r.height > 1;
}

function label(el: HTMLElement, text: string): string {
  const cls = (el.getAttribute('class') ?? '').trim().split(/\s+/)[0];
  const tag = el.tagName.toLowerCase();
  const head = text.slice(0, 32);
  return cls ? `<${tag}.${cls}> "${head}"` : `<${tag}> "${head}"`;
}

const MAX_FINDINGS = 8;

// ─── the review ──────────────────────────────────────────────────────────────

/**
 * Measure the rendered slide. Returns actionable findings; an empty array
 * means the slide held up. Never throws — a review that crashes is worse than
 * no review, and this runs right after a successful commit.
 */
export function measureRenderedSlide(root?: HTMLElement | null): string[] {
  try {
    const stage = root === undefined ? findRenderedSlide() : root;
    if (!stage) return [];
    const stageRect = stage.getBoundingClientRect();
    // Not laid out (hidden panel, jsdom, no slide): nothing honest to measure.
    if (stageRect.width < 10 || stageRect.height < 10) return [];

    const scale = stageRect.width / SLIDE_W;
    const findings: string[] = [];

    const all = Array.from(stage.querySelectorAll<HTMLElement>('*'));
    if (stage.hasAttribute('data-surface') || stage.tagName === 'SECTION') all.unshift(stage);
    const rendered = all.filter(isRendered).slice(0, 500);
    const texts = rendered.filter((el) => ownText(el).length > 0);
    const normScale = Math.max(scale, 0.0001);

    const effectiveTextRect = (el: HTMLElement): DOMRect => {
      const box = el.getBoundingClientRect();
      if (typeof stage.ownerDocument?.createRange !== 'function') return box;
      try {
        let minL = Number.POSITIVE_INFINITY;
        let minT = Number.POSITIVE_INFINITY;
        let maxR = Number.NEGATIVE_INFINITY;
        let maxB = Number.NEGATIVE_INFINITY;
        let hasInk = false;
        for (const child of el.childNodes) {
          if (child.nodeType !== 3 || !(child.nodeValue ?? '').trim()) continue;
          const range = stage.ownerDocument.createRange();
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
        if (!hasInk) return box;
        const left = Math.min(box.left, minL);
        const top = Math.min(box.top, minT);
        const right = Math.max(box.right, maxR);
        const bottom = Math.max(box.bottom, maxB);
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
        return box;
      }
    };

    // 1. Out of bounds — content the slide boundary cuts off (including text ink).
    const escaped: string[] = [];
    let worstDesignOut = 0;
    for (const el of texts) {
      const r = effectiveTextRect(el);
      const outScreen = Math.max(
        stageRect.left - r.left,
        r.right - stageRect.right,
        stageRect.top - r.top,
        r.bottom - stageRect.bottom,
        0,
      );
      const outDesign = outScreen / normScale;
      if (outDesign > 4) {
        worstDesignOut = Math.max(worstDesignOut, outDesign);
        if (escaped.length < 3) escaped.push(label(el, ownText(el)));
      }
    }
    if (escaped.length > 0) {
      findings.push(
        `${escaped.length === texts.length ? 'All text extends' : `${escaped.length} text elements extend`} past the slide edge (worst ${Math.round(worstDesignOut)}px in the 1280x720 design): ${escaped.join(', ')} — the boundary clips them`,
      );
    }

    // 2. Clipped inside its own box (vertical AND horizontal overflow).
    const clipped: string[] = [];
    for (const el of texts) {
      const cs = getComputedStyle(el);
      const clipsY = cs.overflowY !== 'visible';
      const clipsX = cs.overflowX !== 'visible';
      const px = parseFloat(cs.fontSize) || 16;
      const slackY = clipsY ? 2 : Math.max(6, Math.round(px * 0.28));
      const slackX = clipsX ? 2 : Math.max(6, Math.round(px * 0.25));
      const overflowV = el.clientHeight > 0 && el.scrollHeight > el.clientHeight + slackY;
      const overflowH = el.clientWidth > 0 && el.scrollWidth > el.clientWidth + slackX;
      if (overflowV || overflowH) {
        if (clipped.length < 3) clipped.push(label(el, ownText(el)));
      }
    }
    if (clipped.length > 0) {
      findings.push(`text is cut off inside its own box: ${clipped.join(', ')} — give it room or shorten it`);
    }

    // 3. Overlap — text colliding with other text OR with bars, rails, dots, and SVGs.
    const overlaps: string[] = [];
    const pool = texts.slice(0, 80);
    for (let i = 0; i < pool.length && overlaps.length < 3; i += 1) {
      for (let j = i + 1; j < pool.length && overlaps.length < 3; j += 1) {
        const a = pool[i];
        const b = pool[j];
        if (a.contains(b) || b.contains(a)) continue;
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (w <= 2 || h <= 2) continue;
        const smaller = Math.min(ra.width * ra.height, rb.width * rb.height);
        if (smaller > 0 && (w * h) / smaller > 0.12) {
          overlaps.push(`${label(a, ownText(a))} and ${label(b, ownText(b))}`);
        }
      }
    }

    const graphics = rendered
      .filter((el) => {
        if (el === stage || ownText(el).length > 0) return false;
        const tag = el.tagName.toLowerCase();
        if (tag === 'svg' || tag === 'hr') return true;
        const cls = typeof el.className === 'string' ? el.className : '';
        if (/\b(?:tl-bar|tl-dot|r1-timeline-axis-line|r1-anim-rule|r1-anim-bar-grow)\b/.test(cls)) {
          return true;
        }
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const bg = parseCssColor(cs.backgroundColor);
        const paintedThinRule = Boolean(bg && bg[3] > 0.05) && (r.height <= 14 || r.width <= 14);
        return paintedThinRule;
      })
      .slice(0, 60);

    for (let i = 0; i < pool.length && overlaps.length < 3; i += 1) {
      const a = pool[i];
      const ra = a.getBoundingClientRect();
      const textArea = ra.width * ra.height;
      if (textArea <= 0) continue;
      for (let j = 0; j < graphics.length && overlaps.length < 3; j += 1) {
        const g = graphics[j];
        if (a.contains(g) || g.contains(a)) continue;
        const rg = g.getBoundingClientRect();
        const w = Math.min(ra.right, rg.right) - Math.max(ra.left, rg.left);
        const h = Math.min(ra.bottom, rg.bottom) - Math.max(ra.top, rg.top);
        if (w <= 2 || h <= 1) continue;
        const slicesAcross = w >= Math.min(ra.width * 0.45, 24);
        if ((w * h) / textArea > 0.12 || (h >= 2 && slicesAcross)) {
          const gCls = (g.getAttribute('class') ?? '').trim().split(/\s+/)[0];
          const gDesc = gCls ? `<${g.tagName.toLowerCase()}.${gCls}>` : `<${g.tagName.toLowerCase()}>`;
          overlaps.push(`${label(a, ownText(a))} and ${gDesc}`);
        }
      }
    }
    if (overlaps.length > 0) {
      findings.push(`text overlaps other content (${overlaps.length} pairs): ${overlaps.join(' | ')}`);
    }

    // 4/5. Type scale — the size a room reads at, and the floor.
    let largest = 0;
    let smallest = Number.POSITIVE_INFINITY;
    let tinyLabel = '';
    for (const el of texts) {
      const px = parseFloat(getComputedStyle(el).fontSize);
      if (!Number.isFinite(px) || px <= 0) continue;
      if (px > largest) largest = px;
      if (px < smallest) {
        smallest = px;
        tinyLabel = label(el, ownText(el));
      }
    }
    if (texts.length > 0 && largest > 0 && largest < 48) {
      findings.push(`the largest text on the slide is only ${Math.round(largest)}px — the slide has no dominant element and will read as flat`);
    }
    if (Number.isFinite(smallest) && smallest > 0 && smallest < 12) {
      findings.push(`${Math.round(smallest)}px type is below the projection floor (${tinyLabel}) — nothing on a slide may be smaller than 12px`);
    }

    // 6. Contrast, measured against the background actually painted behind it.
    const low: string[] = [];
    for (const el of texts) {
      if (low.length >= 2) break;
      const bg = effectiveBackground(el, stage);
      if (!bg) continue; // no solid background found — a gradient we cannot judge
      const fg = parseCssColor(getComputedStyle(el).color);
      if (!fg) continue;
      const fgAlpha = fg[3] * effectiveOpacity(el, stage);
      const effectiveFg =
        fgAlpha >= 0.99
          ? ([fg[0], fg[1], fg[2]] as [number, number, number])
          : blendOver([fg[0], fg[1], fg[2]], bg, fgAlpha);
      const px = parseFloat(getComputedStyle(el).fontSize) || 16;
      const need = px >= 18 ? 3 : 4.5;
      const ratio = contrastRatio(effectiveFg, bg);
      if (ratio < need) {
        low.push(`${label(el, ownText(el))} is ${ratio.toFixed(1)}:1 against its background (needs ${need}:1)`);
      }
    }
    if (low.length > 0) findings.push(`low contrast: ${low.join('; ')}`);

    // 7. Density — how much a projected slide can carry.
    const chars = visibleStageText(stage).length;
    if (chars > 800) {
      findings.push(`${chars} characters of text on one slide — cut to a headline plus fragments, or split the content across slides`);
    }

    // 8. Composition — is there anything on this slide that is not a sentence?
    // This is the gate that catches a slide which is technically valid (fits,
    // no overflow, readable) but visually empty: a wall of type on a plain
    // field with nothing drawn. Counts are taken from the rendered DOM, so a
    // background-image, an SVG, a chart or a painted panel all count as a
    // visual device. The slide's own field is the canvas, not a drawn element,
    // so it is excluded; only drawing ON the field counts.
    if (chars >= 320 && texts.length >= 3) {
      let media = 0;
      let painted = 0;
      for (const el of rendered) {
        const cs = getComputedStyle(el);
        const tag = el.tagName.toLowerCase();
        const isStage = el === stage;
        const bgImage = cs.backgroundImage ?? 'none';
        const drawsImage = bgImage !== 'none' && bgImage.trim().length > 0;
        if (['svg', 'img', 'canvas', 'video', 'picture'].includes(tag) || drawsImage) media += 1;

        if (isStage) continue;
        const bg = parseCssColor(cs.backgroundColor);
        const hasField = bg !== null && bg[3] > 0.05;
        const hasBorder = ['borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth']
          .some((k) => parseFloat(cs.getPropertyValue(k) || '0') > 0);
        const hasShadow = (cs.boxShadow ?? 'none') !== 'none';
        const hasClip = (cs.getPropertyValue('clip-path') ?? 'none') !== 'none';
        if (hasField || hasBorder || hasShadow || hasClip) painted += 1;
      }
      if (media === 0 && painted === 0) {
        findings.push(`${chars} characters of type across ${texts.length} blocks with nothing drawn on the slide (no shape, panel, rule, diagram, chart or image) — compose the content as a visual, not a page of prose`);
      }
    }

    return findings.slice(0, MAX_FINDINGS);
  } catch {
    return [];
  }
}
