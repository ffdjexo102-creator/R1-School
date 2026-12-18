'use strict';

/**
 * R1 University Desktop — Electron main process.
 *
 * Responsibilities:
 * - Spawn the local Next.js standalone server on 127.0.0.1:<dynamic-port>
 *   using Electron's bundled Node runtime (`ELECTRON_RUN_AS_NODE=1`).
 * - Render the full R1 University Web UI inside a hardened BrowserView/BaseWindow
 *   shell with a custom editorial title strip (same UI, auth pages, AI Tutor,
 *   Presentation Studio, PhET labs, and API routes as web).
 * - Intercept Google OAuth `/auth/v1/authorize?provider=google` flows so
 *   Google consent runs in the system browser (PKCE S256 in main process) and
 *   returns via `r1university://auth-callback` (or `r1://auth/callback`).
 * - Enforce navigation allowlists, app-origin-scoped permissions, native Save
 *   dialogs, single-instance locking, tray presence, and clean child shutdown.
 */

const fs = require('node:fs');
const path = require('node:path');
const {
  app, BaseWindow, WebContentsView, BrowserWindow, Menu, Tray, session,
  shell, dialog, ipcMain, screen,
} = require('electron');
const { ServerHost } = require('./server-host.cjs');
const { buildMenu } = require('./menu.cjs');
const { loadWindowState, clampWindowState, saveWindowState } = require('./window-state.cjs');
const { loadPreferences, savePreferences } = require('./preferences.cjs');
const { DesktopAuth, PENDING_TTL_MS } = require('./oauth.cjs');
const {
  createR1ptNativeController,
  extractR1ptPathFromArgv,
} = require('./r1pt-native.cjs');

// ── Identity ─────────────────────────────────────────────────────────────────
const APP_ID = 'app.r1university.desktop';
const PRIMARY_SCHEME = 'r1university';
const DEEP_LINK_SCHEMES = [PRIMARY_SCHEME, 'r1'];
app.setAppUserModelId(APP_ID);

// ── State ────────────────────────────────────────────────────────────────────
const TITLEBAR_HEIGHT = 40;

/** @type {BaseWindow|null} */
let mainWindow = null;
/** @type {WebContentsView|null} */
let appView = null;
/** @type {WebContentsView|null} */
let titlebarView = null;
/** @type {Tray|null} */
let tray = null;
/** @type {ServerHost|null} */
let host = null;
let quitting = false;
let serverPort = null;
/** @type {string|null} */
let appOrigin = null;
/** @type {{ closeToTray: boolean }} */
let prefs = { closeToTray: false };
/** Deep-link path captured before the server reported ready. */
let pendingAppPath = null;
/** Desktop auth (PKCE system-browser Google OAuth + session cookie jar). */
let auth = null;
/** OAuth deep-link received before the server finished booting. */
let pendingOAuthLink = null;
/** Google round-trip watchdog handle. */
let googleWatchdog = null;

const OFFLINE_R1PT_PATH = '/presentation/offline?source=desktop';
const r1ptNative = createR1ptNativeController({
  dialog,
  getWindow: () => mainWindow,
  getDefaultDir: () => app.getPath('documents'),
});

const IS_DEV = !app.isPackaged;
const WORKSPACE_PATH = '/community';
const SUPABASE_FALLBACK_HOST = 'pdioqpxvgiotuhkvbchj.supabase.co';
const ALLOWED_NAV_HOSTS = new Set([
  'accounts.google.com',
  'www.google.com',
  'consent.google.com',
  'myaccount.google.com',
  'accounts.youtube.com',
  'phet.colorado.edu',
  'phet-direct.colorado.edu',
]);
const ALLOWED_APP_PERMISSIONS = new Set([
  'media',
  'clipboard-sanitized-write',
  'clipboard-read',
  'fullscreen',
]);

if (process.env.R1_DESKTOP_USER_DATA) {
  try { app.setPath('userData', path.resolve(process.env.R1_DESKTOP_USER_DATA)); } catch { /* default */ }
}

function getSupabaseOrigin() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || `https://${SUPABASE_FALLBACK_HOST}`;
  try {
    return new URL(supabaseUrl).origin;
  } catch {
    return `https://${SUPABASE_FALLBACK_HOST}`;
  }
}

function computeAllowedOrigins() {
  const origins = new Set([getSupabaseOrigin()]);
  const extras = (process.env.R1_DESKTOP_EXTRA_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const raw of extras) {
    try {
      const u = new URL(raw);
      if (u.protocol === 'https:' || u.protocol === 'http:') origins.add(u.origin);
    } catch { /* ignore malformed entries */ }
  }
  return origins;
}

let allowedOrigins = computeAllowedOrigins();

function isAppUrl(candidate) {
  if (typeof candidate !== 'string' || serverPort === null) return false;
  try {
    const u = new URL(candidate);
    return u.protocol === 'http:' && u.hostname === '127.0.0.1' && u.port === String(serverPort);
  } catch {
    return false;
  }
}

function isAllowedNavigation(candidate) {
  if (isAppUrl(candidate)) return true;
  try {
    const u = new URL(candidate);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    if (allowedOrigins.has(u.origin)) return true;
    return ALLOWED_NAV_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

function isSafeAppPath(p) {
  return typeof p === 'string' && p.startsWith('/') && !p.startsWith('//')
    && !p.includes('\\') && p.length <= 200;
}

/** Open an external http(s) URL in the OS browser; refuse local app origin. */
function openExternal(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  if (isAppUrl(url.href)) return false;
  shell.openExternal(url.href).catch(() => { /* best-effort */ });
  return true;
}

/**
 * Intercept browser-based Supabase Google OAuth navigations so consent happens
 * in the OS system browser and returns via `r1university://auth-callback`.
 */
function extractGoogleOAuthNext(candidateUrl) {
  try {
    const u = new URL(candidateUrl);
    const supabaseOrigin = getSupabaseOrigin();
    if (u.origin !== supabaseOrigin) return null;
    if (!u.pathname.endsWith('/auth/v1/authorize')) return null;
    if ((u.searchParams.get('provider') || '').toLowerCase() !== 'google') return null;

    let nextPath = WORKSPACE_PATH;
    const rawRedirectTo = u.searchParams.get('redirect_to');
    if (rawRedirectTo) {
      try {
        const inner = new URL(rawRedirectTo);
        const candidateNext = inner.searchParams.get('next');
        if (candidateNext && isSafeAppPath(candidateNext)) {
          nextPath = candidateNext;
        }
      } catch { /* keep default */ }
    }
    return { nextPath };
  } catch {
    return null;
  }
}

// ── Deep links (r1university:// and r1://) ───────────────────────────────────
function isOAuthDeepLink(rawUrl) {
  try {
    const u = new URL(String(rawUrl));
    const proto = u.protocol.toLowerCase();
    const host = (u.hostname || '').toLowerCase();
    const pathname = (u.pathname || '').replace(/\/+$/, '');
    if (proto === 'r1university:' && host === 'auth-callback') return true;
    if ((proto === 'r1:' || proto === 'r1university:') && host === 'auth' && pathname === '/callback') return true;
    return false;
  } catch {
    return false;
  }
}

function deepLinkToPath(rawUrl) {
  if (isOAuthDeepLink(rawUrl)) return null;
  try {
    const u = new URL(String(rawUrl));
    const proto = u.protocol.slice(0, -1).toLowerCase();
    if (!DEEP_LINK_SCHEMES.includes(proto)) return null;
    const rawTarget = `${u.hostname || ''}${u.pathname || '/'}`;
    const normalizedPath = `/${rawTarget.replace(/^\/+/, '')}`;
    const fullTarget = `${normalizedPath}${u.search || ''}`;
    if (!/^[a-z0-9\-./_%?=&:+~#@]*$/i.test(fullTarget)) return null;
    return fullTarget;
  } catch {
    return null;
  }
}

function deepLinkFromArgv(argv) {
  for (const arg of argv || []) {
    if (typeof arg !== 'string') continue;
    const lower = arg.toLowerCase();
    if (DEEP_LINK_SCHEMES.some((scheme) => lower.startsWith(`${scheme}://`))) {
      return arg;
    }
  }
  return null;
}

async function startGoogleSignIn(nextPath = WORKSPACE_PATH) {
  if (!auth) return false;
  let authorizeUrl;
  try {
    authorizeUrl = await auth.beginGoogleSignIn(nextPath);
  } catch {
    return false;
  }
  const opened = openExternal(authorizeUrl);
  if (!opened) return false;
  if (googleWatchdog) clearTimeout(googleWatchdog);
  googleWatchdog = setTimeout(() => {
    googleWatchdog = null;
    if (auth?.isGoogleFlowExpired()) {
      auth.cancelPending('expired');
    }
  }, PENDING_TTL_MS + 1000);
  return true;
}

async function handleOAuthDeepLink(rawUrl) {
  if (!auth || !appOrigin) {
    pendingOAuthLink = String(rawUrl);
    return;
  }
  let query;
  try {
    query = new URL(String(rawUrl)).searchParams;
  } catch {
    return;
  }
  if (googleWatchdog) {
    clearTimeout(googleWatchdog);
    googleWatchdog = null;
  }
  const result = await auth.handleOAuthCallback(query);
  if (result.ok) {
    showMainWindow();
    const target = isSafeAppPath(result.nextPath) ? result.nextPath : WORKSPACE_PATH;
    loadAppUrl(target);
    return;
  }
  if (await auth.hasSessionCookie()) {
    console.log('[r1-auth] stale oauth callback ignored (session exists)');
    return;
  }
  showMainWindow();
  const errorCode = result.reason === 'provider-error' ? 'access_denied' : 'auth_callback_error';
  loadAppUrl(`/auth/login?error=${encodeURIComponent(errorCode)}`);
}

function navigateDeepLink(rawUrl) {
  if (isOAuthDeepLink(rawUrl)) {
    handleOAuthDeepLink(rawUrl);
    return true;
  }
  const target = deepLinkToPath(rawUrl);
  if (!target) return false;
  if (!appOrigin || !appView) {
    pendingAppPath = target;
    return true;
  }
  let url;
  try {
    url = new URL(target, appOrigin);
  } catch {
    return false;
  }
  if (url.origin !== appOrigin) return false;
  showMainWindow();
  appView.webContents.loadURL(url.href).catch(() => { /* handled by did-fail-load */ });
  return true;
}

function registerDeepLinkScheme() {
  for (const scheme of DEEP_LINK_SCHEMES) {
    try {
      if (IS_DEV) {
        app.setAsDefaultProtocolClient(scheme, process.execPath, [
          path.resolve(process.argv[1] || '.'),
        ]);
      } else {
        app.setAsDefaultProtocolClient(scheme);
      }
    } catch { /* registration is non-fatal */ }
  }
}

// ── Splash / error surfaces (rendered in the app view) ───────────────────────
function showLoadingPage(message) {
  if (!appView) return;
  appView.webContents.loadFile(
    path.join(__dirname, 'splash', 'loading.html'),
    message ? { query: { message } } : undefined
  ).catch(() => { /* window is going away */ });
}

function showErrorPage(details) {
  if (!appView) return;
  appView.webContents.loadFile(path.join(__dirname, 'splash', 'error.html'), {
    query: {
      code: String(details?.code ?? ''),
      description: String(details?.description ?? ''),
      reason: String(details?.reason ?? ''),
    },
  }).catch(() => { /* window is going away */ });
}

// ── Per-webContents security ─────────────────────────────────────────────────
function attachSecurity(wc) {
  wc.setWindowOpenHandler(({ url }) => {
    const googleOAuth = extractGoogleOAuthNext(url);
    if (googleOAuth) {
      startGoogleSignIn(googleOAuth.nextPath).catch(() => {});
      return { action: 'deny' };
    }
    if (isAppUrl(url)) {
      createChildWindow(url);
      return { action: 'deny' };
    }
    if (/^https?:/i.test(url)) openExternal(url);
    return { action: 'deny' };
  });

  wc.on('will-navigate', (event, url) => {
    const googleOAuth = extractGoogleOAuthNext(url);
    if (googleOAuth) {
      event.preventDefault();
      startGoogleSignIn(googleOAuth.nextPath).catch(() => {});
      return;
    }
    if (isAllowedNavigation(url)) return;
    event.preventDefault();
    if (/^https?:/i.test(url)) openExternal(url);
  });

  wc.on('will-attach-webview', (event) => event.preventDefault());

  wc.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return;
    showErrorPage({ code, description, url, reason: 'load-failed' });
  });
}

function hardenTitlebarStrip() {
  if (!titlebarView) return;
  const wc = titlebarView.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (event) => event.preventDefault());
  wc.on('will-attach-webview', (event) => event.preventDefault());
}

// ── Web preferences ──────────────────────────────────────────────────────────
function screenshotArgFromArgv(argv) {
  const a = argv || [];
  for (let i = 0; i < a.length; i += 1) {
    const arg = a[i];
    if (typeof arg !== 'string') continue;
    if (arg === '--screenshot' && typeof a[i + 1] === 'string') return a[i + 1];
    if (arg.startsWith('--screenshot=')) return arg.slice('--screenshot='.length);
  }
  return null;
}
const SCREENSHOT_PATH = screenshotArgFromArgv(process.argv);

function baseWebPreferences() {
  return {
    preload: path.join(__dirname, 'preload.cjs'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    experimentalFeatures: false,
    backgroundThrottling: !SCREENSHOT_PATH,
  };
}

function titlebarWebPreferences() {
  return {
    preload: path.join(__dirname, 'titlebar', 'preload.cjs'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    experimentalFeatures: false,
  };
}

function createChildWindow(url) {
  const win = new BrowserWindow({
    width: 1120,
    height: 780,
    minWidth: 640,
    minHeight: 480,
    show: false,
    backgroundColor: '#141715',
    title: 'R1 University',
    autoHideMenuBar: true,
    webPreferences: baseWebPreferences(),
  });
  attachSecurity(win.webContents);
  win.once('ready-to-show', () => win.show());
  win.loadURL(url).catch(() => { /* disposable child window */ });
  return win;
}

// ── Window layout (frameless shell + titlebar + full Next.js app view) ──────
function relayout() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!appView || !titlebarView) return;
  const { width, height } = mainWindow.getContentBounds();
  if (mainWindow.isFullScreen()) {
    titlebarView.setVisible(false);
    appView.setBounds({ x: 0, y: 0, width, height });
    return;
  }
  titlebarView.setVisible(true);
  titlebarView.setBounds({ x: 0, y: 0, width, height: TITLEBAR_HEIGHT });
  appView.setBounds({ x: 0, y: TITLEBAR_HEIGHT, width, height: Math.max(0, height - TITLEBAR_HEIGHT) });
}

const DESKTOP_THEME_BG = {
  green: ['#FAF7F1', '#0D1210'],
  monochrome: ['#F7F7F7', '#0A0A0A'],
  saffron: ['#FCF8F0', '#16120C'],
  'sky-day': ['#F3F9FE', '#0B1520'],
  'sky-night': ['#EFF3FA', '#060B18'],
  red: ['#FBF6F5', '#160E0F'],
};
let currentThemeState = { dark: true, palette: 'green' };

function pushWindowState() {
  if (!titlebarView || titlebarView.webContents.isDestroyed()) return;
  const maximized = mainWindow ? mainWindow.isMaximized() : false;
  titlebarView.webContents.send('r1-titlebar:state', { maximized, ...currentThemeState });
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  appView?.webContents.focus();
}

function createMainWindow() {
  const saved = loadWindowState(app.getPath('userData'));
  const clamped = clampWindowState(saved, screen);

  mainWindow = new BaseWindow({
    width: clamped.width,
    height: clamped.height,
    x: clamped.x,
    y: clamped.y,
    minWidth: 960,
    minHeight: 600,
    show: false,
    backgroundColor: DESKTOP_THEME_BG.green[1],
    title: 'R1 University',
    titleBarStyle: 'hidden',
    autoHideMenuBar: false,
  });

  prefs = { closeToTray: false, ...loadPreferences(app.getPath('userData')) };

  appView = new WebContentsView({ webPreferences: baseWebPreferences() });
  titlebarView = new WebContentsView({ webPreferences: titlebarWebPreferences() });
  mainWindow.contentView.addChildView(appView);
  mainWindow.contentView.addChildView(titlebarView);

  attachSecurity(appView.webContents);
  hardenTitlebarStrip();

  relayout();
  mainWindow.on('resize', relayout);
  mainWindow.on('maximize', pushWindowState);
  mainWindow.on('unmaximize', pushWindowState);
  mainWindow.on('enter-full-screen', relayout);
  mainWindow.on('leave-full-screen', relayout);

  titlebarView.webContents.once('did-finish-load', () => {
    mainWindow?.show();
    pushWindowState();
    appView?.webContents.focus();
  });
  titlebarView.webContents.loadFile(path.join(__dirname, 'titlebar', 'titlebar.html'))
    .catch(() => { /* static strip */ });

  mainWindow.on('close', (event) => {
    saveWindowState(app.getPath('userData'), mainWindow);
    if (!quitting && prefs.closeToTray && tray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
    appView = null;
    titlebarView = null;
  });

  appView.webContents.loadFile(path.join(__dirname, 'splash', 'loading.html'))
    .catch(() => { /* starting up */ });
}

// ── Tray presence ────────────────────────────────────────────────────────────
function createTray() {
  try {
    const iconPath = path.join(__dirname, 'build', 'icon.ico');
    if (!fs.existsSync(iconPath)) return;
    tray = new Tray(iconPath);
    tray.setToolTip('R1 University');
    tray.on('click', showMainWindow);
    tray.on('double-click', showMainWindow);
    rebuildTrayMenu();
  } catch {
    tray = null;
  }
}

function rebuildTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show R1 University', click: showMainWindow },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]));
}

// ── Server lifecycle wiring ──────────────────────────────────────────────────
let screenshotCaptured = false;
let screenshotTimer = null;
async function captureScreenshotIfRequested() {
  if (!SCREENSHOT_PATH || screenshotCaptured || !appView || appView.webContents.isDestroyed()) return;
  if (screenshotTimer) clearTimeout(screenshotTimer);
  screenshotTimer = setTimeout(async () => {
    if (screenshotCaptured || !appView || appView.webContents.isDestroyed()) return;
    screenshotCaptured = true;
    const out = path.resolve(SCREENSHOT_PATH);
    try {
      await new Promise((r) => setTimeout(r, 2200));
      const image = await appView.webContents.capturePage();
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, image.toPNG());
      console.log(`[r1-screenshot] wrote ${out}`);
    } catch (err) {
      console.error('[r1-screenshot] failed', err);
    } finally {
      setTimeout(() => app.quit(), 150);
    }
  }, 1200);
}

function loadAppUrl(targetPath = '/') {
  if (!appView || !appOrigin) return;
  const safePath = isSafeAppPath(targetPath) ? targetPath : '/';
  const url = `${appOrigin}${safePath}`;
  if (SCREENSHOT_PATH) {
    const onLoad = () => captureScreenshotIfRequested();
    appView.webContents.on('did-finish-load', onLoad);
    setTimeout(() => {
      if (!screenshotCaptured) captureScreenshotIfRequested();
    }, 30000);
  }
  appView.webContents.loadURL(url).catch(() => { /* handled by did-fail-load */ });
}

function wireHost() {
  const forcedProd = process.env.R1_DESKTOP_FORCE_PROD === '1'
    && fs.existsSync(path.join(__dirname, '..', '.next', 'BUILD_ID'));
  const prodRoot = forcedProd
    ? path.resolve(__dirname, '..')
    : path.join(process.resourcesPath, 'r1-server');
  const serverRoot = !IS_DEV || forcedProd ? prodRoot : path.resolve(__dirname, '..');
  host = new ServerHost({
    mode: !IS_DEV || forcedProd ? 'prod' : 'dev',
    serverRoot,
    userDataPath: app.getPath('userData'),
  });

  host.on('log', (line) => {
    if (IS_DEV) console.log(line);
  });

  host.on('ready', ({ port, url }) => {
    serverPort = port;
    appOrigin = url;
    allowedOrigins = computeAllowedOrigins();

    auth = new DesktopAuth({
      electronSession: session.defaultSession,
      appOrigin,
      serverRoot,
      log: (line) => { if (IS_DEV) console.log(line); },
    });

    // Preserve exact web parity: open `/` (middleware automatically routes
    // authenticated sessions to /community or /welcome).
    const target = pendingAppPath || '/';
    pendingAppPath = null;
    loadAppUrl(target);

    if (pendingOAuthLink) {
      const link = pendingOAuthLink;
      pendingOAuthLink = null;
      handleOAuthDeepLink(link);
    }
  });

  host.on('exit', ({ expected }) => {
    if (quitting || expected) return;
    serverPort = null;
    appOrigin = null;
    showErrorPage({ reason: 'server-exited' });
  });
}

async function restartServer() {
  showLoadingPage('Restarting the R1 University server…');
  try {
    await host.stop();
  } catch { /* best-effort */ }
  try {
    await host.start();
  } catch (err) {
    showErrorPage({ reason: 'restart-failed', description: err?.message || String(err) });
  }
}

// ── IPC (validated) ──────────────────────────────────────────────────────────
function isTrustedAppIpcSender(event) {
  if (!appView || appView.webContents.isDestroyed()) return false;
  if (event.sender.id !== appView.webContents.id) return false;
  if (event.senderFrame && event.senderFrame !== appView.webContents.mainFrame) return false;
  return isAppUrl(event.sender.getURL());
}

function openOfflinePlayerForStagedFile(fileName) {
  if (!appView || appView.webContents.isDestroyed() || !appOrigin) {
    pendingAppPath = OFFLINE_R1PT_PATH;
    return;
  }
  showMainWindow();
  let currentPath = '';
  try {
    currentPath = new URL(appView.webContents.getURL()).pathname;
  } catch { /* loading */ }
  if (currentPath === '/presentation/offline') {
    appView.webContents.send('r1:r1pt-opened', { fileName });
    return;
  }
  loadAppUrl(OFFLINE_R1PT_PATH);
}

function handleIncomingR1ptFile(filePath) {
  const staged = r1ptNative.stagePendingFile(filePath);
  if (!staged.ok) return false;
  openOfflinePlayerForStagedFile(staged.fileName);
  return true;
}

function registerIpc() {
  ipcMain.handle('r1:get-info', () => ({
    appVersion: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    mode: IS_DEV ? 'development' : 'production',
    serverPort,
  }));

  ipcMain.handle('r1:open-external', (_event, url) => {
    if (typeof url !== 'string') return false;
    return openExternal(url);
  });

  ipcMain.handle('r1:restart-server', () => {
    restartServer();
    return true;
  });

  ipcMain.handle('r1:get-diagnostics', () => ({
    mode: IS_DEV ? 'development' : 'production',
    log: host ? host.recentLog() : [],
  }));

  ipcMain.handle('r1:r1pt-open', async (event) => {
    if (!isTrustedAppIpcSender(event)) {
      return { ok: false, code: 'forbidden_sender', error: 'Untrusted IPC sender.' };
    }
    return r1ptNative.openViaDialog();
  });

  ipcMain.handle('r1:r1pt-save', async (event, suggestedName, bytes) => {
    if (!isTrustedAppIpcSender(event)) {
      return { ok: false, code: 'forbidden_sender', error: 'Untrusted IPC sender.' };
    }
    if (typeof suggestedName !== 'string') {
      return { ok: false, code: 'invalid_argument', error: 'Invalid presentation filename.' };
    }
    return r1ptNative.saveViaDialog(suggestedName, bytes);
  });

  ipcMain.handle('r1:r1pt-consume-pending', (event) => {
    if (!isTrustedAppIpcSender(event)) {
      return { ok: false, code: 'forbidden_sender', error: 'Untrusted IPC sender.' };
    }
    return r1ptNative.consumePendingFile();
  });

  const stripCommands = new Set(['minimize', 'toggle-maximize', 'close']);
  ipcMain.on('r1-titlebar:control', (event, action) => {
    if (!titlebarView || event.sender !== titlebarView.webContents) return;
    if (!stripCommands.has(action) || !mainWindow || mainWindow.isDestroyed()) return;
    if (action === 'minimize') mainWindow.minimize();
    else if (action === 'toggle-maximize') {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    } else if (action === 'close') mainWindow.close();
  });

  ipcMain.on('r1:theme-changed', (event, payload) => {
    if (!appView || event.sender.id !== appView.webContents.id) return;
    let dark = currentThemeState.dark;
    let palette = currentThemeState.palette;
    if (typeof payload === 'boolean') {
      dark = payload;
    } else if (payload && typeof payload === 'object') {
      if (typeof payload.dark === 'boolean') dark = payload.dark;
      if (typeof payload.palette === 'string' && Object.prototype.hasOwnProperty.call(DESKTOP_THEME_BG, payload.palette)) {
        palette = payload.palette;
      }
    } else {
      return;
    }
    currentThemeState = { dark, palette };
    if (mainWindow && !mainWindow.isDestroyed() && typeof mainWindow.setBackgroundColor === 'function') {
      mainWindow.setBackgroundColor(DESKTOP_THEME_BG[palette][dark ? 1 : 0]);
    }
    if (titlebarView && !titlebarView.webContents.isDestroyed()) {
      titlebarView.webContents.send('r1-titlebar:state', { ...currentThemeState });
    }
  });
}

// ── Session hardening (app-origin scoped permissions) ────────────────────────
function hardenSession() {
  const def = session.defaultSession;
  def.setPermissionRequestHandler((wc, permission, callback, details) => {
    const requesterUrl = details?.requestingUrl || wc?.getURL?.() || '';
    const allowed = ALLOWED_APP_PERMISSIONS.has(permission) && isAppUrl(requesterUrl);
    callback(allowed);
  });
  def.setPermissionCheckHandler((wc, permission, requestingOrigin, details) => {
    const candidate = requestingOrigin || details?.embeddingOrigin || wc?.getURL?.() || '';
    return ALLOWED_APP_PERMISSIONS.has(permission) && isAppUrl(candidate);
  });
  def.setWindowOpenHandler?.(() => ({ action: 'deny' }));

  def.on('will-download', (_event, item) => {
    const filename = item.getFilename() || 'download';
    let savePath = null;
    try {
      const result = dialog.showSaveDialogSync(mainWindow, {
        title: 'Save file',
        defaultPath: path.join(app.getPath('downloads'), filename),
      });
      savePath = result || null;
    } catch {
      savePath = null;
    }
    if (!savePath) {
      item.cancel();
      return;
    }
    item.setSavePath(savePath);
    item.once('done', (_doneEvent, state) => {
      if (state === 'completed' && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.flashFrame(false);
      }
    });
  });
}

// ── About dialog & menu ──────────────────────────────────────────────────────
async function showAbout(withShortcuts = false) {
  const info = {
    appVersion: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
  };
  const shortcuts = [
    'Ctrl+R — Reload', 'Ctrl+Shift+R — Force reload',
    'Ctrl+= / Ctrl+- — Zoom in / out', 'Ctrl+0 — Reset zoom',
    'Alt+Left / Alt+Right — Back / Forward', 'Alt+Home — Workspace',
    'F11 — Fullscreen', 'Ctrl+Q — Quit',
  ];
  await dialog.showMessageBox(mainWindow, {
    type: 'info',
    title: 'About R1 University',
    message: 'R1 University',
    detail: withShortcuts
      ? `Keyboard shortcuts:\n  ${shortcuts.join('\n  ')}`
      : `Version ${info.appVersion}\nElectron ${info.electron} · Chromium ${info.chrome}\n\nR1 University Desktop runs the complete Next.js application locally on 127.0.0.1.`,
    buttons: ['OK'],
  }).catch(() => { /* closing */ });
}

function buildAndSetMenu() {
  Menu.setApplicationMenu(buildMenu({
    getWindow: () => mainWindow,
    getAppWebContents: () => appView?.webContents ?? null,
    getAppOrigin: () => appOrigin,
    isDev: IS_DEV,
    openExternal,
    showAbout,
    getCloseToTray: () => prefs.closeToTray,
    goWorkspace: () => {
      if (appView && appOrigin) loadAppUrl(WORKSPACE_PATH);
    },
    onOpenR1pt: async () => {
      const staged = await r1ptNative.openAndStageViaMenu();
      if (staged.ok) {
        openOfflinePlayerForStagedFile(staged.fileName);
      }
    },
    onSignOut: async () => {
      if (auth) await auth.signOut();
      if (appView && appOrigin) loadAppUrl('/auth/login');
    },
    onToggleCloseToTray: (value) => {
      prefs.closeToTray = !!value;
      savePreferences(app.getPath('userData'), prefs);
      buildAndSetMenu();
    },
  }));
}

// ── App lifecycle ────────────────────────────────────────────────────────────
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const link = deepLinkFromArgv(argv);
    if (link) navigateDeepLink(link);
    const openedR1pt = extractR1ptPathFromArgv(argv);
    if (openedR1pt) handleIncomingR1ptFile(openedR1pt);
    if (mainWindow && !mainWindow.isDestroyed()) showMainWindow();
  });

  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    handleIncomingR1ptFile(filePath);
  });

  app.whenReady().then(() => {
    hardenSession();
    registerIpc();
    registerDeepLinkScheme();
    createMainWindow();
    createTray();

    const coldLink = deepLinkFromArgv(process.argv);
    if (coldLink) {
      if (isOAuthDeepLink(coldLink)) {
        pendingOAuthLink = coldLink;
      } else {
        const target = deepLinkToPath(coldLink);
        if (target) pendingAppPath = target;
      }
    }

    const coldR1pt = extractR1ptPathFromArgv(process.argv);
    if (coldR1pt) {
      const staged = r1ptNative.stagePendingFile(coldR1pt);
      if (staged.ok && !pendingAppPath) {
        pendingAppPath = OFFLINE_R1PT_PATH;
      }
    }

    buildAndSetMenu();

    wireHost();
    host.reapStaleServer()
      .catch(() => { /* non-fatal */ })
      .then(() => host.start())
      .catch((err) => {
        showErrorPage({ reason: 'start-failed', description: err?.message || String(err) });
      });
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('before-quit', (event) => {
    if (quitting) return;
    quitting = true;
    if (host && host.child) {
      event.preventDefault();
      host.stop()
        .catch(() => { /* best-effort */ })
        .finally(() => app.quit());
    }
  });
}
