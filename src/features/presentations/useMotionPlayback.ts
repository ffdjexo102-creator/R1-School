'use client';

// ─── R1 Presentation Studio 4.0: React Motion Playback Hook ─────────────────
// Manages the PresentationPlaybackController lifecycle cleanly inside React
// without triggering 60fps React state re-renders during RAF ticks (subscribes
// to discrete slide/fragment/status/rate changes via useSyncExternalStore),
// honors reduced motion and Page Visibility, and guarantees unmount disposal.

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import type { Presentation } from '@/lib/presentations/schema';
import type { AssetRegistry } from '@/lib/presentations/v4/asset-registry';
import type { PresentationIRv4 } from '@/lib/presentations/v4/ir';
import type { PackageAssetLoader } from '@/lib/presentations/v4/offline-assets';
import {
  PresentationPlaybackController,
  type PlaybackClock,
  type PlaybackSnapshot,
} from '@/lib/presentations/v4/playback-controller';
import { compileThemeV4 } from '@/lib/presentations/v4/theme-compiler';
import {
  adaptLegacyThemeV3,
  createDefaultStageConfig,
  type CompiledThemeSystem,
} from '@/lib/presentations/v4/theme-stage';
import {
  compilePresentationTimeline,
  type PresentationTimeline,
} from '@/lib/presentations/v4/timeline-engine';
import { adaptV3ToV4 } from '@/lib/presentations/v4/v3-adapter';
import { usePrefersReducedMotion } from './useDeckPlayback';

export interface UseMotionPlaybackOptions {
  compiledTheme?: CompiledThemeSystem;
  assetLoader?: PackageAssetLoader;
  assetRegistry?: AssetRegistry;
  reducedMotionOverride?: boolean;
  autoAdvanceSlides?: boolean;
  loop?: boolean;
  initialSlideIndex?: number;
  defaultSlideDurationMs?: number;
  clock?: PlaybackClock;
  autoAttachVisibility?: boolean;
  /** Optional externally owned controller (not disposed by this hook). */
  externalController?: PresentationPlaybackController;
}

export interface MotionPlaybackHandle {
  readonly doc: PresentationIRv4;
  readonly theme: CompiledThemeSystem;
  readonly timeline: PresentationTimeline;
  readonly controller: PresentationPlaybackController;
  readonly snapshot: PlaybackSnapshot;
  readonly reducedMotion: boolean;
}

function isPresentationIRv4(input: PresentationIRv4 | Presentation): input is PresentationIRv4 {
  return (input as PresentationIRv4).schemaVersion === 4;
}

export function normalizePresentationInput(input: PresentationIRv4 | Presentation): PresentationIRv4 {
  if (isPresentationIRv4(input)) return input;
  return adaptV3ToV4(input).doc;
}

export function useMotionPlayback(
  input: PresentationIRv4 | Presentation,
  options: UseMotionPlaybackOptions = {},
): MotionPlaybackHandle {
  const osReducedMotion = usePrefersReducedMotion();
  const effectiveReduced = options.reducedMotionOverride ?? osReducedMotion;

  const doc = useMemo(() => normalizePresentationInput(input), [input]);

  const theme = useMemo(() => {
    if (options.compiledTheme) return options.compiledTheme;
    const spec =
      doc.theme.inlineSpec ??
      adaptLegacyThemeV3(doc.theme.legacyTheme, { fallbackThemeName: 'R1 Editorial' }).spec;
    const stage = doc.stage ?? createDefaultStageConfig('hd-720p');
    const resolveFontUrl = options.assetLoader?.createThemeCompileFontResolver();
    return compileThemeV4(spec, {
      stage,
      includeFontFaces: true,
      resolveFontUrl,
    });
  }, [doc, options.compiledTheme, options.assetLoader]);

  const timeline = useMemo(
    () =>
      compilePresentationTimeline(doc, theme, {
        defaultSlideDurationMs: options.defaultSlideDurationMs,
        reducedMotion: effectiveReduced,
      }),
    [doc, theme, options.defaultSlideDurationMs, effectiveReduced],
  );

  const ownedController = useMemo(() => {
    if (options.externalController) return null;
    return new PresentationPlaybackController({
      timeline,
      clock: options.clock,
      reducedMotion: effectiveReduced,
      autoAdvanceSlides: options.autoAdvanceSlides ?? false,
      loop: options.loop ?? false,
      initialSlideIndex: options.initialSlideIndex ?? 0,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reducedMotion changes sync via setReducedMotion
  }, [
    options.externalController,
    timeline,
    options.clock,
    options.autoAdvanceSlides,
    options.loop,
    options.initialSlideIndex,
  ]);

  const controller = options.externalController ?? ownedController!;

  const subscribe = useCallback(
    (onStoreChange: () => void) => controller.subscribe(onStoreChange, { emitOnTick: false }),
    [controller],
  );
  const getSnapshot = useCallback(() => controller.getSnapshot(), [controller]);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    if (options.autoAttachVisibility === false) return;
    return controller.attachVisibilityHandler();
  }, [controller, options.autoAttachVisibility]);

  useEffect(() => {
    controller.setReducedMotion(effectiveReduced);
  }, [controller, effectiveReduced]);

  useEffect(() => {
    return () => {
      ownedController?.dispose();
    };
  }, [ownedController]);

  return {
    doc,
    theme,
    timeline,
    controller,
    snapshot,
    reducedMotion: effectiveReduced,
  };
}
