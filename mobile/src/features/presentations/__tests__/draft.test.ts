/**
 * Editor-session logic — dirty tracking and agent-turn interpretation.
 *
 * These are the two places where a bug is silent: a false "clean" loses the
 * user's work, and a mis-read agent response either applies nothing or applies
 * the wrong thing. Both are pinned here rather than left to a screen.
 */

import { describe, expect, it } from '@jest/globals';

import type { AgentResult, DeckDocument, Slide } from '../deck-api';
import {
  appliedDocumentOf,
  documentForDuplicate,
  hasOperationsToApply,
  isDocumentDirty,
  nextAgentStep,
  operationFailureMessages,
  operationsOf,
} from '../draft';

function slide(id: string, extra: Partial<Slide> = {}): Slide {
  return { id, source: { html: `<p>${id}</p>`, css: '', js: '' }, ...extra };
}

function deck(slides: Slide[]): DeckDocument {
  return { schemaVersion: 1, id: 'pres-1', title: 'Deck', ownerId: 'user-1', slides };
}

describe('isDocumentDirty', () => {
  it('reports clean when the draft is the untouched server copy', () => {
    const doc = deck([slide('a')]);
    expect(isDocumentDirty(doc, doc)).toBe(false);
    expect(isDocumentDirty(doc, { ...doc })).toBe(false);
  });

  it('reports dirty after any mutation', () => {
    const doc = deck([slide('a')]);
    expect(isDocumentDirty(doc, { ...doc, title: 'New title' })).toBe(true);
    expect(isDocumentDirty(doc, { ...doc, slides: [slide('a'), slide('b')] })).toBe(true);
    expect(
      isDocumentDirty(doc, { ...doc, slides: [{ ...slide('a'), name: 'Intro' }] }),
    ).toBe(true);
  });

  it('treats an edit that restores the original value as clean', () => {
    const doc = deck([slide('a', { name: 'Intro' })]);
    // Rename away and back — the user has "changed nothing".
    const edited = { ...doc, slides: [{ ...slide('a'), name: 'Intro' }] };
    expect(isDocumentDirty(doc, edited)).toBe(false);
  });

  it('never claims dirty when there is nothing to compare', () => {
    const doc = deck([slide('a')]);
    expect(isDocumentDirty(null, doc)).toBe(false);
    expect(isDocumentDirty(doc, null)).toBe(false);
    expect(isDocumentDirty(null, null)).toBe(false);
  });

  it('is order-sensitive, because slide order is user-visible content', () => {
    const a = deck([slide('a'), slide('b')]);
    const b = deck([slide('b'), slide('a')]);
    expect(isDocumentDirty(a, b)).toBe(true);
  });
});

describe('agent turn interpretation', () => {
  it('offers nothing to apply after a discuss reply', () => {
    const result: AgentResult = { status: 'discuss', reply: 'Here is why.' };
    expect(nextAgentStep(result)).toBe('answered');
    expect(operationsOf(result)).toEqual([]);
    expect(hasOperationsToApply(result)).toBe(false);
  });

  it('offers Apply after a design preview that produced operations', () => {
    const result: AgentResult = { status: 'preview', operations: [{ op: 'rename' }, { op: 'recolor' }] };
    expect(nextAgentStep(result)).toBe('preview');
    expect(operationsOf(result)).toHaveLength(2);
    expect(hasOperationsToApply(result)).toBe(true);
  });

  it('treats an empty preview as an answer, not a no-op Apply button', () => {
    const result: AgentResult = { status: 'preview', operations: [] };
    expect(nextAgentStep(result)).toBe('answered');
    expect(hasOperationsToApply(result)).toBe(false);
  });

  it('treats a preview with no operations field as an answer', () => {
    expect(nextAgentStep({ status: 'preview' })).toBe('answered');
  });

  it('exposes the committed document only for an applied turn', () => {
    const doc = deck([slide('a')]);
    expect(appliedDocumentOf({ status: 'applied', document: doc })).toBe(doc);
    expect(appliedDocumentOf({ status: 'applied' })).toBeNull();
    expect(appliedDocumentOf({ status: 'preview', operations: [] })).toBeNull();
    expect(appliedDocumentOf({ status: 'discuss' })).toBeNull();
    expect(appliedDocumentOf({ status: 'error' })).toBeNull();
  });

  it('reports per-operation failures in server order', () => {
    const result: AgentResult = {
      status: 'error',
      errors: [
        { index: 0, op: 'rename', message: 'Unknown slide id' },
        { index: 2, op: 'recolor', message: '' },
      ],
    };
    expect(nextAgentStep(result)).toBe('error');
    expect(operationFailureMessages(result)).toEqual(['Unknown slide id']);
  });

  it('returns no failures for non-error turns', () => {
    expect(operationFailureMessages({ status: 'discuss' })).toEqual([]);
    expect(hasOperationsToApply(null)).toBe(false);
  });
});

describe('documentForDuplicate', () => {
  it('re-points identity at the new deck and copies the slides', () => {
    const source = deck([slide('a', { name: 'Intro' }), slide('b')]);
    const copy = documentForDuplicate(source, { id: 'pres-2', ownerId: 'user-9' });

    expect(copy.id).toBe('pres-2');
    expect(copy.ownerId).toBe('user-9');
    expect(copy.title).toBe(source.title);
    expect(copy.slides.map((s) => s.id)).toEqual(['a', 'b']);
    expect(copy.slides[0].name).toBe('Intro');
  });

  it('gives every slide its own source object, so edits do not alias', () => {
    const source = deck([slide('a'), slide('b', { source: undefined })]);
    const copy = documentForDuplicate(source, { id: 'pres-2', ownerId: 'user-1' });

    expect(copy.slides[0].source).not.toBe(source.slides[0].source);
    expect(copy.slides[1].source).toBeUndefined();
  });

  it('leaves the source document untouched', () => {
    const source = deck([slide('a')]);
    documentForDuplicate(source, { id: 'pres-2', ownerId: 'user-2' });
    expect(source.id).toBe('pres-1');
    expect(source.ownerId).toBe('user-1');
  });
});
