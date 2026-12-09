// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BrowserR1ptAdapter,
  detectBrowserRuntimeCapabilities,
  readFileAsBytesWithLimit,
} from './browser-runtime-adapter';
import { isAnonymousPresentationPath, isOfflinePlayerPath } from '../public-route';
import { ElectronR1ptAdapter, createR1ptRuntimeAdapter } from '@/lib/desktop/electron-runtime-adapter';

afterEach(() => {
  vi.restoreAllMocks();
  delete (window as unknown as { launchQueue?: unknown }).launchQueue;
  delete (window as unknown as { showOpenFilePicker?: unknown }).showOpenFilePicker;
  delete (window as unknown as { r1Desktop?: unknown }).r1Desktop;
});

describe('Universal Browser .r1pt Runtime & Platform Adapters', () => {
  it('treats /play as an anonymous zero-auth offline player route alongside /presentation/offline', () => {
    expect(isOfflinePlayerPath('/play')).toBe(true);
    expect(isOfflinePlayerPath('/play/local')).toBe(true);
    expect(isOfflinePlayerPath('/presentation/offline')).toBe(true);
    expect(isAnonymousPresentationPath('/play')).toBe(true);
    expect(isAnonymousPresentationPath('/playground')).toBe(false);
    expect(isAnonymousPresentationPath('/presentations/123')).toBe(false);
  });

  it('rejects empty or oversized files before buffering into memory', async () => {
    const emptyFile = new File([], 'empty.r1pt');
    const resEmpty = await readFileAsBytesWithLimit(emptyFile, 1024);
    expect(resEmpty.ok).toBe(false);
    if (!resEmpty.ok) expect(resEmpty.code).toBe('empty_file');

    const bigFile = new File([new Uint8Array(2048)], 'big.r1pt');
    const resBig = await readFileAsBytesWithLimit(bigFile, 1024);
    expect(resBig.ok).toBe(false);
    if (!resBig.ok) expect(resBig.code).toBe('archive_too_large');

    const okFile = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], 'ok.r1pt');
    const resOk = await readFileAsBytesWithLimit(okFile, 1024);
    expect(resOk.ok).toBe(true);
    if (resOk.ok) {
      expect(resOk.fileName).toBe('ok.r1pt');
      expect(Array.from(resOk.bytes)).toEqual([0x50, 0x4b, 0x03, 0x04]);
    }
  });

  it('supports Chromium PWA window.launchQueue file handling & File System Access picker when available', async () => {
    let consumerFn: ((params: { files?: Array<{ getFile: () => Promise<File> }> }) => Promise<void> | void) | null = null;
    (window as unknown as { launchQueue?: unknown }).launchQueue = {
      setConsumer: vi.fn((cb) => {
        consumerFn = cb;
      }),
    };
    (window as unknown as { showOpenFilePicker?: unknown }).showOpenFilePicker = vi.fn(async () => [
      {
        getFile: async () => new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], 'picked.r1pt'),
      },
    ]);

    const caps = detectBrowserRuntimeCapabilities();
    expect(caps.launchQueueFileHandler).toBe(true);
    expect(caps.fileSystemAccessApi).toBe(true);
    expect(caps.dragAndDrop).toBe(true);

    const adapter = new BrowserR1ptAdapter();
    const picked = await adapter.openPackage();
    expect(picked.ok).toBe(true);
    if (picked.ok) {
      expect(picked.fileName).toBe('picked.r1pt');
      expect(picked.source).toBe('file-picker');
    }

    const incoming: string[] = [];
    const unsub = adapter.subscribeIncoming((f) => incoming.push(`${f.source}:${f.fileName}`));
    expect(consumerFn).toBeTruthy();

    await consumerFn!({
      files: [{ getFile: async () => new File([new Uint8Array([0x50, 0x4b, 0x05, 0x06])], 'explorer-opened.r1pt') }],
    });
    expect(incoming).toEqual(['launch-queue:explorer-opened.r1pt']);

    const pending = await adapter.consumePending();
    expect(pending?.ok).toBe(true);
    if (pending && pending.ok) expect(pending.fileName).toBe('explorer-opened.r1pt');
    unsub();
    adapter.dispose();
  });

  it('falls back safely when IndexedDB is unavailable and delegates cleanly to ElectronR1ptAdapter in Desktop mode', async () => {
    const adapter = new BrowserR1ptAdapter();
    await expect(adapter.listRecent()).resolves.toEqual([]);
    await expect(adapter.loadRecent('missing')).resolves.toBeNull();
    await expect(adapter.deleteRecent('missing')).resolves.toBe(false);
    await expect(adapter.clearRecent()).resolves.toBe(false);
    await expect(adapter.registerOfflineRuntime()).resolves.toEqual({ registered: false });

    expect(createR1ptRuntimeAdapter().platform).toBe('browser');

    const openSpy = vi.fn(async () => ({
      ok: true as const,
      fileName: 'desktop.r1pt',
      byteLength: 4,
      bytes: new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
    }));
    (window as unknown as { r1Desktop?: unknown }).r1Desktop = {
      isDesktop: true,
      openR1ptFile: openSpy,
      saveR1ptFile: vi.fn(async (name: string, bytes: Uint8Array) => ({
        ok: true as const,
        fileName: name,
        byteLength: bytes.byteLength,
      })),
    };

    const selected = createR1ptRuntimeAdapter();
    expect(selected.platform).toBe('electron');
    expect(selected instanceof ElectronR1ptAdapter).toBe(true);
    const opened = await selected.openPackage();
    expect(opened.ok).toBe(true);
    if (opened.ok) {
      expect(opened.source).toBe('electron-dialog');
      expect(opened.fileName).toBe('desktop.r1pt');
    }
  });
});
