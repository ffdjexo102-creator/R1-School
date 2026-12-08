'use strict';

/**
 * Native application menu for R1 University Desktop.
 *
 * Every view-level action targets the APP view explicitly (deps.getAppWebContents)
 * instead of using roles: with the shell-owned title strip in the same window,
 * the focused webContents can be the strip, and a role would reload/zoom the
 * wrong surface. Edit roles (undo/copy/paste…) stay role-based — they must
 * follow keyboard focus wherever it is.
 */

const { Menu, app, shell } = require('electron');

/**
 * @param {{
 *   getWindow: () => import('electron').BaseWindow | null,
 *   getAppWebContents: () => import('electron').WebContents | null,
 *   getAppOrigin: () => string | null,
 *   isDev: boolean,
 *   openExternal: (url: string) => void,
 *   showAbout: (withShortcuts?: boolean) => void,
 *   getCloseToTray: () => boolean,
 *   onToggleCloseToTray: (value: boolean) => void,
 *   goWorkspace: () => void,
 *   onOpenR1pt?: () => void,
 *   onSignOut: () => void,
 * }} deps
 */
function buildMenu(deps) {
  const appWc = () => deps.getAppWebContents?.() ?? null;

  const zoomBy = (delta) => {
    const wc = appWc();
    if (!wc) return;
    const level = wc.getZoomLevel();
    // 0.5-level steps, Chromium-safe bounds (factor ≈ 0.25×–5×).
    wc.setZoomLevel(Math.min(8, Math.max(-8, level + delta)));
  };

  // The desktop app has no marketing "home": its home is the workspace.
  const goWorkspace = () => deps.goWorkspace?.();

  const template = [
    {
      label: '&File',
      submenu: [
        {
          label: 'Go to Workspace',
          accelerator: 'Ctrl+Shift+H',
          click: goWorkspace,
        },
        {
          label: 'Open .r1pt Presentation…',
          accelerator: 'CmdOrCtrl+O',
          click: () => deps.onOpenR1pt?.(),
        },
        { type: 'separator' },
        { role: 'quit', label: 'Quit' },
      ],
    },
    {
      label: '&Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: '&View',
      submenu: [
        { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: () => appWc()?.reload() },
        { label: 'Force Reload', accelerator: 'CmdOrCtrl+Shift+R', click: () => appWc()?.reloadIgnoringCache() },
        { type: 'separator' },
        { label: 'Zoom In', accelerator: 'CmdOrCtrl+=', click: () => zoomBy(0.5) },
        { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: () => zoomBy(-0.5) },
        { label: 'Reset Zoom', accelerator: 'CmdOrCtrl+0', click: () => appWc()?.setZoomLevel(0) },
        { type: 'separator' },
        {
          label: 'Fullscreen',
          accelerator: 'F11',
          click: () => {
            const win = deps.getWindow();
            if (win) win.setFullScreen(!win.isFullScreen());
          },
        },
        ...(deps.isDev ? [{ type: 'separator' }, { label: 'Toggle Developer Tools', accelerator: 'F12', click: () => appWc()?.toggleDevTools() }] : []),
      ],
    },
    {
      label: '&History',
      submenu: [
        {
          label: 'Back',
          accelerator: 'Alt+Left',
          click: () => appWc()?.goBack(),
        },
        {
          label: 'Forward',
          accelerator: 'Alt+Right',
          click: () => appWc()?.goForward(),
        },
        { type: 'separator' },
        {
          label: 'Workspace',
          accelerator: 'Alt+Home',
          click: goWorkspace,
        },
      ],
    },
    {
      label: '&Account',
      submenu: [
        {
          label: 'Sign Out',
          click: () => deps.onSignOut?.(),
        },
      ],
    },
    {
      label: '&Window',
      submenu: [
        {
          label: 'Minimize',
          click: () => deps.getWindow()?.minimize(),
        },
        {
          label: 'Maximize / Restore',
          click: () => {
            const win = deps.getWindow();
            if (!win) return;
            if (win.isMaximized()) win.unmaximize();
            else win.maximize();
          },
        },
        {
          label: 'Close to System Tray',
          type: 'checkbox',
          checked: !!deps.getCloseToTray?.(),
          click: (item) => deps.onToggleCloseToTray?.(item.checked),
        },
        { type: 'separator' },
        {
          label: 'Close',
          click: () => deps.getWindow()?.close(),
        },
      ],
    },
    {
      label: '&Help',
      submenu: [
        {
          label: 'About R1 University',
          click: () => deps.showAbout(),
        },
        {
          label: 'R1 University on the Web',
          click: () => deps.openExternal('https://r1-univercity.vercel.app'),
        },
        { type: 'separator' },
        {
          label: 'Keyboard Shortcuts',
          click: () => deps.showAbout(true),
        },
      ],
    },
  ];

  return Menu.buildFromTemplate(template);
}

module.exports = { buildMenu };
