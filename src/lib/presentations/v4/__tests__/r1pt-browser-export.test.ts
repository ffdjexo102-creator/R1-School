// @vitest-environment jsdom

import { webcrypto } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyCommand } from '@/lib/presentations/ops';
import { createPresentation } from '@/lib/presentations/schema';
import { verifyR1ptPackageBuffer } from '../package-security';
import { createDefaultR1ptTrustStore } from '../r1pt-trust-and-sandbox';
import { exportPresentationToR1ptBrowser, projectVerifiedR1ptToStudioDocument, auditStudioDeckOfflineReadiness } from '../r1pt-browser-export';
import { verifyAndExtractR1ptInBrowser } from '../r1pt-web-verifier';

const REPO_ROOT = path.resolve(__dirname, '../../../../..');

const TINY_PNG_DATA_URL =
  'data:image/png;base64,' +
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAD0lEQVR4nGNgGAWjYBQAAAEAAAE0u35KAAAAAElFTkSuQmCC';

beforeAll(() => {
  if (!globalThis.crypto?.subtle) {
    Object.defineProperty(globalThis, 'crypto', {
      value: webcrypto,
      configurable: true,
    });
  }
});

describe('Phase 7 — Browser-Safe Studio .r1pt Export & Import Bridge', () => {
  it('audits deck readiness, exports a Node+Browser verified .r1pt with embedded PNG and 8 SIL OFL 1.1 fonts, and projects back to Studio cleanly', async () => {
    let base = createPresentation('جامعة R1 — عرض الفيزياء');
    base = applyCommand(base, { type: 'create_slide', label: 's', payload: { name: 'Intro' } });
    const slideId = base.slides[0].id;
    const deck = applyCommand(base, {
      type: 'add_element',
      label: 'img',
      payload: {
        slideId,
        kind: 'image',
        x: 700,
        y: 120,
        w: 360,
        h: 220,
        props: { imageUrl: TINY_PNG_DATA_URL },
      },
    });
    const addedId = deck.slides[0].elements[deck.slides[0].elements.length - 1].id;

    const readiness = auditStudioDeckOfflineReadiness(deck);
    expect(readiness.readyForOfflineExport).toBe(true);
    expect(readiness.embeddedDataImages).toBe(1);
    expect(readiness.isRtl).toBe(true);
    expect(readiness.provisionedFonts).toHaveLength(8);

    const exported = await exportPresentationToR1ptBrowser({
      presentation: deck,
      readFontBytes: (entry) => fs.readFileSync(path.join(REPO_ROOT, 'public', entry.publicPath)),
      readLicenseText: (licPath) => fs.readFileSync(path.join(REPO_ROOT, 'public', licPath), 'utf8'),
    });

    expect(exported.ok, exported.ok ? '' : exported.error).toBe(true);
    if (!exported.ok) return;

    expect(exported.signingStatus).toBe('unsigned-local');
    expect(exported.embeddedAssetCount).toBe(1);
    expect(exported.embeddedFontCount).toBe(8);
    expect(exported.verification.authenticity.status).toBe('unsigned');

    // Cross-verify the exact browser-produced buffer using the strict Node verifier!
    const nodeVerdict = await verifyR1ptPackageBuffer(exported.buffer, {
      profile: 'desktop',
      trustStore: createDefaultR1ptTrustStore(),
      allowUnsignedLocal: true,
    });
    expect(nodeVerdict.ok, nodeVerdict.ok ? '' : nodeVerdict.error).toBe(true);

    // Re-extract via browser verifier and hydrate back to Studio v3 Presentation
    const extracted = await verifyAndExtractR1ptInBrowser(exported.buffer, {
      trustStore: createDefaultR1ptTrustStore(),
      signaturePolicy: 'allow-unsigned',
    });
    expect(extracted.ok, extracted.ok ? '' : extracted.error).toBe(true);
    if (!extracted.ok) return;

    const projected = projectVerifiedR1ptToStudioDocument(extracted);
    expect(projected.ok).toBe(true);
    expect(projected.hydratedAssetCount).toBe(1);
    const imgEl = projected.doc.slides[0].elements.find((e) => e.id === addedId);
    expect(imgEl?.imageUrl).toMatch(/^data:image\/png;base64,/);
    extracted.assetLoader.dispose();
  });

  it('rejects unresolved external URLs by default and strips them explicitly when requested', async () => {
    let base = createPresentation('Remote URL Check');
    base = applyCommand(base, { type: 'create_slide', label: 's', payload: { name: 'Remote' } });
    const deckWithRemote = applyCommand(base, {
      type: 'add_element',
      label: 'img',
      payload: {
        slideId: base.slides[0].id,
        kind: 'image',
        x: 100,
        y: 100,
        w: 400,
        h: 240,
        props: { imageUrl: 'https://cdn.example.com/photo.png' },
      },
    });

    const readiness = auditStudioDeckOfflineReadiness(deckWithRemote);
    expect(readiness.readyForOfflineExport).toBe(false);
    expect(readiness.remoteUrls).toEqual(['https://cdn.example.com/photo.png']);

    const blocked = await exportPresentationToR1ptBrowser({
      presentation: deckWithRemote,
      readFontBytes: (entry) => fs.readFileSync(path.join(REPO_ROOT, 'public', entry.publicPath)),
      readLicenseText: (licPath) => fs.readFileSync(path.join(REPO_ROOT, 'public', licPath), 'utf8'),
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.code).toBe('unresolved_remote_url');
    }

    const stripped = await exportPresentationToR1ptBrowser({
      presentation: deckWithRemote,
      stripUnresolvedRemoteImages: true,
      readFontBytes: (entry) => fs.readFileSync(path.join(REPO_ROOT, 'public', entry.publicPath)),
      readLicenseText: (licPath) => fs.readFileSync(path.join(REPO_ROOT, 'public', licPath), 'utf8'),
    });
    expect(stripped.ok, stripped.ok ? '' : stripped.error).toBe(true);
    if (stripped.ok) {
      expect(stripped.warnings.some((w) => w.includes('stripped remote imageUrl'))).toBe(true);
    }
  });
});
