import type { TextSpan } from '@r1/contracts';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Safe HTML element creator — never parses HTML strings.
 */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options?: {
    className?: string;
    attrs?: Record<string, string>;
    text?: string;
  },
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (options?.className) {
    node.className = options.className;
  }
  if (options?.attrs) {
    for (const [k, v] of Object.entries(options.attrs)) {
      node.setAttribute(k, v);
    }
  }
  if (options?.text !== undefined) {
    node.appendChild(document.createTextNode(options.text));
  }
  return node;
}

/**
 * Safe SVG element creator using `document.createElementNS`.
 */
export function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string>,
  text?: string,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, v);
    }
  }
  if (text !== undefined) {
    node.appendChild(document.createTextNode(text));
  }
  return node;
}

/**
 * Renders structured `TextSpan[]` strictly as DOM Text Nodes (Zero HTML).
 */
export function renderTextSpans(parent: HTMLElement, spans: TextSpan[]): void {
  for (const span of spans) {
    const style = span.style ?? 'normal';
    if (style === 'normal') {
      parent.appendChild(document.createTextNode(span.text));
    } else if (style === 'bold') {
      const strong = el('strong', { className: 'r1p-span-bold' });
      strong.appendChild(document.createTextNode(span.text));
      parent.appendChild(strong);
    } else if (style === 'accent') {
      const s = el('span', { className: 'r1p-span-accent' });
      s.appendChild(document.createTextNode(span.text));
      parent.appendChild(s);
    } else {
      const s = el('span', { className: 'r1p-span-muted' });
      s.appendChild(document.createTextNode(span.text));
      parent.appendChild(s);
    }
  }
}

export type IconName = 'check' | 'info' | 'warning' | 'accent' | 'success' | 'arrow-right' | 'arrow-left' | 'image';

/**
 * Static Lucide-compatible vector icons constructed purely via `createElementNS`.
 */
export function createIcon(name: IconName, size = 18): SVGSVGElement {
  const svg = svgEl('svg', {
    width: String(size),
    height: String(size),
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });

  switch (name) {
    case 'check':
      svg.appendChild(svgEl('path', { d: 'M20 6 9 17l-5-5' }));
      break;
    case 'info':
      svg.appendChild(svgEl('circle', { cx: '12', cy: '12', r: '10' }));
      svg.appendChild(svgEl('path', { d: 'M12 16v-4' }));
      svg.appendChild(svgEl('path', { d: 'M12 8h.01' }));
      break;
    case 'warning':
      svg.appendChild(svgEl('path', { d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z' }));
      svg.appendChild(svgEl('path', { d: 'M12 9v4' }));
      svg.appendChild(svgEl('path', { d: 'M12 17h.01' }));
      break;
    case 'accent':
      svg.appendChild(svgEl('path', { d: 'm12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z' }));
      break;
    case 'success':
      svg.appendChild(svgEl('circle', { cx: '12', cy: '12', r: '10' }));
      svg.appendChild(svgEl('path', { d: 'm9 12 2 2 4-4' }));
      break;
    case 'arrow-right':
      svg.appendChild(svgEl('path', { d: 'M5 12h14' }));
      svg.appendChild(svgEl('path', { d: 'm12 5 7 7-7 7' }));
      break;
    case 'arrow-left':
      svg.appendChild(svgEl('path', { d: 'M19 12H5' }));
      svg.appendChild(svgEl('path', { d: 'm12 19-7-7 7-7' }));
      break;
    case 'image':
      svg.appendChild(svgEl('rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', ry: '2' }));
      svg.appendChild(svgEl('circle', { cx: '9', cy: '9', r: '2' }));
      svg.appendChild(svgEl('path', { d: 'm21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21' }));
      break;
  }

  return svg;
}

/**
 * Validates that a resolved asset URL is strictly offline/local (`blob:`, `data:image/`, or relative/same-origin).
 * Rejects `http://`, `https://`, `javascript:`, `vbscript:`, and `//`.
 */
export function isSafeOfflineAssetUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^(?:javascript|vbscript|file|https?):/i.test(trimmed)) return false;
  if (trimmed.startsWith('//')) return false;
  if (trimmed.startsWith('blob:')) return true;
  if (/^data:image\/(?:webp|avif|png|jpeg|gif|svg\+xml);/i.test(trimmed)) return true;
  if (trimmed.startsWith('/') || trimmed.startsWith('./')) return true;
  return false;
}
