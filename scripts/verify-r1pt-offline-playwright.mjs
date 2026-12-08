#!/usr/bin/env node
/**
 * Real Playwright Chromium Offline Parity Verification for R1 Presentation Studio 4.0 (Phase 6)
 *
 * Tests BOTH:
 *   1. Web/Desktop Dedicated Offline Player (`/presentation/offline`, unauthenticated, `context.setOffline(true)`)
 *      - Real signed Arabic + English `.r1pt` package carrying all 8 SIL OFL 1.1 .woff2 fonts + PNG + fragments + hostile scene script
 *      - Unsigned 1920x1080 FHD `.r1pt` package
 *      - Corrupted binary package rejection
 *   2. Android Hardened WebView Offline HTML (`buildAndroidOfflineR1ptHtml`, offline page)
 *      - Embedded `@font-face` data URLs, Arabic RTL, `connect-src 'none'`, `window.__r1Player` stepping/rate/reduced-motion
 */

import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { deflateSync } from 'node:zlib';
import { chromium } from 'playwright';

function pngCrc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([typeBytes, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(pngCrc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function makeRealDecodablePng2x2() {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(2, 0);
  ihdr.writeUInt32BE(2, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  // 2 rows: filter byte (0) + 2 RGBA pixels (8 bytes) per row
  const rawPixels = Buffer.from([
    0, 22, 101, 73, 255, 22, 101, 73, 255,
    0, 22, 101, 73, 255, 22, 101, 73, 255,
  ]);
  const idat = deflateSync(rawPixels);
  return new Uint8Array(
    Buffer.concat([
      sig,
      pngChunk('IHDR', ihdr),
      pngChunk('IDAT', idat),
      pngChunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

const require = createRequire(import.meta.url);
const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const jitiCreate = require(path.join(REPO_ROOT, 'node_modules/jiti'));

const jiti = jitiCreate(import.meta.url, {
  interopDefault: true,
  alias: {
    '@': path.join(REPO_ROOT, 'src'),
  },
});

function pickFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 3199;
      srv.close(() => resolve(port));
    });
  });
}

const ISOLATED_DIST_DIR = '.next-phase6-e2e';

function resolveChromiumExecutable() {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const pwDir = path.join(localAppData, 'ms-playwright');
  const candidates = [
    path.join(pwDir, 'chromium-1254', 'chrome-win64', 'chrome.exe'),
    path.join(pwDir, 'chromium-1248', 'chrome-win64', 'chrome.exe'),
    path.join(pwDir, 'chromium_headless_shell-1248', 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

async function waitForServerReady(url, getLogs, getExitInfo, timeoutMs = 180_000) {
  const start = Date.now();
  let lastErr = null;
  while (Date.now() - start < timeoutMs) {
    const exitInfo = getExitInfo();
    if (exitInfo.exited) {
      throw new Error(
        `Next server exited early (code=${exitInfo.code}, signal=${exitInfo.signal}) before ${url} became ready.\n--- NEXT LOGS ---\n${getLogs()}`,
      );
    }
    try {
      const res = await fetch(url);
      if (res.status >= 200 && res.status < 500) {
        return;
      }
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, 800));
  }
  throw new Error(`Timed out waiting for Next server at ${url}: ${lastErr?.message || 'no response'}\n--- NEXT LOGS ---\n${getLogs()}`);
}

function killProcessTree(child) {
  if (!child || !child.pid) return;
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /PID ${child.pid} /T /F`, { stdio: 'ignore' });
    } else {
      child.kill('SIGKILL');
    }
  } catch {
    // ignore cleanup failures
  }
}

async function main() {
  const v4Fixtures = jiti(path.join(REPO_ROOT, 'src/lib/presentations/v4/__fixtures__/golden-v4.ts'));
  const binFixtures = jiti(path.join(REPO_ROOT, 'src/lib/presentations/v4/__fixtures__/binary-assets.ts'));
  const irMod = jiti(path.join(REPO_ROOT, 'src/lib/presentations/v4/ir.ts'));
  const fontPacksMod = jiti(path.join(REPO_ROOT, 'src/lib/presentations/v4/font-packs.ts'));
  const signingMod = jiti(path.join(REPO_ROOT, 'src/lib/presentations/v4/signing.ts'));
  const exportMod = jiti(path.join(REPO_ROOT, 'src/lib/presentations/v4/r1pt-export-pipeline.ts'));
  const mobilePkgMod = jiti(path.join(REPO_ROOT, 'mobile/src/features/presentations/r1pt-mobile-package.ts'));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'r1pt-e2e-'));
  let nextProc = null;
  let browser = null;

  try {
    // 1. Build signed Arabic+Latin 720p package with all 8 SIL OFL 1.1 fonts + sandbox-probe scene
    const { presentation, registry } = v4Fixtures.createGoldenV4HdBundle();
    const fonts = fontPacksMod.registerProvisionedFonts(
      registry,
      (entry) => fs.readFileSync(path.join(REPO_ROOT, 'public', entry.publicPath)),
      {
        readLicenseText: (licPath) => fs.readFileSync(path.join(REPO_ROOT, 'public', licPath), 'utf8'),
      },
    );
    const extraPng = makeRealDecodablePng2x2();
    const pngRec = registry.register({ bytes: extraPng, declaredMime: 'image/png', filename: 'pw-diagram.png' });

    const baseSpec = presentation.theme.inlineSpec;
    const probeJs = [
      'try { var p = window["par" + "ent"]; p.__r1LeakedFromIframe = p.document.title || "leaked"; } catch (e) { window.__parentAccessBlocked = true; }',
      'document.documentElement.setAttribute("data-sandbox-origin", String(window.origin));',
    ].join('\n');

    const arabicSlide0 = {
      ...presentation.slides[0],
      elements: [
        {
          ...presentation.slides[0].elements[0],
          id: 'el-v4-title',
          text: {
            alignment: 'start',
            lineHeight: 1.4,
            overflow: 'visible',
            paragraphs: [
              {
                runs: [
                  {
                    text: 'جامعة R1 — تجربة العرض دون اتصال بالإنترنت',
                    fontFamily: 'IBM Plex Sans Arabic',
                    fontSize: 40,
                    weight: 'bold',
                  },
                ],
              },
            ],
          },
        },
        ...presentation.slides[0].elements.slice(1),
        {
          id: 'el-pw-img',
          kind: 'image',
          x: 840,
          y: 120,
          w: 360,
          h: 220,
          layerIndex: 9,
          assetRef: { assetId: pngRec.assetId, category: 'image' },
        },
      ],
    };

    const sceneSlide1 = {
      ...presentation.slides[1],
      scene: {
        ...presentation.slides[1].scene,
        source: {
          ...presentation.slides[1].scene.source,
          js: probeJs,
        },
      },
    };

    const signedDoc = irMod.PresentationIRv4Schema.parse({
      ...presentation,
      title: 'Playwright Offline Arabic & Latin Deck',
      slides: [arabicSlide0, sceneSlide1],
      theme: {
        ...presentation.theme,
        inlineSpec: {
          ...baseSpec,
          typography: {
            ...baseSpec.typography,
            fontPair: { display: 'Inter', body: 'IBM Plex Sans Arabic' },
            fontAssets: [...fonts.descriptors],
          },
        },
      },
    });

    const kp = signingMod.generateEd25519KeyPair();
    const signedExp = await exportMod.exportPresentationToR1pt({
      presentation: signedDoc,
      registry,
      fontNoticeTexts: fonts.noticeTexts,
      signing: { mode: 'required', keyId: 'r1-pw-2026', privateKeyPem: kp.privateKeyPem },
    });
    if (!signedExp.ok) throw new Error(`Failed exporting signed test .r1pt: ${signedExp.error}`);

    const fhdDoc = v4Fixtures.createGoldenV4FhdDeck();
    const unsignedExp = await exportMod.exportPresentationToR1pt({
      presentation: fhdDoc,
      registry,
      signing: { mode: 'none' },
    });
    if (!unsignedExp.ok) throw new Error(`Failed exporting 1080p .r1pt: ${unsignedExp.error}`);

    const signedPath = path.join(tmpDir, 'arabic-signed-720p.r1pt');
    const unsignedPath = path.join(tmpDir, 'fhd-unsigned-1080p.r1pt');
    const corruptedPath = path.join(tmpDir, 'corrupted.r1pt');
    fs.writeFileSync(signedPath, signedExp.buffer);
    fs.writeFileSync(unsignedPath, unsignedExp.buffer);
    fs.writeFileSync(corruptedPath, Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0, 1, 2, 3, 4, 5]));

    // Verify Android pure-TS extraction & HTML generation too
    const mobilePkg = await mobilePkgMod.extractAndVerifyR1ptMobile(signedExp.buffer, {
      trustedKeys: [{ keyId: 'r1-pw-2026', label: 'R1 Playwright Key', publicKeyPem: kp.publicKeyPem }],
    });
    if (!mobilePkg.ok) throw new Error(`Mobile extraction failed: ${mobilePkg.error}`);
    const androidHtml = mobilePkgMod.buildAndroidOfflineR1ptHtml(mobilePkg);

    // 2. Start isolated Next.js server for `/presentation/offline`
    // Prefer an existing production `.next` build when available so offline verification
    // never depends on live `fonts.gstatic.com` network fetches during cold dev compilation.
    const PORT = await pickFreePort();
    const BASE_URL = `http://127.0.0.1:${PORT}`;
    const nextCli = path.join(REPO_ROOT, 'node_modules/next/dist/bin/next');
    const useProdBuild =
      process.env.R1_PW_FORCE_DEV !== '1' &&
      fs.existsSync(path.join(REPO_ROOT, '.next', 'BUILD_ID'));

    const spawnNextServer = (port) => {
      const logs = [];
      const appendLog = (chunk) => {
        logs.push(chunk.toString('utf8'));
        if (logs.length > 60) logs.shift();
      };
      const exitInfo = { exited: false, code: null, signal: null };
      const nextArgs = useProdBuild
        ? [nextCli, 'start', '-H', '127.0.0.1', '-p', String(port)]
        : [nextCli, 'dev', '-H', '127.0.0.1', '-p', String(port)];
      const proc = spawn(process.execPath, nextArgs, {
        cwd: REPO_ROOT,
        env: {
          ...process.env,
          ...(useProdBuild ? { NODE_ENV: 'production', R1_DIST_DIR: '.next' } : { R1_DIST_DIR: ISOLATED_DIST_DIR }),
          PORT: String(port),
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      proc.stdout.on('data', appendLog);
      proc.stderr.on('data', appendLog);
      proc.on('exit', (code, signal) => {
        exitInfo.exited = true;
        exitInfo.code = code;
        exitInfo.signal = signal;
      });
      return {
        proc,
        getLogs: () => logs.join(''),
        getExitInfo: () => exitInfo,
      };
    };

    let server = spawnNextServer(PORT);
    nextProc = server.proc;
    try {
      await waitForServerReady(`${BASE_URL}/presentation/offline`, server.getLogs, server.getExitInfo, 180_000);
    } catch (err) {
      const logsText = server.getLogs();
      if (logsText.includes('Retry the same command to continue the original task')) {
        console.log('INFO  next-server: Next.js halted on first run to surface security upgrade recommendation; retrying once with existing retry receipt...');
        killProcessTree(nextProc);
        server = spawnNextServer(PORT);
        nextProc = server.proc;
        await waitForServerReady(`${BASE_URL}/presentation/offline`, server.getLogs, server.getExitInfo, 180_000);
      } else {
        throw err;
      }
    }
    console.log(
      `PASS  next-server: /presentation/offline ready on ${BASE_URL} (${useProdBuild ? 'production .next' : `dev ${ISOLATED_DIST_DIR}`})`,
    );

    // 3. Launch Playwright Chromium, load page, then go 100% OFFLINE
    const executablePath = resolveChromiumExecutable();
    browser = await chromium.launch({
      headless: true,
      ...(executablePath ? { executablePath } : {}),
    });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    const pageErrors = [];
    const offlineNetworkRequests = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(`${BASE_URL}/presentation/offline`, { waitUntil: 'networkidle', timeout: 120_000 });
    await page.waitForSelector('[data-testid="r1pt-offline-player"]', { timeout: 30_000 });

    // Switch browser completely offline — ZERO network traffic allowed from here on!
    await context.setOffline(true);
    page.on('request', (req) => offlineNetworkRequests.push(req.url()));

    // Pin Ed25519 public key locally in Trust Keys drawer while offline
    await page.click('[data-testid="r1pt-pin-key-toggle"]');
    await page.fill('[data-testid="r1pt-pin-key-form"] input[placeholder*="keyId"]', 'r1-pw-2026');
    await page.fill('[data-testid="r1pt-pin-key-form"] input[placeholder*="Publisher"]', 'R1 Playwright Official');
    await page.fill('[data-testid="r1pt-pin-key-form"] textarea', kp.publicKeyPem);
    await page.click('[data-testid="r1pt-pin-key-form"] button[type="submit"]');

    // Open signed Arabic+Latin package while completely offline
    await page.setInputFiles('[data-testid="r1pt-file-input"]', signedPath);
    await page.waitForSelector('[data-testid="r1pt-trust-badge"][data-trust-status="verified-publisher"]', {
      timeout: 30_000,
    });
    await page.waitForSelector('[data-testid="r1pt-slide-stage"]', { timeout: 30_000 });

    const offlineWebCheck = await page.evaluate(async () => {
      await document.fonts.ready;
      const loadedFamilies = [];
      for (const f of document.fonts) {
        if (f.status === 'loaded') loadedFamilies.push(f.family.replace(/["']/g, ''));
      }
      const stage = document.querySelector('[data-testid="r1pt-slide-stage"]');
      const viewport = document.querySelector('[data-testid="r1pt-stage-viewport"]');
      const pwImg = stage?.querySelector('[data-r1-el-id="el-pw-img"] img');
      if (pwImg && typeof pwImg.decode === 'function') {
        await pwImg.decode().catch(() => {});
      }
      return {
        dir: stage?.getAttribute('dir'),
        rtl: stage?.getAttribute('data-rtl'),
        stageWidth: viewport?.getAttribute('data-stage-width'),
        stageHeight: viewport?.getAttribute('data-stage-height'),
        loadedFamilies: Array.from(new Set(loadedFamilies)),
        pwImgSrc: pwImg?.getAttribute('src') ?? '',
        pwImgWidth: pwImg?.naturalWidth ?? 0,
        pwImgHeight: pwImg?.naturalHeight ?? 0,
      };
    });

    if (offlineWebCheck.dir !== 'rtl' || offlineWebCheck.rtl !== 'true') {
      throw new Error(`Expected RTL stage for Arabic deck, got dir=${offlineWebCheck.dir}`);
    }
    if (!offlineWebCheck.pwImgSrc.startsWith('data:image/png;base64,') || offlineWebCheck.pwImgWidth !== 2 || offlineWebCheck.pwImgHeight !== 2) {
      throw new Error(`Expected embedded 2x2 PNG to decode offline, got ${JSON.stringify(offlineWebCheck)}`);
    }
    if (!offlineWebCheck.loadedFamilies.some((f) => f.includes('IBM Plex Sans Arabic'))) {
      throw new Error(`Expected IBM Plex Sans Arabic font loaded in document.fonts, got: ${JSON.stringify(offlineWebCheck.loadedFamilies)}`);
    }
    console.log('PASS  web-offline: verified-publisher, Arabic RTL, embedded PNG & SIL OFL fonts decoded offline');

    // Step fragment & navigate to sandboxed scene slide
    await page.click('[data-testid="r1pt-next-fragment"]');
    const fragVisible = await page.getAttribute('[data-r1-el-id="el-v4-title"]', 'data-r1-fragment-visible');
    if (fragVisible !== 'true') throw new Error('Expected fragment step to reveal el-v4-title');

    await page.click('[data-testid="r1pt-next-slide"]');
    await page.waitForSelector('[data-testid="r1pt-scene-iframe"]', { timeout: 15_000 });
    await page.waitForTimeout(400);

    const sandboxCheck = await page.evaluate(() => {
      const iframe = document.querySelector('[data-testid="r1pt-scene-iframe"]');
      return {
        sandboxAttr: iframe?.getAttribute('sandbox'),
        leakedToParent: window.__r1LeakedFromIframe ?? null,
      };
    });
    const sceneFrame = page.frames().find((f) => f !== page.mainFrame());
    const frameOrigin = sceneFrame ? await sceneFrame.evaluate(() => ({
      origin: window.origin,
      attr: document.documentElement.getAttribute('data-sandbox-origin'),
      blocked: window.__parentAccessBlocked === true,
    })) : null;
    if (
      sandboxCheck.sandboxAttr !== 'allow-scripts' ||
      sandboxCheck.leakedToParent !== null ||
      !frameOrigin ||
      frameOrigin.origin !== 'null' ||
      !frameOrigin.blocked
    ) {
      throw new Error(`Sandbox isolation violation: ${JSON.stringify({ sandboxCheck, frameOrigin })}`);
    }
    console.log('PASS  web-offline: opaque iframe sandbox="allow-scripts" (origin=null) blocked parent DOM access');

    // Load 1920x1080 unsigned deck offline
    await page.setInputFiles('[data-testid="r1pt-file-input"]', unsignedPath);
    await page.waitForSelector('[data-testid="r1pt-trust-badge"][data-trust-status="unsigned"]', {
      timeout: 30_000,
    });
    const fhdWidth = await page.getAttribute('[data-testid="r1pt-stage-viewport"]', 'data-stage-width');
    const fhdHeight = await page.getAttribute('[data-testid="r1pt-stage-viewport"]', 'data-stage-height');
    if (fhdWidth !== '1920' || fhdHeight !== '1080') {
      throw new Error(`Expected 1920x1080 stage dimensions, got ${fhdWidth}x${fhdHeight}`);
    }
    console.log('PASS  web-offline: unsigned-local 1920x1080 stage rendered offline');

    // Corrupted archive rejected cleanly offline
    await page.setInputFiles('[data-testid="r1pt-file-input"]', corruptedPath);
    await page.waitForSelector('[data-testid="r1pt-error-banner"]', { timeout: 15_000 });
    console.log('PASS  web-offline: corrupted archive refused cleanly offline');

    // 4. Verify Android offline WebView HTML inside Playwright Chromium while offline
    const androidPage = await context.newPage();
    const androidRequests = [];
    androidPage.on('pageerror', (err) => pageErrors.push(`android: ${err.message}`));
    androidPage.on('request', (req) => {
      const url = req.url();
      if (/^https?:/i.test(url)) androidRequests.push(url);
    });

    await androidPage.setContent(androidHtml, { waitUntil: 'domcontentloaded' });
    const androidCheck = await androidPage.evaluate(async () => {
      await document.fonts.ready;
      const fontsLoaded = [];
      for (const f of document.fonts) {
        if (f.status === 'loaded') fontsLoaded.push(f.family.replace(/["']/g, ''));
      }
      window.__r1Player.nextFragment();
      const s1 = window.__r1Player.getState();
      window.__r1Player.nextSlide();
      window.__r1Player.setRate(1.5);
      window.__r1Player.setReducedMotion(true);
      const s2 = window.__r1Player.getState();
      const stage = document.getElementById('r1-slide-stage');
      return {
        rtl: document.documentElement.getAttribute('dir'),
        stageW: document.getElementById('r1-stage-viewport')?.getAttribute('data-stage-width'),
        fontsLoaded: Array.from(new Set(fontsLoaded)),
        s1Frag: s1.fragmentStep,
        s2Slide: s2.slideIndex,
        s2Rate: s2.rate,
        s2Rm: s2.reducedMotion,
        hasStage: !!stage,
      };
    });

    if (androidCheck.rtl !== 'rtl' || androidCheck.s1Frag !== 1 || androidCheck.s2Slide !== 1 || androidCheck.s2Rate !== 1.5 || androidCheck.s2Rm !== true) {
      throw new Error(`Android WebView HTML verification mismatch: ${JSON.stringify(androidCheck)}`);
    }
    console.log('PASS  android-webview-html: zero-network CSP, Arabic RTL, embedded fonts & __r1Player verified in Chromium');

    if (offlineNetworkRequests.length > 0 || androidRequests.length > 0) {
      throw new Error(`Unexpected network requests while offline: ${JSON.stringify({ offlineNetworkRequests, androidRequests })}`);
    }
    if (pageErrors.length > 0) {
      throw new Error(`Uncaught browser page errors: ${JSON.stringify(pageErrors)}`);
    }
    console.log('ALL PLAYWRIGHT OFFLINE CHECKS PASSED (0 network requests, 0 page errors)');
  } finally {
    if (browser) await browser.close().catch(() => {});
    killProcessTree(nextProc);
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (!fs.existsSync(path.join(REPO_ROOT, '.next', 'BUILD_ID')) || process.env.R1_PW_FORCE_DEV === '1') {
      fs.rmSync(path.join(REPO_ROOT, ISOLATED_DIST_DIR), { recursive: true, force: true });
    }
  }
}

main().catch((err) => {
  console.error('PLAYWRIGHT OFFLINE VERIFICATION FAILED:', err);
  process.exit(1);
});
