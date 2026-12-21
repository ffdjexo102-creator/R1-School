import type { DeckDocument, DesignTokens } from '@r1/contracts';

export interface HyperFramesMorphTrack {
  morphId: string;
  fromSlideId: string;
  toSlideId: string;
  startFrame: number;
  durationFrames: number;
}

export interface HyperFramesSceneEntry {
  slideId: string;
  dir: 'ltr' | 'rtl' | 'auto';
  startFrame: number;
  endFrame: number;
  durationFrames: number;
  elementCount: number;
  morphIds: string[];
}

export interface HyperFramesCompositionSpec {
  adapterVersion: '3.2.1';
  deckId: string;
  title: string;
  fps: 30 | 60;
  width: 1280 | 1920;
  height: 720 | 1080;
  totalFrames: number;
  reducedMotion: boolean;
  tokens: DesignTokens;
  scenes: HyperFramesSceneEntry[];
  morphTracks: HyperFramesMorphTrack[];
}

export interface HyperFramesExportOptions {
  fps?: 30 | 60;
  width?: 1280 | 1920;
  height?: 720 | 1080;
  slideDurationSeconds?: number;
  transitionDurationMs?: number;
  reducedMotion?: boolean;
}

/**
 * Optional, strictly isolated HyperFrames composition adapter (Spec §2).
 * Depends exclusively on `@r1/contracts` — zero Remotion, zero Three.js, zero coupling to `@r1/player`.
 */
export function exportDeckToHyperFramesSpec(
  deck: DeckDocument,
  tokens: DesignTokens,
  options: HyperFramesExportOptions = {},
): HyperFramesCompositionSpec {
  const fps = options.fps ?? 60;
  const width = options.width ?? 1920;
  const height = options.height ?? 1080;
  const slideDurationSeconds = Math.max(1, options.slideDurationSeconds ?? 5);
  const slideFrames = Math.round(slideDurationSeconds * fps);
  const reducedMotion = options.reducedMotion ?? false;
  const transitionFrames = reducedMotion
    ? 0
    : Math.round(((options.transitionDurationMs ?? 420) / 1000) * fps);

  const scenes: HyperFramesSceneEntry[] = [];
  const morphTracks: HyperFramesMorphTrack[] = [];
  let cursor = 0;

  for (let i = 0; i < deck.slides.length; i++) {
    const slide = deck.slides[i]!;
    const morphIds = slide.elements
      .map((el) => el.morphId)
      .filter((m): m is string => typeof m === 'string' && m.length > 0);

    const startFrame = cursor;
    const endFrame = cursor + slideFrames;

    scenes.push({
      slideId: slide.id,
      dir: slide.dir,
      startFrame,
      endFrame,
      durationFrames: slideFrames,
      elementCount: slide.elements.length,
      morphIds,
    });

    if (i > 0 && transitionFrames > 0) {
      const prev = scenes[i - 1]!;
      const prevSet = new Set(prev.morphIds);
      for (const id of morphIds) {
        if (prevSet.has(id)) {
          morphTracks.push({
            morphId: id,
            fromSlideId: prev.slideId,
            toSlideId: slide.id,
            startFrame: Math.max(0, startFrame - Math.floor(transitionFrames / 2)),
            durationFrames: transitionFrames,
          });
        }
      }
    }

    cursor = endFrame;
  }

  return {
    adapterVersion: '3.2.1',
    deckId: deck.deckId,
    title: deck.title,
    fps,
    width,
    height,
    totalFrames: cursor,
    reducedMotion,
    tokens,
    scenes,
    morphTracks,
  };
}
