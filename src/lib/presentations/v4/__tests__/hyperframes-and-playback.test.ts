// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
import { makeValidWoff2Bytes } from '../__fixtures__/binary-assets';
import { createGoldenV4HdBundle } from '../__fixtures__/golden-v4';
import {
  AssetRegistry,
  compilePresentationTimeline,
  compileThemeV4,
  FakePlaybackClock,
  HYPERFRAMES_ENVIRONMENT_STATUS,
  HyperFramesSceneAdapter,
  isSafeHyperFramesSceneSource,
  MotionRuntime,
  OFFLINE_FONT_INVENTORY,
  PackageAssetLoader,
  PresentationPlaybackController,
  themeV3ToSpecV4,
} from '../index';

describe('HyperFrames Scene Adapter, Playback Controller & Offline Assets', () => {
  it('documents actual HyperFrames & font environment status without inventing capabilities', () => {
    expect(HYPERFRAMES_ENVIRONMENT_STATUS.packageInstalled).toBe(false);
    expect(HYPERFRAMES_ENVIRONMENT_STATUS.mode).toBe('native-adapter-contract');
    expect(OFFLINE_FONT_INVENTORY.repoPublicFontFilesCount).toBe(8);
  });

  it('registers, mounts, scales (1920x1080 -> 1280x720), seeks, syncs clips/timelines, and disposes HyperFrames scenes', () => {
    const { presentation } = createGoldenV4HdBundle();
    const scene = presentation.slides[1].scene!;
    const adapter = new HyperFramesSceneAdapter();

    const rec = adapter.registerScene(scene, presentation.stage, { startMs: 0, endMs: 4000 });
    expect(rec.compositionId).toBe('comp-main-2');
    expect(rec.subScale.uniformScale).toBeCloseTo(1280 / 1920, 4);
    expect(rec.lifecycle).toBe('registered');

    const host = document.createElement('div');
    host.innerHTML =
      '<div class="clip" id="c1" data-start="0" data-duration="2">One</div>' +
      '<div class="clip" id="c2" data-start="2" data-duration="2">Two</div>';

    const seekTimelineSpy = vi.fn();
    (window as unknown as { __timelines?: Record<string, { seek: (s: number) => void }> }).__timelines = {
      'comp-main-2': { seek: seekTimelineSpy },
    };

    const events: Array<{ timeSec: number; frame: number; active: boolean }> = [];
    host.addEventListener('hf-seek', (ev) => {
      events.push((ev as CustomEvent).detail);
    });

    adapter.mountScene(scene.sceneId, { kind: 'dom', container: host, targetWindow: window });
    expect(host.getAttribute('data-composition-id')).toBe('comp-main-2');
    expect(host.style.getPropertyValue('--hf-var-accentHex')).toBe('#38BDF8');

    const d1 = adapter.seekScene(scene.sceneId, 1000);
    expect(d1?.timeSec).toBe(1);
    expect(d1?.frame).toBe(30);
    expect(d1?.active).toBe(true);
    expect(seekTimelineSpy).toHaveBeenCalledWith(1);
    expect(host.querySelector('#c1')?.getAttribute('data-hf-active')).toBe('true');
    expect(host.querySelector('#c2')?.getAttribute('data-hf-active')).toBe('false');
    expect((host.querySelector('#c2') as HTMLElement).style.visibility).toBe('hidden');

    const d2 = adapter.seekScene(scene.sceneId, 2500);
    expect(d2?.timeSec).toBe(2.5);
    expect(host.querySelector('#c1')?.getAttribute('data-hf-active')).toBe('false');
    expect(host.querySelector('#c2')?.getAttribute('data-hf-active')).toBe('true');
    expect((host.querySelector('#c2') as HTMLElement).style.visibility).toBe('visible');
    expect(events).toHaveLength(2);

    adapter.disposeAll();
    expect(adapter.listScenes()).toHaveLength(0);
    expect(adapter.seekScene(scene.sceneId, 500)).toBeNull();
    delete (window as unknown as { __timelines?: unknown }).__timelines;
  });

  it('enforces iframe sandbox flags, nonce bridge validation, and unsafe scene source rejection', () => {
    const { presentation } = createGoldenV4HdBundle();
    const scene = presentation.slides[1].scene!;
    const adapter = new HyperFramesSceneAdapter();
    adapter.registerScene(scene, presentation.stage);

    const badIframe = document.createElement('iframe');
    badIframe.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    expect(() =>
      adapter.mountScene(scene.sceneId, {
        kind: 'iframe',
        iframe: badIframe,
        sessionNonce: 'valid-nonce-1234567890',
      }),
    ).toThrow(/allow-same-origin/);

    const safeIframe = document.createElement('iframe');
    safeIframe.setAttribute('sandbox', 'allow-scripts');
    const onReady = vi.fn();
    const onRejected = vi.fn();
    adapter.mountScene(scene.sceneId, {
      kind: 'iframe',
      iframe: safeIframe,
      sessionNonce: 'valid-nonce-1234567890',
      eventWindow: window,
      callbacks: { onReady, onRejectedMessage: onRejected },
    });

    // Reject forged nonce
    window.dispatchEvent(
      new MessageEvent('message', {
        data: {
          protocol: '1.0.0',
          nonce: 'wrong-nonce-000000000',
          source: 'r1-scene',
          type: 'scene:ready',
          compositionId: 'comp-main-2',
          durationMs: 4000,
        },
      }),
    );
    expect(onReady).not.toHaveBeenCalled();
    expect(onRejected).toHaveBeenCalledTimes(1);

    // Accept matching nonce
    window.dispatchEvent(
      new MessageEvent('message', {
        data: {
          protocol: '1.0.0',
          nonce: 'valid-nonce-1234567890',
          source: 'r1-scene',
          type: 'scene:ready',
          compositionId: 'comp-main-2',
          durationMs: 4000,
        },
      }),
    );
    expect(onReady).toHaveBeenCalledTimes(1);

    expect(
      isSafeHyperFramesSceneSource({
        html: '<div onclick="alert(1)"></div>',
        css: '',
        js: '',
      }).ok,
    ).toBe(false);

    adapter.disposeAll();
  });

  it('drives PresentationPlaybackController with FakePlaybackClock, fragments, visibility auto-pause, and minimal React notifications', () => {
    const { presentation } = createGoldenV4HdBundle();
    const compiledTheme = compileThemeV4(presentation.theme.inlineSpec!);
    const timeline = compilePresentationTimeline(presentation, compiledTheme);
    const clock = new FakePlaybackClock(0);
    const runtime = new MotionRuntime();
    const sceneAdapter = new HyperFramesSceneAdapter();

    const hostNode = document.createElement('div');
    sceneAdapter.registerScene(presentation.slides[1].scene!, presentation.stage, {
      startMs: 0,
      endMs: 4000,
    });
    sceneAdapter.mountScene(presentation.slides[1].scene!.sceneId, {
      kind: 'dom',
      container: hostNode,
    });

    const controller = new PresentationPlaybackController({
      timeline,
      motionRuntime: runtime,
      sceneAdapter,
      clock,
      autoAdvanceSlides: true,
    });

    const discreteEvents: Array<{ status: string; slideIndex: number; fragmentStep: number }> = [];
    controller.subscribe(
      (snap) => {
        discreteEvents.push({
          status: snap.status,
          slideIndex: snap.slideIndex,
          fragmentStep: snap.fragmentStep,
        });
      },
      { emitOnTick: false },
    );

    const detachVis = controller.attachVisibilityHandler(document);

    // Play slide 0 (1200ms): first frame at 16ms enters t=0 fragment step (1), then 20 ticks inside step must NOT emit extra discrete notifications
    controller.play();
    expect(clock.pendingFrameCount).toBe(1);
    clock.advanceBy(16, 16);
    const countAfterFirstFrame = discreteEvents.length;

    clock.advanceBy(320, 16); // stays in same fragment step across 20 RAF ticks -> zero spurious notifications!
    expect(controller.getSnapshot().globalTimeMs).toBe(336);
    expect(discreteEvents.length).toBe(countAfterFirstFrame);

    // Simulate tab hidden -> auto-pause
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(controller.getSnapshot().status).toBe('paused');
    expect(controller.getSnapshot().pausedByVisibility).toBe(true);

    // Tab visible again -> auto-resume
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(controller.getSnapshot().status).toBe('playing');
    expect(controller.getSnapshot().pausedByVisibility).toBe(false);

    // Advance into slide 1 (HyperFrames scene starts at global 1200ms)
    clock.advanceBy(1864, 20); // total 336 + 1864 = 2200ms -> slide 1 @ 1000ms
    expect(controller.getSnapshot().slideIndex).toBe(1);
    expect(controller.getSnapshot().slideTimeMs).toBe(1000);
    expect(sceneAdapter.getSceneRecord('scene-hf-2')?.lastSeek?.timeSec).toBe(1);

    // Playback rate & manual controls
    controller.pause();
    controller.setPlaybackRate(2);
    expect(controller.getSnapshot().playbackRate).toBe(2);

    controller.prevSlide();
    expect(controller.getSnapshot().slideIndex).toBe(0);
    // Golden v4 slide 0 groups frag-1 (onClick) + frag-2 (afterPrevious) into 1 manual step
    expect(controller.getSnapshot().totalFragments).toBe(1);
    expect(controller.nextFragment()).toBe(true);
    expect(controller.getSnapshot().fragmentStep).toBe(1);
    expect(controller.prevFragment()).toBe(true);
    expect(controller.getSnapshot().fragmentStep).toBe(0);

    controller.stop();
    expect(controller.getSnapshot().status).toBe('stopped');
    expect(controller.getSnapshot().globalTimeMs).toBe(0);

    detachVis();
    controller.dispose();
  });

  it('resolves local AssetRegistry media & licensed fonts offline and rejects non-embeddable fonts', () => {
    const { presentation, registry } = createGoldenV4HdBundle();
    const imgAsset = presentation.slides[0].elements[1].assetRef!;
    const loader = new PackageAssetLoader(registry);

    const imgRes = loader.resolveAssetUrl(imgAsset, { preferDataUrl: true });
    expect(imgRes.ok).toBe(true);
    if (imgRes.ok) {
      expect(imgRes.url.startsWith('data:image/png;base64,')).toBe(true);
    }

    // Licensed font loads cleanly into `@font-face` CSS
    const fontResult = loader.loadThemeFonts(presentation.theme.inlineSpec!, { preferDataUrl: true });
    expect(fontResult.loaded).toHaveLength(1);
    expect(fontResult.loaded[0].family).toBe('Inter');
    expect(fontResult.loaded[0].licenseSpdx).toBe('OFL-1.1');
    expect(fontResult.fontFaceCss).toContain('@font-face');
    expect(fontResult.fontFaceCss).toContain('data:font/woff2;base64,');

    // Non-embeddable or unlicensed font is cleanly rejected per ADR-007
    const strictReg = new AssetRegistry();
    const unlicFont = strictReg.register({
      bytes: makeValidWoff2Bytes(9),
      declaredMime: 'font/woff2',
      filename: 'proprietary.woff2',
    });
    const baseSpec = themeV3ToSpecV4({ name: 'R1 Editorial' });
    const specWithBadFonts = {
      ...baseSpec,
      typography: {
        ...baseSpec.typography,
        fontAssets: [
          {
            family: 'NoEmbed',
            weight: 400 as const,
            style: 'normal' as const,
            assetId: unlicFont.assetId,
            embeddable: false,
            fallbackStack: 'sans-serif',
          },
          {
            family: 'MissingLicense',
            weight: 400 as const,
            style: 'normal' as const,
            assetId: unlicFont.assetId,
            embeddable: true,
            fallbackStack: 'sans-serif',
          },
        ],
      },
    };
    const badLoader = new PackageAssetLoader(strictReg);
    const badRes = badLoader.loadThemeFonts(specWithBadFonts);
    expect(badRes.loaded).toHaveLength(0);
    expect(badRes.skipped).toHaveLength(2);

    loader.dispose();
    badLoader.dispose();
  });
});
