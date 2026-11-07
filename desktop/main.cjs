'use strict';

/**
 * R1 University Desktop — Electron main process.
 *
 * Responsibilities:
 * - Spawn the existing Next.js server (server.mjs) as a loopback-only child
 *   process (dev: repository run; prod: staged runtime under resources/).
 * - Own one frameless window with three inset views: a shell-owned title
 *   strip (drag region + window controls, theme-synced with the app), the
 *   app view, and a shell-owned native auth screen shown when the site's
 *   own middleware reports no session. The app view renders the web
 *   application unmodified — but the desktop experience never begins at the
 *   marketing landing page: authenticated users open the workspace directly
 *   and sign-in runs through the SYSTEM BROWSER (Google OAuth with PKCE,
 *   returning via the r1:// protocol handler).
 * - Enforce navigation/permission/download security boundaries.
 * - Provide the native menu, keyboard shortcuts, tray presence, r1:// deep
 *   links, and window-state persistence.
 *
 * The web application inside the window is unmodified: this process never
 * touches application code, it only serves and contains it.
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

// ── Identity ─────────────────────────────────────────────────────────────────
const APP_ID = 'app.r1university.desktop';
const DEEP_LINK_SCHEME = 'r1';
app.setAppUserModelId(APP_ID);

// ── State ────────────────────────────────────────────────────────────────────
/** Height of the shell-owned title strip, in content pixels. */
const TITLEBAR_HEIGHT = 40;

/** @type {BaseWindow|null} */
let mainWindow = null;
/** @type {WebContentsView|null} */
let appView = null;
/** @type {WebContentsView|null} */
let titlebarView = null;
/** @type {WebContentsView|null} */
let authView = null;
/** @type {Tray|null} */
let tray = null;
/** @type {ServerHost} */
let host = null;
let quitting = false;
let serverPort = null;
/** @type {string|null} */
let appOrigin = null;
/** @type {{ closeToTray: boolean }} */
let prefs = { closeToTray: false };
/** Deep-link path (e.g. "/dashboard") captured before the server was ready. */
let pendingAppPath = null;
/** Desktop auth (OAuth/session bootstrap). Constructed when the server is ready. */
let auth = null;
/** Where to land after a successful sign-in ("/dashboard", "/community", …). */
let pendingWorkspacePath = null;
/** An r1://auth/callback?… delivery that arrived before the auth module existed. */
let pendingOAuthLink = null;
/** Last dark/light value relayed from the app renderer (charcoal dark until then). */
let lastKnownDark = true;

const IS_DEV = !app.isPackaged;

// Optional state isolation (documented escape hatch, like R1_DESKTOP_PORT):
// keeps parallel installs/tests from sharing cookies, prefs and window state.
if (process.env.R1_DESKTOP_USER_DATA) {
  try { app.setPath('userData', path.resolve(process.env.R1_DESKTOP_USER_DATA)); } catch { /* default path */ }
}

/** @type {NodeJS.Timeout|null} Google round-trip watchdog. */
let googleWatchdog = null;

// ── Desktop-first entry ──────────────────────────────────────────────────────
// The desktop app NEVER shows the marketing landing page or the website's
// public navigation: authenticated users open the workspace directly, and
// unauthenticated users get the native auth screen (whose Google flow runs
// in the system browser). The web app keeps all of its public pages intact.
const WORKSPACE_PATH = '/community';
/** The deployed web app origin (site config fallback — used for hosted flows
 *  like password reset, which stay web pages by design). */
const WEB_ORIGIN = (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/+$/, '')
  || 'https://r1-univercity.vercel.app';

// ── Navigation allowlist ─────────────────────────────────────────────────────
// Top-level navigations are restricted to the app origin plus the handful of
// https origins the product itself sends the user to:
//   - the Supabase project (OAuth authorize/callback chain, email flows)
//   - Google's sign-in surfaces (the OAuth consent redirect chain)
//   - PhET (simulation fallback hosts from the app's own CSP frame list)
// Everything else opens in the system browser instead. This preserves Google
// sign-in while blocking renderer-initiated hijacks. Extra origins can be
// added via R1_DESKTOP_EXTRA_ALLOWED_ORIGINS (comma-separated).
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

function computeAllowedOrigins() {
  const origins = new Set();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || `https://${SUPABASE_FALLBACK_HOST}`;
  try {
    origins.add(new URL(supabaseUrl).origin);
  } catch { /* fall back to host check below */ }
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

let allowedOrigins = new Set();

function isAppUrl(candidate) {
  if (typeof candidate !== 'string' || serverPort === null) return false;
  try {
    const u = new URL(candidate);
    return (u.hostname === 'localhost' || u.hostname === '127.0.0.1') && u.port === String(serverPort);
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

/** Open an http(s) URL in the system browser (validated; app origin refused). */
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

// ── r1:// deep links ─────────────────────────────────────────────────────────
/**
 * Translate `r1://dashboard?x=1` / `r1:///dashboard` into an app-relative
 * path. Returns null for anything that is not a plain in-app path — deep
 * links can NEVER carry a protocol, host or authority of their own.
 */
function deepLinkToPath(rawUrl) {
  try {
    const u = new URL(String(rawUrl));
    if (u.protocol.toLowerCase() !== `${DEEP_LINK_SCHEME}:`) return null;
    const target = `${u.hostname || ''}${u.pathname || '/'}${u.search || ''}`;
    // Path/query characters only; no backslashes (Windows separator games).
    // `_` is included so base64url OAuth state values survive the trip.
    if (!/^[a-z0-9\-./_%?=&:+~#@]*$/i.test(target)) return null;
    return target;
  } catch {
    return null;
  }
}

/** True for the OAuth return link (`r1://auth/callback?state=…&code=…`). */
function isOAuthDeepLink(rawUrl) {
  try {
    const u = new URL(String(rawUrl));
    return u.protocol.toLowerCase() === `${DEEP_LINK_SCHEME}:`
      && (u.hostname || '').toLowerCase() === 'auth'
      && (u.pathname || '').replace(/\/+$/, '') === '/callback';
  } catch {
    return false;
  }
}

/** First r1:// argument on the command line (Windows cold start). */
function deepLinkFromArgv(argv) {
  for (const arg of argv || []) {
    if (typeof arg === 'string' && arg.toLowerCase().startsWith(`${DEEP_LINK_SCHEME}://`)) {
      return arg;
    }
  }
  return null;
}

/** Route a delivered r1://auth/callback link into the OAuth flow. */
async function handleOAuthDeepLink(rawUrl) {
  if (!auth || !appOrigin) {
    pendingOAuthLink = String(rawUrl); // delivered once the server reports ready
    return;
  }
  let query;
  try {
    query = new URL(String(rawUrl)).searchParams;
  } catch {
    return;
  }
  const result = await auth.handleOAuthCallback(query);
  if (result.ok) {
    onAuthSuccess(result.email || null);
    return;
  }
  // A signed-in user receiving a stale/replayed callback (old tab, second
  // launch) must NOT be dropped onto the auth screen — ignore quietly.
  if (await auth.hasSessionCookie()) {
    console.log('[r1-auth] stale oauth callback ignored (session exists)');
    return;
  }
  sendAuthState({ phase: 'error', message: result.message });
  if (!authView || !authView.getVisible()) showAuthScreen();
}

/** Navigate the app view to a deep-link target; shows the window if hidden. */
function navigateDeepLink(rawUrl) {
  if (isOAuthDeepLink(rawUrl)) {
    handleOAuthDeepLink(rawUrl);
    return true;
  }
  const target = deepLinkToPath(rawUrl);
  if (!target) return false;
  if (!appOrigin || !appView) {
    pendingAppPath = target; // applied when the server reports ready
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
  try {
    if (IS_DEV) {
      // Dev runs through electron.exe — pass the app directory explicitly so
      // the registered handler points at this project.
      app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME, process.execPath, [
        path.resolve(process.argv[1] || '.'),
      ]);
    } else {
      app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME);
    }
  } catch { /* registration is a convenience, never fatal */ }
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
  // window.open / target=_blank:
  //   - same-origin URLs open as managed popup windows (share previews, etc.)
  //   - external http(s) goes to the system browser
  //   - anything else is denied
  wc.setWindowOpenHandler(({ url }) => {
    if (isAppUrl(url)) {
      createChildWindow(url);
      return { action: 'deny' };
    }
    if (/^https?:/i.test(url)) openExternal(url);
    return { action: 'deny' };
  });

  // Top-level navigation away from the allowlist is redirected to the system
  // browser instead of hijacking the app window.
  wc.on('will-navigate', (event, url) => {
    if (isAllowedNavigation(url)) return;
    event.preventDefault();
    if (/^https?:/i.test(url)) openExternal(url);
  });

  // No <webview> tags, ever.
  wc.on('will-attach-webview', (event) => event.preventDefault());

  // Main-frame load failures (server down mid-session, DNS hiccups to the
  // Supabase web origin, ...) land on the recoverable error page. Chromium's
  // ABORTED code (-3) accompanies intentional navigations (OAuth round trip,
  // in-flight reloads) and must not be surfaced as an error.
  wc.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return;
    showErrorPage({ code, description, url, reason: 'load-failed' });
  });

  // Media/permission requests are denied by default (the app uses no
  // camera/mic/geolocation; clipboard writes are not permission-gated).
}

function hardenTitlebarStrip() {
  if (!titlebarView) return;
  const wc = titlebarView.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (event) => event.preventDefault());
  wc.on('will-attach-webview', (event) => event.preventDefault());
}

function hardenAuthScreen() {
  if (!authView) return;
  const wc = authView.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (event) => event.preventDefault());
  wc.on('will-attach-webview', (event) => event.preventDefault());
}

// ── Web preferences ──────────────────────────────────────────────────────────
/** `--screenshot <file.png>`: render the app, capture the app view, save, exit. */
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
    // Required for reliable --screenshot capture: keep rendering even when the
    // window is occluded/unfocused (off-screen CI / automated runs).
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

/** Same hardening as the title strip: a shell surface, not a browser. */
function authWebPreferences() {
  return {
    preload: path.join(__dirname, 'auth', 'auth-preload.cjs'),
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
  win.loadURL(url).catch(() => { /* child windows are disposable */ });
  return win;
}

// ── Authentication screen (native, pre-workspace) ────────────────────────────
function sendAuthState(state) {
  if (authView && !authView.webContents.isDestroyed()) {
    authView.webContents.send('r1-auth:state', state);
  }
}

function showAuthScreen() {
  if (!authView) return;
  if (!authView.webContents.isDestroyed()) {
    authView.webContents.send('r1-auth:theme', { dark: lastKnownDark });
  }
  authView.setVisible(true);
  relayout();
  authView.webContents.focus();
}

function hideAuthScreen() {
  if (!authView) return;
  authView.setVisible(false);
  appView?.webContents.focus();
}

/** Middleware-style validation for the post-sign-in landing path. */
function isSafeWorkspacePath(p) {
  return typeof p === 'string' && p.startsWith('/') && !p.startsWith('//')
    && !p.includes('\\') && p.length <= 200;
}

/** Every successful sign-in path lands here: swap to the workspace directly. */
function onAuthSuccess(email) {
  sendAuthState({ phase: 'success', email: email || null });
  const target = isSafeWorkspacePath(pendingWorkspacePath) ? pendingWorkspacePath : WORKSPACE_PATH;
  pendingWorkspacePath = null;
  // Let the success state paint before the views swap.
  setTimeout(() => {
    if (!appView || !appOrigin) return;
    hideAuthScreen();
    loadAppUrl(target);
  }, 650);
}

/** Google: mint the flow in the auth module, open the system browser. */
async function startGoogleSignIn() {
  if (!auth) return false;
  let url;
  try {
    url = await auth.beginGoogleSignIn();
  } catch (err) {
    sendAuthState({ phase: 'error', message: 'Could not start Google sign-in.' });
    return false;
  }
  const opened = openExternal(url);
  if (!opened) {
    sendAuthState({ phase: 'error', message: 'Could not open your browser. Please try again.' });
    return false;
  }
  sendAuthState({ phase: 'google-waiting' });
  // UI watchdog: if the browser round trip never returns, return the screen
  // to its methods state (the module's TTL stays the security bound).
  if (googleWatchdog) clearTimeout(googleWatchdog);
  googleWatchdog = setTimeout(() => {
    googleWatchdog = null;
    if (auth?.isGoogleFlowExpired()) {
      auth.cancelPending('expired');
      sendAuthState({ phase: 'expired' });
    }
  }, PENDING_TTL_MS + 1000);
  return true;
}

// ── Window layout (frameless shell + inset views) ────────────────────────────
function relayout() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!appView || !titlebarView) return;
  const { width, height } = mainWindow.getContentBounds();
  if (mainWindow.isFullScreen()) {
    // Fullscreen belongs to the app: strip hidden, app fills the screen.
    titlebarView.setVisible(false);
    authView?.setVisible(false);
    appView.setBounds({ x: 0, y: 0, width, height });
    return;
  }
  titlebarView.setVisible(true);
  titlebarView.setBounds({ x: 0, y: 0, width, height: TITLEBAR_HEIGHT });
  const body = { x: 0, y: TITLEBAR_HEIGHT, width, height: Math.max(0, height - TITLEBAR_HEIGHT) };
  appView.setBounds(body);
  if (authView) {
    authView.setBounds(body); // sits above the app view, below the strip
  }
}

function pushWindowState() {
  if (!titlebarView || titlebarView.webContents.isDestroyed()) return;
  const maximized = mainWindow ? mainWindow.isMaximized() : false;
  titlebarView.webContents.send('r1-titlebar:state', { maximized });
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
    backgroundColor: '#141715', // charcoal — matches the shell surfaces
    title: 'R1 University',
    titleBarStyle: 'hidden', // frameless; the shell draws its own title strip
    autoHideMenuBar: false,
  });

  prefs = { closeToTray: false, ...loadPreferences(app.getPath('userData')) };

  appView = new WebContentsView({ webPreferences: baseWebPreferences() });
  titlebarView = new WebContentsView({ webPreferences: titlebarWebPreferences() });
  authView = new WebContentsView({ webPreferences: authWebPreferences() });
  mainWindow.contentView.addChildView(appView); // bottom
  mainWindow.contentView.addChildView(authView); // above the app view…
  authView.setVisible(false);                   // …until sign-in is needed
  mainWindow.contentView.addChildView(titlebarView); // chrome on top

  // The auth screen loads EAGERLY (it is small, local and static): a hidden
  // view with a never-committed navigation exposes an empty page target that
  // confuses CDP clients, and eager load removes any ready-state race when
  // sign-in is needed.
  authView.webContents.loadFile(path.join(__dirname, 'auth', 'auth.html'))
    .then(() => {
      // put the screen on the app's current theme immediately
      if (!authView.webContents.isDestroyed()) {
        authView.webContents.send('r1-auth:theme', { dark: lastKnownDark });
      }
    })
    .catch(() => { /* the screen is static; failure leaves the app view visible */ });

  attachSecurity(appView.webContents);
  hardenTitlebarStrip();
  hardenAuthScreen();

  // Desktop-first entry: the app view never renders the website's public
  // chrome. A middleware-driven /auth/* load (missing or expired session)
  // swaps in the native auth screen and captures the `next` target; the
  // marketing landing page is bounced to the workspace. Both full loads
  // (did-navigate) and client-side route changes (did-navigate-in-page,
  // e.g. the site's own sign-out) are covered.
  const onEntryNavigation = (_event, url) => {
    if (!appOrigin) return;
    let u;
    try { u = new URL(url); } catch { return; }
    if (u.origin !== appOrigin) return;
    if (u.pathname === '/' || u.pathname === '') {
      loadAppUrl(WORKSPACE_PATH);
      return;
    }
    if (u.pathname.startsWith('/auth/')) {
      if (u.pathname === '/auth/login') {
        const next = u.searchParams.get('next');
        if (next && isSafeWorkspacePath(next)) pendingWorkspacePath = next;
      }
      sendAuthState({ phase: 'idle' });
      showAuthScreen();
    }
  };
  appView.webContents.on('did-navigate', onEntryNavigation);
  appView.webContents.on('did-navigate-in-page', onEntryNavigation);

  // The landing page never even loads: the bounce happens pre-navigation.
  appView.webContents.on('will-navigate', (event, url) => {
    if (!appOrigin) return;
    try {
      const u = new URL(url);
      if (u.origin === appOrigin && (u.pathname === '/' || u.pathname === '')) {
        event.preventDefault();
        loadAppUrl(WORKSPACE_PATH);
      }
    } catch { /* not a navigable URL */ }
  });

  relayout();
  mainWindow.on('resize', relayout);
  mainWindow.on('maximize', pushWindowState);
  mainWindow.on('unmaximize', pushWindowState);
  mainWindow.on('enter-full-screen', relayout);
  mainWindow.on('leave-full-screen', relayout);

  // Show once the strip has painted (local file — immediate), then hand
  // keyboard focus to the app view.
  titlebarView.webContents.once('did-finish-load', () => {
    mainWindow?.show();
    pushWindowState();
    appView?.webContents.focus();
  });
  titlebarView.webContents.loadFile(path.join(__dirname, 'titlebar', 'titlebar.html'))
    .catch(() => { /* strip is static; failure leaves a blank strip */ });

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
    authView = null;
  });

  appView.webContents.loadFile(path.join(__dirname, 'splash', 'loading.html'))
    .catch(() => { /* starting up */ });}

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
    tray = null; // tray is a convenience — the app runs without it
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
  // Debounce: auth/entry redirects trigger extra loads; wait for the UI to settle.
  if (screenshotTimer) clearTimeout(screenshotTimer);
  screenshotTimer = setTimeout(async () => {
    if (screenshotCaptured || !appView || appView.webContents.isDestroyed()) return;
    screenshotCaptured = true;
    const out = path.resolve(SCREENSHOT_PATH);
    try {
      // Let layout/fonts/React settle (~120 frames worth of wall time) before capture.
      await new Promise((r) => setTimeout(r, 2200));
      const image = await appView.webContents.capturePage();
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, image.toPNG());
      console.log(`[r1-screenshot] wrote ${out}`);
    } catch (err) {
      console.error('[r1-screenshot] failed', err);
    } finally {
      setTimeout(() => app.exit(0), 150);
    }
  }, 1200);
}

function loadAppUrl(targetPath = '/') {
  if (!appView || !appOrigin) return;
  const url = `${appOrigin}${targetPath}`;
  // In screenshot mode, capture after the page settles (redirects included).
  if (SCREENSHOT_PATH) {
    const onLoad = () => captureScreenshotIfRequested();
    appView.webContents.on('did-finish-load', onLoad);
    // Safety exit so a broken load never hangs the process.
    setTimeout(() => {
      if (!screenshotCaptured) captureScreenshotIfRequested();
    }, 30000);
  }
  appView.webContents.loadURL(url).catch(() => { /* handled by did-fail-load */ });
}

function wireHost() {
  // R1_DESKTOP_FORCE_PROD=1 runs the repository's own production build
  // (`.next` + NODE_ENV=production) without packaging — used to validate the
  // packaged configuration during development. Packaged builds run the
  // staged runtime under resources/r1-server.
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

    // Desktop auth binds the Electron cookie jar to the server runtime
    // (where @supabase/ssr lives) once the origin is known.
    auth = new DesktopAuth({
      electronSession: session.defaultSession,
      appOrigin,
      serverRoot,
      log: (line) => { if (IS_DEV) console.log(line); },
    });

    // Entry: the workspace directly — never the marketing landing page.
    // Unauthenticated users are redirected by the site's own middleware to
    // /auth/login, which swaps in the native auth screen (did-navigate).
    const target = pendingAppPath || WORKSPACE_PATH;
    pendingAppPath = null;
    loadAppUrl(target);

    // An OAuth return link that arrived before the auth module existed.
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
  } catch { /* stopping is best-effort */ }
  try {
    await host.start(); // 'ready' → loadAppUrl
  } catch (err) {
    showErrorPage({ reason: 'restart-failed', description: err?.message || String(err) });
  }
}

// ── IPC (validated) ──────────────────────────────────────────────────────────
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

  ipcMain.handle('r1:open-external', (event, url) => {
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

  // Title-strip commands — accepted ONLY from the strip's own webContents.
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

  // Theme relay (app renderer → main → strip). The web app owns its theme;
  // the shell only observes the class it already manages. Compared by id:
  // webContents wrapper identity is not guaranteed across event boundaries.
  ipcMain.on('r1:theme-changed', (event, dark) => {
    if (!appView) return;
    if (event.sender.id !== appView.webContents.id) return;
    if (typeof dark !== 'boolean') return;
    lastKnownDark = dark;
    console.log(`[r1-theme] relay dark=${dark}`);
    if (titlebarView && !titlebarView.webContents.isDestroyed()) {
      titlebarView.webContents.send('r1-titlebar:state', { dark });
    }
    if (authView && !authView.webContents.isDestroyed()) {
      authView.webContents.send('r1-auth:theme', { dark });
    }
  });

  // ── Auth-screen commands — accepted ONLY from the auth screen itself ─────
  const fromAuthScreen = (event) => !!authView && event.sender.id === authView.webContents.id;

  ipcMain.handle('r1-auth:get-info', (event) => {
    if (!fromAuthScreen(event)) return null;
    return { version: app.getVersion() };
  });

  ipcMain.handle('r1-auth:begin-google', async (event) => {
    if (!fromAuthScreen(event)) return false;
    return startGoogleSignIn();
  });

  ipcMain.handle('r1-auth:cancel', (event) => {
    if (!fromAuthScreen(event)) return false;
    auth?.cancelPending('user-cancel');
    return true;
  });

  ipcMain.handle('r1-auth:password-sign-in', async (event, payload) => {
    if (!fromAuthScreen(event)) return { ok: false, message: 'Sign-in is unavailable.' };
    if (!auth) return { ok: false, message: 'The server is still starting. Try again in a moment.' };
    const { email, password } = payload || {};
    if (typeof email !== 'string' || typeof password !== 'string'
      || email.length > 320 || password.length > 1024) {
      return { ok: false, message: 'Enter your email and password.' };
    }
    const res = await auth.signInWithPassword(email, password);
    if (res.ok) onAuthSuccess(res.email || null);
    return res;
  });

  ipcMain.handle('r1-auth:signup', async (event, payload) => {
    if (!fromAuthScreen(event)) return { ok: false, message: 'Sign-in is unavailable.' };
    if (!auth) return { ok: false, message: 'The server is still starting. Try again in a moment.' };
    const { email, password } = payload || {};
    if (typeof email !== 'string' || typeof password !== 'string'
      || email.length > 320 || password.length > 1024) {
      return { ok: false, message: 'Enter your email and a password (8+ characters).' };
    }
    const res = await auth.signUp(email, password);
    return res;
  });

  ipcMain.handle('r1-auth:otp-send', async (event, payload) => {
    if (!fromAuthScreen(event)) return { ok: false, message: 'Sign-in is unavailable.' };
    if (!auth) return { ok: false, message: 'The server is still starting. Try again in a moment.' };
    const { phone } = payload || {};
    if (typeof phone !== 'string' || phone.length > 32) return { ok: false, message: 'Enter a valid phone number.' };
    return auth.sendOtp(phone);
  });

  ipcMain.handle('r1-auth:otp-verify', async (event, payload) => {
    if (!fromAuthScreen(event)) return { ok: false, message: 'Sign-in is unavailable.' };
    if (!auth) return { ok: false, message: 'The server is still starting. Try again in a moment.' };
    const { phone, token } = payload || {};
    if (typeof phone !== 'string' || typeof token !== 'string' || phone.length > 32) {
      return { ok: false, message: 'Enter the code from the SMS message.' };
    }
    const res = await auth.verifyOtp(phone, token);
    if (res.ok) onAuthSuccess(res.email || null);
    return res;
  });

  ipcMain.handle('r1-auth:forgot-password', (event) => {
    if (!fromAuthScreen(event)) return false;
    // Password reset stays a web flow (email links land on the deployed
    // site); the desktop app opens it in the system browser.
    return openExternal(`${WEB_ORIGIN}/auth/reset`);
  });
}

// ── Session hardening (all windows) ──────────────────────────────────────────
function hardenSession() {
  const def = session.defaultSession;
  def.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  def.setPermissionCheckHandler(() => false);
  def.setWindowOpenHandler?.(() => ({ action: 'deny' }));

  // Downloads: the presentation studio and R1Tube produce file downloads
  // (exports, media). Route them through a native save dialog. The dialog is
  // opened synchronously so the save path is set before the download starts
  // (the only ordering that is safe across Electron versions).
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

// ── About dialog ─────────────────────────────────────────────────────────────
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
      : `Version ${info.appVersion}\nElectron ${info.electron} · Chromium ${info.chrome}\n\nR1 University — AI-powered learning.\nThe desktop shell runs the R1 University web application on a private localhost server bound to 127.0.0.1.`,
    buttons: ['OK'],
  }).catch(() => { /* closing is fine */ });
}

/** (Re)build the application menu — called on start and on preference changes. */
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
    onSignOut: async () => {
      if (auth) await auth.signOut();
      pendingWorkspacePath = null;
      sendAuthState({ phase: 'idle' });
      showAuthScreen();
    },
    onToggleCloseToTray: (value) => {
      prefs.closeToTray = !!value;
      savePreferences(app.getPath('userData'), prefs);
      buildAndSetMenu(); // rebuild so the checkbox reflects persisted state
    },
  }));
}

// ── App lifecycle ────────────────────────────────────────────────────────────
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  // A second launch (taskbar, shortcut, or an r1:// deep link) surfaces the
  // existing window; a deep link additionally navigates it.
  app.on('second-instance', (_event, argv) => {
    const link = deepLinkFromArgv(argv);
    if (link) navigateDeepLink(link);
    if (mainWindow && !mainWindow.isDestroyed()) showMainWindow();
  });

  app.whenReady().then(() => {
    hardenSession();
    registerIpc();
    registerDeepLinkScheme();
    createMainWindow();
    createTray();

    // Cold start with an r1:// argument: OAuth returns are routed to the
    // auth module once ready; app paths are held for the first load.
    const coldLink = deepLinkFromArgv(process.argv);
    if (coldLink) {
      if (isOAuthDeepLink(coldLink)) {
        pendingOAuthLink = coldLink;
      } else {
        const target = deepLinkToPath(coldLink);
        if (target) pendingAppPath = target;
      }
    }

    buildAndSetMenu();

    wireHost();
    // Reap BEFORE the port scan: a stale server from a crashed previous
    // session may still hold the preferred port; killing it first lets the
    // new server bind 47573 instead of drifting upward. Never fatal.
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

  app.on('before-quit', () => {
    quitting = true;
    if (host) host.stop().catch(() => { /* best-effort */ });
  });
}
