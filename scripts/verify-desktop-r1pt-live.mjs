#!/usr/bin/env node
/**
 * Phase 6.1 — Real Packaged Windows Electron Desktop `.r1pt` Verification
 *
 * Launches the REAL built `.desktop-dist/win-unpacked/R1 University.exe` against
 * isolated temporary `.r1pt` files and temporary `--user-data-dir` (no OS registry
 * mutation or user profile pollution), connects via Playwright CDP, and verifies:
 *   1. Cold-start `.r1pt` argument (Explorer `"%1"` launch path) boots standalone
 *      Next.js runtime and routes directly to `/presentation/offline?source=desktop`
 *   2. Preload bridge (`window.r1Desktop.isDesktop === true`, zero Node globals)
 *   3. Untrusted-publisher gate when key is unprovisioned -> pinning SPKI key ->
 *      `Verified Publisher` + Arabic RTL + embedded 2x2 PNG + SIL OFL 1.1 font +
 *      opaque `sandbox="allow-scripts"` iframe (`origin === 'null'`) blocking parent DOM
 *   4. Second-instance Explorer `.r1pt` handoff (`app.on('second-instance')`) pushes
 *      `1920x1080` `Unsigned Local` package cleanly via real Electron IPC
 *   5. Real Electron IPC security rejections (`saveR1ptFile` on non-ZIP/bad ext,
 *      `openExternal('file:///C:/Windows') === false`)
 */

import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { deflateSync } from 'node:zlib';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const DESKTOP_EXE = path.join(REPO_ROOT, '.desktop-dist', 'win-unpacked', 'R1 University.exe');

const jiti = require(path.join(REPO_ROOT, 'node_modules/jiti'))(import.meta.url, {
  interopDefault: true,
  alias: { '@': path.join(REPO_ROOT, 'src') },
});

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
  ihdr[8] = 8;
  ihdr[9] = 6;
  const rawPixels = Buffer.from([
    0, 22, 101, 73, 255, 22, 101, 73, 255,
    0, 22, 101, 73, 255, 22, 101, 73, 255,
  ]);
  return new Uint8Array(
    Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(rawPixels)), pngChunk('IEND', Buffer.alloc(0))]),
  );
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
    // process already terminated
  }
}

async function connectWithRetry(cdpPort, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = null;
  while (Date.now() < deadline) {
    try {
      return await chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`);
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error(`Timed out connecting to Electron CDP on port ${cdpPort}: ${lastErr?.message || 'unknown'}`);
}

async function main() {
  if (!fs.existsSync(DESKTOP_EXE)) {
    throw new Error(`Packaged executable not found at "${DESKTOP_EXE}". Run "npm run desktop:package" first.`);
  }

  const v4Fixtures = jiti(path.join(REPO_ROOT, 'src/lib/presentations/v4/__fixtures__/golden-v4.ts'));
  const irMod = jiti(path.join(REPO_ROOT, 'src/lib/presentations/v4/ir.ts'));
  const fontPacksMod = jiti(path.join(REPO_ROOT, 'src/lib/presentations/v4/font-packs.ts'));
  const signingMod = jiti(path.join(REPO_ROOT, 'src/lib/presentations/v4/signing.ts'));
  const exportMod = jiti(path.join(REPO_ROOT, 'src/lib/presentations/v4/r1pt-export-pipeline.ts'));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'r1pt-desktop-live-'));
  const userDataDir = path.join(tmpDir, 'electron-userdata');
  fs.mkdirSync(userDataDir, { recursive: true });

  let primaryProc = null;
  let browser = null;

  try {
    const { presentation, registry } = v4Fixtures.createGoldenV4HdBundle();
    const fonts = fontPacksMod.registerProvisionedFonts(
      registry,
      (entry) => fs.readFileSync(path.join(REPO_ROOT, 'public', entry.publicPath)),
      {
        readLicenseText: (licPath) => fs.readFileSync(path.join(REPO_ROOT, 'public', licPath), 'utf8'),
      },
    );
    const pngRec = registry.register({
      bytes: makeRealDecodablePng2x2(),
      declaredMime: 'image/png',
      filename: 'live-electron.png',
    });

    const probeJs = [
      'try { var p = window["par" + "ent"]; p.__r1LeakedFromElectronIframe = p.document.title || "leaked"; } catch (e) { window.__parentBlocked = true; }',
      'document.documentElement.setAttribute("data-sandbox-origin", String(window.origin));',
    ].join('\n');

    const baseSpec = presentation.theme.inlineSpec;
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
                    text: 'جامعة R1 — تشغيل حزمة سطح المكتب',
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
          id: 'el-live-img',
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
        source: { ...presentation.slides[1].scene.source, js: probeJs },
      },
    };

    const signedDoc = irMod.PresentationIRv4Schema.parse({
      ...presentation,
      title: 'Live Electron Arabic Signed Deck',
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
      signing: { mode: 'required', keyId: 'r1-live-electron-2026', privateKeyPem: kp.privateKeyPem },
    });
    if (!signedExp.ok) throw new Error(`Signed export failed: ${signedExp.error}`);

    const fhdDoc = v4Fixtures.createGoldenV4FhdDeck();
    const unsignedExp = await exportMod.exportPresentationToR1pt({
      presentation: fhdDoc,
      registry,
      fontNoticeTexts: fonts.noticeTexts,
      signing: { mode: 'none' },
    });
    if (!unsignedExp.ok) throw new Error(`Unsigned 1080p export failed: ${unsignedExp.error}`);

    const signedPath = path.join(tmpDir, 'arabic-signed-720p.r1pt');
    const unsignedPath = path.join(tmpDir, 'fhd-unsigned-1080p.r1pt');
    fs.writeFileSync(signedPath, signedExp.buffer);
    fs.writeFileSync(unsignedPath, unsignedExp.buffer);

    // 1. Cold-start launch of real packaged R1 University.exe with .r1pt path
    const CDP_PORT = 9344;
    primaryProc = spawn(
      DESKTOP_EXE,
      [`--user-data-dir=${userDataDir}`, `--remote-debugging-port=${CDP_PORT}`, signedPath],
      {
        cwd: path.dirname(DESKTOP_EXE),
        stdio: 'ignore',
      },
    );

    browser = await connectWithRetry(CDP_PORT, 90_000);
    const context = browser.contexts()[0];
    let page = context
      .pages()
      .find((p) => !p.url().includes('titlebar.html'));
    const waitPageDeadline = Date.now() + 60_000;
    while (!page && Date.now() < waitPageDeadline) {
      await new Promise((r) => setTimeout(r, 300));
      page = context.pages().find((p) => !p.url().includes('titlebar.html'));
    }
    if (!page) throw new Error('Main Electron appView page did not open.');

    // Wait out file:// splash screen until embedded standalone server serves /presentation/offline
    const readyDeadline = Date.now() + 120_000;
    while ((page.url().startsWith('file://') || !page.url().includes('/presentation/offline')) && Date.now() < readyDeadline) {
      await new Promise((r) => setTimeout(r, 400));
    }
    if (!page.url().includes('/presentation/offline')) {
      throw new Error(`Expected cold-start .r1pt arg to open /presentation/offline, got ${page.url()}`);
    }
    console.log(`PASS  electron-cold-start: navigated directly to ${page.url()}`);

    const envProbe = await page.evaluate(() => ({
      isDesktop: window.r1Desktop?.isDesktop === true,
      hasSave: typeof window.r1Desktop?.saveR1ptFile === 'function',
      hasConsume: typeof window.r1Desktop?.consumePendingR1pt === 'function',
      leakedNode:
        typeof process !== 'undefined' ||
        typeof require !== 'undefined' ||
        typeof global !== 'undefined',
    }));
    if (!envProbe.isDesktop || !envProbe.hasSave || !envProbe.hasConsume || envProbe.leakedNode) {
      throw new Error(`Electron preload / contextIsolation violation: ${JSON.stringify(envProbe)}`);
    }
    console.log('PASS  electron-preload: window.r1Desktop exposed cleanly with 0 Node globals');

    // Because BUILTIN_R1_PRODUCTION_KEYS is empty, cold-start signed deck surfaces untrusted-gate first
    try {
      await page.waitForSelector('[data-testid="r1pt-untrusted-gate"]', { timeout: 25_000 });
    } catch (waitErr) {
      const diag = await page.evaluate(() => ({
        url: window.location.href,
        bodyText: document.body?.innerText?.slice(0, 1200) || '',
        trustStatus: document.querySelector('[data-testid="r1pt-trust-badge"]')?.getAttribute('data-trust-status') || null,
        errorBanner: document.querySelector('[data-testid="r1pt-error-banner"]')?.textContent || null,
      })).catch(() => null);
      throw new Error(`${waitErr.message}\n--- ELECTRON DOM DIAG ---\n${JSON.stringify(diag, null, 2)}`);
    }
    const coldFileName = await page.textContent('[data-testid="r1pt-filename"]');
    if (!coldFileName?.includes('arabic-signed-720p.r1pt')) {
      throw new Error(`Expected consumed pending filename arabic-signed-720p.r1pt, got "${coldFileName}"`);
    }
    console.log('PASS  electron-ipc: r1:r1pt-consume-pending delivered file and triggered untrusted gate before key pin');

    // Pin public key via UI -> transitions cleanly to Verified Publisher + renders Arabic RTL
    await page.click('[data-testid="r1pt-pin-key-toggle"]');
    await page.fill('[data-testid="r1pt-pin-key-form"] input[placeholder*="keyId"]', 'r1-live-electron-2026');
    await page.fill('[data-testid="r1pt-pin-key-form"] input[placeholder*="Publisher"]', 'R1 Live Electron Press');
    await page.fill('[data-testid="r1pt-pin-key-form"] textarea', kp.publicKeyPem);
    await page.click('[data-testid="r1pt-pin-key-form"] button[type="submit"]');

    await page.waitForSelector('[data-testid="r1pt-trust-badge"][data-trust-status="verified-publisher"]', {
      timeout: 30_000,
    });
    await page.waitForSelector('[data-testid="r1pt-slide-stage"]', { timeout: 30_000 });

    const stageCheck = await page.evaluate(async () => {
      await document.fonts.ready;
      const loaded = [];
      for (const f of document.fonts) {
        if (f.status === 'loaded') loaded.push(f.family.replace(/["']/g, ''));
      }
      const stage = document.querySelector('[data-testid="r1pt-slide-stage"]');
      const img = stage?.querySelector('[data-r1-el-id="el-live-img"] img');
      if (img && typeof img.decode === 'function') await img.decode().catch(() => {});
      return {
        dir: stage?.getAttribute('dir'),
        rtl: stage?.getAttribute('data-rtl'),
        imgSrc: img?.getAttribute('src') ?? '',
        imgWidth: img?.naturalWidth ?? 0,
        fonts: Array.from(new Set(loaded)),
      };
    });
    if (
      stageCheck.dir !== 'rtl' ||
      stageCheck.rtl !== 'true' ||
      !stageCheck.imgSrc.startsWith('data:image/png;base64,') ||
      stageCheck.imgWidth !== 2 ||
      !stageCheck.fonts.some((f) => f.includes('IBM Plex Sans Arabic'))
    ) {
      throw new Error(`Electron offline stage verification mismatch: ${JSON.stringify(stageCheck)}`);
    }
    console.log('PASS  electron-render: Verified Publisher, Arabic RTL, decoded PNG & IBM Plex Sans Arabic rendered in Desktop');

    // Step fragment & test opaque iframe sandbox on slide 2
    await page.click('[data-testid="r1pt-next-fragment"]');
    if ((await page.getAttribute('[data-r1-el-id="el-v4-title"]', 'data-r1-fragment-visible')) !== 'true') {
      throw new Error('Fragment step failed in live Electron player.');
    }
    await page.click('[data-testid="r1pt-next-slide"]');
    await page.waitForSelector('[data-testid="r1pt-scene-iframe"]', { timeout: 15_000 });
    await page.waitForTimeout(400);

    const sandboxCheck = await page.evaluate(() => ({
      sandboxAttr: document.querySelector('[data-testid="r1pt-scene-iframe"]')?.getAttribute('sandbox'),
      leaked: window.__r1LeakedFromElectronIframe ?? null,
    }));
    const sceneFrame = page.frames().find((f) => f !== page.mainFrame() && f.url() === 'about:srcdoc')
      ?? page.frames().find((f) => f !== page.mainFrame());
    const frameOrigin = sceneFrame
      ? await sceneFrame.evaluate(() => ({
          origin: window.origin,
          blocked: window.__parentBlocked === true,
        }))
      : null;
    if (sandboxCheck.sandboxAttr !== 'allow-scripts' || sandboxCheck.leaked !== null || !frameOrigin || frameOrigin.origin !== 'null' || !frameOrigin.blocked) {
      throw new Error(`Electron sandbox violation: ${JSON.stringify({ sandboxCheck, frameOrigin })}`);
    }
    console.log('PASS  electron-sandbox: opaque sandbox="allow-scripts" (origin=null) isolated scene in Desktop');

    // 2. Test live second-instance handoff (same --user-data-dir triggers second-instance on primary)
    const secondProc = spawn(
      DESKTOP_EXE,
      [`--user-data-dir=${userDataDir}`, unsignedPath],
      { cwd: path.dirname(DESKTOP_EXE), stdio: 'ignore' },
    );
    await page.waitForSelector('[data-testid="r1pt-stage-viewport"][data-stage-width="1920"]', {
      timeout: 30_000,
    });
    const badge2 = await page.getAttribute('[data-testid="r1pt-trust-badge"]', 'data-trust-status');
    const file2 = await page.textContent('[data-testid="r1pt-filename"]');
    if (badge2 !== 'unsigned' || !file2?.includes('fhd-unsigned-1080p.r1pt')) {
      throw new Error(`Second-instance handoff mismatch: badge=${badge2}, file=${file2}`);
    }
    killProcessTree(secondProc);
    console.log('PASS  electron-second-instance: live window received fhd-unsigned-1080p.r1pt (1920x1080, unsigned)');

    // 3. Test real Electron IPC rejections (non-ZIP save & unsafe external URL)
    const ipcSecurity = await page.evaluate(async () => {
      const saveBad = await window.r1Desktop.saveR1ptFile('evil.exe', new Uint8Array([0x4d, 0x5a, 0x90, 0x00]));
      const extFile = await window.r1Desktop.openExternal('file:///C:/Windows');
      return { saveBad, extFile };
    });
    if (ipcSecurity.saveBad.ok !== false || ipcSecurity.extFile !== false) {
      throw new Error(`Electron IPC security check failed: ${JSON.stringify(ipcSecurity)}`);
    }
    console.log('PASS  electron-security: rejected non-ZIP/executable save & openExternal(file://)');
    console.log('ALL LIVE ELECTRON DESKTOP .r1pt CHECKS PASSED');
  } finally {
    if (browser) await browser.close().catch(() => {});
    killProcessTree(primaryProc);
    await new Promise((r) => setTimeout(r, 800));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('LIVE ELECTRON DESKTOP VERIFICATION FAILED:', err);
  process.exit(1);
});
