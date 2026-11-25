import { describe, expect, it } from 'vitest';
import {
  auditSlideSourceContrast,
  contrastRatio,
  enforceDocumentContrast,
  parseCssColorValue,
} from './contrast-guard';
import type { Presentation } from './schema';
import { applyTheme, getTheme } from './themes';
import { stageCssVars } from './stage-baseline';

function makeDeck(
  overrides: { theme?: Presentation['theme']; slides?: Presentation['slides'] } = {},
): Presentation {
  return {
    schemaVersion: 1,
    id: 'pres-contrast-1',
    title: 'Editorial Contrast Check',
    ownerId: 'user-1',
    metadata: {
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      version: 1,
    },
    sharing: {
      visibility: 'private',
      linkRole: 'view',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    comments: [],
    theme: overrides.theme ?? getTheme('R1 Editorial'),
    settings: {
      size: { w: 1280, h: 720 },
      snap: { grid: true, guides: true },
    },
    slides: overrides.slides ?? [
      {
        id: 'slide-1',
        name: 'Opening',
        background: { fill: '#FAF7F1' },
        transition: 'fade',
        buildMode: 'auto',
        notes: '',
        hidden: false,
        elements: [],
        groups: [],
      },
    ],
  };
}

describe('contrast-guard & R1 Editorial contrast', () => {
  it('detects and repairs white, rgba, hsl, and pale text on R1 Editorial light canvas', () => {
    const editorial = getTheme('R1 Editorial');
    const source = {
      html: [
        '<section class="slide">',
        '  <h1 class="title">Editorial Headline</h1>',
        '  <p class="rgba-sub">Translucent white subtitle</p>',
        '  <p class="hsl-body">Almost white body copy</p>',
        '  <span style="color:#ffffff">Inline white label</span>',
        '</section>',
      ].join('\n'),
      css: [
        '.slide { background: var(--r1-bg); padding: 64px; }',
        '.title { color: #ffffff; font-size: 64px; }',
        '.rgba-sub { color: rgba(255, 255, 255, 0.85); font-size: 24px; }',
        '.hsl-body { color: hsl(0, 0%, 98%); font-size: 18px; }',
      ].join('\n'),
      js: '',
      sourceVersion: 1,
    };

    const findings = auditSlideSourceContrast(source, {
      themeTokens: editorial.tokens,
      slideBackgroundFill: '#FAF7F1',
    });
    expect(findings.length).toBeGreaterThanOrEqual(4);

    const doc = makeDeck({
      slides: [
        {
          id: 'slide-1',
          name: 'Opening',
          background: { fill: '#FAF7F1' },
          transition: 'fade',
          buildMode: 'auto',
          notes: '',
          hidden: false,
          elements: [],
          source,
          groups: [],
        },
      ],
    });

    const repaired = enforceDocumentContrast(doc, editorial.tokens);
    const afterFindings = auditSlideSourceContrast(repaired.slides[0].source, {
      themeTokens: editorial.tokens,
      slideBackgroundFill: repaired.slides[0].background.fill,
    });
    expect(afterFindings).toEqual([]);
    expect(repaired.slides[0].source?.html).not.toContain('color:#ffffff');

    const bg = parseCssColorValue('#FAF7F1')!;
    const repairedInk = parseCssColorValue(editorial.tokens.text)!;
    expect(contrastRatio(repairedInk, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('repairs white source and native runs when switching from Midnight Executive to R1 Editorial', () => {
    const midnight = getTheme('R1 Midnight Executive');
    const editorial = getTheme('R1 Editorial');

    const darkDeck = makeDeck({
      theme: midnight,
      slides: [
        {
          id: 'slide-1',
          name: 'Hero',
          background: { fill: midnight.tokens.bg },
          transition: 'fade',
          buildMode: 'auto',
          notes: '',
          hidden: false,
          source: {
            html: '<div class="wrap"><h1 class="h" style="color:#ffffff">Annual Impact</h1></div>',
            css: '.h { color: #F8FAFC; font-size: 56px; }',
            js: '',
            sourceVersion: 1,
          },
          elements: [
            {
              id: 'el-1',
              kind: 'heading',
              x: 80,
              y: 80,
              w: 600,
              h: 96,
              rotation: 0,
              layerIndex: 0,
              locked: false,
              hidden: false,
              constraints: {},
              appearance: {},
              text: {
                paragraphs: [
                  {
                    id: 'p-1',
                    runs: [
                      {
                        text: 'Native white heading',
                        weight: 'bold',
                        italic: false,
                        underline: false,
                        color: '#FFFFFF',
                        fontSize: 32,
                      },
                    ],
                  },
                ],
                alignment: 'start',
                lineHeight: 1.2,
                letterSpacing: 0,
                overflow: 'visible',
                autoFit: false,
              },
              metadata: {},
            },
          ],
          groups: [],
        },
      ],
    });

    const switched = applyTheme(darkDeck, editorial);
    expect(switched.theme?.name).toBe('R1 Editorial');

    const slide = switched.slides[0];
    const afterFindings = auditSlideSourceContrast(slide.source, {
      themeTokens: editorial.tokens,
      slideBackgroundFill: slide.background.fill,
    });
    expect(afterFindings).toEqual([]);

    const runColor = slide.elements[0].text?.paragraphs[0]?.runs[0]?.color;
    expect(runColor).toBeTruthy();
    const bgRgb = parseCssColorValue(slide.background.fill)!;
    const fgRgb = parseCssColorValue(runColor)!;
    expect(contrastRatio(fgRgb, bgRgb)).toBeGreaterThanOrEqual(4.5);
  });

  it('preserves intentional white ink inside dark cards and leaves @keyframes untouched', () => {
    const editorial = getTheme('R1 Editorial');
    const css = [
      '.slide { background: #FAF7F1; }',
      '.dark-card { background: #1C1917; border-radius: 16px; }',
      '.dark-card h2 { color: #FFFFFF; font-size: 28px; }',
      '@keyframes shimmer { 0% { color: #ffffff; } 100% { color: #eeeeee; } }',
    ].join('\n');

    const doc = makeDeck({
      slides: [
        {
          id: 'slide-1',
          name: 'Mixed Cards',
          background: { fill: '#FAF7F1' },
          transition: 'fade',
          buildMode: 'auto',
          notes: '',
          hidden: false,
          source: {
            html: '<section class="slide"><div class="dark-card"><h2>Dark Panel</h2></div></section>',
            css,
            js: '',
            sourceVersion: 1,
          },
          elements: [],
          groups: [],
        },
      ],
    });

    expect(
      auditSlideSourceContrast(doc.slides[0].source, {
        themeTokens: editorial.tokens,
        slideBackgroundFill: '#FAF7F1',
      }),
    ).toEqual([]);

    const checked = enforceDocumentContrast(doc, editorial.tokens);
    expect(checked.slides[0].source?.css).toBe(css);
  });

  it('resolves full R1 Editorial tokens in stageCssVars even when doc.theme.tokens is empty', () => {
    const vars = stageCssVars({ name: 'R1 Editorial', tokens: {} });
    const editorial = getTheme('R1 Editorial');
    expect(vars['--r1-bg']).toBe(editorial.tokens.bg);
    expect(vars['--r1-surface']).toBe(editorial.tokens.surface);
    expect(vars['--r1-text']).toBe(editorial.tokens.text);
    expect(vars['--r1-muted']).toBe(editorial.tokens.muted);
    expect(vars['--r1-stage-ink']).toBe(editorial.tokens.text);
    expect(
      contrastRatio(
        parseCssColorValue(vars['--r1-muted'])!,
        parseCssColorValue(vars['--r1-bg'])!,
      ),
    ).toBeGreaterThanOrEqual(4.5);
  });
});
