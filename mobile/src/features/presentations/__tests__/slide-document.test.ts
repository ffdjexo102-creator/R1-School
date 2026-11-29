/**
 * Slide document assembly — size guards and breakout escaping.
 *
 * Generated slides are untrusted, unbounded HTML/CSS/JS that the phone hands
 * to a WebView (rather than the web app's sandboxed iframe), so the two
 * safety-critical behaviours are pinned here: a `</script>` in slide JS must
 * not terminate the wrapper tag, and an implausibly large slide is reported
 * instead of being previewed.
 */

import { describe, expect, it } from '@jest/globals';

import {
  buildSlideDocument,
  byteLength,
  escapeHtml,
  escapeScriptBody,
  escapeStyleBody,
  excerpt,
  MAX_SLIDE_SOURCE_BYTES,
  resolveSlideBackground,
  slidePayloadSizeReport,
  sourceSizeReport,
  stripMarkup,
} from '../slide-document';

describe('byteLength', () => {
  it('counts ASCII, two-, three- and four-byte characters correctly', () => {
    expect(byteLength('abc')).toBe(3);
    expect(byteLength('é')).toBe(2); // Latin-1 letter → 2 bytes
    expect(byteLength('ع')).toBe(2); // Arabic is 2 bytes in UTF-8, not 3
    expect(byteLength('🎓')).toBe(4); // emoji surrogate pair
  });
});

describe('escaping', () => {
  it('stops slide JS from closing the wrapper script tag', () => {
    // The wrapper adds exactly one `<script>`; any `</script>` inside the body
    // would close it early and let the remainder inject markup.
    expect(escapeScriptBody('a</script><script>alert(1)')).toBe('a<\\/script><script>alert(1)');
    expect(escapeScriptBody('a</script>b</script>c')).toBe('a<\\/script>b<\\/script>c');
  });

  it('closes script tags case-insensitively, normalising the replacement', () => {
    expect(escapeScriptBody('x</ScRiPt>')).toBe('x<\\/script>');
    expect(escapeScriptBody('x</SCRIPT>')).toBe('x<\\/script>');
  });

  it('escapes HTML comments in JS, which can nest and break parsing', () => {
    expect(escapeScriptBody('a<!--b')).toBe('a<\\!--b');
  });

  it('stops slide CSS from closing the wrapper style tag', () => {
    expect(escapeStyleBody('}</style><script>x')).toBe('}<\\/style><script>x');
  });

  it('escapes every markup-significant character in interpolated text', () => {
    expect(escapeHtml('<a href="x" \'y\'> &')).toBe(
      '&lt;a href=&quot;x&quot; &#39;y&#39;&gt; &amp;',
    );
  });
});

describe('buildSlideDocument', () => {
  const parts = { title: 'Deck', html: '<h1>Hi</h1>', css: 'h1{color:red}', js: 'console.log(1)' };

  it('produces a viewport-locked document a WebView can render full-bleed', () => {
    const doc = buildSlideDocument(parts);
    expect(doc.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(doc).toContain('width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover');
    expect(doc).toContain('<h1>Hi</h1>');
    expect(doc).toContain('h1{color:red}');
    expect(doc).toContain('<script>console.log(1)</script>');
  });

  it('defaults to a white full-bleed body', () => {
    expect(buildSlideDocument(parts)).toContain('background:#ffffff');
  });

  it('applies the slide background', () => {
    expect(buildSlideDocument({ ...parts, background: '#101010' })).toContain('background:#101010');
  });

  it('omits the script tag entirely when the slide has no JS', () => {
    expect(buildSlideDocument({ ...parts, js: '' })).not.toContain('<script>');
  });

  it('escapes hostile source and an interpolated title', () => {
    const doc = buildSlideDocument({
      title: '<script>evil()</script>',
      html: '<p>x</p>',
      css: '}</style><script>evil()</script>',
      js: '</script><script>evil()</script>',
    });
    expect(doc).toContain('<title>&lt;script&gt;evil()&lt;/script&gt;</title>');
    expect(doc).not.toContain('}</style>');
    expect(doc).not.toContain('</script><script>evil()');
  });

  it('handles empty parts without throwing', () => {
    expect(() => buildSlideDocument({ html: '', css: '', js: '' })).not.toThrow();
  });

  it('handles canonical server { fill, imageUrl } background objects without throwing', () => {
    const doc = buildSlideDocument({
      ...parts,
      background: { fill: '#FAF7F1', imageUrl: 'https://example.com/bg.jpg' },
    });
    expect(doc).toContain('#FAF7F1');
    expect(doc).toContain('https://example.com/bg.jpg');

    // Malformed non-string values must never throw css.replace errors.
    expect(() =>
      buildSlideDocument({ ...parts, background: 42 as unknown }),
    ).not.toThrow();
    expect(resolveSlideBackground({ fill: '' }).fill).toBe('#ffffff');
    expect(resolveSlideBackground({ imageUrl: 'javascript:alert(1)' }).css).toBe('#ffffff');
  });

  it('renders canonical v3 structured elements[] when slide.source HTML is empty', () => {
    const doc = buildSlideDocument({
      html: '',
      css: '',
      js: '',
      theme: { name: 'R1 Editorial' },
      elements: [
        {
          id: 'el-1',
          kind: 'heading',
          x: 80,
          y: 90,
          w: 800,
          h: 120,
          layerIndex: 1,
          text: {
            paragraphs: [
              {
                align: 'left',
                runs: [{ text: 'Quarterly Review', bold: true, fontSize: 48, color: '#1C1917' }],
              },
            ],
          },
        },
      ],
    });
    expect(doc).toContain('r1-elements-stage');
    expect(doc).toContain('Quarterly Review');
    expect(doc).toContain('--r1-bg:#FAF7F1');
    expect(doc).toContain('--r1-text:#1C1917');
  });
});

describe('slidePayloadSizeReport', () => {
  it('checks oversized structured element payloads as well as HTML source', () => {
    const bigElements = [
      { id: 'e1', kind: 'paragraph', x: 0, y: 0, w: 100, h: 40, layerIndex: 0, data: 'x'.repeat(MAX_SLIDE_SOURCE_BYTES) },
    ];
    const report = slidePayloadSizeReport({ id: 's1', elements: bigElements });
    expect(report.ok).toBe(false);
  });
});

describe('size guard', () => {
  it('accepts a normal slide', () => {
    const report = sourceSizeReport({ html: '<p>hi</p>', css: '', js: '' });
    expect(report).toMatchObject({ ok: true, bytes: 9, limit: MAX_SLIDE_SOURCE_BYTES });
  });

  it('rejects a slide over the per-slide budget', () => {
    const report = sourceSizeReport({ html: 'x'.repeat(MAX_SLIDE_SOURCE_BYTES + 1), css: '', js: '' });
    expect(report.ok).toBe(false);
  });

  it('measures UTF-8 bytes, not code units', () => {
    // 'ع' is 2 bytes but 1 code unit — a limit measured in code units would
    // under-report by 2x for Arabic decks.
    expect(sourceSizeReport({ html: 'ععع', css: '', js: '' }).bytes).toBe(6);
    expect(sourceSizeReport({ html: '🎓', css: '', js: '' }).bytes).toBe(4);
  });
});

describe('plain text for list rows', () => {
  it('drops script, style and tags', () => {
    expect(stripMarkup('<style>a{}</style><script>x()</script><h1>Title</h1>')).toBe('Title');
  });

  it('decodes the common entities React Native cannot render', () => {
    expect(stripMarkup('<p>a&nbsp;&amp;&nbsp;b &lt;c&gt;</p>')).toBe('a & b <c>');
  });

  it('collapses whitespace and trims', () => {
    expect(stripMarkup('  <p> spaced </p>\n\n words </p>')).toBe('spaced words');
  });

  it('excerpts long text with an ellipsis', () => {
    const out = excerpt('<p>'.concat('a'.repeat(300), '</p>'), 20);
    expect(out.endsWith('...')).toBe(true);
    expect(out.length).toBe(22);
    expect(out.startsWith('a'.repeat(19))).toBe(true);
    expect(excerpt('<p>short</p>')).toBe('short');
  });
});

describe('Agency baseline & hybrid overlay rendering', () => {
  it('injects Agency UI Kit classes, scoped slideId root, and hybrid overlay toggle', () => {
    const elements = [
      { id: 'el1', kind: 'caption', x: 40, y: 650, w: 300, h: 40, layerIndex: 0, text: { paragraphs: [{ runs: [{ text: 'Figure 1' }] }] } },
    ];
    const htmlWithOverlay = buildSlideDocument({
      slideId: 's_hero',
      title: 'Briefing',
      html: '<section class="r1-stage"><div class="r1-editorial-grid"><h1 class="r1-title">Energy</h1></div></section>',
      css: '.r1s-s_hero .r1-title { color: #0F172A; }',
      js: '',
      elements,
    });

    expect(htmlWithOverlay).toContain('.r1-canvas-frame');
    expect(htmlWithOverlay).toContain('.r1-editorial-grid');
    expect(htmlWithOverlay).toContain('class="r1s-s_hero r1-stage-root"');
    expect(htmlWithOverlay).toContain('class="r1-elements-overlay"');
    expect(htmlWithOverlay).toContain('Figure 1');

    const htmlWithoutOverlay = buildSlideDocument({
      slideId: 's_hero',
      title: 'Briefing',
      html: '<section class="r1-stage"><h1>Energy</h1></section>',
      css: '',
      js: '',
      elements,
      includeElementsOverlay: false,
    });
    expect(htmlWithoutOverlay).not.toContain('<div class="r1-elements-overlay">');
    expect(htmlWithoutOverlay).not.toContain('Figure 1');
  });
});
