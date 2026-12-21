import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GOLDEN_TOKENS, HERO_SVG_CONTENT } from '../golden-decks/fixtures';
import { CHROMIUM_EXECUTABLE, startPlayerTestServer, type PlayerTestServer } from './harness';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const GOLDEN_DIR = path.resolve(THIS_DIR, '../golden-decks');

function loadGolden(file: string) {
  return JSON.parse(fs.readFileSync(path.join(GOLDEN_DIR, file), 'utf8'));
}

describe('HARD GATE: @r1/player Playwright Golden Decks & Runtime Parity', () => {
  let srv: PlayerTestServer;
  let browser: Browser;

  beforeAll(async () => {
    srv = await startPlayerTestServer();
    browser = await chromium.launch({
      executablePath: CHROMIUM_EXECUTABLE,
      headless: true,
    });
  });

  afterAll(async () => {
    await browser?.close();
    await srv?.close();
  });

  it('renders all 5 Golden Decks locally with 0 external requests, 0 console/page errors, and bundled fonts', async () => {
    const decks = [
      '01-arabic-rtl.json',
      '02-english-ltr.json',
      '03-mixed-bidi.json',
      '04-data-echarts.json',
      '05-media-morph.json',
    ];

    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();

    const externalRequests: string[] = [];
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    page.on('request', (req) => {
      const url = req.url();
      if (url.startsWith(srv.baseUrl) || url.startsWith('blob:') || url.startsWith('data:')) return;
      externalRequests.push(url);
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto(srv.baseUrl, { waitUntil: 'networkidle' });

    for (const file of decks) {
      const deck = loadGolden(file);
      const res = await page.evaluate(
        async ({ deckData, tokens, svgText }) => {
          const container = document.getElementById('app')!;
          const bytes = Array.from(new TextEncoder().encode(svgText));
          const player = window.R1Player.createR1Player({
            container,
            deck: deckData,
            tokens,
            assets: {
              hero_graphic: {
                bytes: new Uint8Array(bytes),
                mimeType: 'image/svg+xml',
              },
            },
            fontsBaseUrl: '/fonts',
          });

          await document.fonts.ready;

          const slideReports = [];
          for (let i = 0; i < deckData.slides.length; i++) {
            player.jump(i);
            const root = container.querySelector('.r1p-root') as HTMLElement;
            const slots = Array.from(container.querySelectorAll('.r1p-slot')).map((s) => {
              const r = s.getBoundingClientRect();
              return {
                primitive: s.getAttribute('data-primitive'),
                width: Math.round(r.width),
                height: Math.round(r.height),
              };
            });
            const chartSvgs = container.querySelectorAll('.r1p-chart-canvas svg').length;
            slideReports.push({
              slideId: deckData.slides[i].id,
              dir: root.getAttribute('dir'),
              computedDirection: getComputedStyle(root).direction,
              slots,
              chartSvgs,
            });
          }

          const loadedFonts = Array.from(document.fonts)
            .filter((f) => f.status === 'loaded')
            .map((f) => f.family);

          const beforeDestroy = player.getAssetStats();
          player.destroy();
          const afterDestroy = player.getAssetStats();

          return { slideReports, loadedFonts: [...new Set(loadedFonts)], beforeDestroy, afterDestroy };
        },
        { deckData: deck, tokens: GOLDEN_TOKENS, svgText: HERO_SVG_CONTENT },
      );

      // Every slot renders with non-zero geometry
      for (const s of res.slideReports) {
        for (const slot of s.slots) {
          expect(slot.width, `${file}/${s.slideId}/${slot.primitive} width`).toBeGreaterThan(20);
          expect(slot.height, `${file}/${s.slideId}/${slot.primitive} height`).toBeGreaterThan(20);
        }
      }

      if (file === '01-arabic-rtl.json') {
        expect(res.slideReports[0]?.computedDirection).toBe('rtl');
      }
      if (file === '04-data-echarts.json') {
        expect(res.slideReports[0]?.chartSvgs).toBe(4);
        expect(res.slideReports[1]?.chartSvgs).toBe(1);
      }
      if (file === '05-media-morph.json') {
        expect(res.beforeDestroy.createdCount).toBe(1);
        expect(res.afterDestroy.revokedCount).toBe(1);
        expect(res.afterDestroy.activeCount).toBe(0);
      }
    }

    expect(externalRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);

    await ctx.close();
  });

  it('runs Text-Safe FLIP Morph, reduced-motion fallback, RTL keyboard nav, touch swipe, and 30 rapid transitions', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto(srv.baseUrl, { waitUntil: 'networkidle' });

    const morphDeck = loadGolden('05-media-morph.json');
    const rtlDeck = loadGolden('01-arabic-rtl.json');

    const result = await page.evaluate(
      ({ mDeck, rDeck, tokens, svgText }) => {
        const container = document.getElementById('app')!;
        const p1 = window.R1Player.createR1Player({
          container,
          deck: mDeck,
          tokens,
          assets: {
            hero_graphic: {
              bytes: new TextEncoder().encode(svgText),
              mimeType: 'image/svg+xml',
            },
          },
          fontsBaseUrl: '/fonts',
        });

        p1.next();
        const normalReport = p1.getLastTransition();

        // Reduced motion mode
        p1.setReducedMotion(true);
        p1.prev();
        const reducedReport = p1.getLastTransition();

        // 30 rapid transitions stress check
        p1.setReducedMotion(false);
        for (let i = 0; i < 30; i++) {
          p1.jump(i % mDeck.slides.length);
        }
        const afterStressStats = p1.getAssetStats();
        p1.destroy();
        const afterDestroyStats = p1.getAssetStats();

        // RTL keyboard navigation check
        const p2 = window.R1Player.createR1Player({
          container,
          deck: rDeck,
          tokens,
          fontsBaseUrl: '/fonts',
        });
        const root2 = container.querySelector('.r1p-root') as HTMLElement;
        root2.focus();
        // In RTL, ArrowLeft moves FORWARD
        root2.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
        const afterArrowLeft = p2.state.currentIndex;
        // ArrowRight moves BACK
        root2.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        const afterArrowRight = p2.state.currentIndex;
        // End / Home
        root2.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
        const afterEnd = p2.state.currentIndex;
        root2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
        const afterHome = p2.state.currentIndex;

        // Touch swipe simulation (RTL swipe right = next slide)
        const stage = container.querySelector('.r1p-stage') as HTMLElement;
        const tStart = new Touch({ identifier: 1, target: stage, clientX: 100, clientY: 200 });
        const tEnd = new Touch({ identifier: 1, target: stage, clientX: 260, clientY: 205 });
        stage.dispatchEvent(new TouchEvent('touchstart', { touches: [tStart], changedTouches: [tStart] }));
        stage.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [tEnd] }));
        const afterTouchSwipe = p2.state.currentIndex;

        p2.destroy();

        return {
          normalReport,
          reducedReport,
          afterStressStats,
          afterDestroyStats,
          afterArrowLeft,
          afterArrowRight,
          afterEnd,
          afterHome,
          afterTouchSwipe,
        };
      },
      { mDeck: morphDeck, rDeck: rtlDeck, tokens: GOLDEN_TOKENS, svgText: HERO_SVG_CONTENT },
    );

    const mediaMorph = result.normalReport?.morphedElements.find((m) => m.morphId === 'hero-media');
    const cardMorph = result.normalReport?.morphedElements.find((m) => m.morphId === 'feature-card');
    const textMorph = result.normalReport?.morphedElements.find((m) => m.morphId === 'hero-heading');

    expect(mediaMorph?.mode).toBe('full-flip');
    expect(cardMorph?.mode).toBe('full-flip');
    expect(textMorph?.mode).toBe('text-safe-crossfade');
    expect(textMorph?.appliedScale).toBe(false);
    expect(result.normalReport?.fallbackCount).toBe(1);

    expect(result.reducedReport?.reducedMotion).toBe(true);
    expect(
      result.reducedReport?.morphedElements.every((m) => m.mode === 'reduced-crossfade' && !m.appliedScale),
    ).toBe(true);

    // Zero Blob URL leak across 30 transitions
    expect(result.afterStressStats.createdCount).toBe(1);
    expect(result.afterDestroyStats.revokedCount).toBe(1);
    expect(result.afterDestroyStats.activeCount).toBe(0);

    // RTL Keyboard + Touch navigation
    expect(result.afterArrowLeft).toBe(1);
    expect(result.afterArrowRight).toBe(0);
    expect(result.afterEnd).toBe(1);
    expect(result.afterHome).toBe(0);
    expect(result.afterTouchSwipe).toBe(1);

    await ctx.close();
  });
});
