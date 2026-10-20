// ─── R1 Presentation Studio: readable code formatting for authored scenes ───
// Agent-authored HTML/CSS/JS must arrive readable: one element per line with
// indentation, one rule and one declaration per line, statements separated.
// The sanitizer PRESERVES whatever the author wrote (storage is byte-
// canonical), so consistent formatting on the agent path comes from re-printing
// the payload through this module BEFORE it is sanitized and stored. It runs
// only where agent operations build a code payload (op translation + design
// mode); a human's own Coding-Mode edits are stored exactly as written.
//
// Every printer is deterministic and idempotent (printing its own output is a
// no-op, so replayed agent batches and re-applied previews are byte-stable),
// and fault-tolerant: input whose structure cannot be scanned cleanly is
// returned unchanged rather than destroyed. None of this minifies — no code
// path collapses a document, stylesheet or script onto one line, and no
// operation rewrites the content of text, strings or URLs.

export interface AuthoredCode {
  html: string;
  css: string;
  js: string;
}

const INDENT = '  ';

/** Structural block tags: a break between two of them can never render. */
const BLOCK_TAGS = new Set([
  'div', 'section', 'article', 'header', 'footer', 'main', 'aside', 'nav',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup',
  'col', 'figure', 'figcaption', 'blockquote', 'hr',
]);

/** Opaque regions: their whitespace IS content and is never rewritten. */
const OPAQUE_TAGS = new Set(['pre', 'textarea']);

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta',
  'param', 'source', 'track', 'wbr', 'use', 'path', 'rect', 'circle', 'ellipse',
  'line', 'polyline', 'polygon', 'stop', 'image',
]);

// ─── HTML ────────────────────────────────────────────────────────────────────

interface HtmlToken {
  raw: string;
  kind: 'tag' | 'text';
  tag: string | null;
  /** Start tag that opens a box (not a void element). */
  opens: boolean;
  /** End tag closing a box. */
  closes: boolean;
  block: boolean;
  opaqueEntry: boolean;
  opaqueExit: boolean;
}

interface HtmlScan {
  tokens: HtmlToken[];
  /** Start offset of every token (parallel array). */
  starts: number[];
  /** End offset of every token (parallel array). */
  ends: number[];
}

const TAG_TOKEN_RE = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^>])*)>/g;

function scanHtml(src: string): HtmlScan {
  const tokens: HtmlToken[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  let cursor = 0;
  let m: RegExpExecArray | null;
  TAG_TOKEN_RE.lastIndex = 0;
  while ((m = TAG_TOKEN_RE.exec(src)) !== null) {
    if (m.index > cursor) {
      tokens.push({ raw: src.slice(cursor, m.index), kind: 'text', tag: null, opens: false, closes: false, block: false, opaqueEntry: false, opaqueExit: false });
      starts.push(cursor);
      ends.push(m.index);
    }
    cursor = m.index + m[0].length;
    const closing = m[1] === '/';
    const tag = m[2].toLowerCase();
    tokens.push({
      raw: m[0],
      kind: 'tag',
      tag,
      opens: !closing && !VOID_TAGS.has(tag),
      closes: closing && !VOID_TAGS.has(tag),
      block: BLOCK_TAGS.has(tag),
      opaqueEntry: !closing && OPAQUE_TAGS.has(tag),
      opaqueExit: closing && OPAQUE_TAGS.has(tag),
    });
    starts.push(m.index);
    ends.push(cursor);
    TAG_TOKEN_RE.lastIndex = cursor;
  }
  if (cursor < src.length) {
    tokens.push({ raw: src.slice(cursor), kind: 'text', tag: null, opens: false, closes: false, block: false, opaqueEntry: false, opaqueExit: false });
    starts.push(cursor);
    ends.push(src.length);
  }
  return { tokens, starts, ends };
}

/**
 * Re-print authored HTML with canonical inter-tag whitespace.
 *
 * - Text content, attribute order and tag spelling are copied byte-exact.
 * - Inside <pre>/<textarea> tokens are verbatim: that whitespace is content.
 * - A gap that already contains a line break stays a line break plus canonical
 *   indent (paragraph whitespace collapses, so the rendering is identical).
 * - Between two structural block tags a break is emitted even when the source
 *   had none: that is what lifts a compact document into readable form, and it
 *   cannot change rendering because whitespace-only text between block boxes
 *   never renders.
 * - Every other gap keeps its authored presence as exactly one inline space, so
 *   inline runs and inline SVG are untouched.
 *
 * Unbalanced markup is returned unchanged rather than reflowed blind.
 */
export function formatHtmlBlock(input: string): string {
  const src = String(input ?? '');
  if (src.trim().length === 0) return src;
  const { tokens, starts, ends } = scanHtml(src);

  // Real tokens are tags and non-whitespace text. Whitespace-only text tokens
  // are folded into the gap of the following real token: their bytes span the
  // region between the two real tokens, so the gap policy below re-decides
  // them instead of letting authored whitespace veto canonical formatting.
  const real: number[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (t.kind === 'text' && /^\s*$/.test(t.raw)) continue;
    real.push(i);
  }
  if (real.length === 0) return src;

  // Structural sanity: block open/close tags must nest within the fragment.
  let balance = 0;
  for (const index of real) {
    const t = tokens[index];
    if (t.kind !== 'tag' || !t.block) continue;
    if (t.opens) balance += 1;
    if (t.closes) balance -= 1;
    if (balance < 0) return src;
  }
  if (balance !== 0) return src;

  let out = '';
  let depth = 0; // block depth the NEXT printed token sits at
  let opaque = 0; // >0 while inside a <pre>/<textarea>
  const advance = (t: HtmlToken): void => {
    if (opaque > 0) {
      if (t.opaqueEntry) opaque += 1;
      if (t.opaqueExit) opaque -= 1;
    } else if (t.opaqueEntry) {
      opaque += 1;
    } else if (t.block) {
      if (t.opens) depth += 1;
      if (t.closes) depth = Math.max(0, depth - 1);
    }
  };
  for (let k = 0; k < real.length; k += 1) {
    const index = real[k];
    const t = tokens[index];
    const closesBlock = t.kind === 'tag' && t.block && t.closes;
    // A closing tag prints at the depth of the box it closes, one level
    // shallower than the gap indent of an opening sibling.
    const gapDepth = closesBlock ? Math.max(0, depth - 1) : depth;
    if (k > 0) {
      // The gap spans everything between the two real tokens, including any
      // folded whitespace-only text tokens.
      const gap = src.slice(ends[real[k - 1]], starts[index]);
      if (opaque > 0) {
        out += gap; // inside an opaque region whitespace is content
      } else {
        const breakish = /[\r\n]/.test(gap);
        const prev = tokens[real[k - 1]];
        const prevStructural = prev.kind === 'tag' && prev.block && !prev.opaqueEntry;
        const curStructural = t.kind === 'tag' && t.block && !t.opaqueExit;
        const openBlockAfterTag = curStructural && t.kind === 'tag' && t.opens && prev.kind === 'tag' && !prev.opaqueEntry;
        if (breakish || (prevStructural && curStructural) || openBlockAfterTag) out += `\n${INDENT.repeat(gapDepth)}`;
        else if (gap.length > 0) out += ' ';
      }
    }
    out += t.raw;
    advance(t);
  }
  return out.trimEnd();
}

// ─── CSS ─────────────────────────────────────────────────────────────────────

type CssSegment =
  | { kind: 'selector'; text: string }
  | { kind: 'decl'; text: string }
  | { kind: 'comment'; text: string }
  | { kind: 'close' };

/**
 * Scan a stylesheet into segments. Strings, comments and url(...) are opaque,
 * so braces inside them never decide structure and a `url(data:…;base64,…)`
 * stays one declaration.
 */
function scanCss(src: string): CssSegment[] | null {
  const segments: CssSegment[] = [];
  let current = '';
  let depth = 0;
  let i = 0;
  const pushCurrent = (): void => {
    const text = current.trim();
    if (text.length > 0) segments.push({ kind: 'decl', text });
    current = '';
  };
  while (i < src.length) {
    const rest = src.slice(i);
    if (rest.startsWith('/*')) {
      const end = src.indexOf('*/', i + 2);
      if (end === -1) return null; // unterminated comment: leave the sheet alone
      const raw = src.slice(i, end + 2);
      // A comment with content in progress stays attached to it (inline in a
      // selector or value); otherwise it becomes its own segment.
      if (current.trim().length === 0) {
        segments.push({ kind: 'comment', text: raw });
      } else {
        current += ` ${raw}`;
      }
      i = end + 2;
      continue;
    }
    if (rest.startsWith('"') || rest.startsWith("'")) {
      const end = skipCssString(src, i);
      if (end === -1) return null;
      current += src.slice(i, end + 1);
      i = end + 1;
      continue;
    }
    if (
      (rest[0] === 'u' || rest[0] === 'U') &&
      /^url\(/i.test(rest) &&
      depth > 0
    ) {
      const end = skipToCloseParen(src, i + 4);
      if (end === -1) return null;
      current += src.slice(i, end + 1);
      i = end + 1;
      continue;
    }
    if (rest.startsWith('{')) {
      const head = current.trim();
      current = '';
      if (head.length === 0) return null; // stray brace: don't reformat
      segments.push({ kind: 'selector', text: head });
      depth += 1;
      i += 1;
      continue;
    }
    if (rest.startsWith('}')) {
      pushCurrent();
      if (depth <= 0) return null;
      depth -= 1;
      segments.push({ kind: 'close' });
      i += 1;
      continue;
    }
    if (rest.startsWith(';')) {
      pushCurrent();
      i += 1;
      continue;
    }
    current += src[i];
    i += 1;
  }
  if (depth !== 0) return null; // unclosed block: leave the sheet alone
  pushCurrent();
  return segments;
}

function skipCssString(src: string, start: number): number {
  const quote = src[start];
  for (let i = start + 1; i < src.length; i += 1) {
    if (src[i] === '\\') {
      i += 1;
      continue;
    }
    if (src[i] === quote) return i;
  }
  return -1;
}

/** Skip to the given closing character, honouring quotes on the way. */
function skipToCloseParen(src: string, start: number): number {
  let i = start;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '"' || ch === "'") {
      const end = skipCssString(src, i);
      if (end === -1) return -1;
      i = end + 1;
      continue;
    }
    if (ch === ')') return i;
    i += 1;
  }
  return -1;
}

function cssTokenLine(text: string, depth: number): string {
  // The token (selector/value/statement) is verbatim except authored line
  // breaks inside it collapse onto one line.
  const flat = text.replace(/\s*\r?\n\s*/g, ' ').replace(/[ \t]+/g, ' ').trim();
  return flat.length > 0 ? `${INDENT.repeat(depth)}${flat}` : '';
}

/** Normalize `prop: value` spacing (never significant in CSS). */
function cssDeclLine(text: string, depth: number): string {
  const flat = text.replace(/\s*\r?\n\s*/g, ' ').replace(/[ \t]+/g, ' ').trim();
  const m = /^(-{0,2}[^:{@]+?)\s*:\s*([\s\S]+)$/.exec(flat);
  const body = m ? `${m[1].trim()}: ${m[2].trim()}` : flat;
  return `${INDENT.repeat(depth)}${body};`;
}

/**
 * Re-print authored CSS in canonical K&R form: `selector {`, one declaration
 * per line, `}` on its own line, a blank line between top-level rules, and
 * nested at-rules indented. Comments are kept. Input the scanner cannot read
 * cleanly is returned unchanged.
 */
export function formatCssBlock(input: string): string {
  const src = String(input ?? '');
  if (src.trim().length === 0) return src;
  const segments = scanCss(src);
  if (segments === null || segments.length === 0) return src;
  const lines: string[] = [];
  let depth = 0;
  // True right after a top-level rule closed: the next top-level statement
  // starts a new group and gets a blank line before it.
  let afterTopRule = true;
  for (const seg of segments) {
    if (seg.kind !== 'close' && depth === 0 && lines.length > 0 && afterTopRule) {
      lines.push('');
    }
    if (seg.kind === 'selector') {
      lines.push(cssTokenLine(`${seg.text} {`, depth));
      depth += 1;
      afterTopRule = false;
      continue;
    }
    if (seg.kind === 'decl') {
      lines.push(cssDeclLine(seg.text, depth));
      afterTopRule = false;
      continue;
    }
    if (seg.kind === 'comment') {
      // Keep a multi-line comment's own shape, re-anchored at the block's
      // indent. Continuation lines first shed the indentation they share,
      // then every line takes the block indent. That two-step is what makes
      // replay a no-op: a second pass strips exactly the prefix the first
      // pass added, so indentation cannot compound on every agent edit
      // (which is what re-applying the same scene would otherwise do).
      const parts = seg.text.split('\n');
      if (depth === 0) {
        // At the root there is no block indent to add, so the comment keeps
        // its authored shape byte-for-byte (trailing whitespace aside).
        for (const line of parts) lines.push(line.replace(/[ \t]+$/, ''));
      } else {
        const rest = parts.slice(1);
        let common = Infinity;
        for (const line of rest) {
          if (line.trim().length === 0) continue;
          common = Math.min(common, /^[ \t]*/.exec(line)?.[0].length ?? 0);
        }
        if (!Number.isFinite(common)) common = 0;
        lines.push(`${INDENT.repeat(depth)}${parts[0].replace(/[ \t]+$/, '')}`);
        for (const line of rest) {
          lines.push(`${INDENT.repeat(depth)}${line.slice(common).replace(/[ \t]+$/, '')}`);
        }
      }
      afterTopRule = false;
      continue;
    }
    depth = Math.max(0, depth - 1);
    lines.push(`${INDENT.repeat(depth)}}`);
    afterTopRule = depth === 0;
  }
  return lines.join('\n').trimEnd();
}

// ─── JS ──────────────────────────────────────────────────────────────────────

/** A script that already has line breaks keeps its authored layout. */
const JS_REFLOW_THRESHOLD = 240;

interface JsScanState {
  depth: number;
  paren: number;
  bracket: number;
}

function skipJsString(src: string, start: number, quote: string): number {
  for (let i = start + 1; i < src.length; i += 1) {
    if (src[i] === '\\') {
      i += 1;
      continue;
    }
    if (quote === '`' && src[i] === '$' && src[i + 1] === '{') {
      const close = skipTemplateGroup(src, i + 2);
      if (close === -1) return -1;
      i = close;
      continue;
    }
    if (src[i] === quote) return i;
  }
  return -1;
}

/** Skip a `${ … }` inside a template literal, honouring nested strings. */
function skipTemplateGroup(src: string, start: number): number {
  let depth = 1;
  let i = start;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '"' || ch === "'") {
      const end = skipJsString(src, i, ch);
      if (end === -1) return -1;
      i = end + 1;
      continue;
    }
    if (ch === '`') {
      const end = skipJsString(src, i, '`');
      if (end === -1) return -1;
      i = end + 1;
      continue;
    }
    if (ch === '{') depth += 1;
    if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
    i += 1;
  }
  return -1;
}

/**
 * Conservative JS reflow for a compact script the model emitted on one line.
 * Breaks only after `;`, and at `{`/`}` — and never inside parentheses,
 * brackets or template literals, so `for (…;…;…)` headers, inline object
 * literals in calls and template contents are untouched. Regex literals
 * containing structural characters cannot break correctness: the reflowed
 * output must still compile or the original ships unchanged. Compilation never
 * executes the body.
 */
export function formatJsBlock(input: string): string {
  const src = String(input ?? '');
  if (src.trim().length === 0) return src;
  if (src.includes('\n')) return src; // authored line breaks win
  if (src.length <= JS_REFLOW_THRESHOLD) return src; // legitimately compact

  const lines: string[] = [];
  const state: JsScanState = { depth: 0, paren: 0, bracket: 0 };
  let token = '';
  let i = 0;

  const flushLine = (): void => {
    const text = token.trim();
    if (text.length > 0) lines.push(`${INDENT.repeat(Math.max(0, state.depth))}${text}`);
    token = '';
  };

  while (i < src.length) {
    const rest = src.slice(i);
    const boundaryable = state.paren === 0 && state.bracket === 0;
    if (rest.startsWith('//')) {
      const end = src.indexOf('\n', i);
      token += src.slice(i, end === -1 ? src.length : end);
      i = end === -1 ? src.length : end;
      continue;
    }
    if (rest.startsWith('/*')) {
      const end = src.indexOf('*/', i + 2);
      token += src.slice(i, end === -1 ? src.length : end + 2);
      i = end === -1 ? src.length : end + 2;
      continue;
    }
    if (rest.startsWith('"') || rest.startsWith("'") || rest.startsWith('`')) {
      const end = skipJsString(src, i, rest[0]);
      if (end === -1) return src;
      token += src.slice(i, end + 1);
      i = end + 1;
      continue;
    }
    if (rest.startsWith('{')) {
      if (boundaryable) {
        // K&R: the brace joins the statement that opens it.
        token += ' {';
        flushLine();
        state.depth += 1;
      } else {
        token += '{';
        state.depth += 1;
      }
      i += 1;
      continue;
    }
    if (rest.startsWith('}')) {
      flushLine();
      state.depth = Math.max(0, state.depth - 1);
      lines.push(`${INDENT.repeat(state.depth)}}`);
      i += 1;
      continue;
    }
    if (rest.startsWith(';')) {
      token += ';';
      if (boundaryable) flushLine();
      i += 1;
      continue;
    }
    if (rest.startsWith('(')) {
      state.paren += 1;
      token += '(';
      i += 1;
      continue;
    }
    if (rest.startsWith(')')) {
      state.paren = Math.max(0, state.paren - 1);
      token += ')';
      i += 1;
      continue;
    }
    if (rest.startsWith('[')) {
      state.bracket += 1;
      token += '[';
      i += 1;
      continue;
    }
    if (rest.startsWith(']')) {
      state.bracket = Math.max(0, state.bracket - 1);
      token += ']';
      i += 1;
      continue;
    }
    token += src[i];
    i += 1;
  }
  flushLine();
  const out = lines.join('\n').trimEnd();
  // The compile guard: reflowed output must syntax-check or the input ships.
  if (!jsSyntaxOk(out)) return src;
  return out;
}

/**
 * True when the printer would actually change this source.
 *
 * Inspection uses this to keep a one-line complaint actionable. A long
 * inline-only scene (an SVG artwork, a run of inline spans, a text-only
 * block) is legitimately one line: inserting breaks inside inline content
 * would change what renders, so the printer deliberately leaves it alone.
 * Only a source the printer can reflow is reported as unformatted.
 */
export function wouldReformat(kind: 'html' | 'css' | 'js', code: string): boolean {
  const printed =
    kind === 'html' ? formatHtmlBlock(code)
      : kind === 'css' ? formatCssBlock(code)
        : formatJsBlock(code);
  return printed !== code;
}

/** Compile-only check (never executes) guarding the reflow. */
function jsSyntaxOk(src: string): boolean {
  try {
    // eslint-disable-next-line no-new-func
    new Function(src);
    return true;
  } catch {
    return false;
  }
}

// ─── Entry point ─────────────────────────────────────────────────────────────

/**
 * Normalize one authored payload {html, css, js} for the agent write path.
 * Missing/null fields become '' exactly like the sanitizer's readers, so the
 * result is always a complete payload.
 */
export function formatAgentCode(raw: { html?: unknown; css?: unknown; js?: unknown }): AuthoredCode {
  const html = typeof raw.html === 'string' ? raw.html : '';
  const css = typeof raw.css === 'string' ? raw.css : '';
  const js = typeof raw.js === 'string' ? raw.js : '';
  return {
    html: formatHtmlBlock(html),
    css: formatCssBlock(css),
    js: formatJsBlock(js),
  };
}

export interface CodeLimits {
  html: number;
  css: number;
  js: number;
}

/**
 * Format an authored payload, bounded by field limits. Formatting can only
 * grow a document (indentation and line breaks are added), and the raw field
 * was already validated against these limits on the op path — so when the
 * formatted form of a field would exceed its limit, the original field value
 * ships instead. Deterministic on both sides of the exchange.
 */
export function formatCodeWithinLimits(
  raw: { html?: unknown; css?: unknown; js?: unknown },
  limits: CodeLimits,
): { html: string; css: string; js: string } {
  const formatted = formatAgentCode(raw);
  const pick = (key: keyof CodeLimits): string => {
    const value = formatted[key];
    if (typeof raw[key] !== 'string') return '';
    return value.length <= limits[key] ? value : (raw[key] as string);
  };
  return { html: pick('html'), css: pick('css'), js: pick('js') };
}
