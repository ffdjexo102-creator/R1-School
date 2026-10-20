// ─── Agent-path code formatting (code-format.ts) ─────────────────────────────
import { describe, expect, it } from 'vitest';
import {
  formatAgentCode,
  formatCssBlock,
  formatHtmlBlock,
  formatJsBlock,
} from './code-format';

describe('formatHtmlBlock', () => {
  it('lifts compact block markup into one element per line', () => {
    expect(formatHtmlBlock('<section><h1>Title</h1><p>Body</p></section>')).toBe(
      '<section>\n  <h1>Title</h1>\n  <p>Body</p>\n</section>',
    );
  });

  it('breaks between block siblings with no authored whitespace', () => {
    expect(formatHtmlBlock('<ul><li>a</li><li>b</li></ul>')).toBe(
      '<ul>\n  <li>a</li>\n  <li>b</li>\n</ul>',
    );
  });

  it('keeps inline runs byte-exact (no break is ever inserted around inline content)', () => {
    const inline = '<div class="a">x</div>';
    expect(formatHtmlBlock(inline)).toBe(inline);
    const run = '<p>a <em>b</em> c<b> d</b></p>';
    expect(formatHtmlBlock(run)).toBe(run);
    expect(formatHtmlBlock('<b>hot</b> <i>cold</i>')).toBe('<b>hot</b> <i>cold</i>');
  });

  it('preserves authored line breaks as canonical breaks with indent', () => {
    const authored = '<section>\n  <h1>Title</h1>\n  <p>Body</p>\n</section>';
    expect(formatHtmlBlock(authored)).toBe(authored);
    expect(formatHtmlBlock('<ul>\n<li>a</li>\n<li>b</li>\n</ul>')).toBe(
      '<ul>\n  <li>a</li>\n  <li>b</li>\n</ul>',
    );
  });

  it('is idempotent on mixed documents (replay stability)', () => {
    const doc = '<section><h1>Deck</h1><ul><li>One</li><li>Two <em>and</em> a half</li></ul></section>';
    const once = formatHtmlBlock(doc);
    expect(formatHtmlBlock(once)).toBe(once);
    expect(once).not.toBe(doc); // it actually lifted the compact form
  });

  it('keeps <pre> and <textarea> content strictly verbatim', () => {
    const src = '<div>\n<pre>a\n   b   c</pre>\n</div>';
    const out = formatHtmlBlock(src);
    expect(out).toBe('<div>\n  <pre>a\n   b   c</pre>\n</div>');
    expect(formatHtmlBlock(out)).toBe(out);
    const ta = '<label><textarea>a\n  b</textarea></label>';
    expect(formatHtmlBlock(ta)).toBe(ta);
  });

  it('leaves inline svg untouched and unaffected by depth accounting', () => {
    const svg = '<figure><svg viewBox="0 0 10 10"><g><path d="M0 0h8"/><circle cx="4" cy="4" r="2"/></g></svg><figcaption>Note</figcaption></figure>';
    const out = formatHtmlBlock(svg);
    expect(out).toContain('<path d="M0 0h8"/>');
    expect(out.split('\n').length).toBeGreaterThan(2);
    expect(out).toBe(formatHtmlBlock(out));
  });

  it('returns unbalanced markup unchanged instead of reflowing blind', () => {
    expect(formatHtmlBlock('<div><p>unclosed')).toBe('<div><p>unclosed');
    expect(formatHtmlBlock('</div>')).toBe('</div>');
    expect(formatHtmlBlock('<div/>')).toBe('<div/>');
  });

  it('keeps text nodes, attributes and tag spelling byte-exact', () => {
    const src = '<a href="https://x.test" target="_blank">Click &amp; go</a>';
    expect(formatHtmlBlock(src)).toBe(src);
  });
});

describe('formatCssBlock', () => {
  it('prints one declaration per line in canonical K&R form', () => {
    expect(formatCssBlock('h1{color:red;font-size:2rem}')).toBe(
      'h1 {\n  color: red;\n  font-size: 2rem;\n}',
    );
  });

  it('separates top-level rules with one blank line', () => {
    const out = formatCssBlock('.a{color:red}.b{color:blue}');
    expect(out).toBe('.a {\n  color: red;\n}\n\n.b {\n  color: blue;\n}');
  });

  it('normalizes prop/value spacing without touching the value', () => {
    expect(formatCssBlock('.a{margin:0   auto}')).toBe('.a {\n  margin: 0 auto;\n}');
  });

  it('keeps url(data:…;base64,…) as one declaration', () => {
    const css = '.i{background:url(data:image/png;base64,QkE+PT0=) no-repeat}';
    const out = formatCssBlock(css);
    expect(out).toBe('.i {\n  background: url(data:image/png;base64,QkE+PT0=) no-repeat;\n}');
  });

  it('keeps braces and semicolons inside strings and values intact', () => {
    expect(formatCssBlock('.q{content:"a;b{c}"}')).toBe('.q {\n  content: "a;b{c}";\n}');
    const fn = '.g{background:linear-gradient(to right, #fff, #000)}';
    expect(formatCssBlock(fn)).toBe(
      '.g {\n  background: linear-gradient(to right, #fff, #000);\n}',
    );
  });

  it('indents nested at-rules and keyframe steps', () => {
    expect(formatCssBlock('@keyframes fade{from{opacity:0}to{opacity:1}}')).toBe(
      '@keyframes fade {\n  from {\n    opacity: 0;\n  }\n  to {\n    opacity: 1;\n  }\n}',
    );
    const mq = formatCssBlock('@media(max-width:600px){.a{color:red}}');
    expect(mq).toBe('@media(max-width:600px) {\n  .a {\n    color: red;\n  }\n}');
  });

  it('preserves comments', () => {
    expect(formatCssBlock('/* header */.a{color:red}')).toBe(
      '/* header */\n.a {\n  color: red;\n}',
    );
    const banner = '/* banner\n   detail */\n.a{color:red}';
    const once = formatCssBlock(banner);
    expect(once).toBe('/* banner\n   detail */\n.a {\n  color: red;\n}');
    expect(formatCssBlock(once)).toBe(once);
  });

  it('re-anchors a multi-line comment at the block indent, idempotently', () => {
    const src = '.a {\n  /*\n   * note\n   */\n  color: red;\n}';
    const once = formatCssBlock(src);
    expect(once).toBe('.a {\n  /*\n  * note\n  */\n  color: red;\n}');
    // A second pass strips exactly the indent the first pass added; before
    // that normalization each replay grew the comment block by one level.
    expect(formatCssBlock(once)).toBe(once);
  });

  it('is idempotent for a comment authored with no continuation indent', () => {
    const once = formatCssBlock('.a{/* note\nbody */color:red}');
    expect(once).toBe('.a {\n  /* note\n  body */\n  color: red;\n}');
    expect(formatCssBlock(once)).toBe(once);
  });

  it('returns stylistically broken CSS unchanged (fault tolerance)', () => {
    expect(formatCssBlock('.a{color:red')).toBe('.a{color:red');
    expect(formatCssBlock('/* unterminated')).toBe('/* unterminated');
    expect(formatCssBlock('}')).toBe('}');
    expect(formatCssBlock('')).toBe('');
  });

  it('is idempotent (replay stability)', () => {
    const sheet =
      '.a{color:red;}\n.b{font-size:1.2rem;background:url(data:image/png;base64,AA==)} @keyframes spin{to{transform:rotate(360deg)}}';
    const once = formatCssBlock(sheet);
    expect(formatCssBlock(once)).toBe(once);
  });

  it('never produces a one-line stylesheet for a multi-rule sheet', () => {
    const once = formatCssBlock('.a{color:red}.b{color:blue}.c{margin:1rem}');
    expect(once.split('\n').length).toBeGreaterThan(3);
  });
});

describe('formatJsBlock', () => {
  const compact = [
    'let clicks=0;let active=false;',
    'const btn=document.getElementById("next");',
    'const label=document.getElementById("label");',
    'function update(){label.textContent="Next "+clicks;}',
    'function step(){clicks++;if(clicks>3){clicks=0;}active=!active;btn.classList.toggle("on",active);update();}',
    'btn.addEventListener("click",step);update();',
  ].join('');

  it('leaves legitimately short scripts untouched', () => {
    expect(formatJsBlock('x();')).toBe('x();');
    expect(formatJsBlock('if(a){b()}')).toBe('if(a){b()}');
  });

  it('keeps authored multi-line scripts byte-exact even when long', () => {
    const authored = `${compact}\n// authored layout stays`;
    expect(formatJsBlock(authored)).toBe(authored);
  });

  it('reflows a long one-line script at statement boundaries', () => {
    const out = formatJsBlock(compact);
    expect(out).not.toBe(compact);
    expect(out.split('\n').length).toBeGreaterThan(8);
    expect(out).toContain('function update() {');
    expect(out).toContain('label.textContent="Next "+clicks;');
    expect(out).toContain('if(clicks>3) {');
    // compile-guard equivalent assertion happens below via reflow sanity:
    expect(formatJsBlock(out)).toBe(out); // reflowed output has newlines → stable
  });

  it('never breaks a `for (;…;…)` header', () => {
    const src = 'let total=0;for(let i=0;i<50;i++){let row=document.createElement("div");row.textContent="Row "+i;row.dataset.index=String(i);document.getElementById("rows").appendChild(row);total+=i;}let pad="0123456789012345678901234567890123456789012345678901234567890123456789";console.log("total",total,pad);';
    const out = formatJsBlock(src);
    expect(out).toContain('for(let i=0;i<50;i++) {');
    const forLine = out.split('\n').find((line) => line.includes('for(let'));
    expect(forLine?.includes(';')).toBe(true);
  });

  it('keeps strings, template literals and comments as authored', () => {
    const src = [
      'let ui=[];',
      'const body=document.getElementById("body");',
      'const tmpl=";;;{};;";',
      'let msg=";;;";',
      'const hero=document.createElement("section");hero.innerHTML="<b>a;b{c}</b>";',
      'for(const cell of ui){cell.textContent=";};";}',
      'const tpl=`a;b{c}${ui.length};d`;',
      'function paint(){for(const cell of ui){cell.className="x ";}}',
      'paint();console.log(tmpl,msg,tpl,hero,ui);',
    ].join('');
    expect(src.length).toBeGreaterThan(240);
    const out = formatJsBlock(src);
    expect(out).not.toBe(src);
    expect(out).toContain('const tmpl=";;;{};;";');
    expect(out).toContain('const tpl=`a;b{c}${ui.length};d`;');
    expect(out).toContain('cell.textContent=";};";');
  });

  it('falls back to the original when reflow would break regex literals', () => {
    const src = 'const cache={};const cleaner=function(raw){return raw.replace(/\\{;\\}/g,";").replace(/\\s+/g," ")};const list=["a;;;b","c"];for(const item of list){cache[item]=cleaner(item);}console.log(cache["a;;;b"]);';
    expect(formatJsBlock(src)).toBe(src);
  });

  it('falls back to the original when the scan fails (unclosed string)', () => {
    const unclosed = `${compact.slice(0, 250)}let broken="abc;`;
    expect(formatJsBlock(unclosed)).toBe(unclosed);
  });

  it('falls back to the original when the reflowed script does not compile', () => {
    // A regex containing `}` at paren depth 0 splits the literal → syntax error.
    const src = 'let out="";out=out.replace(/\\};/g,"s");out+=out.repeat(6);const esc=/[;{}]+/g;let parts=out.split(esc);parts=parts.filter(function(p){return p.length>0});console.log(parts.join("-"));';
    expect(formatJsBlock(src)).toBe(src);
  });

  it('never produces a one-line script for a long input', () => {
    expect(formatJsBlock(compact).split('\n').length).toBeGreaterThan(6);
  });
});

describe('formatAgentCode', () => {
  it('formats each language and coerces missing fields to empty strings', () => {
    const out = formatAgentCode({ html: '<div><p>a</p></div>', css: '.a{color:red}', js: null });
    expect(out.html).toBe('<div>\n  <p>a</p>\n</div>');
    expect(out.css).toBe('.a {\n  color: red;\n}');
    expect(out.js).toBe('');
    expect(formatAgentCode({})).toEqual({ html: '', css: '', js: '' });
  });

  it('never collapses a member onto a single line when it came in multiline', () => {
    const payload = {
      html: '<section>\n<h1>A</h1>\n<p>B</p>\n</section>',
      css: '.a {\n  color: red;\n}',
      js: 'let a=1;\nlet b=2;',
    };
    const out = formatAgentCode(payload);
    expect(out.html.split('\n').length).toBeGreaterThan(1);
    expect(out.css.split('\n').length).toBeGreaterThan(1);
    expect(out.js.split('\n').length).toBeGreaterThan(1);
  });
});
