import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildR1ptPackage } from '@r1/packager';
import { CHROMIUM_EXECUTABLE } from '../player/harness';
import { GOLDEN_TOKENS, HERO_SVG_CONTENT } from '../golden-decks/fixtures';

type LegacyExportResult =
  | { ok: true; buffer: Uint8Array }
  | { ok: false; error: string };

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const GOLDEN_DIR = path.resolve(THIS_DIR, '../golden-decks');
const REPO_ROOT = path.resolve(THIS_DIR, '../../..');
const NEXT_PORT = 3097;
const PROXY_PORT = 3098;
const BASE_URL = `http://127.0.0.1:${PROXY_PORT}`;

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'r1-webplay-p5-'));

async function waitForServer(url: string, timeoutMs = 90000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok || r.status < 500) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Next.js server at ${url} did not start within ${timeoutMs}ms`);
}

describe('Phase 5 Integration — Web /play, Legacy v4, Offline SW & Routes', () => {
  let serverProc: ChildProcess;
  let proxyServer: http.Server;
  let swCacheVersionOverride: string | null = null;
  let browser: Browser;
  let v321Path: string;
  let legacyPath: string;
  let tamperedPath: string;

  beforeAll(async () => {
    // 1. Build a real v3.2.1 `.r1pt` package (Arabic RTL + mixed + Morph + ECharts)
    const rtlDeck = JSON.parse(fs.readFileSync(path.join(GOLDEN_DIR, '01-arabic-rtl.json'), 'utf8'));
    const dataDeck = JSON.parse(fs.readFileSync(path.join(GOLDEN_DIR, '04-data-echarts.json'), 'utf8'));
    const combinedDeck = {
      ...rtlDeck,
      deckId: 'web-play-v321',
      title: 'Web Play Combined v3.2.1',
      slides: [...rtlDeck.slides, ...dataDeck.slides],
    };
    const v321 = await buildR1ptPackage({
      deck: combinedDeck,
      tokens: GOLDEN_TOKENS,
      createdAt: '2026-12-19T00:00:00.000Z',
      assets: [
        {
          assetId: 'hero_graphic',
          packagePath: 'assets/media/hero.svg',
          bytes: new Uint8Array(Buffer.from(HERO_SVG_CONTENT, 'utf8')),
          mimeType: 'image/svg+xml',
          source: 'procedural_svg',
        },
      ],
    });
    v321Path = path.join(tmpDir, 'engine-v321.r1pt');
    fs.writeFileSync(v321Path, v321.bytes);

    // 2. Build a tampered v3.2.1 archive
    const tamZip = await JSZip.loadAsync(v321.bytes);
    tamZip.file('deck.json', JSON.stringify({ ...combinedDeck, title: 'Tampered' }));
    tamperedPath = path.join(tmpDir, 'tampered.r1pt');
    fs.writeFileSync(tamperedPath, await tamZip.generateAsync({ type: 'uint8array' }));

    // 3. Build a REAL legacy Studio 4.0 v4 `.r1pt` using existing `exportPresentationToR1pt`
    const legacySchemaPath = '../../../src/lib/presentations/schema';
    const legacyExportPath = '../../../src/lib/presentations/v4/r1pt-export-pipeline';
    const { createPresentation } = (await import(/* @vite-ignore */ legacySchemaPath)) as {
      createPresentation: (title: string) => unknown;
    };
    const { exportPresentationToR1pt } = (await import(/* @vite-ignore */ legacyExportPath)) as {
      exportPresentationToR1pt: (input: { presentation: unknown }) => Promise<LegacyExportResult>;
    };
    const legacyDoc = createPresentation('Legacy Studio 4.0 Test Deck');
    const exported = await exportPresentationToR1pt({
      presentation: legacyDoc,
    });
    if (!exported.ok) {
      throw new Error(`Failed building legacy fixture: ${exported.error}`);
    }
    legacyPath = path.join(tmpDir, 'legacy-studio-v4.r1pt');
    fs.writeFileSync(legacyPath, exported.buffer);

    // 4. Start production Next.js server directly via Node (no npx wrapper overhead)
    const nextBin = path.join(REPO_ROOT, 'node_modules/next/dist/bin/next');
    serverProc = spawn(process.execPath, [nextBin, 'start', '-p', String(NEXT_PORT)], {
      cwd: REPO_ROOT,
      shell: false,
      stdio: 'ignore',
    });
    await waitForServer(`http://127.0.0.1:${NEXT_PORT}/play`);

    // 5. Start lightweight reverse proxy so SW version-bump tests can serve a real updated /r1-player-sw.js
    const baseSwScript = fs.readFileSync(path.join(REPO_ROOT, 'public/r1-player-sw.js'), 'utf8');
    proxyServer = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      if (swCacheVersionOverride && reqPath === '/r1-player-sw.js') {
        const bumped = baseSwScript.replace(
          '`${CACHE_PREFIX}v4`',
          `\`\${CACHE_PREFIX}${swCacheVersionOverride}\``,
        );
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(bumped);
        return;
      }

      const upstreamReq = http.request(
        {
          hostname: '127.0.0.1',
          port: NEXT_PORT,
          path: req.url,
          method: req.method,
          headers: req.headers,
        },
        (upstreamRes) => {
          res.writeHead(upstreamRes.statusCode || 502, upstreamRes.headers);
          upstreamRes.pipe(res);
        },
      );
      upstreamReq.on('error', (err) => {
        if (!res.headersSent) {
          res.writeHead(502);
        }
        res.end(err.message);
      });
      req.pipe(upstreamReq);
    });
    await new Promise<void>((resolve, reject) => {
      proxyServer.once('error', reject);
      proxyServer.listen(PROXY_PORT, '127.0.0.1', () => resolve());
    });
    await waitForServer(`${BASE_URL}/play`);

    browser = await chromium.launch({
      executablePath: CHROMIUM_EXECUTABLE,
      headless: true,
    });
  });

  afterAll(async () => {
    await browser?.close();
    if (proxyServer) {
      await new Promise<void>((resolve) => proxyServer.close(() => resolve()));
    }
    if (serverProc?.pid) {
      try {
        serverProc.kill();
      } catch {
        // ignore
      }
      try {
        spawn('taskkill', ['/pid', String(serverProc.pid), '/f', '/t']);
      } catch {
        // ignore
      }
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('routes v3.2.1 .r1pt to @r1/player (RTL + ECharts + 20 rapid hops) and legacy v4 .r1pt to Studio 4.0 player', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();

    const externalRequests: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (url.startsWith(BASE_URL) || url.startsWith('blob:') || url.startsWith('data:')) return;
      externalRequests.push(url);
    });

    await page.goto(`${BASE_URL}/play`, { waitUntil: 'networkidle' });

    // A) Load v3.2.1 deck via file input
    await page.setInputFiles('[data-testid="r1pt-file-input"]', v321Path);
    await page.waitForSelector('[data-testid="r1pt-engine-v321-player"]', { timeout: 15000 });
    await page.waitForSelector('[data-r1-player="3.2.1"]', { timeout: 10000 });

    const v321Check = await page.evaluate(() => {
      const root = document.querySelector('[data-r1-player="3.2.1"]') as HTMLElement;
      const badge = document.querySelector('[data-testid="r1pt-v321-trust-badge"]')?.textContent ?? '';
      const dir = getComputedStyle(root).direction;
      const nextBtn = document.querySelector('[data-r1-nav="next"]') as HTMLButtonElement;
      const prevBtn = document.querySelector('[data-r1-nav="prev"]') as HTMLButtonElement;
      // Navigate to ECharts slide (#3)
      nextBtn.click();
      nextBtn.click();
      const chartSvgs = document.querySelectorAll('.r1p-chart-canvas svg').length;
      // Stress 20 rapid hops
      for (let i = 0; i < 10; i++) {
        nextBtn.click();
        prevBtn.click();
      }
      return { badge, dir, chartSvgs };
    });

    expect(v321Check.dir).toBe('rtl');
    expect(v321Check.badge).toContain('Unsigned Local Package');
    expect(v321Check.chartSvgs).toBeGreaterThanOrEqual(1);

    // Close v3.2.1 deck cleanly
    await page.click('[data-testid="r1pt-v321-close"]');
    await page.waitForSelector('[data-testid="r1pt-empty-dropzone"]', { timeout: 10000 });

    // B) Load LEGACY Studio 4.0 v4 `.r1pt` -> routes to existing legacy player!
    await page.setInputFiles('[data-testid="r1pt-file-input"]', legacyPath);
    await page.waitForSelector('[data-testid="r1pt-trust-badge"]', { timeout: 15000 });
    const legacyMounted = await page.locator('[data-testid="r1pt-engine-v321-player"]').count();
    expect(legacyMounted).toBe(0);

    // C) Load TAMPERED v3.2.1 `.r1pt` -> safe rejection error banner!
    await page.setInputFiles('[data-testid="r1pt-file-input"]', tamperedPath);
    await page.waitForSelector('[data-testid="r1pt-error-banner"]', { timeout: 15000 });
    const errText = await page.locator('[data-testid="r1pt-error-banner"]').textContent();
    expect(errText).toMatch(/SHA-256|INTEGRITY_ERROR/i);

    expect(externalRequests).toEqual([]);
    await ctx.close();
  });

  it('manages r1-player-sw.js cache lifecycle safely (preserves unrelated caches, skips /api & /auth, survives offline & version update)', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();

    // Seed an old player cache (should be cleaned up) and an unrelated app cache (MUST survive)
    await page.goto(`${BASE_URL}/auth/login`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(async () => {
      const oldPlayer = await caches.open('r1-r1pt-player-shell-v2');
      await oldPlayer.put('/stale-player-entry', new Response('stale'));
      const unrelated = await caches.open('r1-unrelated-app-cache-v1');
      await unrelated.put('/app-setting', new Response('keep-me'));
    });

    await page.goto(`${BASE_URL}/play`, { waitUntil: 'networkidle' });

    // Wait for SW registration, activation, and cache population
    const cacheInfo = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) {
        return {
          supported: false,
          keys: [] as string[],
          entries: [] as string[],
          unrelatedValue: null as string | null,
        };
      }
      await navigator.serviceWorker.ready;
      await new Promise((r) => setTimeout(r, 1200));
      const keys = await caches.keys();
      const cache = keys.includes('r1-r1pt-player-shell-v4')
        ? await caches.open('r1-r1pt-player-shell-v4')
        : null;
      const reqs = cache ? await cache.keys() : [];
      const unrelated = keys.includes('r1-unrelated-app-cache-v1')
        ? await caches.open('r1-unrelated-app-cache-v1')
        : null;
      const unrelatedHit = unrelated ? await unrelated.match('/app-setting') : null;
      return {
        supported: true,
        keys,
        entries: reqs.map((r) => new URL(r.url).pathname),
        unrelatedValue: unrelatedHit ? await unrelatedHit.text() : null,
      };
    });

    expect(cacheInfo.supported).toBe(true);
    expect(cacheInfo.keys).toContain('r1-r1pt-player-shell-v4');
    expect(cacheInfo.keys).not.toContain('r1-r1pt-player-shell-v2');
    expect(cacheInfo.keys).toContain('r1-unrelated-app-cache-v1');
    expect(cacheInfo.unrelatedValue).toBe('keep-me');
    expect(cacheInfo.entries).toContain('/play');
    expect(cacheInfo.entries).toContain('/presentation/offline');
    expect(cacheInfo.entries).toContain('/manifest.webmanifest');
    expect(cacheInfo.entries.filter((p) => p.endsWith('.woff2')).length).toBeGreaterThanOrEqual(8);
    expect(cacheInfo.entries.some((p) => p.startsWith('/_next/static/'))).toBe(true);

    // Fetch sensitive routes while SW controls the page -> NEVER cached
    const sensitiveEntries = await page.evaluate(async () => {
      await fetch('/auth/login').catch(() => undefined);
      await fetch('/api/plans').catch(() => undefined);
      await fetch('/api/health').catch(() => undefined);
      const cache = await caches.open('r1-r1pt-player-shell-v4');
      const reqs = await cache.keys();
      return reqs
        .map((r) => new URL(r.url).pathname)
        .filter(
          (p) =>
            p.startsWith('/api/') ||
            p.startsWith('/auth/') ||
            p.startsWith('/presentation/share') ||
            p.startsWith('/s/'),
        );
    });
    expect(sensitiveEntries).toEqual([]);

    // Flip browser strictly OFFLINE and reload /play!
    await ctx.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="r1pt-file-input"]', { state: 'attached', timeout: 15000 });

    // Open and play v3.2.1 `.r1pt` 100% OFFLINE!
    await page.setInputFiles('[data-testid="r1pt-file-input"]', v321Path);
    await page.waitForSelector('[data-r1-player="3.2.1"]', { timeout: 15000 });
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-r1-player="3.2.1"]')!).direction)).toBe('rtl');

    // Simulate a production SW version bump (v4 -> v5) via the real HTTP proxy and verify cache invalidation + unrelated survival + offline replay
    await ctx.setOffline(false);
    swCacheVersionOverride = 'v5';
    try {
      await page.goto(`${BASE_URL}/play`, { waitUntil: 'networkidle' });
      const updateInfo = await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.ready;
        await reg.update();
        const deadline = Date.now() + 15000;
        let keys: string[] = [];
        while (Date.now() < deadline) {
          keys = await caches.keys();
          if (keys.includes('r1-r1pt-player-shell-v5') && !keys.includes('r1-r1pt-player-shell-v4')) {
            break;
          }
          await new Promise((r) => setTimeout(r, 250));
        }
        const v5 = keys.includes('r1-r1pt-player-shell-v5')
          ? await caches.open('r1-r1pt-player-shell-v5')
          : null;
        const v5Entries = v5 ? (await v5.keys()).map((r) => new URL(r.url).pathname) : [];
        const unrelated = keys.includes('r1-unrelated-app-cache-v1')
          ? await caches.open('r1-unrelated-app-cache-v1')
          : null;
        const unrelatedHit = unrelated ? await unrelated.match('/app-setting') : null;
        return {
          keys,
          v5Entries,
          unrelatedValue: unrelatedHit ? await unrelatedHit.text() : null,
        };
      });

      expect(updateInfo.keys).toContain('r1-r1pt-player-shell-v5');
      expect(updateInfo.keys).not.toContain('r1-r1pt-player-shell-v4');
      expect(updateInfo.keys).toContain('r1-unrelated-app-cache-v1');
      expect(updateInfo.unrelatedValue).toBe('keep-me');
      expect(updateInfo.v5Entries).toContain('/play');
      expect(updateInfo.v5Entries).toContain('/presentation/offline');
      expect(updateInfo.v5Entries.filter((p) => p.endsWith('.woff2')).length).toBeGreaterThanOrEqual(8);
      expect(updateInfo.v5Entries.some((p) => p.startsWith('/_next/static/'))).toBe(true);

      // Go offline again after the v5 update and verify /play + v3.2.1 playback still works!
      await ctx.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid="r1pt-file-input"]', { state: 'attached', timeout: 15000 });
      await page.setInputFiles('[data-testid="r1pt-file-input"]', v321Path);
      await page.waitForSelector('[data-r1-player="3.2.1"]', { timeout: 15000 });
      expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-r1-player="3.2.1"]')!).direction)).toBe('rtl');
    } finally {
      swCacheVersionOverride = null;
      await ctx.setOffline(false);
    }
    await ctx.close();
  });

  it('keeps existing routes /, /auth/login, and /presentation/offline healthy', async () => {
    for (const route of ['/', '/auth/login', '/presentation/offline']) {
      const res = await fetch(`${BASE_URL}${route}`);
      expect(res.status, `Route ${route}`).toBe(200);
    }
  });
});
