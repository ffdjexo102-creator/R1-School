// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ElementView } from './ElementView';
import { createPresentation } from '@/lib/presentations/schema';
import { applyCommand } from '@/lib/presentations/ops';
import { customCodeScope } from '@/lib/presentations/custom-code';
import type { PresentationElement } from '@/lib/presentations/schema';

// The editor renders an authored HTML/CSS/JS block inline in the slide DOM —
// no frame, no flattened image — so the slide stays inspectable and selectable.
// What the editor must never do is RUN the authored script: behaviour belongs
// to the sandboxed runtime (present mode / export), not to the editor origin.

function htmlElement(code: { html: string; css: string; js: string }): PresentationElement {
  let doc = createPresentation('Deck');
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'S' } });
  const slideId = doc.slides[0].id;
  const withEl = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId, kind: 'html', x: 0, y: 0, w: 400, h: 200 } });
  const id = withEl.slides[0].elements[0].id;
  const next = applyCommand(withEl, { type: 'set_custom_code', label: 'code', payload: { slideId, elementId: id, code } });
  return next.slides[0].elements[0];
}

afterEach(() => {
  cleanup();
  delete (window as unknown as Record<string, unknown>).__R1CC_TEST_RAN__;
});

describe('custom code in the editor', () => {
  it('renders the authored markup inline, with its scoped stylesheet', () => {
    const el = htmlElement({
      html: '<div class="card"><strong>Authored</strong></div>',
      css: '.card{padding:8px}',
      js: '',
    });
    render(<ElementView el={el} />);

    const card = screen.getByText('Authored');
    expect(card).toBeTruthy();
    // Scoped: the block's own class is applied to the wrapper, and the
    // stylesheet is rendered as a <style> owned by the block.
    const scope = customCodeScope(el.id);
    expect(card.closest(`.${scope}`)).toBeTruthy();
    expect(document.querySelectorAll('iframe').length).toBe(0);
  });

  it('never executes the authored script in the editor origin', () => {
    const el = htmlElement({
      html: '<div>safe</div>',
      css: '',
      js: "window.__R1CC_TEST_RAN__ = true;",
    });
    render(<ElementView el={el} />);

    expect(screen.getByText('safe')).toBeTruthy();
    expect((window as unknown as Record<string, unknown>).__R1CC_TEST_RAN__).toBeUndefined();
  });

  it('renders an unsanitised payload inert, and never stores one', () => {
    // Defence in depth: `set_custom_code` sanitises on the way in, so stored
    // markup never carries a script element. The `js` field is authored
    // behaviour and is stored on purpose — it is stored, never run here.
    const clean = htmlElement({
      html: '<script>window.__R1CC_TEST_RAN__ = true;</script><p>after</p>',
      css: '',
      js: 'window.__R1CC_TEST_RAN__ = true;',
    });
    expect(clean.code?.html).not.toContain('<script');
    expect(clean.code?.html).toContain('<p>after</p>');

    // And if one ever reached the view anyway, markup inserted this way is
    // inert: it is parsed, never executed, in the editor origin.
    const dirty = { ...clean, code: { html: '<script>window.__R1CC_TEST_RAN__ = true;</script><p>after</p>', css: '', js: '' } };
    render(<ElementView el={dirty} />);
    expect(screen.getByText('after')).toBeTruthy();
    expect((window as unknown as Record<string, unknown>).__R1CC_TEST_RAN__).toBeUndefined();
  });
});
