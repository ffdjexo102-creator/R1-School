// @vitest-environment jsdom
// ─── In-app slide capture: explicit outcomes, never a guessed success ────────
// jsdom has no layout engine and no rasteriser. These tests supply a box and a
// canvas/Image double so the true success path is exercised, and assert that
// every unavailable path names its reason instead of returning a blank image.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureSlideStage, captureSummary, findSlideStage } from './slide-capture';

function makeStage(): HTMLElement {
  const el = document.createElement('div');
  el.setAttribute('data-slide-stage', '');
  el.textContent = 'Quarterly results';
  document.body.appendChild(el);
  el.getBoundingClientRect = () => ({
    x: 0, y: 0, top: 0, left: 0, right: 1280, bottom: 720,
    width: 1280, height: 720, toJSON: () => ({}),
  }) as DOMRect;
  (el as unknown as { getAnimations: () => unknown[] }).getAnimations = () => [];
  return el;
}

function stubRasteriser(): void {
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: () => ({ drawImage: () => undefined }),
  });
  Object.defineProperty(HTMLCanvasElement.prototype, 'toDataURL', {
    configurable: true,
    value: () => 'data:image/png;base64,AAAA',
  });
  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    decoding = '';
    set src(_value: string) {
      queueMicrotask(() => this.onload?.());
    }
  }
  vi.stubGlobal('Image', FakeImage);
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  // The module caches failed asset fetches; a fresh URL per test keeps them apart.
});

describe('finding the canonical stage', () => {
  it('accepts the stage element itself (the canvas hands it over directly)', () => {
    const stage = makeStage();
    expect(findSlideStage(stage)).toBe(stage);
  });

  it('finds a marked stage inside a wrapper', () => {
    const wrapper = document.createElement('div');
    const stage = document.createElement('div');
    stage.setAttribute('data-slide-stage', '');
    wrapper.appendChild(stage);
    expect(findSlideStage(wrapper)).toBe(stage);
  });

  it('refuses to guess when no stage is marked', () => {
    const wrapper = document.createElement('div');
    expect(findSlideStage(wrapper)).toBeNull();
  });
});

describe('unavailable capture is always explicit', () => {
  it('reports no-stage when nothing is mounted', async () => {
    const result = await captureSlideStage(null);
    expect(result.available).toBe(false);
    expect(result.reason).toBe('no-stage');
    expect(result.width).toBe(1280);
    expect(result.height).toBe(720);
  });

  it('reports not-laid-out when the stage has no box (hidden panel / jsdom)', async () => {
    const stage = document.createElement('div');
    stage.setAttribute('data-slide-stage', '');
    document.body.appendChild(stage);
    const result = await captureSlideStage(stage);
    expect(result.available).toBe(false);
    expect(result.reason).toBe('not-laid-out');
    expect(result.dataUrl).toBeUndefined();
  });

  it('reports unsupported when the browser has no 2D canvas', async () => {
    const stage = makeStage();
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true,
      value: () => null,
    });
    const result = await captureSlideStage(stage);
    expect(result.available).toBe(false);
    expect(result.reason).toBe('unsupported');
  });

  it('reports asset-unavailable when a same-origin image cannot be inlined', async () => {
    stubRasteriser();
    const stage = makeStage();
    const img = document.createElement('img');
    img.src = '/media/unique-missing-asset.png';
    Object.defineProperty(img, 'complete', { configurable: true, value: true });
    stage.appendChild(img);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));

    const result = await captureSlideStage(stage);
    expect(result.available).toBe(false);
    expect(result.reason).toBe('asset-unavailable');
    expect(result.detail).toContain('unique-missing-asset.png');
  });

  it('reports cross-origin when an asset cannot be embedded safely', async () => {
    stubRasteriser();
    const stage = makeStage();
    const img = document.createElement('img');
    img.src = 'https://cdn.example.test/unique-cross-origin.png';
    Object.defineProperty(img, 'complete', { configurable: true, value: true });
    stage.appendChild(img);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 403 })));

    const result = await captureSlideStage(stage);
    expect(result.available).toBe(false);
    expect(result.reason).toBe('cross-origin');
  });
});

describe('the success path produces a real 1280×720 PNG', () => {
  it('returns an image, a byte count and an explicit fidelity', async () => {
    stubRasteriser();
    const stage = makeStage();
    const result = await captureSlideStage(stage, { timeoutMs: 3000 });

    expect(result.available).toBe(true);
    expect(result.reason).toBeUndefined();
    expect(result.dataUrl).toMatch(/^data:image\/png;base64,/);
    expect(result.width).toBe(1280);
    expect(result.height).toBe(720);
    // base64 "AAAA" is 3 bytes.
    expect(result.bytes).toBe(3);
    expect(result.fidelity).toBe('exact');
    expect(result.capturedAt).toBeTruthy();
    expect(result.settle.settled).toBe(true);
  });

  it('keeps the image out of the persistable summary', async () => {
    stubRasteriser();
    const result = await captureSlideStage(makeStage());
    const summary = captureSummary(result);
    expect(summary.available).toBe(true);
    expect('dataUrl' in summary).toBe(false);
    expect('settle' in summary).toBe(false);
  });
});

describe('KaTeX font-face resolution against stylesheet URLs', () => {
  it('resolves ../media/KaTeX_* against sheet.href instead of doc.baseURI and prefers woff2', async () => {
    stubRasteriser();
    window.history.replaceState({}, '', '/presentations/deck-42');
    const stage = makeStage();
    stage.style.fontFamily = 'KaTeX_Main, serif';
    Object.defineProperty(window, 'getComputedStyle', {
      configurable: true,
      value: () =>
        ({
          getPropertyValue: (prop: string) =>
            prop === 'fontFamily' || prop === 'font-family' ? 'KaTeX_Main, serif' : '',
          fontFamily: 'KaTeX_Main, serif',
          overflowX: 'visible',
          overflowY: 'visible',
          backgroundImage: 'none',
        }) as unknown as CSSStyleDeclaration,
    });

    const fetchedUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        fetchedUrls.push(url);
        return {
          ok: true,
          status: 200,
          blob: async () => new Blob(['fontdata'], { type: 'font/woff2' }),
        };
      }),
    );

    const katexRule = {
      cssText:
        '@font-face { font-family: "KaTeX_Main"; src: url("../media/KaTeX_Main-Regular.abc123.woff2") format("woff2"), url("../media/KaTeX_Main-Regular.abc123.woff") format("woff"), url("../media/KaTeX_Main-Regular.abc123.ttf") format("truetype"); }',
      style: {
        getPropertyValue: (prop: string) => {
          if (prop === 'font-family') return '"KaTeX_Main"';
          if (prop === 'src') {
            return 'url("../media/KaTeX_Main-Regular.abc123.woff2") format("woff2"), url("../media/KaTeX_Main-Regular.abc123.woff") format("woff"), url("../media/KaTeX_Main-Regular.abc123.ttf") format("truetype")';
          }
          return '';
        },
      },
    };
    const amsRule = {
      cssText:
        '@font-face { font-family: "KaTeX_AMS"; src: url("../media/KaTeX_AMS-Regular.def456.woff2") format("woff2"); }',
      style: {
        getPropertyValue: (prop: string) => {
          if (prop === 'font-family') return '"KaTeX_AMS"';
          if (prop === 'src') return 'url("../media/KaTeX_AMS-Regular.def456.woff2") format("woff2")';
          return '';
        },
      },
    };

    Object.defineProperty(document, 'styleSheets', {
      configurable: true,
      value: [
        {
          href: `${window.location.origin}/_next/static/immutable/chunks/styles-hash.css`,
          cssRules: [katexRule, amsRule],
        },
      ],
    });

    const result = await captureSlideStage(stage);
    expect(result.available).toBe(true);
    expect(fetchedUrls.some((u) => u.includes('/_next/static/immutable/media/KaTeX_Main-Regular.abc123.woff2'))).toBe(true);
    expect(fetchedUrls.some((u) => u.includes('/_next/static/immutable/media/KaTeX_AMS-Regular.def456.woff2'))).toBe(true);
    // Must NEVER resolve ../media/... against /presentations/deck-42 -> /media/KaTeX_...
    expect(fetchedUrls.some((u) => /https?:\/\/[^/]+\/media\/KaTeX_/.test(u))).toBe(false);
    // Legacy .woff/.ttf fallbacks are not fetched when woff2 succeeded
    expect(fetchedUrls.some((u) => u.endsWith('.woff') || u.endsWith('.ttf'))).toBe(false);
  });

  it('does not fetch unused KaTeX font faces on plain non-math slides', async () => {
    stubRasteriser();
    const stage = makeStage();
    Object.defineProperty(window, 'getComputedStyle', {
      configurable: true,
      value: () =>
        ({
          getPropertyValue: (prop: string) =>
            prop === 'fontFamily' || prop === 'font-family' ? 'Inter, sans-serif' : '',
          fontFamily: 'Inter, sans-serif',
          overflowX: 'visible',
          overflowY: 'visible',
          backgroundImage: 'none',
        }) as unknown as CSSStyleDeclaration,
    });
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, blob: async () => new Blob([]) }));
    vi.stubGlobal('fetch', fetchMock);
    Object.defineProperty(document, 'styleSheets', {
      configurable: true,
      value: [
        {
          href: `${window.location.origin}/_next/static/immutable/chunks/styles-hash.css`,
          cssRules: [
            {
              cssText: '@font-face { font-family: "KaTeX_Size1"; src: url("../media/KaTeX_Size1-Regular.111.woff2") format("woff2"); }',
              style: {
                getPropertyValue: (prop: string) =>
                  prop === 'font-family' ? '"KaTeX_Size1"' : prop === 'src' ? 'url("../media/KaTeX_Size1-Regular.111.woff2")' : '',
              },
            },
          ],
        },
      ],
    });

    await captureSlideStage(stage);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
