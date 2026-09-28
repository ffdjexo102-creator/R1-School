// ─── M10 custom HTML/CSS/JS blocks ───────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import {
  buildCustomCodeSandbox,
  checkCustomJs,
  customCodeScope,
  isCanonicalCustomCode,
  sanitizeCustomCode,
  sanitizeCustomCss,
  sanitizeCustomHtml,
  scopeSelector,
} from './custom-code';

const scope = customCodeScope('el-1');

describe('markup allowlist', () => {
  it('keeps semantic markup and structural attributes', () => {
    const out = sanitizeCustomHtml('<section class="card"><h2>Title</h2><p>Body</p></section>');
    expect(out.html).toBe('<section class="card"><h2>Title</h2><p>Body</p></section>');
  });

  it('drops executable and embedding elements with their content', () => {
    expect(sanitizeCustomHtml('<p>a</p><script>alert(1)</script><p>b</p>').html).toBe('<p>a</p><p>b</p>');
    expect(sanitizeCustomHtml('<iframe src="https://evil.test"></iframe>').html).toBe('');
    expect(sanitizeCustomHtml('<style>body{display:none}</style>').html).toBe('');
    expect(sanitizeCustomHtml('<form><input name="x"></form>').html).toBe('');
  });

  it('drops event handlers and javascript: urls', () => {
    const out = sanitizeCustomHtml('<div onclick="steal()" style="color:red">x</div>');
    expect(out.html).not.toContain('onclick');
    expect(out.notes.join(' ')).toContain('event handler');
    expect(sanitizeCustomHtml('<a href="javascript:alert(1)">x</a>').html).not.toContain('javascript');
  });

  it('keeps inline svg but not a script smuggled inside it', () => {
    const ok = sanitizeCustomHtml('<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="red"/></svg>');
    expect(ok.html).toContain('<svg');
    expect(ok.html).toContain('<circle');
    const bad = sanitizeCustomHtml('<svg><script>alert(1)</script></svg>');
    expect(bad.html).not.toContain('script');
  });

  it('rejects external resources but allows inline image data', () => {
    expect(sanitizeCustomHtml('<img src="https://cdn.test/a.png">').html).not.toContain('https');
    const inline = sanitizeCustomHtml('<img src="data:image/png;base64,iVBORw0KGgo=">');
    expect(inline.html).toContain('data:image/png');
  });

  it('preserves data-r1-id semantic identities and rejects malformed ones', () => {
    // Phase 2: stable cross-slide element identity must survive sanitization.
    expect(sanitizeCustomHtml('<h1 data-r1-id="title-main">Hi</h1>').html)
      .toBe('<h1 data-r1-id="title-main">Hi</h1>');
    expect(sanitizeCustomHtml('<div data-r1-id="javascript:alert(1)">x</div>').html).toBe('<div>x</div>');
    expect(sanitizeCustomHtml('<div data-r1-id="">x</div>').html).toBe('<div>x</div>');
    expect(sanitizeCustomHtml('<div data-r1-idx="title-main">x</div>').html).toBe('<div>x</div>');
  });

  it('drops the closing tag when the element itself is disallowed', () => {    // Regression (live QA): <button>Go</button> sanitized to `Go</button>` —
    // a stray closer with no opener. Unwrapping keeps the content only.
    expect(sanitizeCustomHtml('<button id="b">Go</button>').html).toBe('Go');
    const again = sanitizeCustomHtml('Go');
    expect(again.html).toBe('Go');
    expect(again.notes).toHaveLength(0);
  });

  it('is stable: sanitizing twice changes nothing', () => {
    const first = sanitizeCustomHtml('<DIV class="a"><br><span>hi &amp; bye</span></DIV>');
    const second = sanitizeCustomHtml(first.html);
    expect(second.html).toBe(first.html);
    expect(second.notes).toHaveLength(0);
  });
});

describe('css scoping', () => {
  it('scopes ordinary selectors to the block as a CLASS selector', () => {
    // Live QA regression: the scope was emitted as a type selector
    // (`r1cc-el-1 .bar`), which matches nothing — the renderers put the scope
    // on a className. Authored CSS was silently inert.
    expect(sanitizeCustomCss('.bar{color:red}', scope).css).toBe(`.${scope} .bar{color:red}`);
  });

  it('upgrades a legacy dotless scoped selector in place', () => {
    const legacy = `${scope} .bar{color:red}`;
    expect(sanitizeCustomCss(legacy, scope).css).toBe(`.${scope} .bar{color:red}`);
    // Still idempotent afterwards.
    expect(sanitizeCustomCss(`.${scope} .bar{color:red}`, scope).css).toBe(`.${scope} .bar{color:red}`);
  });

  it('is idempotent, so a stored stylesheet is never re-prefixed', () => {
    const once = sanitizeCustomCss('.bar{color:red}', scope).css;
    expect(sanitizeCustomCss(once, scope).css).toBe(once);
    const media = sanitizeCustomCss('@media (min-width:0px){.bar{color:red}}', scope).css;
    expect(sanitizeCustomCss(media, scope).css).toBe(media);
  });

  it('retargets root-ish selectors that have no meaning inside a block', () => {
    expect(scopeSelector(':root', scope)).toBe(`.${scope} *`);
    expect(scopeSelector('body', scope)).toBe(`.${scope} *`);
  });

  it('removes remote and executable css', () => {
    expect(sanitizeCustomCss('@import url("https://x.test/a.css");', scope).css).toBe('');
    expect(sanitizeCustomCss('.a{background:url(https://x.test/i.png)}', scope).css).toContain('none');
    expect(sanitizeCustomCss('.a{width:expression(alert(1))}', scope).css).toBe(`.${scope} .a{}`);
  });
});

describe('behaviour policy', () => {
  it('accepts ordinary interaction code', () => {
    expect(checkCustomJs("document.querySelectorAll('.dot').forEach(function(d,i){d.style.opacity=i%2?1:.4;});").ok).toBe(true);
  });

  it('rejects network, storage, eval and frame escapes', () => {
    for (const bad of [
      "fetch('/data.json')",
      "new XMLHttpRequest()",
      "new WebSocket('wss://x')",
      "eval('1+1')",
      'localStorage.setItem("a","b")',
      'document.cookie',
      'window.parent.location = "https://x"',
      "import('./m.js')",
    ]) {
      expect(checkCustomJs(bad).ok, bad).toBe(false);
    }
  });

  it('reports a syntax error instead of storing broken code', () => {
    const res = checkCustomJs('function ( {');
    expect(res.ok).toBe(false);
    expect(res.errors.join(' ')).toContain('syntax error');
  });

  it('does not flag ordinary prose in a comment or string', () => {
    expect(checkCustomJs('// the top row is the header\nvar t = "parent slide";').ok).toBe(true);
  });
});

describe('sanitizeCustomCode', () => {
  it('stores a sanitized, scoped, canonical block', () => {
    const res = sanitizeCustomCode(
      { html: '<div class="bar"><script>alert(1)</script></div>', css: '.bar{color:red}', js: 'var a=1;' },
      scope,
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.html).toBe('<div class="bar"></div>');
    expect(res.value.css).toBe(`.${scope} .bar{color:red}`);
    expect(res.value.js).toBe('var a=1;');
    expect(isCanonicalCustomCode(res.value, scope)).toBe(true);
  });

  it('fails the whole payload when the script is not allowed', () => {
    const res = sanitizeCustomCode({ html: '<p>x</p>', css: '', js: "fetch('/secret')" }, scope);
    expect(res.ok).toBe(false);
  });

  it('rejects non-string and unknown fields', () => {
    expect(sanitizeCustomCode({ html: 5 }, scope).ok).toBe(false);
    expect(sanitizeCustomCode({ html: '', css: '', js: '', eval: 'x' }, scope).ok).toBe(false);
  });
});

describe('sandbox runtime', () => {
  it('builds an offline, self-contained document that exposes the slide api', () => {
    const html = buildCustomCodeSandbox({
      code: { html: '<div class="bar"></div>', css: '.bar{color:red}', js: 'r1cc.next();' },
      scope,
      slideIndex: 2,
      total: 7,
      title: 'Deck',
    });
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('goTo: function (i)');
    expect(html).toContain('slideIndex = 2');
    expect(html).toContain('r1cc.next();');
    // Navigation is a message to the host, not a frame reference: a sandboxed
    // runtime has no same-origin access.
    expect(html).toContain('postMessage');
    expect(html).not.toContain('parent.location');
    // The block's own CSS is applied inside the sandbox document.
    expect(html).toContain('.bar{color:red}');
  });
});
