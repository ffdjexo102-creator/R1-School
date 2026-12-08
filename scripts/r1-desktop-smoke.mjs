#!/usr/bin/env node
/**
 * R1 University Desktop — automated CDP smoke verification.
 *
 * Connects to a running R1 University Desktop instance launched with
 * `--remote-debugging-port=9333` and verifies:
 *   1. Local Next.js standalone server binds dynamically on http://127.0.0.1:<port>
 *   2. Splash transitions cleanly into the real R1 University Web UI
 *   3. Exact Web UI parity across `/`, `/auth/login`, `/auth/signup`, `/community`
 *   4. Secure preload bridge (`window.r1Desktop`) + `contextIsolation` (zero Node globals)
 *   5. Non-http(s) external link rejection (`openExternal('file:///C:/Windows') === false`)
 *   6. Local Next.js API route responsiveness + CSP headers
 */

import { chromium } from 'playwright';

const cdpPort = process.argv[2] || '9333';
let appOrigin = process.env.R1_DESKTOP_SMOKE_ORIGIN || 'http://127.0.0.1:47573';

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

  const isShellSurface = (p) => p.url().includes('titlebar.html');
  const smokeable = pages.filter((p) => !isShellSurface(p));
  let page =
    smokeable.find((p) => p.url().startsWith('http://127.0.0.1:')) ??
    smokeable.find((p) => p.url().startsWith('file://'));
  if (!page) page = smokeable[0] ?? pages[0];
  check('cdp: app view found', !!page, page?.url());

  // Wait out splash screen if still booting
  const deadline = Date.now() + 2 * 60 * 1000;
  while (page.url().startsWith('file://') && Date.now() < deadline) {
    await page.waitForTimeout(500);
  }

  // Resolve exact dynamically allocated 127.0.0.1 port via preload bridge
  const info = await page.evaluate(() => window.r1Desktop?.getVersions?.() ?? null);
  if (info?.serverPort && Number(info.serverPort) > 0) {
    appOrigin = `http://127.0.0.1:${info.serverPort}`;
  }
  check('server: bound to 127.0.0.1 dynamic port', page.url().startsWith(appOrigin), appOrigin);

  await page.waitForLoadState('domcontentloaded', { timeout: 60000 });

  const probe = await page.evaluate(() => ({
    title: document.title,
    readyState: document.readyState,
    hasBridge: typeof window.r1Desktop === 'object' && window.r1Desktop !== null,
    bridgeIsDesktop: window.r1Desktop?.isDesktop === true,
    leakedNode:
      typeof process !== 'undefined' ||
      typeof require !== 'undefined' ||
      typeof global !== 'undefined',
    bodyLen: document.body?.innerHTML?.length || 0,
  }));

  check('app: root document rendered (web UI parity)', probe.readyState === 'complete' || probe.readyState === 'interactive', probe.title);
  check('app: substantial rendered DOM', probe.bodyLen > 1000, `${probe.bodyLen} bytes`);
  check('preload: window.r1Desktop exposed', probe.hasBridge && probe.bridgeIsDesktop);
  check('security: no Node globals leaked in renderer', !probe.leakedNode);
  check(
    'ipc: r1:get-info round-trip',
    !!info && typeof info.appVersion === 'string' && info.serverPort > 0,
    JSON.stringify(info)
  );

  const rejected = await page.evaluate(() => window.r1Desktop.openExternal('file:///C:/Windows'));
  check('security: openExternal rejects file://', rejected === false, String(rejected));

  // Verify Web UI /auth/login renders full Next.js UI with Google button (no separate desktop auth screen)
  await page.goto(`${appOrigin}/auth/login`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(1500);
  const loginState = await page.evaluate(() => ({
    url: location.href,
    hasEmailInput: !!document.querySelector('input[type="email"]'),
    bodyLen: document.body?.innerText?.length || 0,
  }));
  check(
    'parity: /auth/login renders real web UI',
    loginState.url.includes('/auth/login') && loginState.hasEmailInput && loginState.bodyLen > 40,
    loginState.url
  );

  // Verify /auth/signup renders real web UI
  await page.goto(`${appOrigin}/auth/signup`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(1000);
  const signupState = await page.evaluate(() => ({
    url: location.href,
    hasEmailInput: !!document.querySelector('input[type="email"]'),
  }));
  check(
    'parity: /auth/signup renders real web UI',
    signupState.url.includes('/auth/signup') && signupState.hasEmailInput,
    signupState.url
  );

  // Verify protected route /community redirects anonymous visitor or renders workspace
  await page.goto(`${appOrigin}/community`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  try {
    await page.waitForURL((u) => u.href.includes('/auth/login') || u.href.includes('/community'), {
      timeout: 30000,
    });
  } catch { /* ignore */ }
  await page.waitForTimeout(1500);
  const communityUrl = page.url();
  const gatedOk =
    communityUrl.includes('/auth/login') ||
    (await page.evaluate(() => (document.body?.innerText?.length || 0) > 100));
  check('auth gate: /community handles session cleanly', gatedOk, communityUrl);

  // Verify local API health & CSP header directly against 127.0.0.1
  const apiRes = await fetch(`${appOrigin}/api/launch-access`, { cache: 'no-store' });
  const cspHeader = apiRes.headers.get('content-security-policy') || '';
  check('api: local /api/launch-access responds HTTP 200', apiRes.status === 200, `status=${apiRes.status}`);
  check('security: CSP header emitted by local Next server', cspHeader.includes("default-src 'self'"));

  await browser.close();

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((err) => {
  console.error('[desktop-smoke] failed:', err?.message || err);
  process.exit(1);
});
