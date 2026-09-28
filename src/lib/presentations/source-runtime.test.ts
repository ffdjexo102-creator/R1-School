// ─── Sandboxed runtime document ────────────────────────────────────────────
// The editor's Run preview and present mode execute authored behaviour only
// inside this document, mounted with sandbox="allow-scripts" (opaque origin).
import { describe, expect, it } from 'vitest';
import { buildCustomCodeSandbox } from './custom-code';

const code = { html: '<button>Go</button>', css: '.b{color:red}', js: 'window.r1cc.ready(()=>{})' };

describe('buildCustomCodeSandbox', () => {
  it('embeds the scoped block with the navigation API and slide position', () => {
    const doc = buildCustomCodeSandbox({ code, scope: 'r1cc-el1', slideIndex: 2, total: 5, title: 'Deck' });
    expect(doc).toContain('r1cc-el1');
    expect(doc).toContain('<button>Go</button>');
    expect(doc).toContain('.b{color:red}');
    expect(doc).toContain('window.r1cc.ready');
    expect(doc).toContain('window.r1cc.slideIndex = 2');
    expect(doc).toContain('window.r1cc.total = 5');
    // Behaviour errors surface on the root node instead of escaping.
    expect(doc).toContain('data-r1cc-error');
    // No ambient privileges: navigation is a message, never a frame handle.
    expect(doc).toContain('postMessage');
    expect(doc).not.toContain('allow-same-origin');
  });

  it('escapes the document title', () => {
    const doc = buildCustomCodeSandbox({ code, scope: 's', slideIndex: 0, total: 1, title: '"><script>alert(1)</script>' });
    expect(doc).not.toContain('"><script>alert(1)</script>');
  });
});
