// ─── M10 custom HTML/CSS/JS blocks ───────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import {
  ERASED_SCENE_ERROR,
  boundAnimationLoops,
  buildCustomCodeSandbox,
  checkCustomJs,
  customCodeScope,
  erasedScene,
  hiddenRootDeclaration,
  holdRevealEndState,
  isCanonicalCustomCode,
  sanitizeCustomCode,
  sanitizeCustomCss,
  sanitizeCustomHtml,
  scopeSelector,
  stripDocTypes,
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

describe('animation loop policy', () => {
  // Bug A regression: an authored `infinite` iteration count replays the
  // keyframes for as long as the slide is on screen — in Present mode that is
  // "the animations reach their final state and start over, endlessly".
  it('bounds an unbounded loop in the animation shorthand', () => {
    const res = boundAnimationLoops('.scene .reveal{animation: reveal-up 0.6s ease-out infinite}');
    expect(res.bounded).toBe(1);
    expect(res.css).toBe('.scene .reveal{animation: reveal-up 0.6s ease-out 1 forwards}');
    expect(res.css).not.toMatch(/\binfinite\b/);
  });

  it('holds the end state so a bounded reveal does not vanish', () => {
    // Without a fill mode a single iteration snaps back to the pre-animation
    // state the moment it ends — the content would flash then disappear.
    const both = boundAnimationLoops('.r{animation:reveal .6s ease-out infinite both}');
    expect(both.css).toBe('.r{animation:reveal .6s ease-out 1 both}'); // fill the author chose wins
    const important = boundAnimationLoops('.r{animation:lift .5s ease-out infinite !important}');
    expect(important.css).toBe('.r{animation:lift .5s ease-out 1 forwards !important}');
  });

  it('bounds the longhand and every target of a multi-target rule', () => {
    const res = boundAnimationLoops('.a{animation-iteration-count: infinite}.b{animation:spin 2s linear infinite, pulse 1s ease infinite}');
    expect(res.bounded).toBe(3);
    expect(res.css).not.toMatch(/\binfinite\b/);
    expect(res.css).toContain('spin 2s linear 1');
    expect(res.css).toContain('pulse 1s ease 1');
  });

  it('leaves finite animations alone and is idempotent', () => {
    const finite = '.r{animation:reveal .6s ease-out forwards;transition:opacity .2s}';
    const once = boundAnimationLoops(finite);
    expect(once.bounded).toBe(0);
    expect(once.css).toBe(finite);
    expect(boundAnimationLoops(once.css)).toEqual(once);
  });

  it('does not touch the word infinite outside an animation declaration', () => {
    // A keyframe stop can legitimately describe an "infinite" state, and an
    // animation-name may be anything — only iteration counts are bounded.
    const css = '.loop-name{animation-name:infinite-loop}@keyframes infinite-loop{from{opacity:1}}';
    expect(boundAnimationLoops(css)).toEqual({ css, bounded: 0 });
  });

  it('bounds loops the agent authored inside a slide scene', () => {
    const res = boundAnimationLoops('.r1 .title{animation:lift .5s ease-out infinite}');
    expect(res.bounded).toBe(1);
    expect(res.css).toBe('.r1 .title{animation:lift .5s ease-out 1 forwards}');
  });
});

describe('reveal end state (blank-slide prevention)', () => {
  // Bug B regression: `.hero { opacity: 0; animation: rise .8s }` plays once and
  // then snaps back to `opacity: 0` — the slide paints, then empties. Static
  // inspection passes and a measurement taken mid-animation still sees content.
  it('holds the end state when the animated rule starts hidden', () => {
    const res = holdRevealEndState('.hero{opacity:0;animation:rise .8s ease-out}');
    expect(res.repaired).toBe(1);
    expect(res.css).toBe('.hero{opacity:0;animation:rise .8s ease-out forwards}');
  });

  it('repairs visibility-hidden and every item of a multi-target shorthand', () => {
    const res = holdRevealEndState('.a{visibility:hidden;animation:fade 1s, slide 2s}');
    expect(res.css).toContain('fade 1s forwards');
    expect(res.css).toContain('slide 2s forwards');
  });

  it('completes longhand animation with an explicit fill mode', () => {
    const res = holdRevealEndState('.a{opacity:0;animation-name:rise;animation-duration:.8s}');
    expect(res.css).toContain('animation-fill-mode: forwards');
  });

  it('leaves a visible element and an existing fill mode untouched', () => {
    const visible = '.a{opacity:1;animation:rise .8s}';
    expect(holdRevealEndState(visible)).toEqual({ css: visible, repaired: 0 });
    const held = '.a{opacity:0;animation:rise .8s both}';
    expect(holdRevealEndState(held)).toEqual({ css: held, repaired: 0 });
    const backwards = '.a{opacity:0;animation:rise .8s backwards}';
    expect(holdRevealEndState(backwards).css).toBe('.a{opacity:0;animation:rise .8s both}');
  });

  it('never rewrites a keyframe step and is idempotent', () => {
    const css = '.hero{opacity:0;animation:rise .8s}@keyframes rise{from{opacity:0}to{opacity:1}}';
    const once = holdRevealEndState(css);
    expect(once.css).toContain('@keyframes rise{from{opacity:0}to{opacity:1}}');
    const twice = holdRevealEndState(once.css);
    expect(twice.css).toBe(once.css);
    expect(twice.repaired).toBe(0);
  });
});

describe('hidden slide root detection', () => {
  it('finds a root that hides itself permanently', () => {
    expect(hiddenRootDeclaration('.scene{opacity:0}')).toBe('opacity: 0');
    expect(hiddenRootDeclaration('body{display:none}')).toBe('display: none');
    expect(hiddenRootDeclaration('.r1s-slide-a1{visibility:hidden}')).toBe('visibility: hidden');
  });

  it('accepts a hidden root that an animation reveals', () => {
    expect(hiddenRootDeclaration('.scene{opacity:0;animation:rise 1s forwards}')).toBeNull();
  });

  it('ignores non-root selectors and keyframe steps', () => {
    expect(hiddenRootDeclaration('.caption{opacity:0}')).toBeNull();
    expect(hiddenRootDeclaration('@keyframes rise{from{opacity:0}}')).toBeNull();
    expect(hiddenRootDeclaration('.scene-title{opacity:0}')).toBeNull();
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

  it('tolerates strict-CSP EvalError on Function() while still blocking forbidden APIs', () => {
    const origFunction = globalThis.Function;
    function MockCspBlockedFunction() {
      throw new EvalError("Evaluating a string as JavaScript violates Content Security Policy 'unsafe-eval'");
    }
    globalThis.Function = MockCspBlockedFunction as unknown as FunctionConstructor;
    try {
      expect(checkCustomJs('var ready = 1;').ok).toBe(true);
      expect(checkCustomJs("fetch('https://evil.example')").ok).toBe(false);
    } finally {
      globalThis.Function = origFunction;
    }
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

describe('pasted HTML documents', () => {
  const document = `<!DOCTYPE html>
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

  it('keeps the body of a full document, doctype and all', () => {
    const out = sanitizeCustomHtml(document);
    expect(out.html).toContain('<div class="hero"><h1>Hello</h1><p>World</p></div>');
    // The document shell is not slide markup, and a fragment cannot carry a
    // doctype: it is dropped, never stored as the whole scene.
    expect(out.html).not.toContain('<!DOCTYPE');
    expect(out.html).not.toContain('<meta');
    expect(out.html).not.toContain('<html');
    expect(out.html).not.toContain('<body');
    // What the allowlist refuses with its content is still reported, honestly.
    expect(out.notes).toContain('dropped <style> element');
    expect(out.notes).toContain('dropped <script> element');
  });

  it('a void element does not swallow the rest of the document', () => {
    // Regression: <meta> is void, so it never closes. Skipping until a closer
    // that never arrives used to discard everything after it — which for a
    // pasted document meant the entire body.
    const out = sanitizeCustomHtml('<html><head><meta charset="utf-8"></head><body><p>Hi</p></body></html>');
    expect(out.html).toBe('<p>Hi</p>');
    expect(out.notes).toContain('dropped <meta> element');
  });

  it('strips the doctype declaration itself', () => {
    expect(sanitizeCustomHtml('<!DOCTYPE html><p>Hi</p>').html).toBe('<p>Hi</p>');
    expect(stripDocTypes('<!DOCTYPE html>\n<p>Hi</p>')).toBe('<p>Hi</p>');
    expect(stripDocTypes('<!DOCTYPE html>\n')).toBe('');
    expect(stripDocTypes('<p>not a declaration</p>')).toBe('<p>not a declaration</p>');
  });

  it('is stable: sanitizing the result again changes nothing', () => {
    const once = sanitizeCustomHtml(document).html;
    expect(sanitizeCustomHtml(once).html).toBe(once);
    expect(isCanonicalCustomCode({ html: once, css: '', js: '' }, scope)).toBe(true);
  });

  it('leaves an incomplete document intact rather than truncating it', () => {
    expect(sanitizeCustomHtml('<div class="a"><h1>Partial').html).toBe('<div class="a"><h1>Partial');
  });
});

describe('erasedScene guard', () => {
  it('fires only when markup was written and none of it survived', () => {
    expect(erasedScene('<iframe src="https://evil.test"></iframe>', '')).toBe(true);
    expect(erasedScene('<!DOCTYPE html>\n', '')).toBe(true);
    expect(erasedScene('  ', '')).toBe(false); // an explicit clear is not erasure
    expect(erasedScene('', '')).toBe(false);
    expect(erasedScene('<iframe></iframe>', '<p>kept</p>')).toBe(false);
    expect(erasedScene(undefined, '')).toBe(false);
  });

  it('names the reason without promising an empty scene', () => {
    expect(ERASED_SCENE_ERROR).toMatch(/None of your HTML survived sanitization/);
    expect(ERASED_SCENE_ERROR).toMatch(/the slide is untouched/);
  });
});
