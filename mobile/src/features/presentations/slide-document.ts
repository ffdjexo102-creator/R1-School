/**
 * Slide document assembly and safety guards.
 *
 * Generated slides are arbitrary HTML/CSS/JS of unbounded length. On the web
 * the editor executes them in a sandboxed iframe; on a phone we hand them to a
 * WebView, so this module owns two safety-critical behaviours:
 *
 *  1. SIZE — the API rejects documents over 2 MB (`MAX_DOC_BYTES` in the web
 *     app's `src/lib/presentations/schema.ts`). We refuse to *build* a preview
 *     for a slide that is already implausibly large, so the user gets an
 *     explicit message instead of an opaque 413 or a wedged WebView.
 *  2. BREAKOUT — a slide whose JS contains `</script>` (or CSS containing
 *     `</style>`) would terminate the wrapper tag and inject markup into the
 *     wrapper document. Both are escaped here.
 */

/** Mirrors the server's MAX_DOC_BYTES. */
export const MAX_DOC_BYTES = 2_000_000;
/** Per-slide budget; larger than this and the source is almost certainly corrupt. */
export const MAX_SLIDE_SOURCE_BYTES = 512_000;

export function byteLength(value: string): number {
  let bytes = 0;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1; // surrogate pair
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export function escapeScriptBody(js: string): string {
  return js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
}

export function escapeStyleBody(css: string): string {
  return css.replace(/<\/style/gi, '<\\/style');
}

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

/** Build the self-contained document the WebView renders for one slide. */
export function buildSlideDocument(parts: SlideDocumentParts): string {
  const title = escapeHtml(parts.title ?? 'Slide');
  const background = parts.background ? escapeStyleBody(parts.background) : '';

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
    escapeStyleBody(parts.css ?? ''),
    '</style>',
    '</head>',
    '<body>',
    parts.html ?? '',
    parts.js ? `<script>${escapeScriptBody(parts.js)}</script>` : '',
    '</body>',
    '</html>',
  ].join('\n');
}

export interface SourceSizeReport {
  bytes: number;
  ok: boolean;
  limit: number;
}

export function sourceSizeReport(parts: Pick<SlideDocumentParts, 'html' | 'css' | 'js'>, limit = MAX_SLIDE_SOURCE_BYTES): SourceSizeReport {
  const bytes = byteLength(parts.html ?? '') + byteLength(parts.css ?? '') + byteLength(parts.js ?? '');
  return { bytes, ok: bytes <= limit, limit };
}

/** Plain text for list rows — React Native never parses markup. */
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

export function excerpt(value: string, maxChars = 120): string {
  const text = stripMarkup(value);
  return text.length <= maxChars ? text : `${text.slice(0, maxChars - 1).trimEnd()}...`;
}