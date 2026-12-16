import { webcrypto } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createGoldenV4HdBundle, createGoldenV4FhdDeck } from '../__fixtures__/golden-v4';
import { registerProvisionedFonts } from '../font-packs';
import { PresentationIRv4Schema } from '../ir';
import { R1PT_OFFLINE_PLAYER_PATH } from '../package-contract';
import { exportPresentationToR1pt } from '../r1pt-export-pipeline';
import { verifyAndExtractR1ptInBrowser } from '../r1pt-web-verifier';
import { createTrustStore } from '../signing';
import {
  buildStandaloneInteractiveBundleHtml,
  exportBundleToStandaloneOfflineHtml,
} from '../standalone-html-exporter';

const REPO_ROOT = path.resolve(__dirname, '../../../../..');

beforeAll(() => {
  if (!globalThis.crypto?.subtle) {
    Object.defineProperty(globalThis, 'crypto', {
      value: webcrypto,
      configurable: true,
    });
  }
});

describe('Standalone Double-Click Offline HTML Exporter (Studio 4.0)', () => {
  it('embeds interactive 3D .glb asset base64 + favicon + strict offline CSP with zero external URLs', async () => {
    const jsonBytes = new TextEncoder().encode('{"asset":{"version":"2.0"}} ');
    const glb = new Uint8Array(20 + jsonBytes.byteLength);
    const dv = new DataView(glb.buffer);
    glb.set([0x67, 0x6c, 0x54, 0x46], 0);
    dv.setUint32(4, 2, true);
    dv.setUint32(8, glb.byteLength, true);
    dv.setUint32(12, jsonBytes.byteLength, true);
    dv.setUint32(16, 0x4e4f534a, true);
    glb.set(jsonBytes, 20);

    const { registry } = createGoldenV4HdBundle();
    const modelRec = registry.register({
      bytes: glb,
      declaredMime: 'model/gltf-binary',
      filename: 'body.glb',
    });

    const fhd = createGoldenV4FhdDeck();
    const doc = PresentationIRv4Schema.parse({
      ...fhd,
      id: 'muscles-standalone-test',
      title: 'Les muscles du corps humain',
      assets: registry.toLocalManifest(),
      extensions: {
        r1InteractiveBundle: {
          version: '1.0.0',
          entrypoint: R1PT_OFFLINE_PLAYER_PATH,
          kind: 'interactive-3d-deck',
          assets: {
            model: { assetId: modelRec.assetId, category: 'model' },
          },
        },
      },
    });

    const exp = await exportPresentationToR1pt({
      presentation: doc,
      registry,
      offlinePlayerHtml:
        '<!doctype html><html><head><title>3D</title></head><body><canvas id="scene"></canvas></body></html>',
      signing: { mode: 'none' },
    });
    expect(exp.ok, exp.ok ? '' : exp.error).toBe(true);
    if (!exp.ok) return;

    const verified = await verifyAndExtractR1ptInBrowser(exp.buffer, {
      trustStore: createTrustStore([]),
      signaturePolicy: 'inspect-only',
    });
    expect(verified.ok, verified.ok ? '' : verified.error).toBe(true);
    if (!verified.ok) return;

    const favicon = 'data:image/png;base64,iVBORw0KGgo=';
    const standalone = exportBundleToStandaloneOfflineHtml(verified, { faviconDataUrl: favicon });
    verified.assetLoader.dispose();

    expect(standalone.fileName).toBe('les-muscles-du-corps-humain-offline.html');
    expect(standalone.byteLength).toBeGreaterThan(200);
    expect(standalone.html).toContain("connect-src 'none'");
    expect(standalone.html).toContain('window.__R1_INLINE_ASSETS_B64__');
    expect(standalone.html).toContain('<link rel="icon" href="data:image/png;base64,iVBORw0KGgo=">');
    expect(standalone.html).not.toMatch(/https?:\/\//i);
  });

  it('builds a complete self-contained HTML5 player for standard Studio 4.0 decks with embedded fonts and media', async () => {
    const { presentation, registry } = createGoldenV4HdBundle();
    const fonts = registerProvisionedFonts(
      registry,
      (entry) => fs.readFileSync(path.join(REPO_ROOT, 'public', entry.publicPath)),
      {
        scripts: ['latin'],
        readLicenseText: (licPath) => fs.readFileSync(path.join(REPO_ROOT, 'public', licPath), 'utf8'),
      },
    );
    const baseSpec = presentation.theme.inlineSpec!;
    const doc = PresentationIRv4Schema.parse({
      ...presentation,
      theme: {
        ...presentation.theme,
        inlineSpec: {
          ...baseSpec,
          typography: {
            ...baseSpec.typography,
            fontAssets: [...fonts.descriptors],
          },
        },
      },
    });

    const exp = await exportPresentationToR1pt({
      presentation: doc,
      registry,
      fontNoticeTexts: fonts.noticeTexts,
      signing: { mode: 'none' },
    });
    expect(exp.ok, exp.ok ? '' : exp.error).toBe(true);
    if (!exp.ok) return;

    const verified = await verifyAndExtractR1ptInBrowser(exp.buffer, {
      trustStore: createTrustStore([]),
      signaturePolicy: 'inspect-only',
    });
    expect(verified.ok, verified.ok ? '' : verified.error).toBe(true);
    if (!verified.ok) return;

    const standalone = exportBundleToStandaloneOfflineHtml(verified);
    verified.assetLoader.dispose();

    expect(standalone.fileName.endsWith('-offline.html')).toBe(true);
    expect(standalone.html).toContain("connect-src 'none'");
    expect(standalone.html).toContain('data:font/woff2;base64,');
    expect(standalone.html).toContain('data:image/png;base64,');
    expect(standalone.html).toContain('b-next-slide');
    expect(standalone.html).not.toMatch(/https?:\/\//i);
  });

  it('replaces any prior CSP and unsafe favicon when calling buildStandaloneInteractiveBundleHtml', () => {
    const html = buildStandaloneInteractiveBundleHtml(
      '<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src *"><title>T</title></head><body>OK</body></html>',
      { model: 'Z2xURg==' },
      { faviconDataUrl: 'https://evil.example/icon.ico' },
    );
    expect(html).not.toContain('default-src *');
    expect(html).toContain("connect-src 'none'");
    expect(html).not.toContain('evil.example');
    expect(html).toContain('window.__R1_INLINE_ASSETS_B64__={"model":"Z2xURg=="};');
  });
});
