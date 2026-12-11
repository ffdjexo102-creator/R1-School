// ─── R1 Presentation Studio: custom HTML/CSS/JS blocks (M10) ─────────────────
// The presentation system is HTML-first: a custom block is the deliberate
// extension mechanism for anything the closed component registry does not
// cover. A block owns three authored strings (markup, styles, behaviour) and is
// stored — sanitized — in the canonical document, so it stays editable, moves
// and layers like any other element.
//
// Security model (deliberate, fail-closed):
//   • Markup is rebuilt from a tag/attribute allowlist. Executable or
//     embedding elements are dropped together with their content, so a block
//     can never introduce a script, frame, form or stylesheet link.
//   • Styles are rewritten so every selector is scoped to the block, and
//     remote/executable CSS (@import, remote url(), expression()) is removed.
//     A block therefore cannot restyle the editor or fetch anything.
//   • Behaviour is stored verbatim but is NEVER executed in the application
//     origin. It only ever runs in a sandboxed runtime (no same-origin access)
//     or in the author's own exported file. Storage therefore rejects the APIs
//     that would let a block reach the network or the host page, so a block
//     behaves the same everywhere it is allowed to run.
//
// Nothing here executes authored code: sanitizing is pure string work, and the
// syntax check compiles without running.

export interface CustomCode {
  html: string;
  css: string;
  js: string;
}

export const CUSTOM_CODE_LIMITS = {
  html: 40_000,
  css: 30_000,
  js: 30_000,
} as const;

export type CustomCodeResult =
  | { ok: true; value: CustomCode; notes: string[] }
  | { ok: false; errors: string[] };

/** Stable per-element scope class, so authored CSS cannot leak out. */
export function customCodeScope(elementId: string): string {
  return `r1cc-${String(elementId).replace(/[^A-Za-z0-9_-]/g, '')}`;
}

/** Stable per-slide scope class: slide-level source is scoped exactly like a
 * block, one scope per slide, so slides cannot style each other or the Studio. */
export function slideSourceScope(slideId: string): string {
  return `r1s-${String(slideId).replace(/[^A-Za-z0-9_-]/g, '')}`;
}

/** A full slide scene may be larger than a single block. */
export const SLIDE_SOURCE_LIMITS = {
  html: 100_000,
  css: 60_000,
  js: 30_000,
} as const;

/**
 * Sanitize slide-level source with the same fail-closed model as blocks:
 * allowlist-rebuilt markup, scope-rewritten CSS, policy-checked behaviour.
 * Stored slide source is always the returned canonical value.
 */
export function sanitizeSlideSource(raw: unknown, scope: string): CustomCodeResult {
  const obj = (raw ?? {}) as Record<string, unknown>;
  const read = (key: 'html' | 'css' | 'js', max: number): string | null => {
    const v = obj[key];
    if (v === undefined || v === null) return '';
    if (typeof v !== 'string') return null;
    if (v.length > max) return null;
    return v;
  };
  const html = read('html', SLIDE_SOURCE_LIMITS.html);
  const css = read('css', SLIDE_SOURCE_LIMITS.css);
  const js = read('js', SLIDE_SOURCE_LIMITS.js);
  if (html === null || css === null || js === null) {
    return { ok: false, errors: ['slide source fields must be strings within size limits'] };
  }
  const notes: string[] = [];
  const safeHtml = sanitizeCustomHtml(html);
  notes.push(...safeHtml.notes);
  const safeCss = sanitizeCustomCss(css, scope);
  notes.push(...safeCss.notes);
  const jsCheck = checkCustomJs(js);
  if (!jsCheck.ok) return { ok: false, errors: jsCheck.errors };
  return { ok: true, value: { html: safeHtml.html, css: safeCss.css, js }, notes };
}

/**
 * Semantic element identities declared by authored source: `data-r1-id` and
 * plain `id` attributes. Computed, never stored — the source stays the single
 * truth. Capped so hostile markup cannot blow up AI context or the registry.
 */
export function extractSemanticIds(html: string, cap = 100): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const re = /\s(?:data-r1-id|id)\s*=\s*(?:"([^"]{1,80})"|'([^']{1,80})')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(String(html ?? ''))) !== null) {
    const id = (m[1] ?? m[2] ?? '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= cap) break;
  }
  return out;
}

// ─── Markup allowlist ────────────────────────────────────────────────────────

/** Dropped together with everything they contain. */
const DROP_WITH_CONTENT = new Set([
  'script', 'style', 'link', 'meta', 'base', 'iframe', 'object', 'embed',
  'form', 'noscript', 'template', 'applet', 'frame', 'frameset', 'audio',
  'video', 'source', 'track', 'portal', 'dialog', 'marquee', 'xmp', 'plaintext',
]);

const ALLOWED_TAGS = new Set([
  // structure
  'div', 'section', 'article', 'header', 'footer', 'main', 'aside', 'nav',
  'blockquote',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'small', 'strong', 'em',
  'b', 'i', 'u', 's', 'sub', 'sup', 'mark', 'abbr', 'cite', 'q', 'code', 'pre',
  'kbd', 'time', 'label', 'legend', 'details', 'summary', 'picture',
  // lists
  'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'hr', 'br',
  // tables
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col',
  // media (no external sources: src is validated separately)
  'img', 'figure', 'figcaption', 'picture',
  // svg subset — enough for diagrams/charts/visuals without scripting vectors
  'svg', 'g', 'defs', 'symbol', 'use', 'title', 'desc', 'path', 'rect', 'circle',
  'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'marker', 'mask',
  'clippath', 'pattern', 'lineargradient', 'radialgradient', 'stop', 'filter',
  'fegaussianblur', 'feoffset', 'femerge', 'femergenode', 'fecolormatrix',
  'image',
]);

/** Attributes allowed on any allowed element. */
const ALLOWED_ATTRS = new Set([
  'class', 'id', 'title', 'lang', 'dir', 'role', 'alt', 'width', 'height',
  'viewbox', 'preserveaspectratio', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy',
  'r', 'rx', 'ry', 'd', 'points', 'transform', 'fill', 'fill-opacity', 'fill-rule',
  'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray',
  'stroke-dashoffset', 'stroke-opacity', 'opacity', 'offset', 'stop-color',
  'stop-opacity', 'gradientunits', 'gradienttransform', 'patternunits', 'maskunits',
  'clip-path', 'clip-rule', 'marker-end', 'marker-start', 'marker-mid', 'refx',
  'refy', 'orient', 'markerwidth', 'markerheight', 'markerunits', 'text-anchor',
  'dominant-baseline', 'font-size', 'font-family', 'font-weight', 'font-style',
  'letter-spacing', 'word-spacing', 'dx', 'dy', 'rotate', 'textlength',
  'lengthadjust', 'vector-effect', 'shape-rendering', 'spreadmethod', 'in',
  'in2', 'stddeviation', 'mode', 'type', 'values', 'colspan', 'rowspan',
  'headers', 'scope', 'datetime', 'start', 'reversed', 'open', 'media',
  'colspan', 'cellpadding', 'cellspacing', 'border', 'summary', 'aria-label',
  'aria-hidden', 'aria-describedby', 'aria-labelledby', 'data-value', 'data-label',
  'data-key', 'data-state', 'data-layout', 'data-motion', 'data-r1-asset', 'data-fragment',
  'data-hf-cue', 'data-hf-delay', 'data-hf-effect', 'loading', 'decoding',
  'align', 'valign', 'role', 'tabindex',
]);

/** Attributes whose value is a URL and must therefore be validated. */
const URL_ATTRS = new Set(['src', 'href', 'xlink:href', 'poster', 'data']);

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta',
  'param', 'source', 'track', 'wbr', 'use', 'path', 'rect', 'circle', 'ellipse',
  'line', 'polyline', 'polygon', 'stop', 'image',
]);

/** Only inline, non-executable image data may be embedded. */
const SAFE_DATA_URL = /^data:image\/(png|jpeg|jpg|gif|webp|avif);base64,[A-Za-z0-9+/=\s]+$/i;

function isSafeUrl(value: string): boolean {
  const v = value.trim();
  if (v.length === 0) return false;
  if (/[\u0000-\u001F\u007F]/.test(v)) return false; // control characters are used to smuggle schemes
  if (v.startsWith('//')) return false; // block protocol-relative remote fetches
  if (v.startsWith('#')) return true;
  if (SAFE_DATA_URL.test(v)) return true;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return false; // any explicit scheme (http, javascript, data:text/html…)
  return true; // relative path or fragment
}

const ATTR_RE = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

function sanitizeAttributes(raw: string, notes: string[]): string {
  const out: string[] = [];
  let m: RegExpExecArray | null;
  ATTR_RE.lastIndex = 0;
  while ((m = ATTR_RE.exec(raw)) !== null) {
    const name = m[1].toLowerCase();
    const value = m[2] ?? m[3] ?? m[4] ?? '';
    if (name.startsWith('on')) {
      notes.push(`dropped event handler ${name}`);
      continue;
    }
    // Phase 2: the ONE namespaced identity attribute for cross-slide element
    // continuity (title-main, hero-image…). Inert by definition (data-*), and
    // the value is restricted to identifiers so it cannot smuggle anything —
    // the sanitizer still escapes it on output like every other value.
    if (name === 'data-r1-id') {
      if (/^[A-Za-z][A-Za-z0-9_-]{0,79}$/.test(value)) out.push(`data-r1-id="${value}"`);
      else notes.push('dropped invalid data-r1-id');
      continue;
    }
    if (name === 'style') {
      const decls = filterDeclarations(value, notes);
      if (decls) out.push(`style="${escapeAttr(decls)}"`);
      continue;
    }
    if (URL_ATTRS.has(name)) {
      if (!isSafeUrl(value)) {
        notes.push(`dropped external/executable ${name}`);
        continue;
      }
      out.push(`${name}="${escapeAttr(value)}"`);
      continue;
    }
    if (!ALLOWED_ATTRS.has(name)) {
      notes.push(`dropped attribute ${name}`);
      continue;
    }
    out.push(value.length > 0 ? `${name}="${escapeAttr(value)}"` : name);
  }
  return out.join(' ');
}

export function escapeAttr(value: string): string {
  // Idempotent: entities this function emits are left alone, so re-sanitizing a
  // stored attribute value cannot turn `&amp;` into `&amp;amp;`.
  return value
    .replace(/&(?!(?:amp|quot|lt|gt|apos|#\d+|#x[0-9a-f]+);)/gi, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * A doctype belongs to a DOCUMENT, not to a slide fragment: the renderers
 * inject slide source into a `<div>`, where `<!DOCTYPE …>` is ignored. Keeping
 * it would store markup nothing renders — and for a pasted document whose body
 * never made it through the allowlist it would be the ONLY stored content.
 * Dropped on the way in with the same rule the HTML tokenizer uses: a doctype
 * declaration ends at the first `>`.
 */
export function stripDocTypes(value: string): string {
  return String(value ?? '').replace(/<!doctype\b[^>]*>[ \t\r\n]*/gi, '');
}

/** Shown when the allowlist refused every element the author wrote. */
export const ERASED_SCENE_ERROR =
  'None of your HTML survived sanitization, so nothing was written — the slide is untouched. ' +
  'Only allowlisted markup can be stored (div, section, h1–p, img, svg…). ' +
  'Clear the HTML field entirely if you mean to remove its content.';

/**
 * True when the author wrote markup but sanitizing removed ALL of it. The
 * write path refuses this instead of storing an empty scene: dropping a
 * slide's source must be something the author asks for (a cleared field),
 * never the side effect of a paste the allowlist could not accept.
 */
export function erasedScene(rawHtml: unknown, cleanHtml: string): boolean {
  const raw = typeof rawHtml === 'string' ? rawHtml : '';
  return raw.trim().length > 0 && String(cleanHtml ?? '').trim().length === 0;
}

/**
 * Rebuild authored markup from the allowlist. Disallowed elements are dropped
 * with their content; unknown/disallowed attributes are dropped. The result is
 * stable: sanitizing it again is a no-op, which is what lets the validator
 * treat stored code as canonical.
 *
 * Formatting is content: the whitespace between tags (indentation, line
 * breaks, and — inside <pre> or between inline elements — single spaces) is
 * the author's layout. Dropping whitespace-only text nodes used to collapse
 * every stored scene onto one line, making agent- and human-authored HTML
 * unreadable and uneditedible in Code Mode; it also changed inline rendering
 * (`<span>a</span> <span>b</span>` lost its space). Inter-tag whitespace is
 * now kept exactly as written, and only the insignificant leading/trailing
 * edges of the rebuilt fragment are trimmed.
 */
export function sanitizeCustomHtml(input: string): { html: string; notes: string[] } {
  const notes: string[] = [];
  const src = stripDocTypes(String(input ?? ''));
  const out: string[] = [];
  const tagRe = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^>])*)>/g;
  let skipTag: string | null = null;
  let skipDepth = 0;
  let cursor = 0;
  let m: RegExpExecArray | null;

  while ((m = tagRe.exec(src)) !== null) {
    const text = src.slice(cursor, m.index);
    if (skipTag === null) out.push(text);
    cursor = m.index + m[0].length;

    const closing = m[1] === '/';
    const tag = m[2].toLowerCase();
    const attrsRaw = m[3] ?? '';

    if (skipTag !== null) {
      if (tag === skipTag) skipDepth += closing ? -1 : 1;
      if (skipDepth <= 0) {
        skipTag = null;
        skipDepth = 0;
      }
      continue;
    }
    if (DROP_WITH_CONTENT.has(tag)) {
      notes.push(`dropped <${tag}> element`);
      // VOID elements (meta, link, …) are never closed, so entering skip mode
      // for one would swallow the rest of the document: the closing tag that
      // would end the skip never arrives.
      if (!closing && !VOID_TAGS.has(tag)) {
        skipTag = tag;
        skipDepth = 1;
      }
      continue;
    }
    if (closing) {
      // A closing tag is only emitted for an allowed element: otherwise the
      // opener was dropped above and emitting this would leave a stray
      // `</tag>` with no opener (malformed output, e.g. `Go</button>`).
      if (ALLOWED_TAGS.has(tag)) out.push(`</${tag}>`);
      else notes.push(`dropped </${tag}> tag`);
      continue;
    }
    if (!ALLOWED_TAGS.has(tag)) {
      notes.push(`dropped <${tag}> tag`);
      continue;
    }
    const attrs = sanitizeAttributes(attrsRaw, notes);
    const selfClose = VOID_TAGS.has(tag) || /\/\s*$/.test(attrsRaw) ? ' /' : '';
    out.push(`<${tag}${attrs ? ` ${attrs}` : ''}${selfClose}>`);
  }
  const tail = src.slice(cursor);
  if (skipTag === null) out.push(tail);
  // Trim only the fragment's insignificant edges: interior inter-tag
  // whitespace is authored formatting and stays byte-exact.
  return { html: out.join('').trim(), notes };
}

// ─── Stylesheet scoping ──────────────────────────────────────────────────────

const NESTED_AT_RULES = new Set(['media', 'supports', 'container', 'layer', 'scope']);
const KEYFRAME_AT_RULES = new Set(['keyframes', '-webkit-keyframes', '-moz-keyframes']);

/** Remove declarations that fetch or execute. Returns '' when nothing is safe. */
export function filterDeclarations(body: string, notes: string[]): string {
  const kept: string[] = [];
  for (const part of body.split(';')) {
    const decl = part.trim();
    if (!decl) continue;
    if (/expression\s*\(|behaviou?r\s*:|-moz-binding|javascript\s*:|@import/i.test(decl)) {
      notes.push('dropped executable css declaration');
      continue;
    }
    kept.push(decl);
  }
  return kept.join('; ');
}

/**
 * An animation declaration whose iteration count is unbounded: `infinite` as a
 * value of the `animation` shorthand or of `animation-iteration-count`, in CSS
 * or in an inline `style`. The design inspector rejects it and
 * {@link boundAnimationLoops} rewrites it — one rule, so the two can never
 * disagree.
 */
export const UNBOUNDED_ANIMATION_RE = /\banimation(?:-iteration-count)?\s*:\s*[^;{}"']*\binfinite\b/i;

/**
 * Hold the end state. Only the shorthand carries the fill mode with it, and a
 * single iteration without one snaps the element back to its pre-animation
 * state the moment it ends — the reveal would vanish. Which is what the prompt
 * asks the model to write anyway.
 */
function withHeldEndState(value: string): string {
  if (/\b(forwards|backwards|both)\b/i.test(value)) return value;
  const bang = value.match(/\s*!important\s*$/i);
  if (bang?.index === undefined) return `${value} forwards`;
  return `${value.slice(0, bang.index).replace(/\s+$/, '')} forwards ${bang[0].trim()}`;
}

/**
 * Bound an unbounded animation loop: `animation: … infinite` (or
 * `animation-iteration-count: infinite`) replays its keyframes for as long as
 * the element is on screen. In Present mode that is the "the animations never
 * stop restarting" defect — a reveal reaches its final state and starts again,
 * with nobody asking it to.
 *
 * Only the agent's own authored code is bounded (one iteration, deterministic,
 * on every path that emits code), so a generated deck always settles. A person
 * writing their own scene in Coding Mode is deliberately left alone: typing
 * `infinite` there is an explicit authoring choice, not a model's accident.
 *
 * `infinite` is only ever a value of the iteration-count property, so replacing
 * the token with `1` keeps every shorthand valid.
 */
export function boundAnimationLoops(css: string): { css: string; bounded: number } {
  if (!/\banimation/i.test(css)) return { css, bounded: 0 };
  let bounded = 0;
  const out = css.replace(
    /(\banimation(?:-iteration-count)?\s*:\s*)([^;{}]+)/gi,
    (match, prefix: string, value: string) => {
      if (!/\binfinite\b/i.test(value)) return match;
      bounded += (value.match(/\binfinite\b/gi) ?? []).length;
      const next = value.replace(/\binfinite\b/gi, '1');
      // The shorthand is the declaration that also owns the fill mode.
      return prefix + (/^animation\s*:/i.test(prefix) ? withHeldEndState(next) : next);
    },
  );
  return { css: out, bounded };
}

/** A rule whose own declarations hide its element from the first paint. */
const HIDDEN_BASE_RE =
  /(?:^|;)\s*(?:opacity\s*:\s*0(?:\.0+)?|visibility\s*:\s*hidden)\s*(?:!important)?\s*(?:;|$)/i;

/** Hold one comma-separated animation shorthand item's end state. */
function holdShorthandPart(part: string): string {
  const p = part.trim();
  if (!p) return p;
  if (/\b(?:forwards|both)\b/i.test(p)) return p;
  if (/\bbackwards\b/i.test(p)) return p.replace(/\bbackwards\b/i, 'both');
  return withHeldEndState(p);
}

/**
 * A reveal that starts from a rule that is itself hidden must hold its end
 * state. `animation-fill-mode` defaults to `none`, so
 *
 *   .hero { opacity: 0; animation: rise .8s ease-out }
 *
 * is visible while the animation plays and then snaps back to `opacity: 0` the
 * moment it settles: the slide paints, then EMPTIES. That is the "blank slide"
 * a person sees after the reveal finishes — while every static check and the
 * first rendered measurement (taken mid-animation) still see content.
 *
 * Generated code therefore gets a fill mode wherever its own rule starts
 * hidden. Hand-written Coding Mode CSS is left exactly as written, the same
 * rule {@link boundAnimationLoops} follows: only model output is repaired.
 */
export function holdRevealEndState(css: string): { css: string; repaired: number } {
  if (!/\banimation/i.test(css) || !/(?:opacity\s*:\s*0|visibility\s*:\s*hidden)/i.test(css)) {
    return { css, repaired: 0 };
  }
  let repaired = 0;
  const out = css.replace(/([^{}]*)\{([^{}]*)\}/g, (whole: string, prelude: string, body: string) => {
    // A keyframe step (`from { opacity: 0 }`) is the animation, not an element
    // that ends hidden; never rewrite it.
    if (prelude.trim().startsWith('@')) return whole;
    if (!HIDDEN_BASE_RE.test(body)) return whole;
    let changed = false;
    let next = body.replace(
      /(\banimation(?:-fill-mode)?\s*:\s*)([^;{}]+)/gi,
      (match: string, prefix: string, value: string) => {
        if (/^animation-fill-mode\s*:/i.test(prefix)) {
          if (/\b(?:forwards|both)\b/i.test(value)) return match;
          changed = true;
          const held = /\bbackwards\b/i.test(value)
            ? value.replace(/\bbackwards\b/i, 'both')
            : /\bnone\b/i.test(value) ? value.replace(/\bnone\b/i, 'forwards') : `${value.trim()} forwards`;
          return prefix + held;
        }
        const parts = value.split(',');
        if (parts.every((p) => /\b(?:forwards|both)\b/i.test(p))) return match;
        changed = true;
        return prefix + parts.map(holdShorthandPart).join(', ');
      },
    );
    // Longhand animation with no fill mode: add the one longhand that holds it.
    const name = body.match(/\banimation-name\s*:\s*([^;{}]+)/i)?.[1]?.trim() ?? '';
    if (
      !changed &&
      name.length > 0 &&
      !/^none\b/i.test(name) &&
      !/\banimation\s*:/i.test(body) &&
      !/\banimation-fill-mode\s*:/i.test(body)
    ) {
      next = `${next.replace(/[;\s]+$/, '')}; animation-fill-mode: forwards`;
      changed = true;
    }
    if (!changed) return whole;
    repaired += 1;
    return `${prelude}{${next}}`;
  });
  return { css: out, repaired };
}

/** A selector that names the slide's own root region, not a child of it. */
function isRootishSelector(selector: string): boolean {
  const last = selector.trim().split(/[\s>+~]+/).pop() ?? '';
  if (/^:root$/i.test(last)) return true;
  const bare = last.replace(/::?[a-z-]+(?:\([^)]*\))?$/i, '').trim();
  if (bare.length === 0) return false;
  if (/^(?:html|body|\*)$/i.test(bare)) return true;
  const cls = bare.match(/^\.([A-Za-z0-9_-]+)$/);
  if (!cls) return false;
  if (/^r1s-[A-Za-z0-9_-]+$/.test(cls[1])) return true; // stored, scoped slide root
  return /^(?:[A-Za-z0-9]+-)*(?:slide|scene|canvas|root|stage|deck|frame)$/i.test(cls[1]);
}

/** The compound tokens (`tag`, `.class`, `#id`) a selector's last part names. */
function lastCompoundTokens(selector: string): string[] {
  const last = selector.trim().split(/[\s>+~]+/).pop() ?? '';
  const bare = last.replace(/::?[a-z-]+(?:\([^)]*\))?$/i, '').trim();
  const tokens: string[] = [];
  for (const m of bare.matchAll(/([#.])([A-Za-z0-9_-]+)|^([A-Za-z][A-Za-z0-9-]*)/g)) {
    if (m[2]) tokens.push(`${m[1]}${m[2]}`);
    else if (m[3]) tokens.push(m[3].toLowerCase());
  }
  return tokens;
}

/**
 * The declaration that hides a slide's own root permanently, if any. A root
 * that starts hidden is only legitimate when an animation reveals it (and
 * {@link holdRevealEndState} then makes it stay revealed). A root that is
 * hidden with no animation at all — including a class toggled only by script,
 * which never runs in the editor — is a blank slide by construction.
 *
 * "Reveals it" is checked structurally: an animation rule whose last compound
 * carries every token of the hidden root selector (`&.scene`'s `.scene.reveal`
 * reveals `.scene`; an unrelated `.hero` animation does not).
 */
export function hiddenRootDeclaration(css: string): string | null {
  const rules = [...String(css ?? '').matchAll(/([^{}]*)\{([^{}]*)\}/g)]
    .map((m) => ({ prelude: (m[1] ?? '').trim(), body: m[2] ?? '' }))
    .filter((r) => r.prelude.length > 0 && !r.prelude.startsWith('@'));

  const revealSets = rules
    .filter((r) => /\banimation\b/i.test(r.body))
    .flatMap((r) => r.prelude.split(',').map(lastCompoundTokens))
    .filter((tokens) => tokens.length > 0);

  for (const rule of rules) {
    const rootSelectors = rule.prelude.split(',').filter(isRootishSelector);
    if (rootSelectors.length === 0) continue;
    if (/\banimation\b/i.test(rule.body)) continue;
    const hit = rule.body.match(/\b(display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?:\.0+)?)\b/i);
    if (!hit) continue;
    const hiddenTokens = rootSelectors.flatMap(lastCompoundTokens);
    const revealed =
      hiddenTokens.length > 0 &&
      revealSets.some((set) => hiddenTokens.every((token) => set.includes(token)));
    if (revealed) continue;
    return hit[1].replace(/\s+/g, ' ').replace(/\s*:\s*/, ': ');
  }
  return null;
}

function readBlock(src: string, start: number): { body: string; end: number } {
  let depth = 1;
  let i = start;
  let quote = '';
  while (i < src.length) {
    const ch = src[i];
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return { body: src.slice(start, i), end: i + 1 };
    }
    i += 1;
  }
  return { body: src.slice(start), end: src.length };
}

/**
 * Rewrite one selector so it only ever matches inside the block.
 *
 * The scope is applied as a CLASS selector (`.r1cc-<id>`), which is what the
 * renderers put on the host element. Emitting a bare type selector
 * (`r1cc-<id> h1`) matches nothing, so authored CSS would silently do nothing
 * — a bug found in live browser QA.
 */
export function scopeSelector(selector: string, scope: string): string {
  const trimmed = selector.trim();
  if (trimmed.length === 0) return '';
  // Root-ish selectors have no meaning inside a block: retarget them.
  const rewritten = trimmed
    .replace(/^:root\b/i, '')
    .replace(/^html\b/i, '')
    .replace(/^body\b/i, '')
    .trim();
  const bare = rewritten.length === 0 ? '*' : rewritten;
  const cls = `.${scope}`;
  // Idempotent: a selector that already carries the scope (a stored, previously
  // scoped stylesheet) is left alone, so re-saving a block can never stack
  // prefixes. Legacy documents scoped without the dot are upgraded in place.
  const legacy = scope;
  if (
    bare === cls || bare === legacy ||
    bare.startsWith(`${cls} `) || bare.startsWith(`${cls}>`) || bare.startsWith(`${cls}.`) || bare.startsWith(`${cls}[`) || bare.startsWith(`${cls}:`) ||
    bare.startsWith(`${legacy} `) || bare.startsWith(`${legacy}>`) || bare.startsWith(`${legacy}.`) || bare.startsWith(`${legacy}[`) || bare.startsWith(`${legacy}:`)
  ) {
    return bare
      .replace(new RegExp(`^${escapeRegExp(legacy)}`), cls)
      .replace(/\s+/g, ' ')
      .trim();
  }
  const scoped = bare.startsWith('&') ? `${cls} ${bare.slice(1)}`.trim() : `${cls} ${bare}`;
  return scoped.replace(/\s+/g, ' ').trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Rewrite a stylesheet so every selector is scoped to the block, preserving
 * the author's line structure.
 *
 * The previous implementation re-serialized every rule as `selectors{decls}`
 * with the prelude trimmed and the declaration body rebuilt — all authored
 * indentation, rule separation and declaration line-breaks were discarded, so
 * an entire generated stylesheet collapsed onto one line. This version emits,
 * for every block:
 *
 *   [whitespace before the rule][scoped selectors][whitespace before '{']'{'
 *   [declaration body verbatim]'}'
 *
 * The body is rebuilt only when a declaration had to be dropped (the same
 * `'; '`-joined repair as before); otherwise it is copied byte-exact, so the
 * author's formatting survives storage, re-editing and export.
 *
 * Byte-compatibility: a stylesheet stored by the older flattening sanitizer
 * contains none of that whitespace, so scoping it again reproduces its stored
 * bytes exactly — legacy documents stay canonical under `isCanonicalCustomCode`
 * instead of being invalidated (or silently reformatted) on the next write.
 */
function scopeStylesheet(src: string, scope: string, notes: string[], inKeyframes: boolean): string {
  let out = '';
  let prelude = '';
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '{') {
      const block = readBlock(src, i + 1);
      // prelude = [leading whitespace][selector text][whitespace before '{']
      // — the leading run separates this block from the previous one, and the
      // trailing run is the author's chosen spacing before the brace.
      const leading = prelude.slice(0, prelude.length - prelude.trimStart().length);
      const head = prelude.trim();
      const trailing = prelude.slice(prelude.trimEnd().length);
      prelude = '';
      i = block.end;
      if (head.startsWith('@')) {
        const name = (head.match(/^@([a-z-]+)/i)?.[1] ?? '').toLowerCase();
        if (KEYFRAME_AT_RULES.has(name)) {
          out += `${leading}${head}${trailing}{${block.body}}`;
        } else if (NESTED_AT_RULES.has(name)) {
          out += `${leading}${head}${trailing}{${scopeStylesheet(block.body, scope, notes, inKeyframes)}}`;
        } else {
          notes.push(`dropped @${name}`);
        }
        continue;
      }
      const selectors = head
        .split(',')
        .map((s) => (inKeyframes ? s.trim() : scopeSelector(s, scope)))
        .filter((s) => s.length > 0);
      if (selectors.length === 0) continue;
      const before = notes.length;
      const filtered = filterDeclarations(block.body, notes);
      // Keep the authored body verbatim unless sanitization removed something;
      // the filtered repair preserves the previous normalization for that case.
      const body = notes.length > before ? filtered : block.body;
      out += `${leading}${selectors.join(',')}${trailing}{${body}}`;
      continue;
    }
    if (ch === ';' && prelude.trim().startsWith('@')) {
      notes.push(`dropped @${prelude.trim().slice(1).split(/\s/)[0] ?? ''}`);
      // A dropped statement takes this line with it (interior whitespace after
      // the ';' belongs to the next segment and is kept there).
      prelude = '';
      i += 1;
      continue;
    }
    prelude += ch;
    i += 1;
  }
  return out;
}

/**
 * Scope authored CSS to one block and strip remote/executable rules.
 *
 * One more repair happens here: every container stores/renders this stylesheet
 * inside a `<style>` element (Studio views, present mode, the sandbox
 * document, the exported deck), and a literal `</style` sequence in authored
 * CSS would close that element early and inject the remainder as markup. The
 * sequence is rewritten with a CSS hex escape that parses back to the same
 * characters, so the intended rendering is unchanged but the terminator can
 * never survive storage. Rewriting `.replace` twice must be a no-op — this is
 * part of the canonical form `isCanonicalCustomCode` checks.
 */
export function sanitizeCustomCss(input: string, scope: string): { css: string; notes: string[] } {
  const notes: string[] = [];
  const css = scopeStylesheet(String(input ?? ''), scope, notes, false)
    .replace(/url\(\s*['"]?(?!data:image\/)[^)]*\)/gi, (m) => {
      notes.push('dropped remote url()');
      return 'none';
    })
    // `\3c` is `<`; the space after a CSS hex escape is a terminator that is
    // consumed on parse, so `"\3c /style>"` parses as `"</style>"`.
    .replace(/<\s*\/\s*style/gi, '\\3c /style')
    .trim();
  return { css, notes };
}

// ─── Behaviour policy ────────────────────────────────────────────────────────

/** Globals a stored block may not reach. Scripts only ever run in a sandboxed
 *  runtime, so these bans are about keeping a block portable and inert rather
 *  than about defending the host page: a block that behaves differently in the
 *  editor than in the exported file is a bug, not a feature. */
const BANNED_CALLS = [
  'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'sendBeacon',
  'importScripts', 'eval', 'Function', 'Worker', 'SharedWorker',
  'BroadcastChannel', 'import',
];

/** Storage and host-frame escape hatches, matched as property accesses so
 *  ordinary prose ("the parent slide") is not a false positive. */
const BANNED_PROPS_RE = /\.\s*(top|parent|opener|frames)\b|\b(?:local|session)Storage\b|\bindexedDB\b|\bserviceWorker\b|\bdocument\s*\.\s*cookie\b/g;

const BANNED_CALL_RE = new RegExp(
  `(?<![.\\w$])(${BANNED_CALLS.join('|')})\\s*\\(`,
  'g',
);

export interface JsCheck {
  ok: boolean;
  errors: string[];
}

/** One located occurrence of a banned global or property. */
export interface JsPolicyHit {
  /** The banned token, as the author wrote it (e.g. `fetch`, `.parent`). */
  token: string;
  /** Character offset into the source. */
  index: number;
}

/**
 * The same policy `checkCustomJs` enforces, but with the position of every hit.
 * Diagnostics need to point a caret at the offending call, which the flat
 * `errors: string[]` contract cannot express — so the two share these regexes
 * rather than restating the ban list in a second place.
 */
export function locateJsPolicyHits(input: string): JsPolicyHit[] {
  const src = String(input ?? '');
  const hits: JsPolicyHit[] = [];
  let m: RegExpExecArray | null;
  BANNED_CALL_RE.lastIndex = 0;
  while ((m = BANNED_CALL_RE.exec(src)) !== null) hits.push({ token: m[1], index: m.index });
  BANNED_PROPS_RE.lastIndex = 0;
  while ((m = BANNED_PROPS_RE.exec(src)) !== null) hits.push({ token: m[0].trim(), index: m.index });
  return hits;
}

/** Character offset of the first `</script` (case-insensitive), or -1. */
export function locateClosingScriptTag(input: string): number {
  const m = /<\/script/i.exec(String(input ?? ''));
  return m ? m.index : -1;
}

function isCspEvalBlockedError(e: unknown): boolean {
  return (
    e instanceof EvalError ||
    (e instanceof Error && /Content Security Policy|unsafe-eval/i.test(e.message))
  );
}

/**
 * Compile-only syntax check that reports the message. V8 does not put a line or
 * column on a `new Function` SyntaxError, so callers get no position and must
 * not pretend otherwise. Never executes the body.
 */
export function jsSyntaxErrorMessage(input: string): string | null {
  const src = String(input ?? '');
  if (src.trim().length === 0) return null;
  try {
    // Compiling never runs the body; a SyntaxError here is a real defect the
    // agent can fix, so it is worth surfacing.
    // eslint-disable-next-line no-new-func
    new Function(src);
    return null;
  } catch (e) {
    if (isCspEvalBlockedError(e)) return null;
    return e instanceof Error ? e.message.slice(0, 160) : 'invalid';
  }
}

/**
 * Storage policy + syntax check for authored behaviour. Compilation only —
 * the body is never executed here.
 */
export function checkCustomJs(input: string): JsCheck {
  const src = String(input ?? '');
  const errors: string[] = [];
  if (src.length > CUSTOM_CODE_LIMITS.js) {
    errors.push(`js exceeds ${CUSTOM_CODE_LIMITS.js} characters`);
  }
  const hits = new Set<string>();
  let m: RegExpExecArray | null;
  BANNED_CALL_RE.lastIndex = 0;
  while ((m = BANNED_CALL_RE.exec(src)) !== null) hits.add(m[1]);
  BANNED_PROPS_RE.lastIndex = 0;
  while ((m = BANNED_PROPS_RE.exec(src)) !== null) hits.add(m[0].trim());
  if (hits.size > 0) {
    errors.push(
      `js may not use: ${[...hits].sort().join(', ')} — a block stays offline and inert (drop the call, or express the data inline)`,
    );
  }
  if (/<\/script/i.test(src)) errors.push('js may not contain a closing script tag');
  if (src.trim().length > 0) {
    try {
      // Compiling never runs the body; a SyntaxError here is a real defect the
      // agent can fix, so it is worth failing the write. Under strict-CSP
      // production runtimes without `'unsafe-eval'`, browsers throw EvalError
      // on `new Function` — skip the dynamic compile check without skipping
      // static allowlist/banned-API checks above.
      // eslint-disable-next-line no-new-func
      new Function(src);
    } catch (e) {
      if (!isCspEvalBlockedError(e)) {
        errors.push(`js syntax error: ${e instanceof Error ? e.message.slice(0, 160) : 'invalid'}`);
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

// ─── Entry point ─────────────────────────────────────────────────────────────

function readField(value: unknown, key: keyof CustomCode, max: number): string {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('code must be an object with html/css/js string fields');
  }
  // Closed shape: an unknown key is a mistake worth reporting, never a silent
  // pass-through.
  for (const k of Object.keys(value as Record<string, unknown>)) {
    if (!['html', 'css', 'js'].includes(k)) throw new Error(`code.${k} is not an authored-code field`);
  }
  const raw = (value as Record<string, unknown>)[key];
  if (raw === undefined || raw === null) return '';
  if (typeof raw !== 'string') throw new Error(`code.${key} must be a string`);
  if (raw.length > max) throw new Error(`code.${key} exceeds ${max} characters`);
  return raw;
}

/**
 * Sanitize an authored block. Markup is rebuilt from the allowlist and styles
 * are rewritten into block scope; behaviour passes the policy check. The
 * returned value is what gets stored, so a stored document never contains
 * unsanitized authored code.
 */
export function sanitizeCustomCode(raw: unknown, scope: string): CustomCodeResult {
  let html = '';
  let css = '';
  let js = '';
  try {
    html = readField(raw, 'html', CUSTOM_CODE_LIMITS.html);
    css = readField(raw, 'css', CUSTOM_CODE_LIMITS.css);
    js = readField(raw, 'js', CUSTOM_CODE_LIMITS.js);
  } catch (e) {
    return { ok: false, errors: [e instanceof Error ? e.message : 'invalid code payload'] };
  }

  const notes: string[] = [];
  const safeHtml = sanitizeCustomHtml(html);
  notes.push(...safeHtml.notes);
  const safeCss = sanitizeCustomCss(css, scope);
  notes.push(...safeCss.notes);
  const jsCheck = checkCustomJs(js);
  if (!jsCheck.ok) return { ok: false, errors: jsCheck.errors };

  return {
    ok: true,
    value: { html: safeHtml.html, css: safeCss.css, js },
    notes,
  };
}

/** True when stored code is already canonical (sanitizing changes nothing). */
export function isCanonicalCustomCode(code: CustomCode, scope: string): boolean {
  const result = sanitizeCustomCode(code, scope);
  if (!result.ok) return false;
  return (
    result.value.html === code.html &&
    result.value.css === code.css &&
    result.value.js === code.js
  );
}

/**
 * Canonicalize every custom block in a document, in place.
 *
 * The command layer already sanitizes authored code on the way in, but a
 * document can also arrive from outside that layer — an API PATCH, a `.r1p`
 * import, a restored version. Those payloads are untrusted too, so the same
 * sanitizing step is applied here rather than leaving the validator to reject
 * the whole write with "not in sanitized form". Unscoped CSS and unsanitized
 * markup are repaired, not refused: the author's content is preserved, only the
 * unsafe parts are removed.
 *
 * Returns the number of blocks that were changed, and throws if a block's
 * script violates the behaviour policy (that is a hard error, not a fixable
 * formatting difference).
 */
export function canonicalizeDocumentCode<T extends { slides: Array<{ id: string; elements: Array<{ id: string; kind: string; code?: unknown }>; source?: unknown }> }>(
  doc: T,
): number {
  let changed = 0;
  for (const slide of doc.slides) {
    for (const el of slide.elements) {
      if (el.code === undefined) continue;
      const scope = customCodeScope(el.id);
      const result = sanitizeCustomCode(el.code, scope);
      if (!result.ok) {
        throw new Error(`Custom block ${el.id}: ${result.errors[0] ?? 'invalid custom code'}`);
      }
      if (result.value.html.trim().length === 0 && result.value.js.trim().length === 0) {
        // An empty block would fail validation anyway; drop the content.
        delete el.code;
        changed += 1;
        continue;
      }
      if (!isCanonicalCustomCode(el.code as CustomCode, scope)) changed += 1;
      el.code = result.value;
    }
    // Phase 2: slide-level source arriving outside the command layer (API
    // PATCH, import, restore) gets the same repair-not-refuse treatment.
    // Blank scenes are dropped so the slide renders native-only, exactly as
    // the command layer normalizes them.
    if ((slide as { source?: unknown }).source !== undefined) {
      const scope = slideSourceScope(slide.id);
      const result = sanitizeSlideSource((slide as { source?: unknown }).source, scope);
      if (!result.ok) {
        throw new Error(`Slide ${slide.id} source: ${result.errors[0] ?? 'invalid slide source'}`);
      }
      const prev = (slide as { source?: { html: string; css: string; js: string; sourceVersion?: number } }).source;
      if (result.value.html.trim().length === 0 && result.value.js.trim().length === 0) {
        delete (slide as { source?: unknown }).source;
        changed += 1;
        continue;
      }
      if (
        !prev || prev.html !== result.value.html || prev.css !== result.value.css ||
        prev.js !== result.value.js
      ) changed += 1;
      (slide as { source?: unknown }).source = {
        ...result.value,
        sourceVersion: prev?.sourceVersion ?? 1,
      };
    }
  }
  return changed;
}

const RUNTIME_API = `window.r1cc = {
  slideIndex: 0,
  total: 0,
  ready: function (fn) { if (document.readyState !== 'loading') fn(); else document.addEventListener('DOMContentLoaded', fn); },
  goTo: function (i) { send({ type: 'r1cc:goto', index: i }); },
  next: function () { this.goTo(window.r1cc.slideIndex + 1); },
  prev: function () { this.goTo(window.r1cc.slideIndex - 1); }
};
// Navigation is a message, never a direct frame reference: a sandboxed runtime
// has no same-origin access, so the host (or the exported deck's own script)
// performs the jump when it receives it.
function send(msg) { try { window.parent.postMessage(msg, '*'); } catch (e) { /* standalone export handles it locally */ } }`;

/**
 * The document a block's script runs inside: a sandboxed, offline,
 * same-origin-free runtime. Used for the editor's "Run interactions" preview and
 * for present mode, so authored behaviour is never executed in the app origin.
 */
export function buildCustomCodeSandbox(options: {
  code: CustomCode;
  scope: string;
  slideIndex: number;
  total: number;
  title: string;
}): string {
  const { code, scope, slideIndex, total, title } = options;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeAttr(title)}</title>
<style>
html, body { margin: 0; padding: 0; height: 100%; background: transparent; }
body { font-family: Inter, system-ui, sans-serif; overflow: hidden; }
#r1cc-root { width: 100%; height: 100%; }
${code.css}
</style>
</head>
<body>
<div id="r1cc-root" class="${scope}">${code.html}</div>
<script>
${RUNTIME_API}
window.r1cc.slideIndex = ${slideIndex};
window.r1cc.total = ${total};
try {
${code.js}
} catch (err) {
  document.getElementById('r1cc-root').setAttribute('data-r1cc-error', String(err && err.message || err));
}
</script>
</body>
</html>`;
}
