'use strict';

/**
 * Preload for the title-bar strip (desktop/titlebar/titlebar.html).
 *
 * Deliberately tiny: the strip is a static chrome surface, so the bridge
 * exposes exactly three window commands and one state subscription. Every
 * command is re-validated in the main process (sender check + action).
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('r1Titlebar', {
  minimize() { ipcRenderer.send('r1-titlebar:control', 'minimize'); },
  toggleMaximize() { ipcRenderer.send('r1-titlebar:control', 'toggle-maximize'); },
  close() { ipcRenderer.send('r1-titlebar:control', 'close'); },

  /**
   * @param {(state: { maximized?: boolean, dark?: boolean, palette?: string }) => void} callback
   * @returns {() => void} unsubscribe
   */
  onState(callback) {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, state) => {
      try { callback(state); } catch { /* never break the strip */ }
    };
    ipcRenderer.on('r1-titlebar:state', listener);
    return () => ipcRenderer.removeListener('r1-titlebar:state', listener);
  },
});
