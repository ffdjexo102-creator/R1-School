import fs from 'node:fs';
import path from 'node:path';
import { webcrypto } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  HOSTED_PRESENTATIONS,
  findHostedPresentationBySlug,
  findHostedPresentationByToken,
} from './hosted-decks';
import { isPublicTokenShape } from './share-token-server';
import {
  R1PT_OFFLINE_PLAYER_PATH,
  auditOfflinePackageReadiness,
  createTrustStore,
  verifyAndExtractR1ptInBrowser,
  verifyR1ptPackageBuffer,
} from './v4';

const REPO_ROOT = path.resolve(__dirname, '../../..');

beforeAll(() => {
  if (!globalThis.crypto?.subtle) {
    Object.defineProperty(globalThis, 'crypto', {
      value: webcrypto,
      configurable: true,
    });
  }
});

describe('Hosted standalone presentations registry & .r1pt artifacts', () => {
  it('registers muscles-du-corps with a valid public share token and intact files', () => {
    const entry = findHostedPresentationBySlug('muscles-du-corps');
    expect(entry).toBeDefined();
    expect(entry!.chapterCount).toBe(11);
    expect(isPublicTokenShape(entry!.token)).toBe(true);
    expect(findHostedPresentationByToken(entry!.token)).toEqual(entry);
    expect(HOSTED_PRESENTATIONS.length).toBeGreaterThanOrEqual(1);

    const hostedDir = path.join(REPO_ROOT, 'public', 'hosted-presentations', 'muscles-du-corps');
    for (const rel of [
      'index.html',
      'share.html',
      'deck.css',
      'deck.js',
      'ASSETS.md',
      'SOURCES.md',
      'README.md',
      'assets/models/full-body-male-mobile.glb',
      'assets/models/full-body-map.json',
      'assets/models/ATTRIBUTION.txt',
    ]) {
      expect(fs.existsSync(path.join(hostedDir, rel))).toBe(true);
    }

    const shareHtml = fs.readFileSync(path.join(hostedDir, 'share.html'), 'utf8');
    expect(shareHtml).not.toMatch(/<base\b/i);
    expect(shareHtml).toContain('<meta name="robots" content="noindex, nofollow">');
    expect(shareHtml).toContain('href="/hosted-presentations/muscles-du-corps/deck.css"');
    expect(shareHtml).toContain('src="/hosted-presentations/muscles-du-corps/deck.js"');
    expect(shareHtml).toContain(
      '"model": "/hosted-presentations/muscles-du-corps/assets/models/full-body-male-mobile.glb"',
    );
    expect(shareHtml).not.toContain('cdn.jsdelivr.net');
    expect(shareHtml).not.toContain('fonts.googleapis.com');
    expect(shareHtml).toContain('/hosted-presentations/muscles-du-corps/vendor/gsap.min.js');
    expect(shareHtml).toContain('/hosted-presentations/muscles-du-corps/vendor/three.module.js');

    for (const vendorRel of [
      'vendor/gsap.min.js',
      'vendor/three.module.js',
      'vendor/GLTFLoader.js',
      'vendor/RoomEnvironment.js',
    ]) {
      expect(fs.existsSync(path.join(hostedDir, vendorRel))).toBe(true);
    }

    for (const iconRel of [
      'public/r1pt-file-icon.png',
      'public/icons/r1pt-file-icon-192.png',
      'public/icons/r1pt-file-icon-512.png',
      'desktop/build/r1pt.ico',
    ]) {
      expect(fs.existsSync(path.join(REPO_ROOT, iconRel))).toBe(true);
    }

    if (entry!.offlineHtmlPublicPath) {
      const htmlAbs = path.join(REPO_ROOT, 'public', entry!.offlineHtmlPublicPath.replace(/^\//, ''));
      expect(fs.existsSync(htmlAbs)).toBe(true);
      const offlineHtml = fs.readFileSync(htmlAbs, 'utf8');
      expect(offlineHtml).toContain("connect-src 'none'");
      expect(offlineHtml).toContain('window.__R1_INLINE_ASSETS_B64__');
    }
  });

  it('ships a self-contained, integrity-verified .r1pt package with zero network dependencies', async () => {
    const entry = findHostedPresentationBySlug('muscles-du-corps')!;
    const r1ptAbs = path.join(REPO_ROOT, 'public', entry.r1ptPublicPath.replace(/^\//, ''));
    expect(fs.existsSync(r1ptAbs)).toBe(true);

    const bytes = new Uint8Array(fs.readFileSync(r1ptAbs));
    const trustStore = createTrustStore([]);

    const nodeVerified = await verifyR1ptPackageBuffer(bytes, {
      trustStore,
      allowUnsignedLocal: true,
    });
    expect(nodeVerified.ok, nodeVerified.ok ? '' : nodeVerified.error).toBe(true);
    if (!nodeVerified.ok) return;

    const browserVerified = await verifyAndExtractR1ptInBrowser(bytes, {
      trustStore,
      signaturePolicy: 'inspect-only',
    });
    expect(browserVerified.ok, browserVerified.ok ? '' : browserVerified.error).toBe(true);
    if (!browserVerified.ok) return;

    expect(browserVerified.presentation.slides).toHaveLength(11);
    expect(browserVerified.manifest.entrypoints.offlinePlayer).toBe(R1PT_OFFLINE_PLAYER_PATH);
    expect(browserVerified.extractedFiles.has(R1PT_OFFLINE_PLAYER_PATH)).toBe(true);
    expect(browserVerified.extractedFiles.has('META-INF/licenses/model-attribution.txt')).toBe(true);

    const hasGlb = browserVerified.registry
      .listRecords()
      .some((r) => r.category === 'model' && r.mimeType === 'model/gltf-binary');
    expect(hasGlb).toBe(true);

    const audit = auditOfflinePackageReadiness({
      presentation: browserVerified.presentation,
      registry: browserVerified.registry,
      themeCss: browserVerified.themeCss,
      extractedFiles: browserVerified.extractedFiles,
    });
    browserVerified.assetLoader.dispose();
    expect(audit.offlineReady).toBe(true);
    expect(audit.issues).toEqual([]);
  });
});
