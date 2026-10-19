/**
 * Slide HTML/CSS/JS document assembly and size guards.
 *
 * WHY: generated presentations are arbitrary HTML/CSS/JS of unbounded length.
 * The web editor executes them inside a sandboxed iframe; on a phone we hand
 * them to a WebView. This module owns the two safety-critical behaviours:
 *
 *  1. SIZE — the API rejects documents over `MAX_DOC_BYTES` (2 MB, mirroring
 *     `src/lib/presentations/schema.ts`). The client refuses to *send* an
 *     oversized document too, so a user never hits an opaque 413, and refuses
 *     to build a preview it cannot render.
 *  2. BREAKOUT — a slide whose JS contains `</script>` (or a style containing
 *     `</style>`) would terminate the wrapper tag and inject arbitrary markup
 *     into the document. Both are escaped here.
 */

/** Mirrors the server's MAX_DOC_BYTES in `src/lib/presentations/schema.ts`. */
export const MAX_DOC_BYTES = 2_000_000;
/** Per-field budget: a single slide source larger than this is almost certainly corrupt. */
export const MAX_SLIDE_SOURCE_BYTES = 512_000;

export function byteLength(value: string): number {
  // Fast path: pure ASCII.
  let bytes = 0;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1; // surrogate pair
    } else bytes += 3;
  }
  return bytes;
}

/** Neutralise `</script` and HTML comment openers inside a script body. */
export function escapeScriptBody(js: string): string {
  return js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
}

/** Neutralise `</style` inside a style body. */
export function escapeStyleBody(css: string): string {
  return css.replace(/<\/style/gi, '<\\/style');
}

/** Escape text that is interpolated into markup (titles, names). */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface SlideDocumentParts {
  title?: string;
  html: string;
  css: string;
  js: string;
  background?: string;
}

/**
 * Build a complete, self-contained HTML document for one slide. This is what
 * the WebView renders — both in the editor preview and in present mode.
 */
export function buildSlideDocument(parts: SlideDocumentParts): string {
  const title = escapeHtml(parts.title ?? 'Slide');
  const background = parts.background ? escapeStyleBody(parts.background) : '';
  const css = escapeStyleBody(parts.css ?? '');
  const js = escapeScriptBody(parts.js ?? '');

  return [
    '<!DOCTYPE html>',
    '<html>',
    '<head>',
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />',
    `<title>${title}</title>`,
    '<style>',
    'html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:' +
      (background || '#ffffff') +
      ';}',
    '*{box-sizing:border-box;}',
    css,
    '</style>',
    '</head>',
    '<body>',
    parts.html ?? '',
    js ? `<script>${js}</script>` : '',
    '</body>',
    '</html>',
  ].join('\n');
}

export interface SourceSizeReport {
  bytes: number;
  ok: boolean;
  limit: number;
}

/** Combined size report for the fields that make up a slide's document. */
export function sourceSizeReport(
  parts: Pick<SlideDocumentParts, 'html' | 'css' | 'js'>,
  limit = MAX_SLIDE_SOURCE_BYTES
): SourceSizeReport {
  const bytes = byteLength(parts.html ?? '') + byteLength(parts.css ?? '') + byteLength(parts.js ?? '');
  return { bytes, ok: bytes <= limit, limit };
}

/**
 * Render-safe plain text for list rows and previews. React Native `Text` never
 * parses markup, so tags would show literally; this strips them instead.
 */
export function stripMarkup(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Truncate plain text to an excerpt for cards. */
export function excerpt(value: string, maxChars = 140): string {
  const text = stripMarkup(value);
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 1).trimEnd()}…`;
}