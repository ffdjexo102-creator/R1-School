'use client';

// ─── R1 Presentation Studio 4.0: Desktop .r1pt Renderer Bridge ────────────────
// Typed adapter over `window.r1Desktop` IPC with graceful standard-browser
// export fallback (Blob download) when running outside Electron Desktop.

export type DesktopR1ptOpenResult =
  | {
      readonly ok: true;
      readonly fileName: string;
      readonly byteLength: number;
      readonly bytes: Uint8Array;
    }
  | {
      readonly ok: false;
      readonly canceled?: boolean;
      readonly code: string;
      readonly error: string;
    };

export type DesktopR1ptSaveResult =
  | {
      readonly ok: true;
      readonly fileName: string;
      readonly byteLength: number;
    }
  | {
      readonly ok: false;
      readonly canceled?: boolean;
      readonly code: string;
      readonly error: string;
    };

export interface R1DesktopR1ptBridge {
  readonly isDesktop?: boolean;
  openR1ptFile?: () => Promise<DesktopR1ptOpenResult>;
  saveR1ptFile?: (suggestedName: string, bytes: Uint8Array | ArrayBuffer) => Promise<DesktopR1ptSaveResult>;
  consumePendingR1pt?: () => Promise<DesktopR1ptOpenResult>;
  onR1ptOpened?: (callback: (info: { fileName?: string }) => void) => () => void;
}

function getDesktopApi(): R1DesktopR1ptBridge | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { r1Desktop?: R1DesktopR1ptBridge }).r1Desktop;
  if (!candidate || !candidate.isDesktop) return null;
  return candidate;
}

export function isDesktopR1ptAvailable(): boolean {
  const api = getDesktopApi();
  return Boolean(
    api &&
      typeof api.openR1ptFile === 'function' &&
      typeof api.saveR1ptFile === 'function',
  );
}

function normalizeIncomingBytes(raw: unknown): Uint8Array | null {
  if (raw instanceof Uint8Array) return raw;
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  if (ArrayBuffer.isView(raw)) {
    return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  }
  return null;
}

export async function openDesktopR1ptFile(): Promise<DesktopR1ptOpenResult> {
  const api = getDesktopApi();
  if (!api || typeof api.openR1ptFile !== 'function') {
    return {
      ok: false,
      code: 'desktop_unavailable',
      error: 'Native Desktop file dialog is unavailable in standard web browsers.',
    };
  }
  const res = await api.openR1ptFile();
  if (!res || typeof res !== 'object') {
    return { ok: false, code: 'invalid_ipc_response', error: 'Unexpected empty IPC response.' };
  }
  if (!res.ok) return res;
  const bytes = normalizeIncomingBytes(res.bytes);
  if (!bytes) {
    return { ok: false, code: 'invalid_payload', error: 'Desktop returned invalid binary bytes.' };
  }
  return {
    ok: true,
    fileName: res.fileName,
    byteLength: bytes.byteLength,
    bytes,
  };
}

export async function consumeDesktopPendingR1pt(): Promise<DesktopR1ptOpenResult> {
  const api = getDesktopApi();
  if (!api || typeof api.consumePendingR1pt !== 'function') {
    return { ok: false, code: 'no_pending_file', error: 'No pending desktop .r1pt file.' };
  }
  const res = await api.consumePendingR1pt();
  if (!res || typeof res !== 'object') {
    return { ok: false, code: 'no_pending_file', error: 'No pending desktop .r1pt file.' };
  }
  if (!res.ok) return res;
  const bytes = normalizeIncomingBytes(res.bytes);
  if (!bytes) {
    return { ok: false, code: 'invalid_payload', error: 'Pending desktop .r1pt payload is invalid.' };
  }
  return {
    ok: true,
    fileName: res.fileName,
    byteLength: bytes.byteLength,
    bytes,
  };
}

export function subscribeDesktopR1ptOpened(
  callback: (info: { fileName?: string }) => void,
): () => void {
  const api = getDesktopApi();
  if (!api || typeof api.onR1ptOpened !== 'function') {
    return () => {};
  }
  return api.onR1ptOpened(callback);
}

/**
 * Save a verified binary `.r1pt` package using Electron's native Save Dialog
 * when running inside R1 Desktop, or a zero-network local Blob download in web.
 */
export async function saveDesktopOrBrowserR1ptFile(
  suggestedName: string,
  bytes: Uint8Array,
): Promise<DesktopR1ptSaveResult & { channel: 'electron-native' | 'browser-download' }> {
  const cleanName = suggestedName.toLowerCase().endsWith('.r1pt')
    ? suggestedName
    : `${suggestedName}.r1pt`;

  const api = getDesktopApi();
  if (api && typeof api.saveR1ptFile === 'function') {
    const res = await api.saveR1ptFile(cleanName, bytes);
    return { ...res, channel: 'electron-native' };
  }

  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return {
      ok: false,
      code: 'save_unavailable',
      error: 'Browser download API is unavailable in this environment.',
      channel: 'browser-download',
    };
  }

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: 'application/vnd.r1.presentation+zip' });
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
        /* ignore cleanup errors */
      }
    }, 1000);
  }
}
