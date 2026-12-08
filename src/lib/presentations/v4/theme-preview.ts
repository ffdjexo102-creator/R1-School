// ─── R1 Presentation Studio 4.0: Theme Preview Infrastructure ─────────────────
// Builds a deterministic 5-archetype inspection deck (title, content, image-heavy,
// data-chart, section-divider) and standalone HTML preview directly from any
// CompiledThemeSystem, without touching the Studio editor or making network calls.

import { textFromString, type Presentation, type TextRun } from '../schema';
import { STAGE_BASELINE_CLASS, STAGE_BASELINE_CSS } from '../stage-baseline';
import { makeValidPngBytes } from './__fixtures__/binary-assets';
import { AssetRegistry, type AssetRecord } from './asset-registry';
import {
  IR_V4_FORMAT_ID,
  IR_V4_MIN_PLAYER_VERSION,
  IR_V4_SCHEMA_VERSION,
  PresentationIRv4Schema,
  defaultSlideLayers,
  type PresentationIRv4,
} from './ir';
import type { CompiledThemeSystem } from './theme-stage';
import { projectV4ToV3Compat } from './v3-adapter';

export const THEME_PREVIEW_SLIDE_KINDS = [
  'title',
  'content',
  'image-heavy',
  'data-chart',
  'section-divider',
] as const;

export type ThemePreviewSlideKind = (typeof THEME_PREVIEW_SLIDE_KINDS)[number];

export interface ThemePreviewDeckBundle {
  presentation: PresentationIRv4;
  v3PreviewDeck: Presentation;
  registry: AssetRegistry;
  slideKinds: Record<string, ThemePreviewSlideKind>;
}

function buildPreviewSvgBytes(compiled: CompiledThemeSystem): Uint8Array {
  const { bg, surface, accent, accentSecondary, line, text } = compiled.spec.colors;
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 420">',
    `<rect width="640" height="420" rx="18" fill="${surface}" stroke="${line}" stroke-width="2"/>`,
    `<circle cx="470" cy="180" r="110" fill="${accent}" fill-opacity="0.18"/>`,
    `<circle cx="420" cy="230" r="72" fill="${accentSecondary}" fill-opacity="0.28"/>`,
    `<rect x="48" y="64" width="180" height="28" rx="14" fill="${accent}"/>`,
    `<rect x="48" y="128" width="260" height="16" rx="8" fill="${text}" fill-opacity="0.72"/>`,
    `<rect x="48" y="162" width="210" height="16" rx="8" fill="${text}" fill-opacity="0.40"/>`,
    `<rect x="48" y="246" width="240" height="110" rx="14" fill="${bg}" stroke="${line}"/>`,
    '</svg>',
  ].join('');
  return new TextEncoder().encode(svg);
}

function styledText(
  str: string,
  opts: { fontFamily: string; fontSize: number; color: string; bold?: boolean },
  align: 'start' | 'center' = 'start',
) {
  const base = textFromString(str);
  const run: TextRun = {
    text: str,
    fontFamily: opts.fontFamily,
    fontSize: opts.fontSize,
    weight: opts.bold ? 'bold' : 'normal',
    italic: false,
    underline: false,
    color: opts.color,
  };
  return {
    ...base,
    alignment: align,
    paragraphs: [{ id: '', runs: [run] }],
  };
}

function registerPreviewAssets(compiled: CompiledThemeSystem): {
  registry: AssetRegistry;
  pngRecord: AssetRecord;
  svgRecord: AssetRecord;
  pngDataUrl: string;
} {
  const registry = new AssetRegistry();
  const pngBytes = makeValidPngBytes(16, 9);
  const pngRecord = registry.register({
    bytes: pngBytes,
    declaredMime: 'image/png',
    filename: 'preview-showcase.png',
    sourceOrigin: 'local',
  });
  const svgRecord = registry.register({
    bytes: buildPreviewSvgBytes(compiled),
    declaredMime: 'image/svg+xml',
    filename: 'preview-diagram.svg',
    sourceOrigin: 'local',
  });
  const pngDataUrl = `data:image/png;base64,${Buffer.from(pngBytes).toString('base64')}`;
  return { registry, pngRecord, svgRecord, pngDataUrl };
}

/**
 * Construct a deterministic 5-slide preview deck representing Title, Content,
 * Image-Heavy, Data/Chart, and Section Divider archetypes for a compiled theme.
 */
export function buildThemePreviewDeck(compiled: CompiledThemeSystem): ThemePreviewDeckBundle {
  const { spec, typography, layout, motion } = compiled;
  const c = spec.colors;
  const f = typography.fontPair;
  const { registry, pngRecord, svgRecord, pngDataUrl } = registerPreviewAssets(compiled);
  const s = layout.scaleFactor;
  const px = (n: number) => Math.max(1, Math.round(n * s));

  const titleSlideId = 'preview-slide-title';
  const contentSlideId = 'preview-slide-content';
  const imageSlideId = 'preview-slide-image-heavy';
  const dataSlideId = 'preview-slide-data-chart';
  const dividerSlideId = 'preview-slide-divider';

  const cardRadius = Math.round(layout.cardRadiusPx);
  const borderWidth = layout.borderWidthPx;
  const coverBg = spec.backgrounds.coverBg ?? spec.backgrounds.defaultBg;
  const dividerBg = spec.backgrounds.dividerBg ?? c.surface;

  const presentation = PresentationIRv4Schema.parse({
    format: IR_V4_FORMAT_ID,
    schemaVersion: IR_V4_SCHEMA_VERSION,
    minCompatiblePlayerVersion: IR_V4_MIN_PLAYER_VERSION,
    id: `pres_preview_${spec.id}`,
    title: `${spec.name} — Theme Preview`,
    ownerId: '',
    metadata: {
      createdAt: '2026-12-06T00:00:00.000Z',
      updatedAt: '2026-12-06T00:00:00.000Z',
      version: 1,
    },
    stage: {
      width: layout.stageWidth,
      height: layout.stageHeight,
      aspectRatio: '16:9',
      scalingMode: 'contain',
      safeAreaPx: layout.safeAreaPx,
      grid: { columns: layout.columns, gutterPx: layout.gutterPx },
      sceneResolutionPolicy: 'auto-scale-to-stage',
    },
    theme: {
      themeId: spec.id,
      specVersion: '4.0.0',
      inlineSpec: spec,
      legacyTheme: {
        name: spec.name,
        variant: spec.variant,
        tokens: {
          bg: c.bg,
          surface: c.surface,
          text: c.text,
          muted: c.muted,
          accent: c.accent,
          line: c.line,
        },
        fontPair: { ...f },
      },
    },
    assets: registry.toLocalManifest(),
    settings: {
      size: { w: layout.stageWidth, h: layout.stageHeight },
      snap: { grid: true, guides: true },
    },
    runtime: {
      primary: 'waapi-css',
      orchestrator: 'hyperframes',
      embeddedFallback: 'css-static',
      requiredCapabilities: ['r1-ir-v4', 'waapi-css'],
      optionalCapabilities: [],
    },
    slides: [
      // 1. Title Slide
      {
        id: titleSlideId,
        name: 'Title Slide',
        background: { fill: coverBg },
        layers: defaultSlideLayers(titleSlideId),
        transition: motion.transitions.coverToContentKind,
        transitionSpec: {
          kind: motion.transitions.coverToContentKind,
          runtime: 'waapi',
          durationMs: motion.durationsMs.transition,
          easing: 'ease-out',
          fallbackTransitionKind: motion.transitions.fallbackTransitionKind,
        },
        buildMode: 'auto',
        notes: 'Representative title cover slide.',
        hidden: false,
        elements: [
          {
            id: 'prev-title-eyebrow',
            kind: 'label',
            x: px(72),
            y: px(120),
            w: px(280),
            h: px(38),
            rotation: 0,
            layerIndex: 0,
            appearance: {
              fill: c.surface,
              stroke: c.accent,
              strokeWidth: 1,
              radius: Math.min(400, Math.round(px(38) / 2)),
            },
            text: styledText('DESIGN SYSTEM PREVIEW', {
              fontFamily: f.body,
              fontSize: typography.sizesPx.eyebrow,
              color: c.accent,
              bold: true,
            }),
          },
          {
            id: 'prev-title-heading',
            kind: 'slide-title',
            x: px(72),
            y: px(188),
            w: px(920),
            h: px(150),
            rotation: 0,
            layerIndex: 1,
            text: styledText(spec.name, {
              fontFamily: f.display,
              fontSize: typography.sizesPx.hero,
              color: c.text,
              bold: true,
            }),
          },
          {
            id: 'prev-title-sub',
            kind: 'paragraph',
            x: px(72),
            y: px(352),
            w: px(780),
            h: px(84),
            rotation: 0,
            layerIndex: 2,
            text: styledText(
              `${spec.variant} theme (${spec.colorMode}) • WAAPI+CSS motion (${motion.profile})`,
              {
                fontFamily: f.body,
                fontSize: typography.sizesPx.h3,
                color: c.textSecondary,
              },
            ),
          },
          {
            id: 'prev-title-rule',
            kind: 'divider',
            x: px(72),
            y: px(470),
            w: px(240),
            h: px(8),
            rotation: 0,
            layerIndex: 3,
            appearance: { stroke: c.accent, strokeWidth: 3 },
          },
        ],
        groups: [],
      },
      // 2. Content Slide
      {
        id: contentSlideId,
        name: 'Content Slide',
        background: { fill: spec.backgrounds.defaultBg },
        layers: defaultSlideLayers(contentSlideId),
        transition: motion.transitions.defaultKind,
        buildMode: 'auto',
        notes: 'Representative structured content slide.',
        hidden: false,
        elements: [
          {
            id: 'prev-content-h1',
            kind: 'heading',
            x: px(64),
            y: px(56),
            w: px(860),
            h: px(72),
            rotation: 0,
            layerIndex: 0,
            text: styledText('Structured Hierarchy & Readable Cards', {
              fontFamily: f.display,
              fontSize: typography.sizesPx.h1,
              color: c.text,
              bold: true,
            }),
          },
          {
            id: 'prev-content-card-a',
            kind: 'rounded-rect',
            x: px(64),
            y: px(156),
            w: px(548),
            h: px(440),
            rotation: 0,
            layerIndex: 1,
            appearance: {
              fill: c.surface,
              stroke: c.line,
              strokeWidth: borderWidth,
              radius: cardRadius,
            },
          },
          {
            id: 'prev-content-list-a',
            kind: 'list',
            x: px(96),
            y: px(196),
            w: px(484),
            h: px(340),
            rotation: 0,
            layerIndex: 2,
            text: styledText(
              'Consistent typography scale across all headings\nGenerous gutter spacing and safe margins\nSemantic surface and muted hierarchy tokens',
              {
                fontFamily: f.body,
                fontSize: typography.sizesPx.body,
                color: c.text,
              },
            ),
          },
          {
            id: 'prev-content-callout',
            kind: 'callout',
            x: px(644),
            y: px(156),
            w: px(572),
            h: px(440),
            rotation: 0,
            layerIndex: 3,
            appearance: {
              fill: c.surfaceElevated,
              stroke: c.accent,
              strokeWidth: 2,
              radius: cardRadius,
            },
            text: styledText(
              'WCAG 2.2 AA Contrast Verified\n\nTheme tokens remain immutable while contrast checks verify text and UI legibility.',
              {
                fontFamily: f.body,
                fontSize: typography.sizesPx.body,
                color: c.text,
              },
            ),
          },
        ],
        groups: [],
      },
      // 3. Image-Heavy Slide
      {
        id: imageSlideId,
        name: 'Image-Heavy Slide',
        background: { fill: spec.backgrounds.defaultBg },
        layers: defaultSlideLayers(imageSlideId),
        transition: motion.transitions.defaultKind,
        buildMode: 'auto',
        notes: 'Representative media & offline asset slide.',
        hidden: false,
        elements: [
          {
            id: 'prev-img-heading',
            kind: 'heading',
            x: px(64),
            y: px(56),
            w: px(460),
            h: px(96),
            rotation: 0,
            layerIndex: 0,
            text: styledText('Visual Anchor & Offline Media Frame', {
              fontFamily: f.display,
              fontSize: typography.sizesPx.h2,
              color: c.text,
              bold: true,
            }),
          },
          {
            id: 'prev-img-caption',
            kind: 'paragraph',
            x: px(64),
            y: px(176),
            w: px(440),
            h: px(160),
            rotation: 0,
            layerIndex: 1,
            text: styledText(
              'All visual media resolves via content-addressed local AssetRegistry entries with zero external dependencies.',
              {
                fontFamily: f.body,
                fontSize: typography.sizesPx.body,
                color: c.muted,
              },
            ),
          },
          {
            id: 'prev-img-thumb',
            kind: 'image',
            x: px(64),
            y: px(380),
            w: px(440),
            h: px(248),
            rotation: 0,
            layerIndex: 2,
            assetRef: { assetId: pngRecord.assetId, category: 'image' },
            imageUrl: pngDataUrl,
            fit: 'fill',
            appearance: { radius: cardRadius },
          },
          {
            id: 'prev-img-hero-slot',
            kind: 'image-slot',
            x: px(548),
            y: px(72),
            w: px(668),
            h: px(556),
            rotation: 0,
            layerIndex: 3,
            assetRef: { assetId: svgRecord.assetId, category: 'graphic' },
            imageSlot: {
              subject: `${spec.name} editorial artwork`,
              aspect: '4:3',
              status: 'missing',
              assetId: svgRecord.assetId,
              fit: 'fit',
              focalX: 0.5,
              focalY: 0.5,
            },
            appearance: { radius: cardRadius },
          },
        ],
        groups: [],
      },
      // 4. Data / Chart Slide
      {
        id: dataSlideId,
        name: 'Data & Chart Slide',
        background: { fill: spec.backgrounds.defaultBg },
        layers: defaultSlideLayers(dataSlideId),
        transition: motion.transitions.defaultKind,
        buildMode: 'auto',
        notes: 'Representative quantitative chart and KPI slide.',
        hidden: false,
        elements: [
          {
            id: 'prev-data-title',
            kind: 'heading',
            x: px(64),
            y: px(48),
            w: px(900),
            h: px(64),
            rotation: 0,
            layerIndex: 0,
            text: styledText('Quantitative Performance & Series Tokens', {
              fontFamily: f.display,
              fontSize: typography.sizesPx.h1,
              color: c.text,
              bold: true,
            }),
          },
          {
            id: 'prev-data-stat',
            kind: 'stat-card',
            x: px(64),
            y: px(140),
            w: px(360),
            h: px(220),
            rotation: 0,
            layerIndex: 1,
            appearance: {
              fill: c.surface,
              stroke: c.line,
              strokeWidth: borderWidth,
              radius: cardRadius,
            },
            text: styledText('99.4%\nDeterministic Parity Rate', {
              fontFamily: f.display,
              fontSize: typography.sizesPx.stat,
              color: c.accent,
              bold: true,
            }),
          },
          {
            id: 'prev-data-chart',
            kind: 'bar-chart',
            x: px(460),
            y: px(140),
            w: px(756),
            h: px(480),
            rotation: 0,
            layerIndex: 2,
            chartData: {
              labels: ['Q1', 'Q2', 'Q3', 'Q4'],
              series: [
                {
                  name: 'Adoption',
                  values: [42, 68, 84, 96],
                  color: c.chartPalette[0] ?? c.accent,
                },
                {
                  name: 'Retention',
                  values: [36, 54, 72, 88],
                  color: c.chartPalette[1] ?? c.accentSecondary,
                },
              ],
            },
          },
        ],
        groups: [],
      },
      // 5. Section Divider Slide
      {
        id: dividerSlideId,
        name: 'Section Divider',
        background: { fill: dividerBg },
        layers: defaultSlideLayers(dividerSlideId),
        transition: motion.transitions.chapterBreakKind,
        buildMode: 'auto',
        notes: 'Representative chapter transition divider.',
        hidden: false,
        elements: [
          {
            id: 'prev-div-numeral',
            kind: 'metric',
            x: px(120),
            y: px(180),
            w: px(220),
            h: px(110),
            rotation: 0,
            layerIndex: 0,
            text: styledText('02', {
              fontFamily: f.display,
              fontSize: typography.sizesPx.hero + 12,
              color: c.accent,
              bold: true,
            }),
          },
          {
            id: 'prev-div-title',
            kind: 'heading',
            x: px(120),
            y: px(300),
            w: px(960),
            h: px(110),
            rotation: 0,
            layerIndex: 1,
            text: styledText('Architectural Synthesis & Next Chapter', {
              fontFamily: f.display,
              fontSize: typography.sizesPx.hero,
              color: c.text,
              bold: true,
            }),
          },
          {
            id: 'prev-div-note',
            kind: 'caption',
            x: px(120),
            y: px(424),
            w: px(760),
            h: px(48),
            rotation: 0,
            layerIndex: 2,
            text: styledText(`Transition: ${motion.transitions.chapterBreakKind} (${motion.durationsMs.transition}ms)`, {
              fontFamily: f.body,
              fontSize: typography.sizesPx.body,
              color: c.muted,
            }),
          },
        ],
        groups: [],
      },
    ],
    sharing: { visibility: 'private', linkRole: 'view', updatedAt: '' },
    comments: [],
    extensions: {},
  });

  const { doc: v3PreviewDeck } = projectV4ToV3Compat(presentation);
  const slideKinds: Record<string, ThemePreviewSlideKind> = {
    [titleSlideId]: 'title',
    [contentSlideId]: 'content',
    [imageSlideId]: 'image-heavy',
    [dataSlideId]: 'data-chart',
    [dividerSlideId]: 'section-divider',
  };

  return {
    presentation,
    v3PreviewDeck,
    registry,
    slideKinds,
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Render a deterministic self-contained HTML preview of all 5 slide archetypes
 * styled directly by the compiled Theme Compiler stylesheet.
 */
export function renderThemePreviewHtml(
  compiled: CompiledThemeSystem,
  options: { slideKind?: ThemePreviewSlideKind } = {},
): string {
  const { presentation, slideKinds } = buildThemePreviewDeck(compiled);
  const slides = options.slideKind
    ? presentation.slides.filter((s) => slideKinds[s.id] === options.slideKind)
    : presentation.slides;

  const sections = slides
    .map((slide) => {
      const kind = slideKinds[slide.id] ?? 'content';
      const bg = slide.background?.fill ?? compiled.spec.colors.bg;
      const itemsHtml = slide.elements
        .map((el) => {
          const textVal = el.text?.paragraphs
            .map((p) => p.runs.map((r) => r.text).join(''))
            .join('\n');
          const content = textVal
            ? escapeHtml(textVal)
            : escapeHtml(el.chartData ? `Chart: ${el.chartData.labels.join(', ')}` : el.kind);
          return `<div class="r1-preview-el" data-kind="${escapeHtml(el.kind)}" style="position:absolute;left:${el.x}px;top:${el.y}px;width:${el.w}px;height:${el.h}px;">${content}</div>`;
        })
        .join('\n');
      return `<section class="${STAGE_BASELINE_CLASS}" data-preview-kind="${escapeHtml(kind)}" data-slide-id="${escapeHtml(slide.id)}" style="position:relative;width:${compiled.layout.stageWidth}px;height:${compiled.layout.stageHeight}px;background:${escapeHtml(bg)};overflow:hidden;margin-bottom:24px;">\n${itemsHtml}\n</section>`;
    })
    .join('\n');

  return [
    '<!doctype html>',
    `<html lang="en" data-theme-id="${escapeHtml(compiled.metadata.id)}" data-stage-width="${compiled.layout.stageWidth}" data-stage-height="${compiled.layout.stageHeight}">`,
    '<head>',
    '<meta charset="utf-8">',
    `<title>${escapeHtml(compiled.spec.name)} — Theme Preview</title>`,
    `<style>${STAGE_BASELINE_CSS}\n${compiled.stylesheetText}</style>`,
    '</head>',
    `<body style="margin:0;padding:24px;background:${escapeHtml(compiled.spec.colors.bgSecondary)};">`,
    sections,
    '</body>',
    '</html>',
  ].join('\n');
}
