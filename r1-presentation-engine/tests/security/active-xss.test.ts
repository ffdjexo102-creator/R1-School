import JSZip from 'jszip';
import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  IntegrityError,
  SignatureError,
  ZipSecurityError,
  type DeckDocument,
} from '@r1/contracts';
import { buildR1ptPackage, readR1ptPackage } from '@r1/packager';
import { generateEd25519KeyPair } from '@r1/security';
import { GOLDEN_TOKENS } from '../golden-decks/fixtures';
import { CHROMIUM_EXECUTABLE, startPlayerTestServer, type PlayerTestServer } from '../player/harness';

const MALICIOUS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" onload="window.__XSS_PWNED='svg-onload'">
  <script>window.__XSS_PWNED='svg-script'</script>
  <foreignObject><body xmlns="http://www.w3.org/1999/xhtml"><img src="https://evil.invalid/track.png" onerror="window.__XSS_PWNED='fo-img'"/></body></foreignObject>
  <image href="https://evil.invalid/beacon.png" onerror="window.__XSS_PWNED='img-onerror'"/>
  <rect width="100" height="100" fill="#166549"/>
</svg>`;

const XSS_DECK: DeckDocument = {
  schemaVersion: '3.2.1',
  deckId: 'xss-probe-deck',
  title: '<script>window.__XSS_PWNED="title"</script>',
  dir: 'ltr',
  slides: [
    {
      id: 'xss-1',
      dir: 'ltr',
      elements: [
        {
          id: 'x-hero',
          primitive: 'HeroHeadline',
          gridArea: { colStart: 1, colSpan: 12, rowStart: 1, rowSpan: 2 },
          props: {
            title: '<img src=x onerror="window.__XSS_PWNED=1">',
            subtitle: 'javascript:window.__XSS_PWNED=2',
            align: 'start',
            emphasis: 'display',
          },
        },
        {
          id: 'x-body',
          primitive: 'BodyText',
          gridArea: { colStart: 1, colSpan: 6, rowStart: 3, rowSpan: 2 },
          props: {
            spans: [
              { text: '<script>window.__XSS_PWNED=3</script>' },
              { text: '<svg onload="window.__XSS_PWNED=4"></svg>', style: 'bold' },
            ],
            tone: 'default',
            size: 'md',
          },
        },
        {
          id: 'x-media',
          primitive: 'MediaFrame',
          gridArea: { colStart: 7, colSpan: 6, rowStart: 3, rowSpan: 4 },
          props: {
            assetId: 'evil_svg',
            fit: 'cover',
            maskShape: 'rounded',
          },
        },
        {
          id: 'x-diagram',
          primitive: 'SvgDiagram',
          gridArea: { colStart: 1, colSpan: 6, rowStart: 5, rowSpan: 3 },
          props: {
            diagramType: 'cycle',
            nodes: [
              { id: 'n1', label: '<script>window.__XSS_PWNED=5</script>' },
              { id: 'n2', label: '<foreignObject>boom</foreignObject>' },
            ],
          },
        },
      ],
    },
  ],
};

describe('Active Security Tests: XSS, SVG Injection & Tampered .r1pt', () => {
  let srv: PlayerTestServer;
  let browser: Browser;

  beforeAll(async () => {
    srv = await startPlayerTestServer();
    browser = await chromium.launch({
      executablePath: CHROMIUM_EXECUTABLE,
      headless: true,
    });
  });

  afterAll(async () => {
    await browser?.close();
    await srv?.close();
  });

  it('neutralizes XSS payloads across text nodes, SVG diagrams, and injected SVG assets with 0 JS execution and 0 external requests', async () => {
    // Round-trip through @r1/packager as well
    const { bytes } = await buildR1ptPackage({
      deck: XSS_DECK,
      tokens: GOLDEN_TOKENS,
      createdAt: '2026-12-19T00:00:00.000Z',
      assets: [
        {
          assetId: 'evil_svg',
          packagePath: 'assets/media/evil.svg',
          bytes: new Uint8Array(Buffer.from(MALICIOUS_SVG, 'utf8')),
          mimeType: 'image/svg+xml',
          source: 'procedural_svg',
        },
      ],
    });
    const loaded = await readR1ptPackage(bytes);
    const packagedSvgText = Buffer.from(loaded.assets.get('evil_svg')!.bytes).toString('utf8');
    expect(packagedSvgText).not.toMatch(/<script|foreignObject|onload|onerror|evil\.invalid/i);

    // Also feed raw UNSANITIZED MALICIOUS_SVG straight into @r1/player to verify defense-in-depth!
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();

    const externalRequests: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (url.startsWith(srv.baseUrl) || url.startsWith('blob:') || url.startsWith('data:')) return;
      externalRequests.push(url);
    });

    await page.goto(srv.baseUrl, { waitUntil: 'networkidle' });

    const audit = await page.evaluate(
      async ({ deckData, tokens, rawEvilSvg }) => {
        // Capture sanitized Blob text passed into URL.createObjectURL (keeps connect-src 'none' strictly intact!)
        const blobPromises: Promise<string>[] = [];
        const origCreateObjectURL = URL.createObjectURL.bind(URL);
        URL.createObjectURL = (obj: Blob | MediaSource) => {
          if (obj instanceof Blob) {
            blobPromises.push(obj.text());
          }
          return origCreateObjectURL(obj);
        };

        const container = document.getElementById('app')!;
        const player = window.R1Player.createR1Player({
          container,
          deck: deckData,
          tokens,
          assets: {
            evil_svg: {
              bytes: new TextEncoder().encode(rawEvilSvg),
              mimeType: 'image/svg+xml',
            },
          },
          fontsBaseUrl: '/fonts',
        });

        await new Promise((r) => setTimeout(r, 150));

        // Verify locked CSP `connect-src 'none'` really blocks fetch()
        let externalFetchBlocked = false;
        try {
          await fetch('https://evil.invalid/blocked-by-csp');
        } catch {
          externalFetchBlocked = true;
        }

        const pwned = (window as unknown as Record<string, unknown>).__XSS_PWNED;
        const injectedScripts = container.querySelectorAll('script').length;
        const injectedForeignObjects = container.querySelectorAll('foreignObject').length;

        const capturedBlobs = await Promise.all(blobPromises);
        URL.createObjectURL = origCreateObjectURL;
        player.destroy();
        return {
          pwned,
          injectedScripts,
          injectedForeignObjects,
          fetchedSvg: capturedBlobs.join('\n'),
          externalFetchBlocked,
        };
      },
      { deckData: XSS_DECK, tokens: GOLDEN_TOKENS, rawEvilSvg: MALICIOUS_SVG },
    );

    expect(audit.pwned).toBeUndefined();
    expect(audit.injectedScripts).toBe(0);
    expect(audit.injectedForeignObjects).toBe(0);
    expect(audit.fetchedSvg.length).toBeGreaterThan(0);
    expect(audit.fetchedSvg).not.toMatch(/<script|foreignObject|onload|onerror|evil\.invalid/i);
    expect(audit.externalFetchBlocked).toBe(true);
    expect(externalRequests).toEqual([]);

    await ctx.close();
  });

  it('hard-rejects tampered bytes, invalid Ed25519 signatures, and path-traversal .r1pt archives', async () => {
    const { publicKeyPem, privateKeyPem } = generateEd25519KeyPair();
    const { bytes } = await buildR1ptPackage({
      deck: XSS_DECK,
      tokens: GOLDEN_TOKENS,
      createdAt: '2026-12-19T00:00:00.000Z',
      assets: [
        {
          assetId: 'evil_svg',
          packagePath: 'assets/media/evil.svg',
          bytes: new Uint8Array(Buffer.from(MALICIOUS_SVG, 'utf8')),
          mimeType: 'image/svg+xml',
          source: 'procedural_svg',
        },
      ],
      signingKey: { keyId: 'official-k1', privateKeyPem },
    });

    // 1. Valid signature + untampered passes
    const valid = await readR1ptPackage(bytes, { pinnedKeys: { 'official-k1': publicKeyPem } });
    expect(valid.authenticity).toEqual({ status: 'VERIFIED_OFFICIAL', keyId: 'official-k1' });

    // 2. Modified byte in deck.json -> IntegrityError (SHA-256)
    const tamperedZip = await JSZip.loadAsync(bytes);
    tamperedZip.file('deck.json', JSON.stringify({ ...XSS_DECK, title: 'Tampered' }));
    await expect(
      readR1ptPackage(await tamperedZip.generateAsync({ type: 'uint8array' }), {
        pinnedKeys: { 'official-k1': publicKeyPem },
      }),
    ).rejects.toBeInstanceOf(IntegrityError);

    // 3. Unknown keyId -> SignatureError (Hard Reject)
    await expect(
      readR1ptPackage(bytes, { pinnedKeys: { 'other-key': publicKeyPem } }),
    ).rejects.toBeInstanceOf(SignatureError);

    // 4. Path traversal ZIP entry -> ZipSecurityError
    const evilZip = new JSZip();
    evilZip.file('../escape.txt', 'pwn');
    await expect(
      readR1ptPackage(await evilZip.generateAsync({ type: 'uint8array' })),
    ).rejects.toBeInstanceOf(ZipSecurityError);
  });
});
