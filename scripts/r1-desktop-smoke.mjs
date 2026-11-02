#!/usr/bin/env node
/**
 * R1 University Desktop — renderer smoke test over the Chrome DevTools
 * Protocol (connects to an already-running Electron instance).
 *
 * Usage:
 *   1. Start the desktop app with remote debugging:
 *        dev:        npx electron . --remote-debugging-port=9333
 *        packaged:   ".desktop-dist/win-unpacked/R1 University.exe" --remote-debugging-port=9333
 *   2. Run: node scripts/r1-desktop-smoke.mjs [port]
 *
 * Checks (anonymous read-only — no test data is created):
 *   - the main window loaded the local app origin
 *   - desktop-first entry: the app view NEVER lands on the marketing page
 *   - the native auth screen exists with its r1Auth bridge (when signed out)
 *   - the secure preload bridge (window.r1Desktop) is exposed
 *   - contextIsolation is real (no Node globals in the renderer)
 *   - the middleware auth gate redirects anonymous /community → /auth/login
 *   - screenshots land in screenshots/desktop-smoke-*.png
 */

import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const cdpPort = process.argv[2] || '9333';
// Resolved live from the r1Desktop bridge below — the local server can drift
// upward when another instance (e.g. the packaged app) holds port 47573.
let appOrigin = process.env.R1_DESKTOP_SMOKE_ORIGIN || 'http://localhost:47573';

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function main() {
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`);
  const context = browser.contexts()[0];
  const pages = context.pages();
  check('cdp: connected', true, `${pages.length} page(s)`);

  // The main window is the page on the app origin (or its splash). The
  // shell-owned surfaces (title strip, auth screen) are ALSO page targets —
  // never select them as the app view.
  const isShellSurface = (p) => p.url().includes('titlebar.html') || p.url().includes('auth.html');
  const smokeable = pages.filter((p) => !isShellSurface(p));
  let page = smokeable.find((p) => p.url().startsWith(appOrigin))
    ?? smokeable.find((p) => p.url().startsWith('file://'));
  if (!page) page = smokeable[0] ?? pages[0];
  check('cdp: main window found', !!page, page?.url());

  // The port can drift (port scan upward) — resolve the live origin from the
  // app view's own bridge rather than assuming 47573.
  try {
    const info = await page.evaluate(() => window.r1Desktop?.getVersions?.() ?? null);
    if (info?.serverPort && Number(info.serverPort) > 0) {
      appOrigin = `http://localhost:${info.serverPort}`;
    }
  } catch { /* keep the default */ }
  check('cdp: app origin resolved', true, appOrigin);

  // Wait out the splash (main window leaves file:// once the server is ready).
  const deadline = Date.now() + 10 * 60 * 1000;
  while (page.url().startsWith('file://') && Date.now() < deadline) {
    await page.waitForTimeout(1000);
  }
  check('app: loaded app origin', page.url().startsWith(appOrigin), page.url());

  await page.waitForLoadState('domcontentloaded', { timeout: 120000 });

  // Desktop-first entry: the app view never begins at the marketing landing
  // page — the shell bounces "/" to the workspace pre-navigation.
  const entryPath = new URL(page.url()).pathname;
  check('entry: never the marketing landing page', entryPath !== '/', entryPath);
  const entryOk = entryPath === '/community' || entryPath.startsWith('/auth/');
  check('entry: workspace or auth flow', entryOk, entryPath);

  const probe = await page.evaluate(() => ({
    title: document.title,
    readyState: document.readyState,
    hasBridge: typeof window.r1Desktop === 'object' && window.r1Desktop !== null,
    bridgeIsDesktop: typeof window.r1Desktop?.isDesktop === 'boolean' && window.r1Desktop.isDesktop === true,
    // contextIsolation proof: with sandbox+isolation these MUST be undefined.
    leakedNode: typeof process !== 'undefined' || typeof require !== 'undefined' || typeof global !== 'undefined',
    appHtmlMarker: !!document.querySelector('[data-locale]') || document.body.innerHTML.length > 1000,
  }));

  check('app: document rendered', probe.readyState === 'complete' || probe.readyState === 'interactive', probe.readyState);
  check('preload: r1Desktop bridge exposed', probe.hasBridge && probe.bridgeIsDesktop);
  check('security: no Node globals in renderer', !probe.leakedNode);
  check('app: content present', probe.appHtmlMarker, probe.title);

  // Desktop chrome: external-link + download plumbing is exercised elsewhere;
  // here we verify the bridge responds end-to-end over IPC.
  const info = await page.evaluate(() => window.r1Desktop.getVersions());
  check('ipc: r1:get-info round-trip', !!info && typeof info.appVersion === 'string' && !!info.serverPort,
    JSON.stringify(info));
  const rejected = await page.evaluate(() => window.r1Desktop.openExternal('file:///C:/Windows'));
  check('security: openExternal rejects non-http(s)', rejected === false, String(rejected));

  // Auth gate: an anonymous visitor on /community either lands on the sign-in
  // page (middleware or client gate after hydration) or, when already signed
  // in, sees the real community surface. Both are correct; a broken gate
  // would show an error page or a perpetual spinner.
  await page.goto(`${appOrigin}/community`, { waitUntil: 'domcontentloaded', timeout: 300000 });
  try {
    await page.waitForURL((u) => u.href.includes('/auth/login') || !u.href.includes('/community'), { timeout: 60000 });
  } catch { /* stayed on /community — may be a signed-in member */ }
  await page.waitForTimeout(4000);
  const gated = page.url();
  const gateState = await page.evaluate(() => ({
    url: location.href,
    text: document.body?.innerText?.slice(0, 400) || '',
  }));
  const gatedOk = gated.includes('/auth/login') || gateState.text.length > 100;
  check('auth: /community gated or rendered (no dead end)', gatedOk, gated);

  // Native auth screen: when signed out, the shell swaps in its own auth
  // view (a shell page, NOT the website's login markup) with the r1Auth
  // bridge. When signed in, the screen never shows — both are correct.
  // (Re-list targets: the auth view loads lazily on the /auth/login hit.)
  const authPage = context.pages().find((p) => p.url().includes('auth.html'));
  if (authPage) {
    const authProbe = await authPage.evaluate(() => ({
      bridge: typeof window.r1Auth === 'object' && window.r1Auth.isAuthScreen === true,
      leakedNode: typeof process !== 'undefined' || typeof require !== 'undefined',
      heading: document.querySelector('h2')?.textContent || '',
      google: !!document.getElementById('btn-google'),
      password: !!document.getElementById('btn-password'),
      phone: !!document.getElementById('btn-otp'),
    }));
    check('auth screen: native view with r1Auth bridge', authProbe.bridge);
    check('auth screen: no Node globals', !authProbe.leakedNode);
    check('auth screen: all methods present (Google, password, phone)',
      !!authProbe.google && !!authProbe.password && !!authProbe.phone,
      `heading="${authProbe.heading}"`);
  } else {
    check('auth screen: not shown (signed-in session)', !gated.includes('/auth/login'),
      'returning-user session restoration — workspace opened directly');
  }

  // Screenshots for visual review.
  const shotsDir = path.join(repoRoot, 'screenshots');
  fs.mkdirSync(shotsDir, { recursive: true });
  await page.screenshot({ path: path.join(shotsDir, 'desktop-smoke-gate.png'), fullPage: false });
  if (authPage) {
    await authPage.screenshot({ path: path.join(shotsDir, 'desktop-auth-screen.png'), fullPage: false }).catch(() => {});
  }
  check('artifacts: screenshots saved', true, 'screenshots/desktop-smoke-*.png');

  await browser.close();

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((err) => {
  console.error('[desktop-smoke] failed:', err?.message || err);
  process.exit(1);
});
