import { describe, expect, it } from 'vitest';
import {
  DeckDocumentSchema,
  GridAreaSchema,
  PosixAssetPathSchema,
  R1ptManifestSchema,
  SlideElementSchema,
  TextSpanSchema,
} from './index';

describe('@r1/contracts — strict schemas', () => {
  it('enforces GridArea 12×8 bounds and rejects extra properties', () => {
    expect(
      GridAreaSchema.safeParse({ colStart: 1, colSpan: 12, rowStart: 1, rowSpan: 8 }).success,
    ).toBe(true);

    // Exceeds horizontal grid
    expect(
      GridAreaSchema.safeParse({ colStart: 8, colSpan: 6, rowStart: 1, rowSpan: 2 }).success,
    ).toBe(false);

    // Exceeds vertical grid
    expect(
      GridAreaSchema.safeParse({ colStart: 1, colSpan: 4, rowStart: 7, rowSpan: 3 }).success,
    ).toBe(false);

    // Rejects unknown key (.strict())
    expect(
      GridAreaSchema.safeParse({ colStart: 1, colSpan: 4, rowStart: 1, rowSpan: 2, extra: true }).success,
    ).toBe(false);
  });

  it('rejects unknown keys on TextSpan and DeckDocument', () => {
    expect(TextSpanSchema.safeParse({ text: 'Hello', style: 'accent' }).success).toBe(true);
    expect(TextSpanSchema.safeParse({ text: 'Hello', html: '<b>x</b>' }).success).toBe(false);

    const badDeck = {
      schemaVersion: '3.2.1',
      deckId: 'd1',
      title: 'Test',
      dir: 'ltr',
      unknownField: 123,
      slides: [
        {
          id: 's1',
          elements: [
            {
              id: 'e1',
              primitive: 'HeroHeadline',
              gridArea: { colStart: 1, colSpan: 10, rowStart: 1, rowSpan: 2 },
              props: { title: 'Hello World' },
            },
          ],
        },
      ],
    };
    expect(DeckDocumentSchema.safeParse(badDeck).success).toBe(false);
  });

  it('validates all 12 Atomic Primitives via SlideElementSchema', () => {
    const area = { colStart: 1, colSpan: 6, rowStart: 1, rowSpan: 4 };
    const samples = [
      { id: '1', primitive: 'HeroHeadline', gridArea: area, props: { title: 'Title' } },
      { id: '2', primitive: 'BodyText', gridArea: area, props: { spans: [{ text: 'Body copy' }] } },
      { id: '3', primitive: 'BulletList', gridArea: area, props: { items: [{ spans: [{ text: 'Item 1' }] }] } },
      {
        id: '4',
        primitive: 'BentoCard',
        gridArea: area,
        props: {
          title: 'Card',
          childrenPrimitives: [
            { id: 'c1', primitive: 'MetricSpotlight', gridArea: area, props: { value: '98%', label: 'Score' } },
          ],
        },
      },
      { id: '5', primitive: 'MediaFrame', gridArea: area, props: { assetId: 'img_hero_01' } },
      { id: '6', primitive: 'MetricSpotlight', gridArea: area, props: { value: '42', unit: 'ms', label: 'Latency' } },
      { id: '7', primitive: 'ChartBlock', gridArea: area, props: { chartType: 'bar', dataset: [{ label: 'Q1', value: 10 }] } },
      { id: '8', primitive: 'ProcessFlow', gridArea: area, props: { steps: [{ label: 'Plan' }, { label: 'Ship' }] } },
      { id: '9', primitive: 'ComparisonTable', gridArea: area, props: { columns: ['A', 'B'], rows: [['1', '2']] } },
      { id: '10', primitive: 'QuoteBlock', gridArea: area, props: { quote: 'Simplicity wins.', author: 'R1' } },
      {
        id: '11',
        primitive: 'SvgDiagram',
        gridArea: area,
        props: { diagramType: 'cycle', nodes: [{ id: 'n1', label: 'Input' }, { id: 'n2', label: 'Output' }] },
      },
      { id: '12', primitive: 'CalloutBanner', gridArea: area, props: { label: 'Note', message: 'Key takeaway.' } },
    ];

    for (const s of samples) {
      const parsed = SlideElementSchema.safeParse(s);
      expect(parsed.success, `Primitive ${s.primitive} failed: ${JSON.stringify(parsed)}`).toBe(true);
    }
  });

  it('rejects non-POSIX, traversal, drive, and URL paths in PosixAssetPathSchema', () => {
    expect(PosixAssetPathSchema.safeParse('assets/media/img_hero_01.webp').success).toBe(true);
    expect(PosixAssetPathSchema.safeParse('../evil.webp').success).toBe(false);
    expect(PosixAssetPathSchema.safeParse('/etc/passwd').success).toBe(false);
    expect(PosixAssetPathSchema.safeParse('assets\\media\\img.webp').success).toBe(false);
    expect(PosixAssetPathSchema.safeParse('C:\\temp\\a.png').success).toBe(false);
    expect(PosixAssetPathSchema.safeParse('https://example.com/a.webp').success).toBe(false);
  });

  it('rejects unknown fields in R1ptManifestSchema', () => {
    const valid = {
      schemaVersion: '3.2.1',
      minPlayerVersion: '3.2.1',
      deckId: 'd1',
      title: 'Demo',
      createdAt: '2026-12-19T00:00:00.000Z',
      assets: {},
      files: { 'deck.json': 'a'.repeat(64) },
    };
    expect(R1ptManifestSchema.safeParse(valid).success).toBe(true);
    expect(R1ptManifestSchema.safeParse({ ...valid, injected: true }).success).toBe(false);
  });
});
