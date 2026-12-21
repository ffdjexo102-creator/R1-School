import { afterAll, describe, expect, it } from 'vitest';
import { SchemaValidationError, type DeckDocument, type DesignTokens } from '@r1/contracts';
import {
  applyVisualCriticPatch,
  PlaywrightUnifiedValidator,
  runSafeAutoFit,
} from './index';

const TOKENS: DesignTokens = {
  palette: {
    primary: '#FAF8F5',
    secondary: '#1C1917',
    accent: '#166549',
    text: '#1C1917',
    mutedText: '#57534E',
    surface: '#FFFFFF',
    border: '#E7E5E4',
  },
  fonts: {
    latin: 'Inter',
    arabic: 'IBM Plex Sans Arabic',
  },
  baseRadiusPx: 12,
};

const validator = new PlaywrightUnifiedValidator();

afterAll(async () => {
  await validator.close();
});

describe('@r1/validator — Unified DOM/Typography Pass, Safe Auto-Fit & PatchApplier', () => {
  it('passes a clean balanced slide and renders a valid PNG Contact Sheet', async () => {
    const cleanDeck: DeckDocument = {
      schemaVersion: '3.2.1',
      deckId: 'clean-1',
      title: 'Clean Slide',
      dir: 'ltr',
      slides: [
        {
          id: 's1',
          dir: 'ltr',
          elements: [
            {
              id: 'h1',
              primitive: 'HeroHeadline',
              gridArea: { colStart: 1, colSpan: 9, rowStart: 1, rowSpan: 2 },
              props: { title: 'Clean Balanced Composition', align: 'start', emphasis: 'display' },
            },
            {
              id: 'b1',
              primitive: 'BodyText',
              gridArea: { colStart: 1, colSpan: 6, rowStart: 4, rowSpan: 2 },
              props: {
                spans: [{ text: 'Plenty of breathing room keeps focus on the main insight.' }],
                tone: 'default',
                size: 'md',
              },
            },
          ],
        },
      ],
    };

    const report = await validator.validateDeck(cleanDeck, TOKENS);
    expect(report.passed).toBe(true);
    expect(report.errorCount).toBe(0);
    expect(report.slides[0]!.whitespaceRatio).toBeGreaterThanOrEqual(0.3);

    const sheet = await validator.renderContactSheet(cleanDeck, TOKENS);
    // PNG magic bytes: 89 50 4E 47
    expect(sheet[0]).toBe(0x89);
    expect(sheet[1]).toBe(0x50);
    expect(sheet[2]).toBe(0x4e);
    expect(sheet[3]).toBe(0x47);
    expect(sheet.byteLength).toBeGreaterThan(2000);
  });

  it('detects DOMRect overlap, <30% whitespace, and Arabic LTR mismatch — then Safe Auto-Fit repairs them', async () => {
    const brokenDeck: DeckDocument = {
      schemaVersion: '3.2.1',
      deckId: 'broken-1',
      title: 'Broken Slide',
      dir: 'ltr',
      slides: [
        {
          id: 'bad-overlap',
          dir: 'ltr',
          elements: [
            {
              id: 'el-a',
              primitive: 'HeroHeadline',
              gridArea: { colStart: 1, colSpan: 8, rowStart: 1, rowSpan: 3 },
              props: { title: 'Overlapping Title', align: 'start', emphasis: 'display' },
            },
            {
              id: 'el-b',
              primitive: 'BodyText',
              gridArea: { colStart: 2, colSpan: 6, rowStart: 2, rowSpan: 2 },
              props: {
                spans: [{ text: 'This overlaps el-a and should be caught by DOMRect.' }],
                tone: 'default',
                size: 'md',
              },
            },
          ],
        },
        {
          id: 'bad-density',
          dir: 'ltr',
          elements: [
            {
              id: 'full-card',
              primitive: 'BentoCard',
              gridArea: { colStart: 1, colSpan: 12, rowStart: 1, rowSpan: 8 },
              props: {
                title: 'Too Dense',
                surface: 'default',
                childrenPrimitives: [
                  {
                    id: 'inner-b',
                    primitive: 'BodyText',
                    gridArea: { colStart: 1, colSpan: 12, rowStart: 1, rowSpan: 2 },
                    props: { spans: [{ text: 'Consumes entire stage leaving <30% whitespace.' }], tone: 'default', size: 'md' },
                  },
                ],
              },
            },
          ],
        },
        {
          id: 'bad-bidi',
          dir: 'ltr',
          elements: [
            {
              id: 'ar-title',
              primitive: 'HeroHeadline',
              gridArea: { colStart: 1, colSpan: 9, rowStart: 1, rowSpan: 2 },
              props: { title: 'عنوان عربي باتجاه خاطئ', align: 'start', emphasis: 'display' },
            },
          ],
        },
      ],
    };

    const report = await validator.validateDeck(brokenDeck, TOKENS);
    expect(report.passed).toBe(false);
    expect(report.slides[0]!.issues.some((i) => i.code === 'ELEMENT_OVERLAP')).toBe(true);
    expect(report.slides[1]!.issues.some((i) => i.code === 'WHITESPACE_BELOW_MINIMUM')).toBe(true);
    expect(report.slides[2]!.issues.some((i) => i.code === 'BIDI_DIRECTION_MISMATCH')).toBe(true);

    // Safe Auto-Fit repairs all 3 deterministically without deleting any content
    const fitted = runSafeAutoFit(brokenDeck, report);
    expect(fitted.appliedFixes.length).toBeGreaterThanOrEqual(3);
    expect(fitted.deck.slides[0]!.elements.length).toBe(2);
    expect(fitted.deck.slides[2]!.dir).toBe('rtl');

    const recheck = await validator.validateDeck(fitted.deck, TOKENS);
    expect(recheck.slides[0]!.issues.some((i) => i.code === 'ELEMENT_OVERLAP')).toBe(false);
    expect(recheck.slides[2]!.issues.some((i) => i.code === 'BIDI_DIRECTION_MISMATCH')).toBe(false);
  });

  it('detects SLIDE_OVERFLOW when text exceeds a tight 1-row slot', async () => {
    const overflowDeck: DeckDocument = {
      schemaVersion: '3.2.1',
      deckId: 'ov-1',
      title: 'Overflow Deck',
      dir: 'ltr',
      slides: [
        {
          id: 'ov-s1',
          dir: 'ltr',
          elements: [
            {
              id: 'ov-body',
              primitive: 'BodyText',
              gridArea: { colStart: 1, colSpan: 3, rowStart: 1, rowSpan: 1 },
              props: {
                spans: [
                  {
                    text: 'This paragraph intentionally contains far too much text for a single tiny three-column row slot so that scrollHeight genuinely exceeds clientHeight in real Playwright Chromium rendering.',
                  },
                ],
                tone: 'default',
                size: 'lg',
              },
            },
          ],
        },
      ],
    };

    const report = await validator.validateDeck(overflowDeck, TOKENS);
    expect(report.slides[0]!.issues.some((i) => i.code === 'SLIDE_OVERFLOW')).toBe(true);
  });

  it('strictly validates JSON Patches and blocks prototype pollution, >2 flagged slides, and unsafe URLs', () => {
    const base: DeckDocument = {
      schemaVersion: '3.2.1',
      deckId: 'patch-1',
      title: 'Patch Target',
      dir: 'ltr',
      slides: [
        {
          id: 's1',
          dir: 'ltr',
          elements: [
            {
              id: 'e1',
              primitive: 'HeroHeadline',
              gridArea: { colStart: 1, colSpan: 8, rowStart: 1, rowSpan: 2 },
              props: { title: 'Initial Title', align: 'start', emphasis: 'display' },
            },
          ],
        },
      ],
    };

    // Valid patch applies cleanly
    const ok = applyVisualCriticPatch(base, {
      flaggedSlides: ['s1'],
      operations: [
        { op: 'replace', path: '/slides/0/elements/0/props/title', value: 'Refined Title' },
      ],
    });
    expect(ok.appliedOperations).toBe(1);
    expect(ok.deck.slides[0]!.elements[0]!.primitive === 'HeroHeadline' && ok.deck.slides[0]!.elements[0]!.props.title).toBe('Refined Title');

    // Rejects prototype pollution
    expect(() =>
      applyVisualCriticPatch(base, {
        flaggedSlides: [],
        operations: [{ op: 'add', path: '/slides/0/elements/0/props/__proto__/polluted', value: true }],
      }),
    ).toThrow(SchemaValidationError);

    // Rejects > 2 flagged slides (Hard Cap)
    expect(() =>
      applyVisualCriticPatch(base, {
        flaggedSlides: ['s1', 's2', 's3'],
        operations: [],
      }),
    ).toThrow(SchemaValidationError);

    // Rejects forbidden external URL / script payload
    expect(() =>
      applyVisualCriticPatch(base, {
        flaggedSlides: ['s1'],
        operations: [
          { op: 'replace', path: '/slides/0/elements/0/props/title', value: '<script>alert(1)</script>' },
        ],
      }),
    ).toThrow(SchemaValidationError);

    // Rejects out-of-bounds index
    expect(() =>
      applyVisualCriticPatch(base, {
        flaggedSlides: [],
        operations: [{ op: 'replace', path: '/slides/9/elements/0/props/title', value: 'Nope' }],
      }),
    ).toThrow(SchemaValidationError);
  });
});
