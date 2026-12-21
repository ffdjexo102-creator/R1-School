import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  IntegrityError,
  MigrationError,
  SchemaValidationError,
  SignatureError,
  type DeckDocument,
  type DesignTokens,
} from '@r1/contracts';
import { generateEd25519KeyPair } from '@r1/security';
import { buildR1ptPackage, migrateDeckSchema, readR1ptPackage } from './index';

const sampleTokens: DesignTokens = {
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

const sampleDeck: DeckDocument = {
  schemaVersion: '3.2.1',
  deckId: 'golden-test',
  title: 'Golden Deck',
  dir: 'rtl',
  slides: [
    {
      id: 's1',
      dir: 'rtl',
      elements: [
        {
          id: 'e1',
          primitive: 'HeroHeadline',
          gridArea: { colStart: 1, colSpan: 10, rowStart: 1, rowSpan: 2 },
          props: { title: 'مرحباً بكم في R1', align: 'start', emphasis: 'display' },
        },
        {
          id: 'e2',
          primitive: 'MediaFrame',
          gridArea: { colStart: 1, colSpan: 6, rowStart: 3, rowSpan: 4 },
          props: { assetId: 'hero_svg', fit: 'cover', maskShape: 'rounded' },
        },
      ],
    },
  ],
};

const svgAssetBytes = new Uint8Array(
  Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>evil()</script><rect width="10" height="10"/></svg>'),
);

describe('@r1/packager — build, read, integrity, authenticity, migrator', () => {
  it('round-trips unsigned .r1pt packages and sanitizes bundled SVG assets', async () => {
    const { bytes } = await buildR1ptPackage({
      deck: sampleDeck,
      tokens: sampleTokens,
      createdAt: '2026-12-19T00:00:00.000Z',
      assets: [
        {
          assetId: 'hero_svg',
          packagePath: 'assets/media/hero.svg',
          bytes: svgAssetBytes,
          mimeType: 'image/svg+xml',
          source: 'procedural_svg',
        },
      ],
    });

    const loaded = await readR1ptPackage(bytes);
    expect(loaded.authenticity).toEqual({ status: 'UNSIGNED_LOCAL' });
    expect(loaded.deck.title).toBe('Golden Deck');
    const savedSvg = Buffer.from(loaded.assets.get('hero_svg')!.bytes).toString('utf8');
    expect(savedSvg).not.toMatch(/<script/i);
  });

  it('verifies official Ed25519 signatures and hard-rejects invalid signatures', async () => {
    const { publicKeyPem, privateKeyPem } = generateEd25519KeyPair();
    const { bytes } = await buildR1ptPackage({
      deck: sampleDeck,
      tokens: sampleTokens,
      createdAt: '2026-12-19T00:00:00.000Z',
      assets: [
        {
          assetId: 'hero_svg',
          packagePath: 'assets/media/hero.svg',
          bytes: svgAssetBytes,
          mimeType: 'image/svg+xml',
          source: 'procedural_svg',
        },
      ],
      signingKey: { keyId: 'r1-key-1', privateKeyPem },
    });

    const ok = await readR1ptPackage(bytes, { pinnedKeys: { 'r1-key-1': publicKeyPem } });
    expect(ok.authenticity).toEqual({ status: 'VERIFIED_OFFICIAL', keyId: 'r1-key-1' });

    // Unknown pinned ring -> HARD REJECT
    await expect(readR1ptPackage(bytes, { pinnedKeys: {} })).rejects.toBeInstanceOf(SignatureError);
  });

  it('rejects tampered archive bytes via mandatory SHA-256 verification', async () => {
    const { bytes } = await buildR1ptPackage({
      deck: sampleDeck,
      tokens: sampleTokens,
      createdAt: '2026-12-19T00:00:00.000Z',
      assets: [
        {
          assetId: 'hero_svg',
          packagePath: 'assets/media/hero.svg',
          bytes: svgAssetBytes,
          mimeType: 'image/svg+xml',
          source: 'procedural_svg',
        },
      ],
    });

    const zip = await JSZip.loadAsync(bytes);
    zip.file('deck.json', JSON.stringify({ ...sampleDeck, title: 'Hacked' }));
    const tamperedBytes = await zip.generateAsync({ type: 'uint8array' });

    await expect(readR1ptPackage(tamperedBytes)).rejects.toBeInstanceOf(IntegrityError);
  });

  it('rejects forbidden external URLs inside deck.json during packaging', async () => {
    const badDeck: DeckDocument = {
      ...sampleDeck,
      slides: [
        {
          id: 's1',
          dir: 'ltr',
          elements: [
            {
              id: 'e1',
              primitive: 'BodyText',
              gridArea: { colStart: 1, colSpan: 8, rowStart: 1, rowSpan: 2 },
              props: { spans: [{ text: 'https://evil.example/image.png' }], tone: 'default', size: 'md' },
            },
          ],
        },
      ],
    };

    await expect(buildR1ptPackage({ deck: badDeck, tokens: sampleTokens })).rejects.toBeInstanceOf(
      SchemaValidationError,
    );
  });

  it('handles SemVer backward migration, forward graceful degradation, and major rejection', () => {
    const legacyRaw = { slides: sampleDeck.slides };
    const upgraded = migrateDeckSchema(legacyRaw, {
      schemaVersion: '3.0.0',
      minPlayerVersion: '3.0.0',
      deckId: 'legacy-1',
      title: 'Legacy Deck',
    });
    expect(upgraded.report.migrated).toBe(true);
    expect(upgraded.deck.schemaVersion).toBe('3.2.1');
    expect(upgraded.deck.deckId).toBe('legacy-1');

    const futureRaw = {
      ...sampleDeck,
      schemaVersion: '3.3.0',
      futureDeckFlag: true,
      slides: [
        {
          ...sampleDeck.slides[0]!,
          futureSlideHint: 'parallax',
        },
      ],
    };
    const degraded = migrateDeckSchema(futureRaw, {
      schemaVersion: '3.3.0',
      minPlayerVersion: '3.2.0',
      deckId: sampleDeck.deckId,
      title: sampleDeck.title,
    });
    expect(degraded.report.degradedFields).toContain('futureDeckFlag');
    expect(degraded.report.degradedFields).toContain('slides[0].futureSlideHint');

    expect(() =>
      migrateDeckSchema(sampleDeck, {
        schemaVersion: '4.0.0',
        minPlayerVersion: '4.0.0',
        deckId: sampleDeck.deckId,
        title: sampleDeck.title,
      }),
    ).toThrow(MigrationError);

    expect(() =>
      migrateDeckSchema(sampleDeck, {
        schemaVersion: '3.2.1',
        minPlayerVersion: '3.9.0',
        deckId: sampleDeck.deckId,
        title: sampleDeck.title,
      }),
    ).toThrow(MigrationError);
  });
});
