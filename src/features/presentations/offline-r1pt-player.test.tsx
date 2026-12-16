// @vitest-environment jsdom

import { webcrypto } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { createGoldenV4FhdDeck, createGoldenV4HdBundle } from '@/lib/presentations/v4/__fixtures__/golden-v4';
import { PresentationIRv4Schema } from '@/lib/presentations/v4/ir';
import { exportPresentationToR1pt } from '@/lib/presentations/v4/r1pt-export-pipeline';
import { registerProvisionedFonts } from '@/lib/presentations/v4/font-packs';
import { createTrustStore, generateEd25519KeyPair } from '@/lib/presentations/v4/signing';
import { FakePlaybackClock } from '@/lib/presentations/v4/playback-controller';
import { OfflineR1ptPlayer } from './OfflineR1ptPlayer';

const REPO_ROOT = path.resolve(__dirname, '../../..');

beforeAll(() => {
  if (!globalThis.crypto?.subtle) {
    Object.defineProperty(globalThis, 'crypto', {
      value: webcrypto,
      configurable: true,
    });
  }
});

afterEach(() => {
  cleanup();
  delete (window as unknown as { r1Desktop?: unknown }).r1Desktop;
});

describe('OfflineR1ptPlayer (Studio 4.0 Secure Offline Player)', () => {
  it('verifies signed Arabic+English .r1pt offline, distinguishes Verified Publisher, renders embedded assets/fonts & RTL, and isolates scenes in sandboxed iframe', async () => {
    const kp = generateEd25519KeyPair();
    const trustStore = createTrustStore([
      {
        keyId: 'r1-pub-2026',
        algorithm: 'Ed25519',
        publicKeyPem: kp.publicKeyPem,
        trustLevel: 'official-r1',
        label: 'R1 Official Press',
        status: 'active',
      },
    ]);

    const { presentation, registry } = createGoldenV4HdBundle();
    const fonts = registerProvisionedFonts(
      registry,
      (entry) => fs.readFileSync(path.join(REPO_ROOT, 'public', entry.publicPath)),
      {
        scripts: ['latin', 'arabic'],
        readLicenseText: (licPath) => fs.readFileSync(path.join(REPO_ROOT, 'public', licPath), 'utf8'),
      },
    );

    const baseSpec = presentation.theme.inlineSpec!;
    const arabicSlide0 = {
      ...presentation.slides[0],
      elements: [
        {
          ...presentation.slides[0].elements[0],
          id: 'el-v4-title',
          text: {
            alignment: 'start' as const,
            lineHeight: 1.4,
            overflow: 'visible' as const,
            paragraphs: [
              {
                runs: [
                  {
                    text: 'جامعة R1 — درس الفيزياء التفاعلي',
                    fontFamily: 'IBM Plex Sans Arabic',
                    fontSize: 40,
                    weight: 'bold' as const,
                  },
                ],
              },
            ],
          },
        },
        ...presentation.slides[0].elements.slice(1),
      ],
    };

    const doc = PresentationIRv4Schema.parse({
      ...presentation,
      title: 'درس الفيزياء — Offline Verified Deck',
      slides: [arabicSlide0, ...presentation.slides.slice(1)],
      theme: {
        ...presentation.theme,
        inlineSpec: {
          ...baseSpec,
          typography: {
            ...baseSpec.typography,
            fontPair: { display: 'Inter', body: 'IBM Plex Sans Arabic' },
            fontAssets: [...fonts.descriptors],
          },
        },
      },
    });

    const exp = await exportPresentationToR1pt({
      presentation: doc,
      registry,
      fontNoticeTexts: fonts.noticeTexts,
      signing: { mode: 'required', keyId: 'r1-pub-2026', privateKeyPem: kp.privateKeyPem },
    });
    expect(exp.ok, exp.ok ? '' : exp.error).toBe(true);
    if (!exp.ok) return;

    const clock = new FakePlaybackClock(0);
    render(
      <OfflineR1ptPlayer
        initialBytes={exp.buffer}
        initialFileName="physics-arabic.r1pt"
        trustStore={trustStore}
        clock={clock}
      />,
    );

    await waitFor(
      () => {
        expect(screen.getByTestId('r1pt-trust-badge').getAttribute('data-trust-status')).toBe(
          'verified-publisher',
        );
      },
      { timeout: 6000 },
    );

    expect(screen.getByTestId('r1pt-trust-badge').textContent).toContain('R1 Official Press');
    expect(screen.getByTestId('r1pt-integrity-badge').getAttribute('data-offline-ready')).toBe('true');

    // Stage renders Arabic RTL + embedded data: PNG + embedded data:font/woff2 @font-face rules
    const stage = screen.getByTestId('r1pt-slide-stage');
    expect(stage.getAttribute('data-rtl')).toBe('true');
    expect(stage.getAttribute('dir')).toBe('rtl');
    expect(screen.getByTestId('r1pt-font-styles').textContent).toContain('data:font/woff2;base64,');

    // Hidden fragment reveals on step advance, then steps back
    const titleNode = stage.querySelector('[data-r1-el-id="el-v4-title"]')!;
    const imgNode = stage.querySelector('[data-r1-el-id="el-v4-img"]')!;
    expect(titleNode.getAttribute('data-r1-fragment-visible')).toBe('false');

    fireEvent.click(screen.getByTestId('r1pt-next-fragment'));
    expect(titleNode.getAttribute('data-r1-fragment-visible')).toBe('true');
    const renderedImg = imgNode.querySelector('img');
    expect(renderedImg?.getAttribute('src') ?? '').toMatch(/^data:image\/png;base64,/);

    // Navigate to slide 2 (HyperFrames scene rendered strictly in opaque sandbox="allow-scripts" iframe)
    fireEvent.click(screen.getByTestId('r1pt-next-slide'));
    const sceneIframe = screen.getByTestId('r1pt-scene-iframe');
    expect(sceneIframe.getAttribute('sandbox')).toBe('allow-scripts');
    expect(sceneIframe.getAttribute('sandbox')).not.toContain('allow-same-origin');
    expect(sceneIframe.getAttribute('srcdoc') ?? '').toContain("connect-src 'none'");

    // Play, Speed, Seek, Pause, Stop, Reduced Motion toggles
    fireEvent.click(screen.getByTestId('r1pt-play-btn'));
    expect(screen.getByTestId('r1pt-status-readout').textContent).toContain('playing');
    const speedTrigger = screen.getByTestId('r1pt-speed-select').querySelector('[role="combobox"]') as HTMLElement;
    fireEvent.click(speedTrigger);
    fireEvent.click(screen.getByRole('option', { name: '1.5x' }));
    fireEvent.click(screen.getByTestId('r1pt-reduced-motion-toggle'));
    expect(screen.getByTestId('r1pt-slide-stage')).toBeTruthy();

    fireEvent.change(screen.getByTestId('r1pt-seek-slider'), { target: { value: '0' } });
    fireEvent.click(screen.getByTestId('r1pt-stop-btn'));
    expect(screen.getByTestId('r1pt-status-readout').textContent).toContain('stopped');
  });

  it('distinguishes Unsigned Local, blocks Untrusted Signature until acknowledged, refuses Corrupted archives, and supports 1080p + Desktop IPC', async () => {
    const kp = generateEd25519KeyPair();
    const { registry: fhdRegistry } = createGoldenV4HdBundle();
    const fhd = createGoldenV4FhdDeck();
    const unsignedExp = await exportPresentationToR1pt({
      presentation: fhd,
      registry: fhdRegistry,
      signing: { mode: 'none' },
    });
    expect(unsignedExp.ok, unsignedExp.ok ? '' : unsignedExp.error).toBe(true);
    if (!unsignedExp.ok) return;

    // Desktop IPC mock
    const saveMock = vi.fn(async (name: string, bytes: Uint8Array) => ({
      ok: true,
      fileName: name,
      byteLength: bytes.byteLength,
    }));
    (window as unknown as { r1Desktop?: unknown }).r1Desktop = {
      isDesktop: true,
      consumePendingR1pt: vi.fn(async () => ({
        ok: true,
        fileName: 'fhd-lesson.r1pt',
        byteLength: unsignedExp.buffer.byteLength,
        bytes: unsignedExp.buffer,
      })),
      openR1ptFile: vi.fn(async () => ({ ok: false, canceled: true, code: 'canceled', error: 'Canceled' })),
      saveR1ptFile: saveMock,
      onR1ptOpened: vi.fn(() => () => undefined),
    };

    const { rerender } = render(<OfflineR1ptPlayer />);
    await waitFor(() => {
      expect(screen.getByTestId('r1pt-trust-badge').getAttribute('data-trust-status')).toBe('unsigned');
    });
    expect(screen.getByTestId('r1pt-stage-viewport').getAttribute('data-stage-width')).toBe('1920');
    expect(screen.getByTestId('r1pt-stage-viewport').getAttribute('data-stage-height')).toBe('1080');

    // Save via Desktop bridge
    fireEvent.click(screen.getByTestId('r1pt-save-btn'));
    await waitFor(() => expect(saveMock).toHaveBeenCalledTimes(1));

    // Strict signed-only toggle rejects unsigned local deck
    fireEvent.click(screen.getByTestId('r1pt-strict-signed-toggle'));
    await waitFor(() => {
      expect(screen.getByTestId('r1pt-error-banner').textContent).toContain('missing_signature');
    });

    // Toggle back to inspect-only mode; untrusted key gates rendering until explicit acknowledgment
    fireEvent.click(screen.getByTestId('r1pt-strict-signed-toggle'));
    const signedOther = await exportPresentationToR1pt({
      presentation: fhd,
      registry: fhdRegistry,
      signing: { mode: 'required', keyId: 'foreign-org', privateKeyPem: kp.privateKeyPem },
    });
    expect(signedOther.ok, signedOther.ok ? '' : signedOther.error).toBe(true);
    if (!signedOther.ok) return;

    rerender(<OfflineR1ptPlayer initialBytes={signedOther.buffer} initialFileName="foreign.r1pt" />);
    await waitFor(() => {
      expect(screen.getByTestId('r1pt-untrusted-gate')).toBeTruthy();
    });
    expect(screen.queryByTestId('r1pt-slide-stage')).toBeNull();
    fireEvent.click(screen.getByTestId('r1pt-acknowledge-untrusted'));
    expect(screen.getByTestId('r1pt-slide-stage')).toBeTruthy();

    // Corrupted archive fails verification cleanly with zero stage rendered
    rerender(
      <OfflineR1ptPlayer
        initialBytes={new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])}
        initialFileName="broken.r1pt"
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId('r1pt-error-banner').textContent).toContain('not_a_zip');
    });
    expect(screen.queryByTestId('r1pt-slide-stage')).toBeNull();
  });

  it('renders interactive .glb + player/index.html bundles inside a strict sandboxed iframe with model attribution', async () => {
    const jsonBytes = new TextEncoder().encode('{"asset":{"version":"2.0"}} ');
    const glb = new Uint8Array(20 + jsonBytes.byteLength);
    const dv = new DataView(glb.buffer);
    glb.set([0x67, 0x6c, 0x54, 0x46], 0);
    dv.setUint32(4, 2, true);
    dv.setUint32(8, glb.byteLength, true);
    dv.setUint32(12, jsonBytes.byteLength, true);
    dv.setUint32(16, 0x4e4f534a, true);
    glb.set(jsonBytes, 20);

    const { registry: reg } = createGoldenV4HdBundle();
    const modelRec = reg.register({
      bytes: glb,
      declaredMime: 'model/gltf-binary',
      filename: 'body.glb',
    });

    const fhd = createGoldenV4FhdDeck();
    const bundleDoc = PresentationIRv4Schema.parse({
      ...fhd,
      id: 'interactive-model-deck',
      title: 'Interactive Anatomy Bundle',
      assets: reg.toLocalManifest(),
      extensions: {
        r1InteractiveBundle: {
          version: '1.0.0',
          entrypoint: 'player/index.html',
          kind: 'interactive-3d-deck',
          assets: {
            model: { assetId: modelRec.assetId, category: 'model' },
          },
        },
      },
    });

    const exp = await exportPresentationToR1pt({
      presentation: bundleDoc,
      registry: reg,
      offlinePlayerHtml: '<!doctype html><html><head><title>3D</title></head><body><div id="app">OK</div></body></html>',
      extraLicenseFiles: [
        {
          path: 'META-INF/licenses/model-attribution.txt',
          bytes: new TextEncoder().encode('Z-Anatomy - CC-BY-SA 4.0'),
          mimeType: 'text/plain',
        },
      ],
      signing: { mode: 'none' },
    });
    expect(exp.ok, exp.ok ? '' : exp.error).toBe(true);
    if (!exp.ok) return;

    render(<OfflineR1ptPlayer initialBytes={exp.buffer} initialFileName="anatomy.r1pt" />);

    await waitFor(() => {
      expect(screen.getByTestId('r1pt-integrity-badge').getAttribute('data-offline-ready')).toBe('true');
    });

    const bundleIframe = screen.getByTestId('r1pt-interactive-bundle-iframe');
    expect(bundleIframe.getAttribute('sandbox')).toBe('allow-scripts');
    expect(bundleIframe.getAttribute('sandbox')).not.toContain('allow-same-origin');
    expect(bundleIframe.getAttribute('srcdoc') ?? '').toContain("connect-src 'none'");

    expect(screen.getByRole('img', { name: 'R1PT' }).getAttribute('src')).toBe('/r1pt-file-icon.png');

    const origCreateObjectUrl = URL.createObjectURL;
    const origRevokeObjectUrl = URL.revokeObjectURL;
    const createMock = vi.fn(() => 'blob:mock-offline-html');
    const revokeMock = vi.fn();
    URL.createObjectURL = createMock;
    URL.revokeObjectURL = revokeMock;
    const origAnchorClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = vi.fn();
    try {
      fireEvent.click(screen.getByTestId('r1pt-export-html-btn'));
      expect(createMock).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('r1pt-save-status').textContent).toContain('Exported double-click offline HTML');
    } finally {
      HTMLAnchorElement.prototype.click = origAnchorClick;
      URL.createObjectURL = origCreateObjectUrl;
      URL.revokeObjectURL = origRevokeObjectUrl;
    }

    fireEvent.click(screen.getByTestId('r1pt-licenses-btn'));
    expect(screen.getByTestId('r1pt-model-attribution-section').textContent).toContain('Z-Anatomy - CC-BY-SA 4.0');
  });
});
