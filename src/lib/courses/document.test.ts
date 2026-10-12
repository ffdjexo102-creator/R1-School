// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  COURSE_MODES,
  answerSpace,
  isBlankDocument,
  sanitizeDocumentHtml,
} from './document';
import {
  blockIndexAt,
  blockText,
  editableBlocksIn,
  editableBlocksInSource,
  pageBreaksIn,
  replaceBlockText,
} from './source-edit';

const SAMPLE = [
  '<h1>Cell Biology</h1>',
  '<p>The mitochondrion is the <strong>powerhouse</strong> of the cell.</p>',
  '<ul><li>Produces ATP</li><li>Has its own DNA</li></ul>',
  '<table><tr><th>Organelle</th><th>Function</th></tr><tr><td>Ribosome</td><td>Protein</td></tr></table>',
].join('');

describe('sanitizeDocumentHtml', () => {
  it('keeps legitimate course markup', () => {
    const res = sanitizeDocumentHtml(SAMPLE);
    expect(res.html).toContain('<h1>Cell Biology</h1>');
    expect(res.html).toContain('<strong>powerhouse</strong>');
    expect(res.html).toContain('<table>');
    expect(res.html).toContain('<th>Organelle</th>');
    expect(res.html).toContain('<li>Produces ATP</li>');
    expect(res.notes).toEqual([]);
  });

  it('preserves the author exact wording', () => {
    const res = sanitizeDocumentHtml('<p>It is the mitochondria, not the ribosome, that burns glucose.</p>');
    expect(res.html).toContain('that burns glucose.');
  });

  it('drops scripts with their content', () => {
    const res = sanitizeDocumentHtml('<p>Before</p><script>alert(1)</script><p>After</p>');
    expect(res.html).not.toContain('script');
    expect(res.html).not.toContain('alert(1)');
    expect(res.html).toContain('Before');
    expect(res.html).toContain('After');
    expect(res.notes.some((n) => n.includes('<script>'))).toBe(true);
  });

  it('never emits a closing tag for a dropped opener', () => {
    // The regression class that made "Go</button>" appear in the Studio.
    const res = sanitizeDocumentHtml('<p>Go</p><form></form><button>x</button>');
    expect(res.html).not.toMatch(/<\/form>/);
    expect(res.html).not.toMatch(/<\/button>/);
    // The dropped openers leave no stray closers after the surviving text.
    expect(res.html).toBe('<p>Go</p>');
  });

  it('drops event handlers and unknown attributes but keeps the element', () => {
    const res = sanitizeDocumentHtml('<p onclick="steal()" data-x="1" class="lead">Hi</p>');
    expect(res.html).toContain('Hi');
    expect(res.html).not.toContain('onclick');
    expect(res.html).not.toContain('data-x');
    expect(res.html).toContain('class="lead"');
  });

  it('drops javascript: URLs', () => {
    const res = sanitizeDocumentHtml('<p><a href="javascript:alert(1)">x</a></p>');
    expect(res.html).not.toContain('javascript:');
  });

  it('is idempotent', () => {
    const once = sanitizeDocumentHtml(SAMPLE).html;
    expect(sanitizeDocumentHtml(once).html).toBe(once);
  });

  it('is idempotent after an inline edit round-trip', () => {
    // The failure this guards: every keystroke changing the stored bytes and
    // leaving the document permanently dirty.
    const edited = replaceBlockText(SAMPLE, 1, 'The mitochondrion is the powerhouse of the cell.');
    expect(edited.ok).toBe(true);
    const a = edited.html as string;
    expect(sanitizeDocumentHtml(a).html).toBe(a);
  });

  it('detects a document with no renderable content', () => {
    expect(isBlankDocument('<p>   </p>')).toBe(true);
    expect(isBlankDocument('<p>content</p>')).toBe(false);
  });
});

describe('answer spaces', () => {
  it('produces document-native answer lines, not form controls', () => {
    const html = answerSpace('Ans.');
    expect(html).toContain('r1-answer-space');
    expect(html).not.toMatch(/input|textarea|button|contenteditable/i);
  });
});

describe('editable block mapping', () => {
  it('finds the same blocks in the source and in a live render', () => {
    const fromSource = editableBlocksInSource(SAMPLE).map((b) => b.textContent);
    const host = document.createElement('div');
    host.innerHTML = SAMPLE;
    const fromDom = editableBlocksIn(host).map((b) => b.textContent);
    expect(fromDom).toEqual(fromSource);
    expect(fromDom.length).toBeGreaterThan(4);
  });

  it('edits a paragraph by index and leaves every other block alone', () => {
    const before = editableBlocksInSource(SAMPLE).map((b) => b.textContent);
    const res = replaceBlockText(SAMPLE, 1, 'Replaced sentence.');
    expect(res.ok).toBe(true);
    const after = editableBlocksInSource(res.html as string).map((b) => b.textContent);
    expect(after[1]).toBe('Replaced sentence.');
    expect(after[0]).toBe(before[0]);
    expect(after[2]).toBe(before[2]);
    expect(after.length).toBe(before.length);
  });

  it('preserves inline markup in untouched blocks', () => {
    // Edit a list item, then check the paragraph elsewhere kept its emphasis.
    const cells = editableBlocksInSource(SAMPLE);
    const liIdx = cells.findIndex((c) => c.textContent === 'Produces ATP');
    const res = replaceBlockText(SAMPLE, liIdx, 'Generates ATP');
    expect(res.html).toContain('<strong>powerhouse</strong>');
    expect(res.html).toContain('Generates ATP');
  });

  it('keeps the table valid after replacing a cell', () => {
    const cells = editableBlocksInSource(SAMPLE);
    const cellIdx = cells.findIndex((c) => c.textContent === 'Protein');
    const edited = replaceBlockText(SAMPLE, cellIdx, 'Protein synthesis');
    expect(edited.ok).toBe(true);
    expect(edited.html).toContain('Protein synthesis');
    expect(edited.html).toContain('<table>');
    expect(edited.html).toContain('</table>');
  });

  it('refuses an out-of-range index instead of silently doing nothing', () => {
    expect(replaceBlockText(SAMPLE, 999, 'x').ok).toBe(false);
    expect(replaceBlockText(SAMPLE, -3, 'x').ok).toBe(false);
  });

  it('collapses pasted blank runs and normalises newlines', () => {
    const res = replaceBlockText(SAMPLE, 1, 'a\r\n\r\n\r\n\r\nb');
    expect(res.html).toContain('a\n\nb');
  });

  it('refuses to treat an answer blank as an editable text block', () => {
    const html = '<p>Question one</p>' + answerSpace() + '<p>Question two</p>';
    const texts = editableBlocksInSource(html).map((b) => b.textContent);
    expect(texts).toEqual(['Question one', 'Question two']);
  });

  it('maps a click on a nested child to its owning block', () => {
    const host = document.createElement('div');
    host.innerHTML = '<p id="a">first</p><p id="b">the <strong>second</strong> one</p>';
    expect(blockIndexAt(host, host.querySelector('strong'))).toBe(1);
    expect(blockIndexAt(host, host.querySelector('#a'))).toBe(0);
    expect(blockIndexAt(host, host)).toBe(-1);
    expect(blockText(host, 1)).toBe('the second one');
  });

  it('never edits structural containers', () => {
    const host = document.createElement('div');
    host.innerHTML = SAMPLE;
    expect(blockIndexAt(host, host.querySelector('table'))).toBe(-1);
  });
});

describe('exam page breaks', () => {
  it('counts document-declared page breaks', () => {
    expect(pageBreaksIn('<p>a</p>')).toBe(0);
    expect(pageBreaksIn('<p data-r1-page="2">b</p><p data-r1-page="3">c</p>')).toBe(2);
  });
});

describe('modes', () => {
  it('exposes exactly the four generation workflows', () => {
    expect(COURSE_MODES).toEqual(['course', 'dialogue', 'quiz', 'script']);
  });
});