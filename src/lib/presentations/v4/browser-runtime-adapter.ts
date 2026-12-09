'use client';

// ─── R1 Presentation Studio 4.0: Universal Browser .r1pt Runtime Adapter ─────
// Enables standard desktop & mobile web browsers to open, verify, play, cache,
// and save `.r1pt` packages without requiring R1 Desktop (EXE) or Android (APK).

import { R1PT_LIMITS, R1PT_MIME_TYPE } from './package-contract';
import {
  R1PT_RECENT_LIMITS,
  type R1ptLoadedFile,
  type R1ptOpenResult,
  type R1ptRecentDeckMeta,
  type R1ptRuntimeAdapter,
  type R1ptRuntimeCapabilities,
  type R1ptSaveResult,
} from './runtime-adapter';

interface FileSystemFileHandleLike {
  getFile(): Promise<File>;
}

interface FileSystemWritableLike {
  write(data: BufferSource | Blob | string): Promise<void>;
  close(): Promise<void>;
}

interface FileSystemSaveHandleLike {
  name?: string;
  createWritable(): Promise<FileSystemWritableLike>;
}

interface LaunchParamsLike {
  readonly files?: ReadonlyArray<FileSystemFileHandleLike>;
}

interface LaunchQueueLike {
  setConsumer(consumer: (launchParams: LaunchParamsLike) => void | Promise<void>): void;
}

interface WindowWithBrowserApis {
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    types?: Array<{ description?: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandleLike[]>;
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: Array<{ description?: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemSaveHandleLike>;
  launchQueue?: LaunchQueueLike;
}

const DB_NAME = 'r1-r1pt-player-db';
const DB_VERSION = 1;
const STORE_NAME = 'recent-packages';
const SW_PATH = '/r1-player-sw.js';

interface StoredRecentRecord {
  id: string;
  fileName: string;
  title: string;
  slideCount: number;
  stageWidth: number;
  stageHeight: number;
  byteLength: number;
  savedAt: string;
  sha256Prefix: string;
  bytes: ArrayBuffer;
}

export function detectBrowserRuntimeCapabilities(): R1ptRuntimeCapabilities {
  if (typeof window === 'undefined') {
    return {
      openNativeDialog: false,
      fileSystemAccessApi: false,
      dragAndDrop: false,
      launchQueueFileHandler: false,
      offlineServiceWorker: false,
      recentLocalLibrary: false,
      fullscreen: false,
    };
  }
  const win = window as unknown as WindowWithBrowserApis;
  const hasFsa = typeof win.showOpenFilePicker === 'function';
  const hasSw =
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof navigator.serviceWorker?.register === 'function';
  const hasIdb = typeof indexedDB !== 'undefined' && typeof indexedDB.open === 'function';
  const hasFullscreen =
    typeof document !== 'undefined' &&
    Boolean(document.fullscreenEnabled ?? document.documentElement?.requestFullscreen);

  return {
    openNativeDialog: hasFsa,
    fileSystemAccessApi: hasFsa,
    dragAndDrop: true,
    launchQueueFileHandler: Boolean(win.launchQueue && typeof win.launchQueue.setConsumer === 'function'),
    offlineServiceWorker: hasSw,
    recentLocalLibrary: hasIdb,
    fullscreen: hasFullscreen,
  };
}

/**
 * Bounded File -> Uint8Array reader that rejects oversized packages BEFORE
 * buffering huge binaries into renderer memory.
 */
export async function readFileAsBytesWithLimit(
  file: File,
  maxBytes: number = R1PT_LIMITS.desktop.maxCompressedBytes,
): Promise<{ ok: true; bytes: Uint8Array; fileName: string } | { ok: false; code: string; error: string }> {
  if (!file) {
    return { ok: false, code: 'no_file', error: 'No .r1pt file provided.' };
  }
  if (file.size === 0) {
    return { ok: false, code: 'empty_file', error: 'Selected .r1pt file is empty (0 bytes).' };
  }
  if (file.size > maxBytes) {
    return {
      ok: false,
      code: 'archive_too_large',
      error: `Selected file "${file.name}" (${file.size.toLocaleString()} bytes) exceeds the ${maxBytes.toLocaleString()}-byte memory limit.`,
    };
  }
  try {
    const ab = await file.arrayBuffer();
    const bytes = new Uint8Array(ab);
    if (bytes.byteLength > maxBytes) {
      return {
        ok: false,
        code: 'archive_too_large',
        error: `Selected file "${file.name}" exceeds the ${maxBytes.toLocaleString()}-byte limit.`,
      };
    }
    return { ok: true, bytes, fileName: file.name || 'presentation.r1pt' };
  } catch (err) {
    return {
      ok: false,
      code: 'read_error',
      error: err instanceof Error ? err.message : 'Unable to read selected .r1pt file.',
    };
  }
}

function openRecentDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined' || typeof indexedDB.open !== 'function') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbReqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function normalizeCleanFilename(suggestedName: string): string {
  const base = suggestedName.trim() || 'presentation.r1pt';
  return base.toLowerCase().endsWith('.r1pt') ? base : `${base}.r1pt`;
}

export class BrowserR1ptAdapter implements R1ptRuntimeAdapter {
  readonly platform = 'browser' as const;
  readonly capabilities: R1ptRuntimeCapabilities;

  private pendingLaunchFile: R1ptLoadedFile | null = null;
  private listeners = new Set<(file: R1ptLoadedFile) => void>();
  private launchConsumerBound = false;

  constructor() {
    this.capabilities = detectBrowserRuntimeCapabilities();
  }

  private bindLaunchQueue(): void {
    if (this.launchConsumerBound || typeof window === 'undefined') return;
    const win = window as unknown as WindowWithBrowserApis;
    if (!win.launchQueue || typeof win.launchQueue.setConsumer !== 'function') return;
    this.launchConsumerBound = true;
    try {
      win.launchQueue.setConsumer(async (launchParams) => {
        const handle = launchParams?.files?.[0];
        if (!handle) return;
        try {
          const file = await handle.getFile();
          const read = await readFileAsBytesWithLimit(file);
          if (!read.ok) return;
          const loaded: R1ptLoadedFile = {
            bytes: read.bytes,
            fileName: read.fileName,
            source: 'launch-queue',
            byteLength: read.bytes.byteLength,
            openedAt: new Date().toISOString(),
          };
          this.pendingLaunchFile = loaded;
          for (const cb of this.listeners) {
            cb(loaded);
          }
        } catch {
          // Ignore malformed launchQueue handle cleanly
        }
      });
    } catch {
      // Non-Chromium or blocked launchQueue API
    }
  }

  async openPackage(): Promise<R1ptOpenResult> {
    if (typeof window === 'undefined') {
      return { ok: false, code: 'browser_unavailable', error: 'Window is unavailable.' };
    }
    const win = window as unknown as WindowWithBrowserApis;
    if (typeof win.showOpenFilePicker !== 'function') {
      return {
        ok: false,
        code: 'fallback_file_input',
        error: 'Use the file picker input in this browser.',
      };
    }

    try {
      const handles = await win.showOpenFilePicker({
        multiple: false,
        types: [
          {
            description: 'R1 Presentation Package (.r1pt)',
            accept: {
              [R1PT_MIME_TYPE]: ['.r1pt'],
              'application/zip': ['.r1pt'],
            },
          },
        ],
      });
      const handle = handles?.[0];
      if (!handle) {
        return { ok: false, canceled: true, code: 'canceled', error: 'File selection canceled.' };
      }
      const file = await handle.getFile();
      const read = await readFileAsBytesWithLimit(file);
      if (!read.ok) return read;
      return {
        ok: true,
        bytes: read.bytes,
        fileName: read.fileName,
        source: 'file-picker',
        byteLength: read.bytes.byteLength,
        openedAt: new Date().toISOString(),
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ok: false, canceled: true, code: 'canceled', error: 'File selection canceled.' };
      }
      return {
        ok: false,
        code: 'fallback_file_input',
        error: err instanceof Error ? err.message : 'File picker failed.',
      };
    }
  }

  async savePackage(suggestedName: string, bytes: Uint8Array): Promise<R1ptSaveResult> {
    const cleanName = normalizeCleanFilename(suggestedName);
    const win = typeof window !== 'undefined' ? (window as unknown as WindowWithBrowserApis) : null;

    if (win && typeof win.showSaveFilePicker === 'function') {
      try {
        const handle = await win.showSaveFilePicker({
          suggestedName: cleanName,
          types: [
            {
              description: 'R1 Presentation Package (.r1pt)',
              accept: { [R1PT_MIME_TYPE]: ['.r1pt'] },
            },
          ],
        });
        const writable = await handle.createWritable();
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        await writable.write(new Blob([copy.buffer], { type: R1PT_MIME_TYPE }));
        await writable.close();
        return {
          ok: true,
          fileName: handle.name || cleanName,
          byteLength: bytes.byteLength,
          channel: 'file-system-access',
        };
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return { ok: false, canceled: true, code: 'canceled', error: 'Save canceled.' };
        }
        // Fall through cleanly to Blob anchor download
      }
    }

    if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
      return {
        ok: false,
        code: 'save_unavailable',
        error: 'Browser download API is unavailable in this environment.',
      };
    }

    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], { type: R1PT_MIME_TYPE });
    const blobUrl = URL.createObjectURL(blob);
    try {
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = cleanName;
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
      return {
        ok: true,
        fileName: cleanName,
        byteLength: bytes.byteLength,
        channel: 'browser-download',
      };
    } finally {
      setTimeout(() => {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          /* ignore */
        }
      }, 1000);
    }
  }

  async consumePending(): Promise<R1ptOpenResult | null> {
    this.bindLaunchQueue();
    if (!this.pendingLaunchFile) return null;
    const f = this.pendingLaunchFile;
    this.pendingLaunchFile = null;
    return { ok: true, ...f };
  }

  subscribeIncoming(callback: (file: R1ptLoadedFile) => void): () => void {
    this.bindLaunchQueue();
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  }

  async listRecent(): Promise<readonly R1ptRecentDeckMeta[]> {
    const db = await openRecentDb();
    if (!db) return [];
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const rows = (await idbReqPromise(tx.objectStore(STORE_NAME).getAll())) as StoredRecentRecord[];
      return rows
        .map(({ bytes: _drop, ...meta }) => {
          void _drop;
          return meta;
        })
        .sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
    } catch {
      return [];
    } finally {
      db.close();
    }
  }

  async loadRecent(id: string): Promise<R1ptLoadedFile | null> {
    const db = await openRecentDb();
    if (!db) return null;
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const row = (await idbReqPromise(tx.objectStore(STORE_NAME).get(id))) as StoredRecentRecord | undefined;
      if (!row || !(row.bytes instanceof ArrayBuffer)) return null;
      const bytes = new Uint8Array(row.bytes);
      return {
        bytes,
        fileName: row.fileName,
        source: 'recent-cache',
        byteLength: bytes.byteLength,
        openedAt: new Date().toISOString(),
      };
    } catch {
      return null;
    } finally {
      db.close();
    }
  }

  async saveRecent(meta: R1ptRecentDeckMeta, bytes: Uint8Array): Promise<boolean> {
    if (bytes.byteLength === 0 || bytes.byteLength > R1PT_RECENT_LIMITS.maxSingleEntryBytes) {
      return false;
    }
    const db = await openRecentDb();
    if (!db) return false;
    try {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const record: StoredRecentRecord = {
        ...meta,
        byteLength: bytes.byteLength,
        bytes: copy.buffer,
      };
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const existing = (await idbReqPromise(store.getAll())) as StoredRecentRecord[];
      await idbReqPromise(store.put(record));

      // Enforce bounded count + total byte budget (LRU eviction)
      const merged = [
        ...existing.filter((r) => r.id !== record.id),
        record,
      ].sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));

      let totalBytes = 0;
      for (let i = 0; i < merged.length; i += 1) {
        totalBytes += merged[i].byteLength;
        if (i >= R1PT_RECENT_LIMITS.maxEntries || totalBytes > R1PT_RECENT_LIMITS.maxTotalBytes) {
          await idbReqPromise(store.delete(merged[i].id));
        }
      }
      return true;
    } catch {
      return false;
    } finally {
      db.close();
    }
  }

  async deleteRecent(id: string): Promise<boolean> {
    const db = await openRecentDb();
    if (!db) return false;
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      await idbReqPromise(tx.objectStore(STORE_NAME).delete(id));
      return true;
    } catch {
      return false;
    } finally {
      db.close();
    }
  }

  async clearRecent(): Promise<boolean> {
    const db = await openRecentDb();
    if (!db) return false;
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      await idbReqPromise(tx.objectStore(STORE_NAME).clear());
      return true;
    } catch {
      return false;
    } finally {
      db.close();
    }
  }

  async registerOfflineRuntime(): Promise<{ registered: boolean; scope?: string }> {
    if (
      typeof navigator === 'undefined' ||
      !('serviceWorker' in navigator) ||
      typeof navigator.serviceWorker?.register !== 'function'
    ) {
      return { registered: false };
    }
    try {
      const reg = await navigator.serviceWorker.register(SW_PATH, { scope: '/' });
      return { registered: true, scope: reg.scope };
    } catch {
      return { registered: false };
    }
  }

  dispose(): void {
    this.listeners.clear();
    this.pendingLaunchFile = null;
  }
}
