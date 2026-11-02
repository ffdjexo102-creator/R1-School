'use strict';

/**
 * Persist the main window's bounds across launches.
 * Stored in the userData directory (never inside the app tree, which is
 * read-only when installed). Corrupt or off-screen states fall back to
 * defaults instead of throwing or rendering an invisible window.
 */

const fs = require('node:fs');
const path = require('node:path');

const STATE_FILE = 'desktop-window-state.json';
const DEFAULTS = { width: 1280, height: 800, maximized: false };

function statePath(userDataDir) {
  return path.join(userDataDir, STATE_FILE);
}

function loadWindowState(userDataDir) {
  try {
    const raw = fs.readFileSync(statePath(userDataDir), 'utf8');
    const parsed = JSON.parse(raw);
    const state = {
      width: Number.isInteger(parsed.width) ? parsed.width : DEFAULTS.width,
      height: Number.isInteger(parsed.height) ? parsed.height : DEFAULTS.height,
      x: Number.isInteger(parsed.x) ? parsed.x : undefined,
      y: Number.isInteger(parsed.y) ? parsed.y : undefined,
      maximized: !!parsed.maximized,
    };
    return state;
  } catch {
    return { ...DEFAULTS };
  }
}

/**
 * Clamp a persisted state to the nearest display, dropping x/y when the
 * saved position no longer exists (monitor unplugged, resolution change).
 */
function clampWindowState(state, screen) {
  try {
    const displays = screen.getAllDisplays();
    const visible = state.x === undefined || state.y === undefined
      ? null
      : displays.find((d) => (
          state.x >= d.workArea.x - 40
          && state.x < d.workArea.x + d.workArea.width
          && state.y >= d.workArea.y - 40
          && state.y < d.workArea.y + d.workArea.height
        ));
    if (!visible) {
      return { width: state.width, height: state.height, maximized: state.maximized };
    }
    return { ...state };
  } catch {
    return { width: state.width, height: state.height, maximized: state.maximized };
  }
}

function saveWindowState(userDataDir, win) {
  try {
    const bounds = win.getBounds();
    const state = {
      ...bounds,
      maximized: win.isMaximized(),
    };
    fs.mkdirSync(userDataDir, { recursive: true });
    fs.writeFileSync(statePath(userDataDir), JSON.stringify(state, null, 2), 'utf8');
  } catch {
    // Persistence is best-effort; never block shutdown on it.
  }
}

module.exports = { loadWindowState, clampWindowState, saveWindowState };
