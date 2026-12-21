import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { chromium, type Browser, type Page } from 'playwright';
import sharp from 'sharp';
import type { DeckDocument, DesignTokens } from '@r1/contracts';
import {
  MAX_FLAGGED_SLIDES,
  MAX_HEADLINE_LINES,
  MIN_BODY_FONT_PX,
  MIN_HEADLINE_FONT_PX,
  MIN_WHITESPACE_RATIO,
  SAFE_MARGIN_PX,
  type DeckValidationReport,
  type IUnifiedValidator,
  type SlideValidationReport,
  type ValidationIssue,
  type ValidatorAssetMap,
} from './types';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(THIS_DIR, '../../..');
const PLAYER_ENTRY = path.join(ENGINE_ROOT, 'packages/player/src/browser-entry.ts');
const FONTS_DIR = path.join(ENGINE_ROOT, 'packages/player/src/fonts');

const DEFAULT_CHROMIUM_EXECUTABLE =
  'C:\\Users\\ezeze\\AppData\\Local\\ms-playwright\\chromium-1254\\chrome-win64\\chrome.exe';

const OFFLINE_CSP =
  "default-src 'self'; script-src 'self'; object-src 'none'; connect-src 'none'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:";

export interface PlaywrightValidatorOptions {
  executablePath?: string;
  viewportWidth?: number;
  viewportHeight?: number;
}

function serializeAssets(assets?: ValidatorAssetMap): Record<string, { bytes: number[]; mimeType: string }> {
  const out: Record<string, { bytes: number[]; mimeType: string }> = {};
  if (!assets) return out;
  for (const [id, entry] of Object.entries(assets)) {
    out[id] = { bytes: Array.from(entry.bytes), mimeType: entry.mimeType };
  }
  return out;
}

/**
 * Unified Layout & Typography Validator (Spec §4.4).
 * Runs the EXACT `@r1/player` runtime inside Playwright Chromium for 1:1 parity
 * between validation geometry/typography and final playback.
 */
export class PlaywrightUnifiedValidator implements IUnifiedValidator {
  private readonly executablePath?: string;
  private readonly viewportWidth: number;
  private readonly viewportHeight: number;
  private server: http.Server | null = null;
  private baseUrl: string | null = null;
  private browser: Browser | null = null;

  constructor(options: PlaywrightValidatorOptions = {}) {
    this.executablePath =
      options.executablePath ??
      process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ??
      (fs.existsSync(DEFAULT_CHROMIUM_EXECUTABLE) ? DEFAULT_CHROMIUM_EXECUTABLE : undefined);
    this.viewportWidth = options.viewportWidth ?? 1280;
    this.viewportHeight = options.viewportHeight ?? 720;
  }

  private async ensureStarted(): Promise<{ browser: Browser; baseUrl: string }> {
    if (this.browser && this.baseUrl) {
      return { browser: this.browser, baseUrl: this.baseUrl };
    }

    const built = await esbuild.build({
      entryPoints: [PLAYER_ENTRY],
      bundle: true,
      format: 'iife',
      platform: 'browser',
      target: ['es2022'],
      write: false,
      logLevel: 'silent',
      alias: {
        '@r1/contracts': path.join(ENGINE_ROOT, 'packages/contracts/src/index.ts'),
        '@r1/security/svg-sanitizer': path.join(ENGINE_ROOT, 'packages/security/src/svg-sanitizer.ts'),
        '@r1/security/csp': path.join(ENGINE_ROOT, 'packages/security/src/csp.ts'),
        '@r1/security': path.join(ENGINE_ROOT, 'packages/security/src/index.ts'),
      },
    });
    const bundleJs = built.outputFiles[0]?.text ?? '';

    const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="${OFFLINE_CSP}" />
    <style>html,body,#app{margin:0;padding:0;width:1280px;height:720px;overflow:hidden;background:#FAF8F5;}</style>
  </head>
  <body>
    <div id="app"></div>
    <script src="/player.js"></script>
  </body>
</html>`;

    this.server = http.createServer((req, res) => {
      const reqUrl = (req.url ?? '/').split('?')[0] ?? '/';
      res.setHeader('Content-Security-Policy', OFFLINE_CSP);

      if (reqUrl === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }
      if (reqUrl === '/' || reqUrl === '/index.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }
      if (reqUrl === '/player.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        res.end(bundleJs);
        return;
      }
      if (reqUrl.startsWith('/fonts/')) {
        const rel = reqUrl.slice('/fonts/'.length);
        const safePath = path.normalize(path.join(FONTS_DIR, rel));
        if (!safePath.startsWith(FONTS_DIR) || !fs.existsSync(safePath)) {
          res.writeHead(404);
          res.end();
          return;
        }
        res.writeHead(200, {
          'Content-Type': safePath.endsWith('.woff2') ? 'font/woff2' : 'text/plain; charset=utf-8',
        });
        fs.createReadStream(safePath).pipe(res);
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => this.server!.listen(0, '127.0.0.1', resolve));
    const addr = this.server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    this.baseUrl = `http://127.0.0.1:${port}`;

    this.browser = await chromium.launch({
      ...(this.executablePath ? { executablePath: this.executablePath } : {}),
      headless: true,
    });

    return { browser: this.browser, baseUrl: this.baseUrl };
  }

  private async withPage<T>(fn: (page: Page) => Promise<T>): Promise<T> {
    const { browser, baseUrl } = await this.ensureStarted();
    const ctx = await browser.newContext({
      viewport: { width: this.viewportWidth, height: this.viewportHeight },
    });
    const page = await ctx.newPage();
    try {
      await page.goto(baseUrl, { waitUntil: 'networkidle' });
      return await fn(page);
    } finally {
      await ctx.close();
    }
  }

  async validateDeck(
    deck: DeckDocument,
    tokens: DesignTokens,
    assets?: ValidatorAssetMap,
  ): Promise<DeckValidationReport> {
    const thresholds = {
      minBodyFontPx: MIN_BODY_FONT_PX,
      minHeadlineFontPx: MIN_HEADLINE_FONT_PX,
      minWhitespaceRatio: MIN_WHITESPACE_RATIO,
      safeMarginPx: SAFE_MARGIN_PX,
      maxHeadlineLines: MAX_HEADLINE_LINES,
    };

    const slides = await this.withPage(async (page) => {
      return page.evaluate(
        async ({ deckData, tokenData, assetPayload, t }) => {
          const container = document.getElementById('app')!;
          const playerAssets: Record<string, { bytes: Uint8Array; mimeType: 'image/webp' | 'image/avif' | 'image/svg+xml' }> = {};
          for (const [id, entry] of Object.entries(assetPayload)) {
            playerAssets[id] = {
              bytes: new Uint8Array(entry.bytes),
              mimeType: entry.mimeType as 'image/webp' | 'image/avif' | 'image/svg+xml',
            };
          }

          const win = window as unknown as {
            R1Player: {
              createR1Player: (opts: Record<string, unknown>) => {
                jump: (idx: number) => boolean;
                destroy: () => void;
              };
            };
          };

          const player = win.R1Player.createR1Player({
            container,
            deck: deckData,
            tokens: tokenData,
            assets: playerAssets,
            fontsBaseUrl: '/fonts',
            showControls: false,
            reducedMotion: true,
          });

          await document.fonts.ready;

          const countLinesAndOrphan = (el: HTMLElement): { lines: number; hasOrphan: boolean } => {
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            const rects: DOMRect[] = [];
            let node: Node | null;
            while ((node = walker.nextNode())) {
              const txt = node.textContent ?? '';
              if (!txt.trim()) continue;
              const range = document.createRange();
              range.selectNodeContents(node);
              rects.push(...Array.from(range.getClientRects()).filter((r) => r.width > 1 && r.height > 1));
            }
            if (rects.length === 0) return { lines: 0, hasOrphan: false };

            const lineBuckets: Array<{ top: number; widths: number[] }> = [];
            for (const r of rects) {
              const existing = lineBuckets.find((b) => Math.abs(b.top - r.top) < Math.max(4, r.height * 0.4));
              if (existing) existing.widths.push(r.width);
              else lineBuckets.push({ top: r.top, widths: [r.width] });
            }
            lineBuckets.sort((a, b) => a.top - b.top);
            const lines = lineBuckets.length;
            let hasOrphan = false;
            if (lines >= 2) {
              const lastWidth = lineBuckets[lines - 1]!.widths.reduce((a, b) => a + b, 0);
              const prevWidth = lineBuckets[lines - 2]!.widths.reduce((a, b) => a + b, 0);
              const textWords = (el.textContent ?? '').trim().split(/\s+/).filter(Boolean);
              const lastWordLen = (textWords[textWords.length - 1] ?? '').length;
              if (prevWidth > 80 && lastWidth < prevWidth * 0.16 && lastWordLen <= 6) {
                hasOrphan = true;
              }
            }
            return { lines, hasOrphan };
          };

          const reports: SlideValidationReport[] = [];

          for (let sIdx = 0; sIdx < deckData.slides.length; sIdx++) {
            player.jump(sIdx);
            const slideDef = deckData.slides[sIdx]!;
            const root = container.querySelector('.r1p-root') as HTMLElement;
            const stage = container.querySelector('.r1p-stage') as HTMLElement;
            const stageRect = stage.getBoundingClientRect();
            const computedDir = (getComputedStyle(root).direction === 'rtl' ? 'rtl' : 'ltr') as 'ltr' | 'rtl';
            const issues: ValidationIssue[] = [];

            const slots = Array.from(stage.querySelectorAll<HTMLElement>('.r1p-slot'));
            const slotRects = slots.map((slot) => ({
              id: slot.getAttribute('data-element-id') ?? '',
              primitive: slot.getAttribute('data-primitive') ?? '',
              rect: slot.getBoundingClientRect(),
              el: slot,
            }));

            // 1. Safe Margins
            for (const s of slotRects) {
              const leftGap = s.rect.left - stageRect.left;
              const topGap = s.rect.top - stageRect.top;
              const rightGap = stageRect.right - s.rect.right;
              const bottomGap = stageRect.bottom - s.rect.bottom;
              const minGap = Math.min(leftGap, topGap, rightGap, bottomGap);
              if (minGap < t.safeMarginPx - 1) {
                issues.push({
                  code: 'SAFE_MARGIN_VIOLATION',
                  severity: 'error',
                  slideId: slideDef.id,
                  slideIndex: sIdx,
                  elementId: s.id,
                  message: `Element "${s.id}" violates ${t.safeMarginPx}px safe margin (min gap ${minGap.toFixed(1)}px)`,
                  metrics: { minGapPx: Number(minGap.toFixed(1)), requiredPx: t.safeMarginPx },
                });
              }
            }

            // 2. Pairwise DOMRect Overlap
            for (let i = 0; i < slotRects.length; i++) {
              for (let j = i + 1; j < slotRects.length; j++) {
                const a = slotRects[i]!;
                const b = slotRects[j]!;
                const ox = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
                const oy = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
                if (ox > 2 && oy > 2) {
                  issues.push({
                    code: 'ELEMENT_OVERLAP',
                    severity: 'error',
                    slideId: slideDef.id,
                    slideIndex: sIdx,
                    elementId: a.id,
                    relatedElementId: b.id,
                    message: `Elements "${a.id}" and "${b.id}" overlap by ${Math.round(ox)}×${Math.round(oy)}px`,
                    metrics: { overlapW: Math.round(ox), overlapH: Math.round(oy) },
                  });
                }
              }
            }

            // 3. Overflow check (slot + inner typography containers)
            for (const s of slotRects) {
              const checkTargets = [
                s.el,
                ...Array.from(s.el.querySelectorAll<HTMLElement>('.r1p-bento, .r1p-hero-title, .r1p-body')),
              ];
              for (const node of checkTargets) {
                const ovY = node.scrollHeight - node.clientHeight;
                const ovX = node.scrollWidth - node.clientWidth;
                if (ovY > 3 || ovX > 3) {
                  issues.push({
                    code: 'SLIDE_OVERFLOW',
                    severity: 'error',
                    slideId: slideDef.id,
                    slideIndex: sIdx,
                    elementId: s.id,
                    message: `Element "${s.id}" overflows container (dx=${Math.round(ovX)}px, dy=${Math.round(ovY)}px)`,
                    metrics: { overflowX: Math.round(ovX), overflowY: Math.round(ovY) },
                  });
                  break;
                }
              }
            }

            // 4. Minimum 30% whitespace budget via 48×27 grid sampling of union occupied area
            const cols = 48;
            const rows = 27;
            let occupied = 0;
            for (let gx = 0; gx < cols; gx++) {
              const px = stageRect.left + ((gx + 0.5) / cols) * stageRect.width;
              for (let gy = 0; gy < rows; gy++) {
                const py = stageRect.top + ((gy + 0.5) / rows) * stageRect.height;
                if (
                  slotRects.some(
                    (s) => px >= s.rect.left && px <= s.rect.right && py >= s.rect.top && py <= s.rect.bottom,
                  )
                ) {
                  occupied += 1;
                }
              }
            }
            const whitespaceRatio = Number((1 - occupied / (cols * rows)).toFixed(3));
            if (whitespaceRatio < t.minWhitespaceRatio) {
              issues.push({
                code: 'WHITESPACE_BELOW_MINIMUM',
                severity: 'error',
                slideId: slideDef.id,
                slideIndex: sIdx,
                message: `Whitespace ratio ${(whitespaceRatio * 100).toFixed(1)}% is below required 30%`,
                metrics: { whitespaceRatio, requiredRatio: t.minWhitespaceRatio },
              });
            }

            // 5. Typography: font floors, headline lines, orphan words
            for (const s of slotRects) {
              const headlines = Array.from(s.el.querySelectorAll<HTMLElement>('.r1p-hero-title'));
              for (const h of headlines) {
                const fsPx = parseFloat(getComputedStyle(h).fontSize);
                if (fsPx < t.minHeadlineFontPx - 0.5) {
                  issues.push({
                    code: 'MIN_FONT_FLOOR_VIOLATION',
                    severity: 'error',
                    slideId: slideDef.id,
                    slideIndex: sIdx,
                    elementId: s.id,
                    message: `Headline font size ${fsPx.toFixed(1)}px is below ${t.minHeadlineFontPx}px floor`,
                    metrics: { fontSizePx: fsPx, minPx: t.minHeadlineFontPx },
                  });
                }
                const lineInfo = countLinesAndOrphan(h);
                if (lineInfo.lines > t.maxHeadlineLines) {
                  issues.push({
                    code: 'HEADLINE_LINE_LIMIT',
                    severity: 'warning',
                    slideId: slideDef.id,
                    slideIndex: sIdx,
                    elementId: s.id,
                    message: `Headline wraps to ${lineInfo.lines} lines (max ${t.maxHeadlineLines})`,
                    metrics: { lines: lineInfo.lines, maxLines: t.maxHeadlineLines },
                  });
                }
              }

              const bodyNodes = Array.from(
                s.el.querySelectorAll<HTMLElement>('.r1p-body, .r1p-bullet-text, .r1p-quote-text, .r1p-callout-message, .r1p-table td'),
              );
              for (const b of bodyNodes) {
                const fsPx = parseFloat(getComputedStyle(b).fontSize);
                if (fsPx < t.minBodyFontPx - 0.5) {
                  issues.push({
                    code: 'MIN_FONT_FLOOR_VIOLATION',
                    severity: 'error',
                    slideId: slideDef.id,
                    slideIndex: sIdx,
                    elementId: s.id,
                    message: `Body text font size ${fsPx.toFixed(1)}px is below ${t.minBodyFontPx}px floor`,
                    metrics: { fontSizePx: fsPx, minPx: t.minBodyFontPx },
                  });
                }
                if (b.classList.contains('r1p-body')) {
                  const lineInfo = countLinesAndOrphan(b);
                  if (lineInfo.hasOrphan) {
                    issues.push({
                      code: 'ORPHAN_WORD',
                      severity: 'warning',
                      slideId: slideDef.id,
                      slideIndex: sIdx,
                      elementId: s.id,
                      message: `Detected potential orphan word on final line of "${s.id}"`,
                    });
                  }
                }
              }
            }

            // 6. Arabic shaping & bidi direction verification
            const slideText = stage.textContent ?? '';
            const hasArabic = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(slideText);
            const hasLatin = /[a-zA-Z]{2,}/.test(slideText);
            if (hasArabic && slideDef.dir === 'ltr') {
              issues.push({
                code: 'BIDI_DIRECTION_MISMATCH',
                severity: 'error',
                slideId: slideDef.id,
                slideIndex: sIdx,
                message: 'Slide contains Arabic text while explicitly locked to dir="ltr"',
              });
            }
            if (hasArabic && hasLatin) {
              const autoDirCount = stage.querySelectorAll('[dir="auto"]').length;
              if (autoDirCount === 0) {
                issues.push({
                  code: 'BIDI_DIRECTION_MISMATCH',
                  severity: 'warning',
                  slideId: slideDef.id,
                  slideIndex: sIdx,
                  message: 'Mixed Arabic/Latin slide lacks dir="auto" text isolation',
                });
              }
            }

            const hasErrors = issues.some((i) => i.severity === 'error');
            reports.push({
              slideId: slideDef.id,
              slideIndex: sIdx,
              passed: !hasErrors,
              dir: computedDir,
              whitespaceRatio,
              issues,
            });
          }

          player.destroy();
          return reports;
        },
        { deckData: deck, tokenData: tokens, assetPayload: serializeAssets(assets), t: thresholds },
      );
    });

    const errorCount = slides.reduce(
      (sum, s) => sum + s.issues.filter((i) => i.severity === 'error').length,
      0,
    );
    const warningCount = slides.reduce(
      (sum, s) => sum + s.issues.filter((i) => i.severity === 'warning').length,
      0,
    );

    return {
      passed: errorCount === 0,
      errorCount,
      warningCount,
      slides,
    };
  }

  async renderContactSheet(
    deck: DeckDocument,
    tokens: DesignTokens,
    assets?: ValidatorAssetMap,
  ): Promise<Uint8Array> {
    const thumbW = 480;
    const thumbH = 270;
    const gap = 16;
    const cols = Math.min(3, Math.max(1, deck.slides.length));
    const rows = Math.ceil(deck.slides.length / cols);

    const thumbs = await this.withPage(async (page) => {
      await page.evaluate(
        async ({ deckData, tokenData, assetPayload }) => {
          const container = document.getElementById('app')!;
          const playerAssets: Record<string, { bytes: Uint8Array; mimeType: 'image/webp' | 'image/avif' | 'image/svg+xml' }> = {};
          for (const [id, entry] of Object.entries(assetPayload)) {
            playerAssets[id] = {
              bytes: new Uint8Array(entry.bytes),
              mimeType: entry.mimeType as 'image/webp' | 'image/avif' | 'image/svg+xml',
            };
          }
          const win = window as unknown as {
            __r1p?: { jump: (i: number) => boolean; destroy: () => void };
            R1Player: { createR1Player: (opts: Record<string, unknown>) => { jump: (i: number) => boolean; destroy: () => void } };
          };
          win.__r1p = win.R1Player.createR1Player({
            container,
            deck: deckData,
            tokens: tokenData,
            assets: playerAssets,
            fontsBaseUrl: '/fonts',
            showControls: false,
            reducedMotion: true,
          });
          await document.fonts.ready;
        },
        { deckData: deck, tokenData: tokens, assetPayload: serializeAssets(assets) },
      );

      const out: Buffer[] = [];
      for (let i = 0; i < deck.slides.length; i++) {
        await page.evaluate((idx) => {
          (window as unknown as { __r1p?: { jump: (n: number) => void } }).__r1p?.jump(idx);
        }, i);
        const fullPng = await page.screenshot({ type: 'png' });
        const resized = await sharp(fullPng).resize(thumbW, thumbH).png().toBuffer();
        out.push(resized);
      }
      await page.evaluate(() => {
        (window as unknown as { __r1p?: { destroy: () => void } }).__r1p?.destroy();
      });
      return out;
    });

    const width = cols * thumbW + (cols + 1) * gap;
    const height = rows * thumbH + (rows + 1) * gap;

    const composites = thumbs.map((buf, idx) => ({
      input: buf,
      left: gap + (idx % cols) * (thumbW + gap),
      top: gap + Math.floor(idx / cols) * (thumbH + gap),
    }));

    const sheet = await sharp({
      create: {
        width,
        height,
        channels: 4,
        background: { r: 235, g: 233, b: 228, alpha: 1 },
      },
    })
      .composite(composites)
      .png()
      .toBuffer();

    return new Uint8Array(sheet);
  }

  async renderSlideScreenshots(
    deck: DeckDocument,
    tokens: DesignTokens,
    slideIds: string[],
    assets?: ValidatorAssetMap,
  ): Promise<Array<{ slideId: string; png: Uint8Array }>> {
    // Hard Cap: strictly max 2 flagged slides per deck (Spec §4.1 Call 3)
    const cappedIds = slideIds.slice(0, MAX_FLAGGED_SLIDES);
    if (cappedIds.length === 0) return [];

    return this.withPage(async (page) => {
      await page.evaluate(
        async ({ deckData, tokenData, assetPayload }) => {
          const container = document.getElementById('app')!;
          const playerAssets: Record<string, { bytes: Uint8Array; mimeType: 'image/webp' | 'image/avif' | 'image/svg+xml' }> = {};
          for (const [id, entry] of Object.entries(assetPayload)) {
            playerAssets[id] = {
              bytes: new Uint8Array(entry.bytes),
              mimeType: entry.mimeType as 'image/webp' | 'image/avif' | 'image/svg+xml',
            };
          }
          const win = window as unknown as {
            __r1p?: { jump: (i: number) => boolean; destroy: () => void };
            R1Player: { createR1Player: (opts: Record<string, unknown>) => { jump: (i: number) => boolean; destroy: () => void } };
          };
          win.__r1p = win.R1Player.createR1Player({
            container,
            deck: deckData,
            tokens: tokenData,
            assets: playerAssets,
            fontsBaseUrl: '/fonts',
            showControls: false,
            reducedMotion: true,
          });
          await document.fonts.ready;
        },
        { deckData: deck, tokenData: tokens, assetPayload: serializeAssets(assets) },
      );

      const results: Array<{ slideId: string; png: Uint8Array }> = [];
      for (const id of cappedIds) {
        const idx = deck.slides.findIndex((s) => s.id === id);
        if (idx === -1) continue;
        await page.evaluate((n) => {
          (window as unknown as { __r1p?: { jump: (i: number) => void } }).__r1p?.jump(n);
        }, idx);
        const png = await page.screenshot({ type: 'png' });
        results.push({ slideId: id, png: new Uint8Array(png) });
      }
      await page.evaluate(() => {
        (window as unknown as { __r1p?: { destroy: () => void } }).__r1p?.destroy();
      });
      return results;
    });
  }

  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
    if (this.server) {
      await new Promise<void>((resolve) => this.server!.close(() => resolve()));
      this.server = null;
      this.baseUrl = null;
    }
  }
}
