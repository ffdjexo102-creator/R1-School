// ─── R1 Presentation Studio 4.0: Cross-Platform .r1pt Runtime Adapter Contract ─
// Filesystem-free, zero-Node shared runtime interface implemented by:
//   1. BrowserR1ptAdapter (`browser-runtime-adapter.ts`) — Web File API,
//      File System Access API, Drag & Drop, Paste, PWA LaunchQueue file_handlers,
//      IndexedDB local offline library, and Service Worker offline caching.
//   2. ElectronR1ptAdapter (`src/lib/desktop/electron-runtime-adapter.ts`) —
//      Desktop native Open/Save dialogs & Windows Explorer file associations.
//   3. AndroidWebViewR1ptAdapter — typed bridge over Android SAF & `window.__r1Player`.

export type R1ptRuntimePlatform = 'browser' | 'electron' | 'android-webview';

export type R1ptPackageSource =
  | 'file-picker'
  | 'drag-drop'
  | 'paste'
  | 'launch-queue'
  | 'recent-cache'
  | 'electron-dialog'
  | 'electron-open-file'
  | 'android-saf'
  | 'android-intent'
  | 'bytes-prop';

export interface R1ptLoadedFile {
  readonly bytes: Uint8Array;
  readonly fileName: string;
  readonly source: R1ptPackageSource;
  readonly byteLength: number;
  readonly openedAt: string;
}

export interface R1ptRecentDeckMeta {
  readonly id: string;
  readonly fileName: string;
  readonly title: string;
  readonly slideCount: number;
  readonly stageWidth: number;
  readonly stageHeight: number;
  readonly byteLength: number;
  readonly savedAt: string;
  readonly sha256Prefix: string;
}

export interface R1ptRuntimeCapabilities {
  readonly openNativeDialog: boolean;
  readonly fileSystemAccessApi: boolean;
  readonly dragAndDrop: boolean;
  readonly launchQueueFileHandler: boolean;
  readonly offlineServiceWorker: boolean;
  readonly recentLocalLibrary: boolean;
  readonly fullscreen: boolean;
}

export type R1ptOpenResult =
  | ({ readonly ok: true } & R1ptLoadedFile)
  | {
      readonly ok: false;
      readonly canceled?: boolean;
      readonly code: string;
      readonly error: string;
    };

export type R1ptSaveResult =
  | {
      readonly ok: true;
      readonly fileName: string;
      readonly byteLength: number;
      readonly channel: 'electron-native' | 'file-system-access' | 'browser-download';
    }
  | {
      readonly ok: false;
      readonly canceled?: boolean;
      readonly code: string;
      readonly error: string;
    };

export interface R1ptRuntimeAdapter {
  readonly platform: R1ptRuntimePlatform;
  readonly capabilities: R1ptRuntimeCapabilities;
  openPackage(): Promise<R1ptOpenResult>;
  savePackage(suggestedName: string, bytes: Uint8Array): Promise<R1ptSaveResult>;
  consumePending?(): Promise<R1ptOpenResult | null>;
  subscribeIncoming?(callback: (file: R1ptLoadedFile) => void): () => void;
  listRecent?(): Promise<readonly R1ptRecentDeckMeta[]>;
  loadRecent?(id: string): Promise<R1ptLoadedFile | null>;
  saveRecent?(meta: R1ptRecentDeckMeta, bytes: Uint8Array): Promise<boolean>;
  deleteRecent?(id: string): Promise<boolean>;
  clearRecent?(): Promise<boolean>;
  registerOfflineRuntime?(): Promise<{ registered: boolean; scope?: string }>;
  dispose?(): void;
}

export type AndroidWebViewBridgeCommand =
  | { readonly type: 'goToSlide'; readonly slideIndex: number }
  | { readonly type: 'nextSlide' }
  | { readonly type: 'prevSlide' }
  | { readonly type: 'nextFragment' }
  | { readonly type: 'prevFragment' }
  | { readonly type: 'seek'; readonly slideIndex: number; readonly fragmentStep: number }
  | { readonly type: 'play' }
  | { readonly type: 'pause' }
  | { readonly type: 'setRate'; readonly rate: number }
  | { readonly type: 'setReducedMotion'; readonly reducedMotion: boolean };

export interface AndroidWebViewBridgeState {
  readonly type: 'player:state';
  readonly slideIndex: number;
  readonly slideCount: number;
  readonly fragmentStep: number;
  readonly playing: boolean;
  readonly rate: number;
  readonly reducedMotion: boolean;
}

export const R1PT_RECENT_LIMITS = {
  maxEntries: 5,
  maxTotalBytes: 50 * 1024 * 1024,
  maxSingleEntryBytes: 25 * 1024 * 1024,
} as const;
