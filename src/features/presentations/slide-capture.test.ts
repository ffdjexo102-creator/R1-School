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
