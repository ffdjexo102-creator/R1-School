// ─── R1 Course Generator: canonical document ─────────────────────────────────
// Every mode in the Course Generator produces the same thing: one canonical
// HTML document. That single document is what the renderer displays, what the
// inline editor writes back into, and what export reads.
//
//   generated HTML ──▶ sanitizeDocumentHtml ──▶ CourseDocument.html (canonical)
//                                                   │
//                            ┌──────────────────────┼──────────────────────┐
//                            ▼                      ▼                      ▼
//                    DocumentCanvas          inline edit write-back      export
//
// Two rules make this safe, and both come from the Presentation Studio's
// `slide.source` work, which already proved them:
//
//   1. One write path. Nothing edits the document except `applyDocument`.
//   2. The canonical value is always the sanitized value. A write that would
//      change the HTML is committed with the *sanitized* result, so the
//      buffer and the store can never disagree and a reload is a no-op.

/** The four generation workflows. They are modes of one generator, not products. */
export type CourseMode = 'course' | 'dialogue' | 'quiz' | 'script';

export const COURSE_MODES: CourseMode[] = ['course', 'dialogue', 'quiz', 'script'];

export const COURSE_MODE_LABELS: Record<CourseMode, string> = {
  course: 'Course',
  dialogue: 'Dialogue',
  quiz: 'Quiz',
  script: 'Script',
};

export const COURSE_MODE_HINTS: Record<CourseMode, string> = {
  course: 'Plan a multi-part lesson, then generate it part by part.',
  dialogue: 'A complete educational conversation with participants you define.',
  quiz: 'An exam document that follows the pedagogy of a reference paper.',
  script: 'Five adaptive questions, then a finished script.',
};

export interface CourseDocument {
  id: string;
  mode: CourseMode;
  title: string;
  /** The canonical HTML. Always the sanitized form. */
  html: string;
  /**
   * Bumped on every accepted change. The inline editor sends the version it
   * was editing so a concurrent write is reported instead of overwritten.
   */
  documentVersion: number;
  /** Mode-specific context, kept out of the HTML so editing never destroys it. */
  meta: CourseDocumentMeta;
}

export interface CourseDocumentMeta {
  language: string;
  level: string;
  topic: string;
  /** Dialogue: participants. Quiz: reference-paper analysis. Script: answers. */
  participants?: DialogueParticipant[];
  referenceAnalysis?: ExamStructureAnalysis | null;
  discovery?: ScriptDiscovery;
  updatedAt?: string;
}

export interface DialogueParticipant {
  name: string;
  /** Free-text role, e.g. "Tutor", "Student", "Interviewer". */
  role: string;
}

/** The pedagogical shape extracted from a reference exam. Never the questions. */
export interface ExamStructureAnalysis {
  title: string;
  /** e.g. "Part A — Multiple choice", "Section 2 — Long answer". */
  sections: { heading: string; exerciseType: string; itemCount: number; marks?: number }[];
  exerciseTypes: string[];
  topics: string[];
  progression: string;
  difficulty: string;
  wordingPatterns: string[];
  documentOrganisation: string;
  totalMarks?: number;
  durationMinutes?: number;
}

export interface ScriptDiscoveryAnswer {
  questionId: string;
  question: string;
  /** Chosen label, or the free text when the learner picked "Other". */
  value: string;
  usedOther: boolean;
}

export interface ScriptDiscovery {
  topic: string;
  answers: ScriptDiscoveryAnswer[];
  completed: boolean;
}

export const DOCUMENT_LIMITS = {
  html: 400_000,
  title: 200,
  topic: 200,
  participantName: 60,
  participantRole: 60,
  participants: 12,
} as const;

export const MIN_DOCUMENT_VERSION = 1;
export const MAX_DOCUMENT_VERSION = 1_000_000;

/**
 * Tags a generated course document may use.
 *
 * Wider than the Presentation Studio's per-block allowlist because a course
 * document legitimately needs tables (exams), lists, figures and headings.
 * Still an allowlist: no script, no iframe, no form controls, no embedded
 * media that can fetch.
 */
export const DOCUMENT_ALLOWED_TAGS = new Set([
  'p', 'br', 'hr',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'strong', 'em', 'u', 's', 'sub', 'sup', 'small', 'mark',
  'blockquote', 'pre', 'code', 'kbd', 'samp', 'var',
  'figure', 'figcaption',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col',
  'section', 'article', 'div', 'span',
  'abbr', 'cite', 'q', 'time', 'span',
]);

/** Attributes permitted per tag. Anything else is dropped with a note. */
export const DOCUMENT_ALLOWED_ATTRS: Record<string, ReadonlySet<string>> = {
  '*': new Set(['id', 'class', 'data-r1-id', 'title', 'lang', 'dir']),
  ol: new Set(['start', 'type', 'reversed']),
  li: new Set(['value']),
  td: new Set(['colspan', 'rowspan', 'headers']),
  th: new Set(['colspan', 'rowspan', 'scope', 'abbr']),
  col: new Set(['span']),
  colgroup: new Set(['span']),
  time: new Set(['datetime']),
  abbr: new Set(['title']),
  q: new Set(['cite']),
  blockquote: new Set(['cite']),
};

/** Removed together with their content — never rendered, never flattened. */
const DROP_WITH_CONTENT = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button',
  'select', 'option', 'textarea', 'link', 'meta', 'base', 'template', 'noscript',
  'audio', 'video', 'source', 'track', 'canvas', 'applet', 'frame', 'frameset',
  'marquee', 'xmp', 'plaintext', 'dialog', 'portal',
]);

const VOID_TAGS = new Set(['br', 'hr', 'col']);

/** Answer blanks the author is meant to fill in on paper. Never form controls. */
const ANSWER_SPACE_CLASS = 'r1-answer-space';

export interface SanitizeResult {
  html: string;
  notes: string[];
}

function escapeAttrValue(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sanitizeAttrs(tag: string, raw: string, notes: string[]): string {
  const allowed = DOCUMENT_ALLOWED_ATTRS[tag] ?? DOCUMENT_ALLOWED_ATTRS['*'];
  const out: string[] = [];
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    const name = m[1].toLowerCase();
    const value = m[3] ?? m[4] ?? m[5] ?? '';
    if (name.startsWith('on')) {
      notes.push(`dropped ${name} handler`);
      continue;
    }
    // A URL-bearing attribute may only hold a relative path or fragment.
    if ((name === 'href' || name === 'src') && !allowed.has(name)) {
      notes.push(`dropped ${name} attribute`);
      continue;
    }
    if (!allowed.has(name)) {
      notes.push(`dropped attribute ${name}`);
      continue;
    }
    if (name === 'class') {
      // The answer-space class is generated, not authored; keep only known ones.
      const classes = value
        .split(/\s+/)
        .filter((c) => c && /^[A-Za-z0-9_-]{1,40}$/.test(c))
        .join(' ');
      if (!classes) continue;
      out.push(`class="${escapeAttrValue(classes)}"`);
      continue;
    }
    if (name === 'id' || name === 'data-r1-id') {
      if (!/^[A-Za-z0-9_-]{1,60}$/.test(value)) {
        notes.push(`dropped invalid ${name}`);
        continue;
      }
      out.push(`${name}="${escapeAttrValue(value)}"`);
      continue;
    }
    if (!/^[\w\s.,%()#@/+:-]{0,200}$/.test(value)) {
      notes.push(`dropped ${name} value`);
      continue;
    }
    out.push(`${name}="${escapeAttrValue(value)}"`);
  }
  return out.join(' ');
}

/**
 * Rebuild a document from an allowlist. Text is preserved verbatim so an
 * author's wording survives sanitization; only markup is rewritten.
 * Idempotent: sanitizing its own output changes nothing.
 */
export function sanitizeDocumentHtml(input: string): SanitizeResult {
  const notes: string[] = [];
  const src = String(input ?? '');
  const out: string[] = [];
  const tagRe = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^>])*?)(\/?)>/g;
  let skipTag: string | null = null;
  let skipDepth = 0;
  let cursor = 0;
  let m: RegExpExecArray | null;

  while ((m = tagRe.exec(src)) !== null) {
    const text = src.slice(cursor, m.index);
    if (skipTag === null && text.length > 0) out.push(text);
    cursor = m.index + m[0].length;

    const closing = m[1] === '/';
    const tag = m[2].toLowerCase();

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
      if (!closing) {
        skipTag = tag;
        skipDepth = 1;
      }
      continue;
    }
    if (closing) {
      // A closer is emitted only for a tag that was actually allowed open, so
      // a dropped opener can never leave a stray `</div>` behind.
      if (DOCUMENT_ALLOWED_TAGS.has(tag)) out.push(`</${tag}>`);
      else notes.push(`dropped </${tag}> tag`);
      continue;
    }
    if (!DOCUMENT_ALLOWED_TAGS.has(tag)) {
      notes.push(`dropped <${tag}> tag`);
      continue;
    }
    const attrs = sanitizeAttrs(tag, m[3] ?? '', notes);
    const selfClose = VOID_TAGS.has(tag) ? ' /' : m[4] === '/' ? ' /' : '';
    out.push(`<${tag}${attrs ? ` ${attrs}` : ''}${selfClose}>`);
  }
  const tail = src.slice(cursor);
  if (skipTag === null && tail.length > 0) out.push(tail);

  return { html: out.join(''), notes };
}

/** True when the document has no renderable content at all. */
export function isBlankDocument(html: string): boolean {
  return sanitizeDocumentHtml(html).html.replace(/<[^>]*>/g, '').trim().length === 0;
}

/** An inline answer line, styled like a ruled exam blank rather than an input. */
export function answerSpace(label = ''): string {
  const l = String(label).slice(0, 40);
  return l
    ? `<span class="${ANSWER_SPACE_CLASS}">${l}</span>`
    : `<span class="${ANSWER_SPACE_CLASS}">&#160;</span>`;
}

export { ANSWER_SPACE_CLASS };
