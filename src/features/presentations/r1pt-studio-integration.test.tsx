// @vitest-environment jsdom

import { webcrypto } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { applyCommand } from '@/lib/presentations/ops';
import { createPresentation } from '@/lib/presentations/schema';
import { createGoldenV4HdBundle } from '@/lib/presentations/v4/__fixtures__/golden-v4';
import { registerProvisionedFonts } from '@/lib/presentations/v4/font-packs';
import { exportPresentationToR1pt } from '@/lib/presentations/v4/r1pt-export-pipeline';
import { createTrustStore, generateEd25519KeyPair } from '@/lib/presentations/v4/signing';
import { PresentationStoreProvider, usePresentationStore } from './store';
import { R1ptPackageDialog } from './R1ptPackageDialog';
import { Studio } from './Studio';

const REPO_ROOT = path.resolve(__dirname, '../../..');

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

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (window as unknown as { r1Desktop?: unknown }).r1Desktop;
});

function makeSeededDeck() {
  let doc = createPresentation('Studio 4.0 Integration Deck');
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'Title' } });
  const slideId = doc.slides[0].id;
  doc = applyCommand(doc, {
    type: 'add_element',
    label: 'img',
    payload: {
      slideId,
      kind: 'image',
      x: 680,
      y: 120,
      w: 380,
      h: 220,
      props: { imageUrl: TINY_PNG_DATA_URL },
    },
  });
  return doc;
}

describe('Phase 7 — Studio UI .r1pt Package Integration', () => {
  it('mounts inside Studio without disrupting existing workspace chrome and exports + previews offline', { timeout: 60000 }, async () => {
    const seeded = makeSeededDeck();
    const saveMock = vi.fn(async (_name: string, bytes: Uint8Array) => ({
      ok: true as const,
      fileName: 'studio-deck.r1pt',
      byteLength: bytes.byteLength,
    }));

    (window as unknown as { r1Desktop?: Record<string, unknown> }).r1Desktop = {
      isDesktop: true,
      openR1ptFile: async () => ({ ok: false, canceled: true, code: 'canceled', error: 'Canceled' }),
      saveR1ptFile: saveMock,
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : String(input);
        if (url.startsWith('/fonts/')) {
          const diskPath = path.join(REPO_ROOT, 'public', url.slice(1));
          const buf = fs.readFileSync(diskPath);
          return new Response(new Uint8Array(buf), { status: 200 });
        }
        return new Response(JSON.stringify({ ok: true, id: 'p-studio-int', comments: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );

    render(<Studio presentationId="p-studio-int" initial={seeded} />);

    expect(screen.getByTestId('studio-shell')).toBeTruthy();
    expect(screen.getByTestId('workspace-canvas')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Download \.r1presentation/i })).toBeTruthy();

    fireEvent.click(screen.getByTestId('studio-r1pt-open'));
    expect(screen.getByTestId('r1pt-package-dialog')).toBeTruthy();

    // Switch stage to 1920x1080 FHD and trigger Desktop Export
    fireEvent.click(screen.getByRole('radio', { name: /1920×1080/i }));
    fireEvent.click(screen.getByTestId('studio-r1pt-export-btn'));

    await waitFor(
      () => {
        expect(screen.getByTestId('studio-r1pt-export-status').textContent).toContain('Exported studio-deck.r1pt');
      },
      { timeout: 30000 },
    );
    expect(saveMock).toHaveBeenCalledTimes(1);
    const savedBytes = saveMock.mock.calls[0][1] as Uint8Array;
    expect(savedBytes[0]).toBe(0x50);
    expect(savedBytes[1]).toBe(0x4b);

    // Launch real Offline Preview from inside Studio
    fireEvent.click(screen.getByTestId('studio-r1pt-preview-btn'));
    await waitFor(
      () => {
        expect(screen.getByTestId('studio-r1pt-preview-overlay')).toBeTruthy();
        expect(screen.getByTestId('r1pt-slide-stage')).toBeTruthy();
      },
      { timeout: 30000 },
    );
    expect(screen.getByTestId('r1pt-stage-viewport').getAttribute('data-stage-width')).toBe('1920');

    fireEvent.click(screen.getByTestId('studio-r1pt-preview-close'));
    expect(screen.queryByTestId('studio-r1pt-preview-overlay')).toBeNull();

    // Check Assets & Fonts tab displays all 8 SIL OFL 1.1 packs
    fireEvent.click(screen.getByRole('radio', { name: /embedded assets, SIL OFL fonts/i }));
    expect(screen.getByTestId('r1pt-tab-assets').textContent).toContain('SIL OFL 1.1 Fonts');
    expect(screen.getByTestId('r1pt-tab-assets').textContent).toContain('IBM Plex Sans Arabic');
  });

  it('verifies Verified Publisher, Unsigned Local, gated Untrusted Signature, and Corrupted imports into Studio store', async () => {
    const kpTrusted = generateEd25519KeyPair();
    const kpUntrusted = generateEd25519KeyPair();
    const trustStore = createTrustStore([
      {
        keyId: 'r1-prod-test-2026',
        algorithm: 'Ed25519',
        publicKeyPem: kpTrusted.publicKeyPem,
        trustLevel: 'official-r1',
        label: 'R1 Official Production Press',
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

    const signedExp = await exportPresentationToR1pt({
      presentation: { ...presentation, title: 'Imported Verified Deck' },
      registry,
      fontNoticeTexts: fonts.noticeTexts,
      signing: { mode: 'required', keyId: 'r1-prod-test-2026', privateKeyPem: kpTrusted.privateKeyPem },
    });
    const unsignedExp = await exportPresentationToR1pt({
      presentation: { ...presentation, title: 'Imported Unsigned Deck' },
      registry,
      fontNoticeTexts: fonts.noticeTexts,
      signing: { mode: 'none' },
    });
    const untrustedExp = await exportPresentationToR1pt({
      presentation: { ...presentation, title: 'Imported Untrusted Deck' },
      registry,
      fontNoticeTexts: fonts.noticeTexts,
      signing: { mode: 'required', keyId: 'unknown-publisher-key', privateKeyPem: kpUntrusted.privateKeyPem },
    });
    if (!signedExp.ok || !unsignedExp.ok || !untrustedExp.ok) {
      throw new Error('Failed preparing fixture .r1pt packages');
    }

    const seeded = makeSeededDeck();

    function TestHarness() {
      const { doc, commitExternal } = usePresentationStore();
      const [meta, setMeta] = React.useState<{
        fileName: string;
        statusKey: 'verified-publisher' | 'unsigned' | 'untrusted';
        label: string;
        detail: string;
      } | null>(null);
      return (
        <div>
          <span data-testid="harness-title">{doc.title}</span>
          <R1ptPackageDialog
            open={true}
            onClose={() => {}}
            doc={doc}
            importedMeta={meta}
            trustStore={trustStore}
            onImported={(nextDoc, nextMeta) => {
              commitExternal(nextDoc, 'Import .r1pt');
              setMeta(nextMeta);
            }}
            readFontBytes={(entry) => fs.readFileSync(path.join(REPO_ROOT, 'public', entry.publicPath))}
            readLicenseText={(licPath) => fs.readFileSync(path.join(REPO_ROOT, 'public', licPath), 'utf8')}
          />
        </div>
      );
    }

    render(
      <PresentationStoreProvider initial={seeded}>
        <TestHarness />
      </PresentationStoreProvider>,
    );

    fireEvent.click(screen.getByRole('radio', { name: /Import and verify/i }));

    // 1. Corrupted non-ZIP package -> refused cleanly
    const fileInput = screen.getByTestId('studio-r1pt-file-input') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File([new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 1, 2, 3])], 'malware.r1pt')] },
    });
    await waitFor(
      () => {
        expect(screen.getByTestId('studio-r1pt-import-error')).toBeTruthy();
      },
      { timeout: 5000 },
    );
    expect(screen.getByTestId('harness-title').textContent).toBe('Studio 4.0 Integration Deck');

    // 2. Untrusted signature -> Import blocked until user acknowledges warning
    fireEvent.change(fileInput, {
      target: { files: [new File([Uint8Array.from(untrustedExp.buffer)], 'untrusted.r1pt')] },
    });
    await waitFor(
      () => {
        expect(screen.getByTestId('studio-r1pt-trust-badge').getAttribute('data-trust-status')).toBe('untrusted');
      },
      { timeout: 5000 },
    );
    const commitBtn = screen.getByTestId('studio-r1pt-commit-import-btn') as HTMLButtonElement;
    expect(commitBtn.disabled).toBe(true);
    fireEvent.click(screen.getByTestId('studio-r1pt-ack-untrusted'));
    expect(commitBtn.disabled).toBe(false);

    // 3. Unsigned local -> clearly marked 'unsigned' and importable
    fireEvent.change(fileInput, {
      target: { files: [new File([Uint8Array.from(unsignedExp.buffer)], 'local.r1pt')] },
    });
    await waitFor(
      () => {
        expect(screen.getByTestId('studio-r1pt-trust-badge').getAttribute('data-trust-status')).toBe('unsigned');
      },
      { timeout: 5000 },
    );

    // 4. Verified Publisher -> green Verified status & imports into Studio store
    fireEvent.change(fileInput, {
      target: { files: [new File([Uint8Array.from(signedExp.buffer)], 'verified.r1pt')] },
    });
    await waitFor(
      () => {
        expect(screen.getByTestId('studio-r1pt-trust-badge').getAttribute('data-trust-status')).toBe('verified-publisher');
        expect(screen.getByTestId('studio-r1pt-trust-badge').textContent).toContain('R1 Official Production Press');
      },
      { timeout: 5000 },
    );
    fireEvent.click(screen.getByTestId('studio-r1pt-commit-import-btn'));
    expect(screen.getByTestId('harness-title').textContent).toBe('Imported Verified Deck');
    expect(screen.getByTestId('studio-r1pt-active-meta').textContent).toContain('Verified Publisher');
  });
});
