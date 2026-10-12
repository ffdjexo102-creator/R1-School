// @vitest-environment jsdom

// ─── Coding Mode: Apply writes a scene, never an empty one ──────────────────
// Pasting a complete HTML document must land the document's CONTENT on
// slide.source — the doctype, the document shell and void tags are not slide
// markup. And a paste the allowlist refuses entirely must leave the slide
// exactly as it was: erasure only ever happens because the author cleared the
// field, never as the side effect of a paste.

import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PresentationStoreProvider, usePresentationStore } from '../store';
import { applyCommand } from '@/lib/presentations/ops';
import { createPresentation } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';
import { useCodingSource, type ApplyOutcome } from './coding-buffer';

const DOCUMENT = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Deck</title>
<style>h1 { color: red; }</style>
</head>
<body>
<div class="hero"><h1>Hello</h1><p>World</p></div>
<script>console.log(1)</script>
</body>
</html>`;

function seeded(): Presentation {
  let doc = createPresentation('Apply deck');
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });
  doc = applyCommand(doc, {
    type: 'set_slide_source',
    label: 'src',
    payload: { slideId: doc.slides[0].id, source: { html: '<p>Original</p>', css: '', js: '' } },
  });
  return doc;
}

function mount(doc: Presentation) {
  const slideId = doc.slides[0].id;
  return renderHook(
    () => ({ source: useCodingSource(slideId), store: usePresentationStore() }),
    {
      wrapper: ({ children }) => (
        <PresentationStoreProvider initial={doc}>{children}</PresentationStoreProvider>
      ),
    },
  );
}

function editAndApply(result: ReturnType<typeof mount>['result'], file: 'html' | 'css' | 'js', value: string) {
  act(() => result.current.source.edit(file, value));
  let outcome!: ApplyOutcome;
  act(() => {
    outcome = result.current.source.apply();
  });
  return outcome;
}

describe('Apply on a pasted HTML document', () => {
  it('stores the document content as the slide scene, without the shell', () => {
    const doc = seeded();
    const { result } = mount(doc);

    const outcome = editAndApply(result, 'html', DOCUMENT);

    expect(outcome.kind).toBe('applied');
    const stored = result.current.store.doc.slides[0].source;
    expect(stored?.html).toContain('<div class="hero"><h1>Hello</h1><p>World</p></div>');
    expect(stored?.html).not.toContain('<!DOCTYPE');
    expect(stored?.html).not.toContain('<meta');
    // The behaviour policy still applies: scripts are refused content, warned
    // about, and never stored.
    expect(stored?.html).not.toContain('console.log');
    expect(result.current.store.doc.slides[0].source?.sourceVersion).toBe(2);
  });

  it('applies an incomplete document instead of truncating it', () => {
    const doc = seeded();
    const { result } = mount(doc);

    const outcome = editAndApply(result, 'html', '<div class="a"><h1>Partial');

    expect(outcome.kind).toBe('applied');
    expect(result.current.store.doc.slides[0].source?.html).toContain('Partial');
  });

  it('blocks a paste the allowlist refused and leaves the slide untouched', () => {
    const doc = seeded();
    const { result } = mount(doc);

    const outcome = editAndApply(result, 'html', '<iframe src="https://evil.test"></iframe>');

    expect(outcome.kind).toBe('blocked');
    expect(result.current.store.doc.slides[0].source?.html).toBe('<p>Original</p>');
    expect(result.current.source.blocked).toBe(true);
    expect(
      result.current.source.diagnostics.some((d) => /None of your HTML survived sanitization/.test(d.message)),
    ).toBe(true);
  });

  it('treats a cleared field as an explicit clear of the layer', () => {
    const doc = seeded();
    const { result } = mount(doc);

    const outcome = editAndApply(result, 'html', '');

    expect(outcome.kind).toBe('applied');
    expect(result.current.store.doc.slides[0].source).toBeUndefined();
  });
});
