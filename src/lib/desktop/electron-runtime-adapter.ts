'use client';

// ─── R1 Presentation Studio 4.0: Electron Desktop .r1pt Runtime Adapter ───────
// Implements the shared `R1ptRuntimeAdapter` contract over `r1pt-bridge.ts`
// so Desktop, Universal Browser, and Android WebView share one player contract.

import {
  consumeDesktopPendingR1pt,
  isDesktopR1ptAvailable,
  openDesktopR1ptFile,
  saveDesktopOrBrowserR1ptFile,
  subscribeDesktopR1ptOpened,
} from './r1pt-bridge';
import { BrowserR1ptAdapter } from '@/lib/presentations/v4/browser-runtime-adapter';
import type {
  R1ptLoadedFile,
  R1ptOpenResult,
  R1ptRuntimeAdapter,
  R1ptRuntimeCapabilities,
  R1ptSaveResult,
} from '@/lib/presentations/v4/runtime-adapter';

export class ElectronR1ptAdapter implements R1ptRuntimeAdapter {
  readonly platform = 'electron' as const;
  readonly capabilities: R1ptRuntimeCapabilities = {
    openNativeDialog: true,
    fileSystemAccessApi: false,
    dragAndDrop: true,
    launchQueueFileHandler: false,
    offlineServiceWorker: false,
    recentLocalLibrary: false,
    fullscreen: true,
  };

  async openPackage(): Promise<R1ptOpenResult> {
    const res = await openDesktopR1ptFile();
    if (!res.ok) return res;
    return {
      ok: true,
      bytes: res.bytes,
      fileName: res.fileName,
      source: 'electron-dialog',
      byteLength: res.byteLength,
      openedAt: new Date().toISOString(),
    };
  }

  async savePackage(suggestedName: string, bytes: Uint8Array): Promise<R1ptSaveResult> {
    const res = await saveDesktopOrBrowserR1ptFile(suggestedName, bytes);
    if (!res.ok) return res;
    return {
      ok: true,
      fileName: res.fileName,
      byteLength: res.byteLength,
      channel: res.channel,
    };
  }

  async consumePending(): Promise<R1ptOpenResult | null> {
    const res = await consumeDesktopPendingR1pt();
    if (!res.ok) return null;
    return {
      ok: true,
      bytes: res.bytes,
      fileName: res.fileName,
      source: 'electron-open-file',
      byteLength: res.byteLength,
      openedAt: new Date().toISOString(),
    };
  }

  subscribeIncoming(callback: (file: R1ptLoadedFile) => void): () => void {
    return subscribeDesktopR1ptOpened(() => {
      void this.consumePending().then((res) => {
        if (res && res.ok) callback(res);
      });
    });
  }
}

export function createR1ptRuntimeAdapter(): R1ptRuntimeAdapter {
  return isDesktopR1ptAvailable() ? new ElectronR1ptAdapter() : new BrowserR1ptAdapter();
}
