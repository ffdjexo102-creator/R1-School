/**
 * R1 Studio — token → HTML renderer for the editor highlight layer.
 * All token values are HTML-escaped; classes map to .tok-* rules in
 * the Studio stylesheet (scoped under .studio-code-editor).
 */

import { tokenizeDocument, type Token } from '@/features/studio/editor/tokenizer';
import type { EditorLanguage } from '@/features/studio/storage/path-utils';

const CLASS_BY_TYPE: Record<Token['type'], string> = {
  plain: 'tok-plain',
  comment: 'tok-comment',
  string: 'tok-string',
  number: 'tok-number',
  keyword: 'tok-keyword',
  literal: 'tok-literal',
  tag: 'tok-tag',
  attr: 'tok-attr',
  punct: 'tok-punct',
  func: 'tok-func',
  prop: 'tok-prop',
  selector: 'tok-selector',
  atrule: 'tok-atrule',
  heading: 'tok-heading',
  quote: 'tok-quote',
  link: 'tok-link',
  bold: 'tok-bold',
  inlineCode: 'tok-inlineCode',
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderLine(tokens: Token[]): string {
  if (tokens.length === 0) return '';
  return tokens.map((t) => `<span class="${CLASS_BY_TYPE[t.type]}">${escapeHtml(t.value)}</span>`).join('');
}

/**
 * Render a full document. Returns one <div class="code-line"> per source
 * line. Files above MAX_HIGHLIGHT_BYTES render as plain text to keep the
 * editor responsive.
 */
export const MAX_HIGHLIGHT_BYTES = 200_000;

export function highlightDocument(content: string, lang: EditorLanguage): string {
  const lines = content.split('\n');
  if (content.length > MAX_HIGHLIGHT_BYTES) {
    return lines.map((line) => `<div class="code-line"><span class="tok-plain">${escapeHtml(line) || '&nbsp;'}</span></div>`).join('');
  }
  const tokenLines = tokenizeDocument(content, lang);
  return tokenLines
    .map((tokens, idx) => {
      const html = renderLine(tokens);
      return `<div class="code-line" data-line="${idx + 1}">${html || '&nbsp;'}</div>`;
    })
    .join('');
}
