'use client';

// ─── R1 Presentation Studio 4.0: Animated Stage Component ───────────────────
// Additive Studio 4.0 playback surface uniting CompiledThemeSystem, MotionRuntime
// (WAAPI + CSS fallback), HyperFramesSceneAdapter, progressive fragments,
// local offline AssetRegistry resolution, and existing v3 `ElementView` &
// `SlideSourceView` without modifying v3 renderers or editor internals.

import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import type { Presentation, PresentationElement, Slide } from '@/lib/presentations/schema';
import { STAGE_BASELINE_CLASS, STAGE_BASELINE_CSS } from '@/lib/presentations/stage-baseline';
import { themeCssVars } from '@/lib/presentations/themes';
import { evaluateFragmentStep } from '@/lib/presentations/v4/fragment-system';
import { isSafeHyperFramesSceneSource } from '@/lib/presentations/v4/hyperframes-adapter';
import type { ElementV4, PresentationIRv4, SceneDefinition, SlideV4 } from '@/lib/presentations/v4/ir';
import type { PackageAssetLoader } from '@/lib/presentations/v4/offline-assets';
import type { PlaybackClock, PresentationPlaybackController } from '@/lib/presentations/v4/playback-controller';
import {
  computeSubCompositionScale,
  type CompiledThemeSystem,
} from '@/lib/presentations/v4/theme-stage';
import { ElementView, SlideSourceView } from './ElementView';
import { useMotionPlayback } from './useMotionPlayback';
import { Select } from '@/components/ui/select';

export interface AnimatedSlideStageProps {
  presentation: PresentationIRv4 | Presentation;
  compiledTheme?: CompiledThemeSystem;
  controller?: PresentationPlaybackController;
  assetLoader?: PackageAssetLoader;
  clock?: PlaybackClock;
  reducedMotionOverride?: boolean;
  autoAdvanceSlides?: boolean;
  loop?: boolean;
  showControls?: boolean;
  className?: string;
}

function resolveElementWithOfflineAssets(
  el: ElementV4,
  assetLoader?: PackageAssetLoader,
): PresentationElement {
  const base = el as unknown as PresentationElement;
  if (!assetLoader || !el.assetRef) return base;
  if (el.assetRef.category !== 'image' && el.assetRef.category !== 'graphic') {
    return base;
  }

  const resolved = assetLoader.resolveAssetUrl(el.assetRef, { verifyHash: true });
  if (!resolved.ok) return base;

  if (el.kind === 'image-slot' && el.imageSlot) {
    return {
      ...base,
      imageSlot: {
        ...base.imageSlot!,
        status: 'filled',
        imageUrl: resolved.url,
      },
    };
  }
  return {
    ...base,
    imageUrl: resolved.url,
  };
}

function buildBackgroundFill(
  slide: SlideV4,
  theme: CompiledThemeSystem,
  assetLoader?: PackageAssetLoader,
): string {
  if (slide.backgroundAssetRef && assetLoader) {
    const resolved = assetLoader.resolveAssetUrl(slide.backgroundAssetRef, { verifyHash: true });
    if (resolved.ok) {
      return `url("${resolved.url}") center / cover no-repeat, ${slide.background?.fill ?? theme.spec.colors.bg}`;
    }
  }
  return slide.background?.fill || theme.spec.colors.bg;
}

const SPEED_PRESETS = [0.5, 1, 1.5, 2] as const;

export function AnimatedSlideStage({
  presentation,
  compiledTheme,
  controller: externalController,
  assetLoader,
  clock,
  reducedMotionOverride,
  autoAdvanceSlides = true,
  loop = false,
  showControls = true,
  className,
}: AnimatedSlideStageProps) {
  const { doc, theme, timeline, controller, snapshot, reducedMotion } = useMotionPlayback(
    presentation,
    {
      compiledTheme,
      assetLoader,
      clock,
      reducedMotionOverride,
      autoAdvanceSlides,
      loop,
      externalController,
    },
  );

  const elementRefs = useRef<Map<string, HTMLElement>>(new Map());
  const stageSurfaceRef = useRef<HTMLDivElement | null>(null);
  const sceneContainerRef = useRef<HTMLDivElement | null>(null);

  const visibleSlides = useMemo(() => doc.slides.filter((s) => !s.hidden), [doc.slides]);
  const currentSlide = visibleSlides[snapshot.slideIndex] ?? visibleSlides[0] ?? null;
  const currentSlideTimeline = timeline.slides[snapshot.slideIndex] ?? timeline.slides[0] ?? null;

  const fontAssetsCss = useMemo(() => {
    if (!assetLoader) return '';
    return assetLoader.loadThemeFonts(theme.spec, { preferDataUrl: false }).fontFaceCss;
  }, [assetLoader, theme.spec]);

  const registerElementNode = useCallback(
    (elementId: string) => (node: HTMLDivElement | null) => {
      if (node) {
        elementRefs.current.set(elementId, node);
      } else {
        elementRefs.current.delete(elementId);
      }
    },
    [],
  );

  // Register and bind HyperFrames scene if present on active slide
  const currentScene: SceneDefinition | undefined = currentSlide?.scene;
  const safeSceneCheck = useMemo(() => {
    if (!currentScene || currentScene.engine !== 'hyperframes' || !currentScene.source) {
      return null;
    }
    return isSafeHyperFramesSceneSource(currentScene.source);
  }, [currentScene]);

  useEffect(() => {
    if (!currentScene || currentScene.engine !== 'hyperframes') return;
    if (safeSceneCheck && !safeSceneCheck.ok) return;

    const hostNode = sceneContainerRef.current;
    controller.sceneAdapter.registerScene(currentScene, doc.stage, {
      startMs: 0,
      endMs: currentScene.durationMs > 0 ? currentScene.durationMs : currentSlideTimeline?.durationMs ?? 5000,
    });
    if (hostNode) {
      controller.sceneAdapter.mountScene(currentScene.sceneId, {
        kind: 'dom',
        container: hostNode,
      });
      controller.sceneAdapter.seekScene(currentScene.sceneId, controller.getSnapshot().slideTimeMs);
    }

    return () => {
      controller.sceneAdapter.unmountScene(currentScene.sceneId);
    };
  }, [
    controller,
    currentScene,
    safeSceneCheck,
    doc.stage,
    currentSlideTimeline?.durationMs,
  ]);

  // Bind slide element targets cleanly into MotionRuntime on slide changes
  useEffect(() => {
    if (!currentSlide) return;
    controller.bindSlideTargets({
      resolveElement: (id) => elementRefs.current.get(id) ?? null,
      incomingStageEl: stageSurfaceRef.current,
      runEntranceTransition: true,
    });
    return () => {
      controller.unbindSlideTargets();
    };
  }, [controller, currentSlide, snapshot.slideIndex]);

  const fragmentEval = useMemo(() => {
    if (!currentSlideTimeline) return null;
    return evaluateFragmentStep(currentSlideTimeline.fragments, snapshot.fragmentStep);
  }, [currentSlideTimeline, snapshot.fragmentStep]);

  const sortedElements = useMemo(() => {
    if (!currentSlide) return [];
    return [...currentSlide.elements]
      .filter((el) => !el.hidden)
      .sort((a, b) => a.layerIndex - b.layerIndex);
  }, [currentSlide]);

  if (!currentSlide) {
    return (
      <div data-testid="r1-animated-stage-empty" className={className}>
        No visible slides available.
      </div>
    );
  }

  const stageW = doc.stage.width;
  const stageH = doc.stage.height;
  const stageBg = buildBackgroundFill(currentSlide, theme, assetLoader);

  const subScale =
    currentScene && currentScene.engine === 'hyperframes'
      ? computeSubCompositionScale(doc.stage, currentScene.stageWidth, currentScene.stageHeight)
      : null;

  return (
    <div
      data-testid="r1-animated-stage-shell"
      data-reduced-motion={String(reducedMotion)}
      data-stage-resolution={`${stageW}x${stageH}`}
      className={className}
      style={{ display: 'flex', flexDirection: 'column', gap: 12, width: '100%' }}
    >
      <div
        style={{
          position: 'relative',
          width: '100%',
          aspectRatio: `${stageW} / ${stageH}`,
          overflow: 'hidden',
          background: stageBg,
          borderRadius: theme.layout.cardRadiusPx,
        }}
      >
        <style data-r1-theme-stylesheet>
          {[
            STAGE_BASELINE_CSS,
            theme.stylesheetText,
            '.r1-stage [data-r1-fragment-visible="false"] { opacity: 0; visibility: hidden; pointer-events: none; }',
            fontAssetsCss,
          ]
            .filter(Boolean)
            .join('\n\n')}
        </style>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            overflow: 'hidden',
            containerType: 'inline-size',
          }}
        >
          <div
            ref={stageSurfaceRef}
            data-slide-stage
            data-r1-motion-stage
            data-slide-id={currentSlide.id}
            data-testid="r1-animated-slide-stage"
            className={STAGE_BASELINE_CLASS}
            style={{
              ...themeCssVars({
                accent: theme.spec.colors.accent,
                muted: theme.spec.colors.muted,
                surface: theme.spec.colors.surface,
                text: theme.spec.colors.text,
                line: theme.spec.colors.line,
              }),
              ...(theme.cssCustomProperties as React.CSSProperties),
              position: 'relative',
              width: stageW,
              height: stageH,
              transformOrigin: 'top left',
              transform: `scale(calc(100cqw / ${stageW}px))`,
              background: stageBg,
            }}
          >
            {/* Scene Layer */}
            {currentScene?.engine === 'r1-html' ? (
              <SlideSourceView
                slide={{ id: currentSlide.id, source: currentScene.source } as unknown as Slide}
              />
            ) : null}

            {currentScene?.engine === 'hyperframes' && currentScene.source ? (
              safeSceneCheck?.ok ? (
                <div
                  data-testid="r1-hyperframes-scene-layer"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    overflow: 'hidden',
                    pointerEvents: 'none',
                  }}
                >
                  <style>{currentScene.source.css}</style>
                  <div
                    ref={sceneContainerRef}
                    data-r1-hyperframes-host
                    style={{
                      position: 'absolute',
                      left: subScale?.offsetX ?? 0,
                      top: subScale?.offsetY ?? 0,
                      width: currentScene.stageWidth,
                      height: currentScene.stageHeight,
                      transformOrigin: 'top left',
                      transform: subScale ? `scale(${subScale.uniformScale})` : undefined,
                    }}
                    dangerouslySetInnerHTML={{ __html: currentScene.source.html }}
                  />
                </div>
              ) : (
                <div
                  data-testid="r1-hyperframes-scene-blocked"
                  role="alert"
                  style={{ padding: 24, color: theme.spec.colors.danger }}
                >
                  Unsafe scene markup rejected before mounting.
                </div>
              )
            ) : null}

            {/* Elements Layer */}
            {sortedElements.map((el) => {
              const isFragVisible = fragmentEval ? fragmentEval.visibleElementIds.has(el.id) : true;
              const resolvedEl = resolveElementWithOfflineAssets(el, assetLoader);
              return (
                <div
                  key={el.id}
                  ref={registerElementNode(el.id)}
                  data-r1-el-id={el.id}
                  data-r1-animated="true"
                  data-r1-fragment-visible={isFragVisible ? 'true' : 'false'}
                  style={{
                    position: 'absolute',
                    left: el.x,
                    top: el.y,
                    width: el.w,
                    height: el.h,
                    transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
                  }}
                >
                  <ElementView el={resolvedEl} />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {showControls ? (
        <div
          data-testid="r1-motion-controls"
          role="toolbar"
          aria-label="Presentation playback controls"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '8px 12px',
            borderRadius: 10,
            border: `1px solid ${theme.spec.colors.line}`,
            background: theme.spec.colors.surface,
            color: theme.spec.colors.text,
            fontSize: 13,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              data-testid="r1-ctrl-prev-slide"
              onClick={() => controller.prevSlide()}
              disabled={snapshot.slideIndex <= 0}
            >
              Prev Slide
            </button>
            <button
              type="button"
              data-testid="r1-ctrl-prev-fragment"
              onClick={() => controller.prevFragment()}
              disabled={snapshot.slideIndex <= 0 && snapshot.fragmentStep <= 0}
            >
              Prev Step
            </button>
            {snapshot.status === 'playing' ? (
              <button
                type="button"
                data-testid="r1-ctrl-pause"
                onClick={() => controller.pause()}
              >
                Pause
              </button>
            ) : (
              <button
                type="button"
                data-testid="r1-ctrl-play"
                onClick={() => controller.play()}
              >
                Play
              </button>
            )}
            <button
              type="button"
              data-testid="r1-ctrl-stop"
              onClick={() => controller.stop()}
            >
              Stop
            </button>
            <button
              type="button"
              data-testid="r1-ctrl-next-fragment"
              onClick={() => controller.nextFragment()}
              disabled={
                snapshot.slideIndex >= snapshot.slideCount - 1 &&
                snapshot.fragmentStep >= snapshot.totalFragments
              }
            >
              Next Step
            </button>
            <button
              type="button"
              data-testid="r1-ctrl-next-slide"
              onClick={() => controller.nextSlide()}
              disabled={snapshot.slideIndex >= snapshot.slideCount - 1}
            >
              Next Slide
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span data-testid="r1-ctrl-status">
              Slide {snapshot.slideIndex + 1}/{snapshot.slideCount} · Step {snapshot.fragmentStep}/
              {snapshot.totalFragments} · {snapshot.status}
            </span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span>Speed</span>
              <Select
                size="xs"
                data-testid="r1-ctrl-rate"
                aria-label="Playback speed"
                value={String(snapshot.playbackRate)}
                onChange={(e) => controller.setPlaybackRate(Number(e.target.value))}
                className="w-[74px]"
              >
                {SPEED_PRESETS.map((r) => (
                  <option key={r} value={String(r)}>
                    {r}x
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
