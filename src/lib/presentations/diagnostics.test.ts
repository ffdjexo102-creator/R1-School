import { describe, expect, it } from 'vitest';
import { analyzeSlideSource, countBySeverity, positionOf, sortDiagnostics, SOURCE_FILES } from './diagnostics';
import { slideSourceScope } from './custom-code';

const scope = slideSourceScope('slide-1');

describe('positionOf', () => {
  it('maps character offsets to 1-based line and column', () => {
    const text = 'one\ntwo\nthree';
    expect(positionOf(text, 0)).toEqual({ line: 1, column: 1 });
    expect(positionOf(text, 4)).toEqual({ line: 2, column: 1 });
    expect(positionOf(text, 9)).toEqual({ line: 3, column: 2 });
  });

  it('clamps an offset past the end to the last line', () => {
    expect(positionOf('a\nb', 999)).toEqual({ line: 2, column: 2 });
  });
});

describe('analyzeSlideSource', () => {
  it('reports no diagnostics for clean source', () => {
    const res = analyzeSlideSource(
      { html: '<h1 data-r1-id="title">Hello</h1>', css: '.title{color:#065f46}', js: "var a = 1;" },
      scope,
    );
    expect(res.diagnostics).toEqual([]);
    expect(res.blocked).toBe(false);
    expect(res.sanitized).not.toBeNull();
  });

  it('points a JavaScript policy violation at its real line and column', () => {
    const js = 'var a = 1;\nvar b = 2;\nfetch("/api/leak");\n';
    const res = analyzeSlideSource({ html: '', css: '', js }, scope);
    const hit = res.diagnostics.find((d) => d.file === 'js' && /Unsafe operation/.test(d.message));
    expect(hit).toBeDefined();
    expect(hit?.line).toBe(3);
    expect(hit?.column).toBe(1);
    expect(hit?.precise).toBe(true);
    expect(hit?.blocking).toBe(true);
    expect(res.blocked).toBe(true);
  });

  it('locates every banned global, not just the first', () => {
    const res = analyzeSlideSource({ html: '', css: '', js: 'fetch("a");\neval("b");\n' }, scope);
    const hits = res.diagnostics.filter((d) => /Unsafe operation/.test(d.message));
    expect(hits).toHaveLength(2);
    expect(hits.map((h) => h.line)).toEqual([1, 2]);
    expect(hits[0].message).toContain('fetch');
    expect(hits[1].message).toContain('eval');
  });

  it('reports a syntax error without inventing a position', () => {
    const res2 = analyzeSlideSource({ html: '', css: '', js: 'function ( {' }, scope);
    const err = res2.diagnostics.find((d) => /syntax error/i.test(d.message));
    expect(err).toBeDefined();
    expect(err?.severity).toBe('error');
    // V8 gives us no line, so we must not claim one.
    expect(err?.precise).toBe(false);
    expect(res2.blocked).toBe(true);
  });

  it('locates a closing script tag in JavaScript', () => {
    const res3 = analyzeSlideSource({ html: '', css: '', js: 'var a = 1;\n</script>' }, scope);
    const err = res3.diagnostics.find((d) => /closing script tag/i.test(d.message));
    expect(err?.line).toBe(2);
    expect(err?.precise).toBe(true);
  });

  it('points a dropped <script> warning at the tag', () => {
    const res4 = analyzeSlideSource({ html: '<div><script>alert(1)</script></div>', css: '', js: '' }, scope);
    const warn = res4.diagnostics.find((d) => /dropped <script>/.test(d.message));
    expect(warn?.severity).toBe('warning');
    expect(warn?.file).toBe('html');
    expect(warn?.precise).toBe(true);
    expect(warn?.blocking).toBe(false);
  });

  it('does not claim a position when a sanitizer note is ambiguous', () => {
    // Two scripts produce two identical notes, and neither note says which
    // occurrence it refers to — so neither may claim a line.
    const html = '<script>a</script><script>b</script>';
    const res5 = analyzeSlideSource({ html, css: '', js: '' }, scope);
    const warns = res5.diagnostics.filter((d) => /dropped <script>/.test(d.message));
    expect(warns).toHaveLength(2);
    expect(warns.every((w) => w.precise === false)).toBe(true);
  });

  it('keeps markup warnings visible even when JavaScript blocks the write', () => {
    const res7 = analyzeSlideSource({ html: '<div><script>x</script></div>', css: '', js: 'eval("y")' }, scope);
    expect(res7.blocked).toBe(true);
    expect(res7.diagnostics.some((d) => /dropped <script>/.test(d.message))).toBe(true);
  });

  it('attributes an over-limit field to that file and blocks the write', () => {
    const res6 = analyzeSlideSource({ html: '', css: 'a'.repeat(60_001), js: '' }, scope);
    const err = res6.diagnostics.find((d) => d.file === 'css' && /limit for slide source/.test(d.message));
    expect(err).toBeDefined();
    expect(err?.blocking).toBe(true);
    expect(res6.sanitized).toBeNull();
  });

  it('agrees with the sanitizer about whether a write is allowed', () => {
    // The Problems panel and the Apply path must never disagree.
    const clean = analyzeSlideSource({ html: '<p>ok</p>', css: '', js: '' }, scope);
    expect(clean.blocked).toBe(clean.sanitized === null);
    const hostile = analyzeSlideSource({ html: '<p>ok</p>', css: '', js: 'eval("x")' }, scope);
    expect(hostile.blocked).toBe(hostile.sanitized === null);
  });
});

describe('analyzeSlideSource on pasted documents', () => {
  const document = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><style>h1{color:red}</style></head>
<body><div class="hero"><h1>Hello</h1><p>World</p></div></body>
</html>`;

  it('accepts a full document and keeps the body', () => {
    const res = analyzeSlideSource({ html: document, css: '', js: '' }, scope);
    expect(res.blocked).toBe(false);
    expect(res.sanitized).not.toBeNull();
    expect(res.sanitized?.html).toContain('<h1>Hello</h1>');
    expect(res.sanitized?.html).not.toContain('<!DOCTYPE');
    // Warnings describe what the allowlist dropped; they never block Apply.
    expect(res.diagnostics.some((d) => /dropped <style>/.test(d.message))).toBe(true);
    expect(res.diagnostics.every((d) => !d.blocking)).toBe(true);
  });

  it('blocks a draft whose markup the allowlist refused entirely', () => {
    const res = analyzeSlideSource({ html: '<iframe src="https://evil.test"></iframe>', css: '', js: '' }, scope);
    expect(res.sanitized).toBeNull();
    expect(res.blocked).toBe(true);
    const err = res.diagnostics.find((d) => /None of your HTML survived sanitization/.test(d.message));
    expect(err?.severity).toBe('error');
    expect(err?.blocking).toBe(true);
    expect(err?.file).toBe('html');
  });

  it('treats a cleared field as an explicit clear, not erasure', () => {
    const res = analyzeSlideSource({ html: '', css: '', js: '' }, scope);
    expect(res.blocked).toBe(false);
    expect(res.sanitized).not.toBeNull();
    expect(res.sanitized?.html).toBe('');
  });

  it('keeps blocked and sanitized agreeing for every pasted shape', () => {
    for (const html of [document, '', '   ', '<iframe src="x"></iframe>', '<div class="a"><h1>Partial']) {
      const res = analyzeSlideSource({ html, css: '', js: '' }, scope);
      expect(res.blocked).toBe(res.sanitized === null);
    }
  });
});

describe('diagnostic ordering and counts', () => {
  it('sorts errors before warnings and groups by position', () => {
    const res = analyzeSlideSource(
      { html: '<div><script>x</script></div>', css: '', js: 'var a;\neval("x");\n' },
      scope,
    );
    const sorted = sortDiagnostics(res.diagnostics);
    const { errors, warnings } = countBySeverity(sorted);
    expect(errors).toBeGreaterThan(0);
    expect(warnings).toBeGreaterThan(0);
    const firstWarning = sorted.findIndex((d) => d.severity === 'warning');
    const lastError = sorted.map((d) => d.severity).lastIndexOf('error');
    expect(lastError).toBeLessThan(firstWarning);
  });

  it('names the virtual IDE files it maps onto', () => {
    expect(SOURCE_FILES).toEqual({ html: 'index.html', css: 'styles.css', js: 'script.js' });
  });
});
