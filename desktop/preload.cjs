'use strict';

/**
 * Secure preload for the R1 University desktop shell.
 *
 * The renderer is a full Next.js application served from the local server;
 * it needs almost nothing from Node. This bridge deliberately exposes only:
 * - read-only environment facts (versions, platform),
 * - `openExternal` (validated in the main process; never the app origin),
 * - `restartApp` (recovers from a crashed local server),
 * - `onServerState` (splash/error page state events).
 *
 * Anything not listed here does not exist in the renderer. All handlers
 * validate their arguments in the main process.
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('r1Desktop', {
  isDesktop: true,
  platform: process.platform,

  /** App + runtime versions (used by About and diagnostics). */
  getVersions() {
    return ipcRenderer.invoke('r1:get-info');
  },

  /**
   * Open an http(s) URL in the system browser. The main process validates
   * the URL and refuses the app's own origin (that would be a navigation).
   * @param {string} url
   */
  openExternal(url) {
    if (typeof url !== 'string') return Promise.resolve(false);
    return ipcRenderer.invoke('r1:open-external', url);
  },

  /** Restart the local server (error-page recovery path). */
  restartApp() {
    return ipcRenderer.invoke('r1:restart-server');
  },

  /**
   * Subscribe to server lifecycle events for splash/error surfaces.
   * @param {(state: { status: 'starting'|'ready'|'error', message?: string }) => void} callback
   * @returns {() => void} unsubscribe
   */
  onServerState(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, state) => {
      try { callback(state); } catch { /* listener errors never break the host */ }
    };
    ipcRenderer.on('r1:server-state', listener);
    return () => ipcRenderer.removeListener('r1:server-state', listener);
  },

  /** Latest server diagnostics (log tail) for the error page. */
  getDiagnostics() {
    return ipcRenderer.invoke('r1:get-diagnostics');
  },

  /** Open a local .r1pt presentation package through the native Electron Open Dialog. */
  openR1ptFile() {
    return ipcRenderer.invoke('r1:r1pt-open');
  },

  /** Export a validated binary .r1pt archive through the native Electron Save Dialog. */
  saveR1ptFile(suggestedName, bytes) {
    if (typeof suggestedName !== 'string') {
      return Promise.resolve({ ok: false, code: 'invalid_argument', error: 'Invalid filename.' });
    }
    if (!(bytes instanceof Uint8Array || bytes instanceof ArrayBuffer)) {
      return Promise.resolve({ ok: false, code: 'invalid_payload', error: 'Binary .r1pt payload required.' });
    }
    return ipcRenderer.invoke('r1:r1pt-save', suggestedName, bytes);
  },

  /** Consume a .r1pt file opened via Windows Explorer launch or File menu. */
  consumePendingR1pt() {
    return ipcRenderer.invoke('r1:r1pt-consume-pending');
  },

  /** Subscribe to incoming .r1pt Explorer / File menu open notifications. */
  onR1ptOpened(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, info) => {
      try { callback(info); } catch { /* listener errors never break the host */ }
    };
    ipcRenderer.on('r1:r1pt-opened', listener);
    return () => ipcRenderer.removeListener('r1:r1pt-opened', listener);
  },
});

// Theme relay (send-only, no renderer surface): the web app owns its theme
// and expresses it as a `dark` class on <html>; the desktop chrome (title
// strip) observes it rather than duplicating the setting. The observer is
// armed on `document` because documentElement is not yet a Node when the
// sandboxed preload executes.
(() => {
  const ALLOWED_PALETTES = new Set(['green', 'monochrome', 'saffron', 'sky-day', 'sky-night', 'red']);
  let lastKey = null;
  const resolvePalette = (el) => {
    const raw =
      el.getAttribute('data-r1-palette') ||
      (el.getAttribute('data-astryx-theme') || '').replace(/^r1-/, '') ||
      'green';
    return ALLOWED_PALETTES.has(raw) ? raw : 'green';
  };
  const send = () => {
    try {
      const el = document.documentElement;
      if (!el) return;
      const dark = el.classList.contains('dark') || el.getAttribute('data-theme') === 'dark';
      const palette = resolvePalette(el);
      const key = `${dark ? 'd' : 'l'}:${palette}`;
      if (key !== lastKey) {
        lastKey = key;
        ipcRenderer.send('r1:theme-changed', { dark, palette });
      }
    } catch { /* never break the host page */ }
  };
  const arm = (attempt = 0) => {
    try {
      new MutationObserver(send).observe(document, {
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'data-r1-palette', 'data-astryx-theme', 'data-theme'],
      });
      send();
    } catch {
      if (attempt < 20) setTimeout(() => arm(attempt + 1), 50);
    }
  };
  arm();
})();
