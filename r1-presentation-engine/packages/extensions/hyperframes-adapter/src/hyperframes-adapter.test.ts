import { describe, expect, it } from 'vitest';
import type { DeckDocument, DesignTokens } from '@r1/contracts';
import { exportDeckToHyperFramesSpec } from './index';

const TOKENS: DesignTokens = {
  palette: {
    primary: '#FAF8F5',
    secondary: '#1C1917',
    accent: '#166549',
    text: '#1C1917',
    mutedText: '#57534E',
    surface: '#FFFFFF',
    border: '#E7E5E4',
  },
  fonts: { latin: 'Inter', arabic: 'IBM Plex Sans Arabic' },
  baseRadiusPx: 12,
};

const DECK: DeckDocument = {
  schemaVersion: '3.2.1',
  deckId: 'hf-1',
  title: 'HyperFrames Test',
  dir: 'ltr',
  slides: [
    {
      id: 's1',
      dir: 'ltr',
      elements: [
        {
          id: 'e1',
          morphId: 'hero',
          primitive: 'HeroHeadline',
          gridArea: { colStart: 1, colSpan: 8, rowStart: 1, rowSpan: 2 },
          props: { title: 'Slide One', align: 'start', emphasis: 'display' },
        },
      ],
    },
    {
      id: 's2',
      dir: 'rtl',
      elements: [
        {
          id: 'e2',
          morphId: 'hero',
          primitive: 'HeroHeadline',
          gridArea: { colStart: 1, colSpan: 8, rowStart: 1, rowSpan: 2 },
          props: { title: 'الشريحة الثانية', align: 'start', emphasis: 'strong' },
        },
      ],
    },
  ],
};

describe('@r1/hyperframes-adapter (optional isolated extension)', () => {
  it('produces deterministic 60 FPS scenes and morph tracks', () => {
    const spec = exportDeckToHyperFramesSpec(DECK, TOKENS, {
      fps: 60,
      width: 1920,
      height: 1080,
      slideDurationSeconds: 4,
      transitionDurationMs: 400,
    });
    expect(spec.totalFrames).toBe(480);
    expect(spec.scenes[0]?.startFrame).toBe(0);
    expect(spec.scenes[0]?.endFrame).toBe(240);
    expect(spec.scenes[1]?.dir).toBe('rtl');
    expect(spec.morphTracks.length).toBe(1);
    expect(spec.morphTracks[0]?.morphId).toBe('hero');
    expect(spec.morphTracks[0]?.durationFrames).toBe(24);
  });

  it('drops morph transition duration to 0 when reducedMotion is true', () => {
    const spec = exportDeckToHyperFramesSpec(DECK, TOKENS, { reducedMotion: true });
    expect(spec.morphTracks).toEqual([]);
    expect(spec.reducedMotion).toBe(true);
  });
});
