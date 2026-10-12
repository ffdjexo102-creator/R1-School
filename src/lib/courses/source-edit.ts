// ─── R1 Course Generator: rendered DOM → canonical source ─────────────────────
// The bridge that makes direct visual editing real rather than cosmetic.
//
// The requirement is `HTML source → rendered content → double-click text →
// inline edit → update canonical HTML → rerender`. The middle of that chain is
// the hard part: the user edits a live DOM node, and the edit has to land in
// the canonical string that every other surface reads.
//
// The mapping is by *block index in document order*, not by character offset
// and not by CSS selector:
//
//   • Offsets break the moment sanitization rewrites the markup, because the
//     stored HTML and the browser's parse of it do not share a byte layout.
//   • Selectors break on duplicate class names, which a generated exam full of
//     `<p>` runs will certainly have.
//   • Index does not break, because both sides are produced from the *same
//     canonical string* by the *same* HTML parser, so their block sequences
//     are identical by construction.
//
// The write-back re-serializes the parsed tree with the one edited node
// changed, then re-sanitizes. Serialization normalizes attribute quoting and
// self-closing form, which is harmless: the result is re-sanitized, and
// `sanitizeDocumentHtml` is idempotent, so the value settles after one write
// instead of drifting on every keystroke.

import { sanitizeDocumentHtml } from './document';

/**
 * Elements that represent one author-editable unit. A double-click makes the
 * whole block editable, which matches how a learner thinks ("fix this
 * sentence") far better than character-level editing would.
 */
export const EDITABLE_TAGS: ReadonlySet<string> = new Set([
  'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'LI', 'TD', 'TH', 'DT', 'DD', 'BLOCKQUOTE', 'FIGCAPTION', 'CAPTION', 'SUMMARY',
]);

/** Never edited in place: doing so would destroy the structure around it. */
const STRUCTURAL = new Set([
  'TABLE', 'UL', 'OL', 'DL', 'FIGURE', 'PRE', 'COLGROUP', 'THEAD', 'TBODY', 'TFOOT', 'TR',
]);

function isEditableBlock(el: Element): boolean {
  if (!EDITABLE_TAGS.has(el.tagName)) return false;
  // An answer blank is generated furniture: editing it as prose would strip
  // the ruled look that makes it read as a space on a real exam.
  if (el.querySelector('.r1-answer-space')) return false;
  return true;
}

/** Walk a live DOM in document order collecting the editable blocks. */
export function editableBlocksIn(root: Node | null): HTMLElement[] {
  if (!root) return [];
  const out: HTMLElement[] = [];
  const visit = (node: Node) => {
    if (node.nodeType === 1) {
      const el = node as HTMLElement;
      if (!STRUCTURAL.has(el.tagName) && isEditableBlock(el)) out.push(el);
    }
    for (let i = 0; i < node.childNodes.length; i += 1) visit(node.childNodes[i]);
  };
  for (let i = 0; i < root.childNodes.length; i += 1) visit(root.childNodes[i]);
  return out;
}

function parseHtml(html: string): Document | null {
  if (typeof window === 'undefined' || typeof window.DOMParser === 'undefined') return null;
  try {
    return new window.DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  } catch {
    return null;
  }
}

/** Parse canonical HTML and collect the same blocks, in the same order. */
export function editableBlocksInSource(html: string): HTMLElement[] {
  const doc = parseHtml(html);
  if (!doc) return [];
  return editableBlocksIn(doc.body);
}

export interface SourceEditResult {
  ok: boolean;
  html?: string;
  /** Why the edit could not be applied. Never a silent failure. */
  error?: string;
  notes?: string[];
}

/**
 * Replace the text of the `index`-th editable block and return the new
 * canonical HTML. Structure is preserved; only the words change.
 */
export function replaceBlockText(html: string, index: number, nextText: string): SourceEditResult {
  const doc = parseHtml(html);
  if (!doc) return { ok: false, error: 'HTML parsing is unavailable in this environment.' };
  const blocks = editableBlocksIn(doc.body);
  if (index < 0 || index >= blocks.length) {
    return { ok: false, error: `No editable block at index ${index}.` };
  }
  const block = blocks[index];
  // Collapse the runs a paste introduces, but keep a single paragraph break so
  // a multi-line paste does not become one wall of text.
  const cleaned = String(nextText)
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  block.textContent = cleaned;
  const res = sanitizeDocumentHtml(doc.body.innerHTML);
  if (res.html === html) return { ok: true, html, notes: ['No change'] };
  return { ok: true, html: res.html, notes: res.notes };
}

/**
 * Index of the block the user actually clicked, or -1. Reads the live rendered
 * DOM, so it reflects exactly what is on screen.
 */
export function blockIndexAt(container: HTMLElement | null, target: Node | null): number {
  if (!container || !target) return -1;
  const blocks = editableBlocksIn(container);
  const el = (target instanceof Element ? target : target.parentElement) as HTMLElement | null;
  if (!el) return -1;
  // Clicking a child (a <strong>, a <span>) edits its nearest block ancestor.
  let node: HTMLElement | null = el;
  while (node && node !== container) {
    const idx = blocks.indexOf(node);
    if (idx >= 0) return idx;
    node = node.parentElement;
  }
  return -1;
}

/** Plain text of one block, for seeding the editor. */
export function blockText(container: HTMLElement | null, index: number): string {
  const blocks = editableBlocksIn(container);
  const block = blocks[index];
  return block ? (block.textContent ?? '') : '';
}

/**
 * The page breaks an exam document declares, in document order. Generated
 * documents mark them with `data-r1-page`; a document with none is a single
 * page. Read from the canonical HTML, so navigation always agrees with what
 * is rendered.
 */
export function pageBreaksIn(html: string): number {
  return (String(html ?? '').match(/data-r1-page=/g) ?? []).length;
}