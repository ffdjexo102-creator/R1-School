// ─── R1 Presentation Studio 4.0: v3 Reader & v3 -> v4 Compatibility Adapter ──
// Reads legacy v1/v2/v3 presentations using the unmodified R1 v3 schema &
// validator, adapts them losslessly into Presentation IR v4 (and provides
// backward v4 -> v3 structural projection verification).

import {
  OLDEST_SUPPORTED_SCHEMA_VERSION,
  PRESENTATION_SCHEMA_VERSION,
  PresentationSchema,
  migratePresentation,
  readSchemaVersion,
  type Presentation,
} from '../schema';
import { validatePresentation } from '../validator';
import {
  IR_V4_FORMAT_ID,
  IR_V4_MIN_PLAYER_VERSION,
  IR_V4_SCHEMA_VERSION,
  PresentationIRv4Schema,
  defaultSlideLayers,
  parsePresentationIRv4,
  type ElementV4,
  type FragmentCue,
  type PresentationIRv4,
  type SceneDefinition,
  type SlideV4,
} from './ir';
import {
  FHD_STAGE_HEIGHT,
  FHD_STAGE_WIDTH,
  PRIMARY_STAGE_HEIGHT,
  PRIMARY_STAGE_WIDTH,
  STAGE_PRESETS,
  StageConfigV4Schema,
  THEME_SPEC_V4_VERSION,
  themeV3ToSpecV4,
} from './theme-stage';

export type ReadV3Result =
  | { ok: true; sourceVersion: 1 | 2 | 3; doc: Presentation }
  | { ok: false; errors: string[] };

/**
 * Strictly parse, migrate (v1/v2 -> v3), and validate a legacy presentation
 * through the existing unmodified v3 schema & validator gates.
 */
export function readV3Presentation(raw: unknown): ReadV3Result {
  let claimedVersion: number;
  try {
    claimedVersion = readSchemaVersion(raw);
  } catch (err) {
    return {
      ok: false,
      errors: [err instanceof Error ? err.message : 'Unable to read presentation schemaVersion.'],
    };
  }

  if (claimedVersion < OLDEST_SUPPORTED_SCHEMA_VERSION) {
    return {
      ok: false,
      errors: [`Unsupported presentation schemaVersion v${claimedVersion}.`],
    };
  }
  if (claimedVersion > PRESENTATION_SCHEMA_VERSION) {
    return {
      ok: false,
      errors: [
        `Document schemaVersion v${claimedVersion} exceeds v3 reader ceiling (v${PRESENTATION_SCHEMA_VERSION}).`,
      ],
    };
  }

  let migrated: Presentation;
  try {
    migrated = migratePresentation(raw);
  } catch (err) {
    return {
      ok: false,
      errors: [err instanceof Error ? err.message : 'Invalid v1/v2/v3 presentation document.'],
    };
  }

  const check = validatePresentation(migrated);
  if (!check.valid) {
    return {
      ok: false,
      errors: check.issues.map((i) => `${i.path}: ${i.message}`),
    };
  }

  return {
    ok: true,
    sourceVersion: claimedVersion as 1 | 2 | 3,
    doc: migrated,
  };
}

function isRemoteHttpUrl(val?: string): boolean {
  return typeof val === 'string' && /^https?:\/\//i.test(val.trim());
}

function inferStageFromV3(v3Doc: Presentation) {
  const w = v3Doc.settings?.size?.w ?? PRIMARY_STAGE_WIDTH;
  const h = v3Doc.settings?.size?.h ?? PRIMARY_STAGE_HEIGHT;
  const isFhd = w === FHD_STAGE_WIDTH && h === FHD_STAGE_HEIGHT;
  const isPrimary = w === PRIMARY_STAGE_WIDTH && h === PRIMARY_STAGE_HEIGHT;
  const aspectRatio =
    Math.abs(w / h - 16 / 9) < 0.02
      ? '16:9'
      : Math.abs(w / h - 4 / 3) < 0.02
        ? '4:3'
        : Math.abs(w / h - 16 / 10) < 0.02
          ? '16:10'
          : 'custom';
  const scaleFactor = w / PRIMARY_STAGE_WIDTH;
  return StageConfigV4Schema.parse({
    width: isFhd ? STAGE_PRESETS['fhd-1080p'].width : isPrimary ? STAGE_PRESETS['hd-720p'].width : Math.round(w),
    height: isFhd ? STAGE_PRESETS['fhd-1080p'].height : isPrimary ? STAGE_PRESETS['hd-720p'].height : Math.round(h),
    aspectRatio,
    scalingMode: 'contain',
    safeAreaPx: {
      insetTop: Math.max(0, Math.round(48 * scaleFactor)),
      insetRight: Math.max(0, Math.round(64 * scaleFactor)),
      insetBottom: Math.max(0, Math.round(48 * scaleFactor)),
      insetLeft: Math.max(0, Math.round(64 * scaleFactor)),
    },
    grid: {
      columns: 12,
      gutterPx: Math.max(0, Math.round(24 * scaleFactor)),
    },
    sceneResolutionPolicy: 'auto-scale-to-stage',
  });
}

function buildFragmentsFromV3Elements(elements: ElementV4[]): FragmentCue[] {
  const sorted = [...elements].sort((a, b) => a.layerIndex - b.layerIndex);
  const cues: FragmentCue[] = [];
  let t = 0;
  for (const el of sorted) {
    const entrance = el.animation?.entrance;
    if (!entrance) continue;
    const trigger = entrance.start ?? 'onClick';
    const durMs = Math.round((entrance.duration ?? 0.45) * 1000);
    const delayMs = Math.round((entrance.delay ?? 0) * 1000);
    const timeMs = trigger === 'withPrevious' ? Math.max(0, t) : t + delayMs;
    cues.push({
      id: `frag-${el.id}`,
      index: cues.length,
      timeMs,
      trigger,
      targetElementIds: [el.id],
    });
    t = timeMs + durMs;
  }
  return cues;
}

export interface AdaptV3ToV4Result {
  doc: PresentationIRv4;
  warnings: string[];
}

/**
 * Losslessly adapt a validated v3 Presentation document into Presentation IR v4.
 * Preserves every slide, element, group, rich text run, chart/table/diagram/timeline,
 * slide.source HTML/CSS/JS, animation metadata, story, sharing, and comments.
 */
export function adaptV3ToV4(
  v3Doc: Presentation,
  options: { sourceVersion?: 1 | 2 | 3 } = {},
): AdaptV3ToV4Result {
  const warnings: string[] = [];
  const stage = inferStageFromV3(v3Doc);
  const themeSpec = themeV3ToSpecV4(v3Doc.theme);

  const slidesV4: SlideV4[] = v3Doc.slides.map((s, si) => {
    const layers = defaultSlideLayers(s.id);
    const elementsLayerId = layers.find((l) => l.kind === 'elements')?.id;

    if (isRemoteHttpUrl(s.background?.imageUrl)) {
      warnings.push(
        `slides[${si}].background.imageUrl uses a remote URL that must be localized into AssetRegistry before .r1pt packaging.`,
      );
    }

    const elementsV4: ElementV4[] = s.elements.map((el, ei) => {
      if (isRemoteHttpUrl(el.imageUrl) || isRemoteHttpUrl(el.imageSlot?.imageUrl)) {
        warnings.push(
          `slides[${si}].elements[${ei}] (${el.id}) uses a remote image URL that must be localized into AssetRegistry before .r1pt packaging.`,
        );
      }
      return {
        ...JSON.parse(JSON.stringify(el)),
        layerId: elementsLayerId,
      } as ElementV4;
    });

    let scene: SceneDefinition | undefined;
    if (s.source) {
      scene = {
        sceneId: `scene-${s.id}`,
        engine: 'r1-html',
        stageWidth: stage.width,
        stageHeight: stage.height,
        fps: 30,
        durationMs: 5000,
        source: JSON.parse(JSON.stringify(s.source)),
        requiredCapabilities: ['r1-html-scene'],
      };
    }

    const fragments = s.buildMode === 'manual' ? buildFragmentsFromV3Elements(elementsV4) : [];

    return {
      id: s.id,
      name: s.name,
      background: JSON.parse(JSON.stringify(s.background)),
      layers,
      scene,
      narrative: s.narrative ? JSON.parse(JSON.stringify(s.narrative)) : undefined,
      transition: s.transition,
      transitionDuration: s.transitionDuration,
      transitionEasing: s.transitionEasing,
      transitionOption: s.transitionOption,
      transitionSound: s.transitionSound,
      transitionSoundLoop: s.transitionSoundLoop,
      transitionSpec: {
        kind: s.transition ?? 'fade',
        runtime: 'css',
        durationMs: Math.round((s.transitionDuration ?? 0.45) * 1000),
        easing: s.transitionEasing ?? 'ease-out',
        transitionOption: s.transitionOption,
        sound: s.transitionSound,
        soundLoop: s.transitionSoundLoop,
        fallbackTransitionKind: 'fade',
      },
      buildMode: s.buildMode ?? 'auto',
      animation: {
        runtime: s.source ? 'css-only' : 'waapi-css',
        durationMs: fragments.length > 0 ? fragments[fragments.length - 1].timeMs + 500 : 0,
        reducedMotion: 'fade-only',
        fragments,
        tracks: [],
      },
      notes: s.notes ?? '',
      hidden: Boolean(s.hidden),
      elements: elementsV4,
      groups: JSON.parse(JSON.stringify(s.groups ?? [])),
    };
  });

  const irDoc = PresentationIRv4Schema.parse({
    format: IR_V4_FORMAT_ID,
    schemaVersion: IR_V4_SCHEMA_VERSION,
    minCompatiblePlayerVersion: IR_V4_MIN_PLAYER_VERSION,
    id: v3Doc.id,
    title: v3Doc.title,
    ownerId: v3Doc.ownerId ?? '',
    metadata: {
      createdAt: v3Doc.metadata?.createdAt ?? '',
      updatedAt: v3Doc.metadata?.updatedAt ?? '',
      version: v3Doc.metadata?.version ?? 1,
      migratedFromSchemaVersion: options.sourceVersion,
    },
    stage,
    theme: {
      themeId: themeSpec.id,
      specVersion: THEME_SPEC_V4_VERSION,
      inlineSpec: themeSpec,
      legacyTheme: JSON.parse(JSON.stringify(v3Doc.theme ?? {})),
    },
    assets: { manifestVersion: '1.0.0', assets: {} },
    story: v3Doc.story ? JSON.parse(JSON.stringify(v3Doc.story)) : undefined,
    settings: JSON.parse(JSON.stringify(v3Doc.settings ?? {})),
    runtime: {
      primary: 'waapi-css',
      orchestrator: 'hyperframes',
      embeddedFallback: 'css-static',
      requiredCapabilities: ['r1-ir-v4', 'waapi-css'],
      optionalCapabilities: ['hyperframes-timing'],
    },
    slides: slidesV4,
    sharing: JSON.parse(JSON.stringify(v3Doc.sharing ?? {})),
    comments: JSON.parse(JSON.stringify(v3Doc.comments ?? [])),
    extensions: {},
  });

  return { doc: irDoc, warnings };
}

/**
 * Read any supported presentation document (v1, v2, v3, or v4) into canonical
 * Presentation IR v4. Fails closed on unsupported or future versions (> 4).
 */
export function readPresentationAsV4(
  raw: unknown,
): { ok: true; doc: PresentationIRv4; adaptedFromVersion?: 1 | 2 | 3; warnings: string[] } | { ok: false; errors: string[] } {
  let version: number;
  try {
    version = readSchemaVersion(raw);
  } catch (err) {
    return { ok: false, errors: [err instanceof Error ? err.message : 'invalid presentation'] };
  }

  if (version > IR_V4_SCHEMA_VERSION) {
    return {
      ok: false,
      errors: [
        `This presentation uses format v${version}, which is newer than this R1 build supports (v${IR_V4_SCHEMA_VERSION}).`,
      ],
    };
  }

  if (version === IR_V4_SCHEMA_VERSION) {
    try {
      const parsed = parsePresentationIRv4(raw);
      return { ok: true, doc: parsed, warnings: [] };
    } catch (err) {
      return { ok: false, errors: [err instanceof Error ? err.message : 'invalid v4 presentation'] };
    }
  }

  const v3 = readV3Presentation(raw);
  if (!v3.ok) {
    return v3;
  }
  const adapted = adaptV3ToV4(v3.doc, { sourceVersion: v3.sourceVersion });
  return {
    ok: true,
    doc: adapted.doc,
    adaptedFromVersion: v3.sourceVersion,
    warnings: adapted.warnings,
  };
}

/**
 * Project Presentation IR v4 back to a valid v3 `Presentation` object for
 * backward-compatibility verification. Explicitly warns if v4-only features
 * (e.g. WAAPI tracks, HyperFrames scenes) cannot be represented in v3.
 */
export function projectV4ToV3Compat(v4Doc: PresentationIRv4): { doc: Presentation; warnings: string[] } {
  const warnings: string[] = [];

  const v3Slides = v4Doc.slides.map((s, si) => {
    if ((s.animation?.tracks?.length ?? 0) > 0) {
      warnings.push(`slides[${si}]: v4 WAAPI keyframe tracks omitted in v3 compatibility projection.`);
    }
    if (s.scene?.engine === 'hyperframes') {
      warnings.push(`slides[${si}]: HyperFrames scene timing downgraded to static/source v3 compatibility.`);
    }

    const v3Elements = s.elements.map((el) => {
      const { layerId: _layerId, assetRef: _assetRef, waapiTracks: _tracks, ...rest } = el;
      void _layerId;
      void _assetRef;
      void _tracks;
      return rest;
    });

    return {
      id: s.id,
      name: s.name,
      background: s.background,
      ...(s.scene?.source ? { source: s.scene.source } : {}),
      ...(s.narrative ? { narrative: s.narrative } : {}),
      transition: s.transitionSpec?.kind ?? s.transition,
      ...(s.transitionDuration !== undefined
        ? { transitionDuration: s.transitionDuration }
        : s.transitionSpec?.durationMs !== undefined
          ? { transitionDuration: s.transitionSpec.durationMs / 1000 }
          : {}),
      transitionEasing: s.transitionEasing ?? s.transitionSpec?.easing,
      transitionOption: s.transitionOption ?? s.transitionSpec?.transitionOption,
      transitionSound: s.transitionSound ?? s.transitionSpec?.sound,
      transitionSoundLoop: s.transitionSoundLoop ?? s.transitionSpec?.soundLoop,
      buildMode: s.buildMode,
      notes: s.notes,
      hidden: s.hidden,
      elements: v3Elements,
      groups: s.groups,
    };
  });

  const legacyTheme =
    v4Doc.theme.legacyTheme ??
    (v4Doc.theme.inlineSpec
      ? {
          name: v4Doc.theme.inlineSpec.name,
          variant: v4Doc.theme.inlineSpec.variant,
          tokens: {
            bg: v4Doc.theme.inlineSpec.colors.bg,
            surface: v4Doc.theme.inlineSpec.colors.surface,
            text: v4Doc.theme.inlineSpec.colors.text,
            muted: v4Doc.theme.inlineSpec.colors.muted,
            accent: v4Doc.theme.inlineSpec.colors.accent,
            line: v4Doc.theme.inlineSpec.colors.line,
          },
          fontPair: { ...v4Doc.theme.inlineSpec.typography.fontPair },
        }
      : {});

  const projected = PresentationSchema.parse({
    schemaVersion: PRESENTATION_SCHEMA_VERSION,
    id: v4Doc.id,
    title: v4Doc.title,
    ownerId: v4Doc.ownerId,
    metadata: {
      createdAt: v4Doc.metadata.createdAt,
      updatedAt: v4Doc.metadata.updatedAt,
      version: v4Doc.metadata.version,
    },
    theme: legacyTheme,
    ...(v4Doc.story ? { story: v4Doc.story } : {}),
    settings: v4Doc.settings,
    slides: v3Slides,
    sharing: v4Doc.sharing,
    comments: v4Doc.comments,
  });

  return { doc: projected, warnings };
}
