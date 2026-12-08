// ─── Golden Fixtures: Studio 4.0 Presentation IR v4 & Local Asset Registry ───

import { textFromString } from '../../schema';
import { AssetRegistry, type FontLicenseMetadata } from '../asset-registry';
import {
  IR_V4_FORMAT_ID,
  IR_V4_MIN_PLAYER_VERSION,
  IR_V4_SCHEMA_VERSION,
  PresentationIRv4Schema,
  defaultSlideLayers,
  type PresentationIRv4,
} from '../ir';
import { createDefaultStageConfig, themeV3ToSpecV4 } from '../theme-stage';
import { makeValidPngBytes, makeValidSvgBytes, makeValidWavBytes, makeValidWoff2Bytes } from './binary-assets';

export const OFL_FONT_LICENSE: FontLicenseMetadata = {
  spdx: 'OFL-1.1',
  embeddable: true,
  redistributionAllowed: true,
  family: 'Inter',
  copyrightNotice: 'Copyright 2020 The Inter Project Authors',
};

export interface GoldenV4Bundle {
  presentation: PresentationIRv4;
  registry: AssetRegistry;
}

/**
 * Complete offline-ready 1280x720 Studio 4.0 Presentation IR v4 fixture with
 * embedded PNG image, safe SVG graphic, licensed WOFF2 font, WAV audio,
 * HyperFrames seekable scene definition, WAAPI tracks, and fragment cues.
 */
export function createGoldenV4HdBundle(): GoldenV4Bundle {
  const registry = new AssetRegistry();
  const pngRec = registry.register({
    bytes: makeValidPngBytes(16, 9),
    declaredMime: 'image/png',
    filename: 'hero-diagram.png',
  });
  const svgRec = registry.register({
    bytes: makeValidSvgBytes(),
    declaredMime: 'image/svg+xml',
    filename: 'vector-badge.svg',
  });
  const fontRec = registry.register({
    bytes: makeValidWoff2Bytes(7),
    declaredMime: 'font/woff2',
    filename: 'inter-regular.woff2',
    license: OFL_FONT_LICENSE,
  });
  const wavRec = registry.register({
    bytes: makeValidWavBytes(),
    declaredMime: 'audio/wav',
    filename: 'transition-cue.wav',
  });

  const stage = createDefaultStageConfig('hd-720p');
  const baseTheme = themeV3ToSpecV4({ name: 'R1 Midnight Executive' });
  const themeSpec = {
    ...baseTheme,
    typography: {
      ...baseTheme.typography,
      fontAssets: [
        {
          family: 'Inter',
          weight: 400 as const,
          style: 'normal' as const,
          assetId: fontRec.assetId,
          licenseSpdx: 'OFL-1.1',
          embeddable: true,
          fallbackStack: 'Inter, system-ui, sans-serif',
        },
      ],
    },
  };

  const slide1Id = 'slide-v4-hero';
  const slide2Id = 'slide-v4-hf';
  const layers1 = defaultSlideLayers(slide1Id);
  const layers2 = defaultSlideLayers(slide2Id);

  const presentation = PresentationIRv4Schema.parse({
    format: IR_V4_FORMAT_ID,
    schemaVersion: IR_V4_SCHEMA_VERSION,
    minCompatiblePlayerVersion: IR_V4_MIN_PLAYER_VERSION,
    id: 'pres_golden_v4_hd',
    title: 'Studio 4.0 Motion Blueprint',
    ownerId: 'owner-v4-1',
    metadata: {
      createdAt: '2026-12-06T12:00:00.000Z',
      updatedAt: '2026-12-06T12:30:00.000Z',
      version: 1,
    },
    stage,
    theme: {
      themeId: themeSpec.id,
      specVersion: '4.0.0',
      inlineSpec: themeSpec,
      legacyTheme: {
        name: themeSpec.name,
        variant: themeSpec.variant,
        tokens: {
          bg: themeSpec.colors.bg,
          surface: themeSpec.colors.surface,
          text: themeSpec.colors.text,
          muted: themeSpec.colors.muted,
          accent: themeSpec.colors.accent,
          line: themeSpec.colors.line,
        },
        fontPair: themeSpec.typography.fontPair,
      },
    },
    assets: registry.toLocalManifest(),
    story: {
      topic: 'R1 Studio 4.0 Motion Architecture',
      audience: 'Educators and Creators',
      goal: 'Demonstrate cross-platform offline animated decks',
      tone: 'Crisp, technical',
    },
    settings: {
      size: { w: stage.width, h: stage.height },
      snap: { grid: true, guides: true },
    },
    runtime: {
      primary: 'waapi-css',
      orchestrator: 'hyperframes',
      embeddedFallback: 'css-static',
      requiredCapabilities: ['r1-ir-v4', 'waapi-css'],
      optionalCapabilities: ['hyperframes-timing'],
    },
    slides: [
      {
        id: slide1Id,
        name: 'Title & Visual Anchor',
        background: { fill: themeSpec.colors.bg },
        layers: layers1,
        transition: 'fade',
        transitionSpec: {
          kind: 'fade',
          runtime: 'waapi',
          durationMs: 450,
          easing: 'ease-out',
          fallbackTransitionKind: 'fade',
        },
        buildMode: 'manual',
        animation: {
          runtime: 'waapi-css',
          durationMs: 1200,
          reducedMotion: 'fade-only',
          fragments: [
            {
              id: 'frag-1',
              index: 0,
              label: 'Headline reveal',
              timeMs: 0,
              trigger: 'onClick',
              targetElementIds: ['el-v4-title'],
            },
            {
              id: 'frag-2',
              index: 1,
              label: 'Visual diagram reveal',
              timeMs: 450,
              trigger: 'afterPrevious',
              targetElementIds: ['el-v4-img', 'el-v4-svg'],
            },
          ],
          tracks: [
            {
              id: 'track-title-in',
              targetId: 'el-v4-title',
              runtime: 'waapi',
              startMs: 0,
              durationMs: 500,
              delayMs: 0,
              iterations: 1,
              fillMode: 'forwards',
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              stops: [
                {
                  offset: 0,
                  properties: [
                    { prop: 'opacity', value: 0 },
                    { prop: 'transform', value: 'translateY(16px)' },
                  ],
                },
                {
                  offset: 1,
                  properties: [
                    { prop: 'opacity', value: 1 },
                    { prop: 'transform', value: 'translateY(0px)' },
                  ],
                },
              ],
            },
          ],
        },
        notes: 'Introduce offline WAAPI + HyperFrames architecture.',
        hidden: false,
        elements: [
          {
            id: 'el-v4-title',
            kind: 'heading',
            x: 64,
            y: 72,
            w: 740,
            h: 110,
            rotation: 0,
            layerIndex: 0,
            layerId: layers1[2].id,
            text: textFromString('R1 Presentation Studio 4.0'),
            animation: {
              entrance: { type: 'slide-up', duration: 0.5, easing: 'ease-out', start: 'onClick' },
            },
          },
          {
            id: 'el-v4-img',
            kind: 'image',
            x: 720,
            y: 180,
            w: 480,
            h: 270,
            rotation: 0,
            layerIndex: 1,
            layerId: layers1[2].id,
            assetRef: { assetId: pngRec.assetId, category: 'image' },
            fit: 'fill',
          },
          {
            id: 'el-v4-svg',
            kind: 'image',
            x: 64,
            y: 220,
            w: 160,
            h: 100,
            rotation: 0,
            layerIndex: 2,
            layerId: layers1[2].id,
            assetRef: { assetId: svgRec.assetId, category: 'graphic' },
            fit: 'fit',
          },
        ],
        groups: [],
      },
      {
        id: slide2Id,
        name: 'HyperFrames Scene Slide',
        background: { fill: themeSpec.colors.bg },
        layers: layers2,
        scene: {
          sceneId: 'scene-hf-2',
          engine: 'hyperframes',
          compositionId: 'comp-main-2',
          stageWidth: 1920,
          stageHeight: 1080,
          fps: 30,
          durationMs: 4000,
          source: {
            html: '<div id="root" data-composition-id="comp-main-2" data-width="1920" data-height="1080"><div class="clip" id="c1" data-start="0" data-duration="4"><h1>Synchronized Wave</h1></div></div>',
            css: '.clip h1 { color: var(--r1-text, #F8FAFC); }',
            js: '',
            sourceVersion: 1,
          },
          variables: { accentHex: '#38BDF8', intensity: 1.5 },
          requiredCapabilities: ['hyperframes-timing'],
        },
        transition: 'slide',
        transitionSpec: {
          kind: 'slide',
          runtime: 'css',
          durationMs: 500,
          easing: 'ease-in-out',
          fallbackTransitionKind: 'slide',
        },
        buildMode: 'auto',
        animation: {
          runtime: 'hyperframes-seekable',
          durationMs: 4000,
          reducedMotion: 'static',
          fragments: [],
          tracks: [],
        },
        notes: 'Uses 1920x1080 HyperFrames scene scaled smoothly into 1280x720 stage.',
        hidden: false,
        elements: [
          {
            id: 'el-v4-audio-marker',
            kind: 'caption',
            x: 64,
            y: 640,
            w: 420,
            h: 40,
            rotation: 0,
            layerIndex: 0,
            layerId: layers2[2].id,
            assetRef: { assetId: wavRec.assetId, category: 'audio' },
            text: textFromString('Includes embedded audio cue'),
          },
        ],
        groups: [],
      },
    ],
    sharing: { visibility: 'private', linkRole: 'view', updatedAt: '' },
    comments: [],
    extensions: {},
  });

  return { presentation, registry };
}

/** 1920x1080 preset IR v4 fixture verifying ADR-003 Full-HD stage support. */
export function createGoldenV4FhdDeck(): PresentationIRv4 {
  const { presentation } = createGoldenV4HdBundle();
  const stage = createDefaultStageConfig('fhd-1080p');
  return PresentationIRv4Schema.parse({
    ...presentation,
    id: 'pres_golden_v4_fhd',
    title: 'Studio 4.0 1080p Stage Fixture',
    stage,
    settings: {
      ...presentation.settings,
      size: { w: stage.width, h: stage.height },
    },
  });
}
