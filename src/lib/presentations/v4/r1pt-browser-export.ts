// ─── R1 Presentation Studio 4.0: Browser-Safe Studio <-> .r1pt Package Bridge ───
// Pure client/browser `.r1pt` exporter, offline readiness auditor, and verified
// `.r1pt` -> Studio v3 importer with ZERO `node:*` imports.
// Produces packages bit-compatible with Phase 5 `exportPresentationToR1pt` and
// validated through `verifyAndExtractR1ptInBrowser` + Phase 1–6 security gates.

import JSZip from 'jszip';
import { inspectRasterImage } from '@/lib/files/image-magic';
import {
  customCodeScope,
  sanitizeCustomCode,
  sanitizeSlideSource,
  slideSourceScope,
} from '../custom-code';
import type { Presentation } from '../schema';
import { validatePresentation } from '../validator';
import {
  AssetRegistry,
  LocalAssetManifestSchema,
  auditPresentationAssets,
  inspectAssetBinary,
  type AssetRecord,
  type AssetRef,
} from './asset-registry';
import { canonicalizeJsonBytes, sha256Hex } from './canonical-json';
import {
  PROVISIONED_FONT_PACKS,
  detectArabicScript,
  registerProvisionedFonts,
  type ProvisionedFontPackEntry,
} from './font-packs';
import {
  PresentationIRv4Schema,
  stripSharingSecretsV4,
  validatePresentationIRv4,
  type PresentationIRv4,
} from './ir';
import {
  R1PT_CHOREOGRAPHY_PATH,
  R1PT_DETERMINISTIC_ZIP_DATE,
  R1PT_FONT_LICENSES_PATH,
  R1PT_INTEGRITY_PATH,
  R1PT_MANIFEST_PATH,
  R1PT_MIME_TYPE,
  R1PT_MIMETYPE_PATH,
  R1PT_PRESENTATION_IR_PATH,
  R1PT_THEME_BRIEF_PATH,
  R1PT_THEME_CSS_PATH,
  R1PT_THEME_PATH,
  R1PT_TIMELINE_PATH,
  buildCanonicalR1ptManifest,
  r1ptFilename,
  type PackageFilePayload,
  type R1ptManifest,
} from './package-contract';
import { collectPackageFonts, type R1ptFontLicensesManifest } from './r1pt-font-packager';
import {
  R1ptCompiledThemeArtifactSchema,
  R1ptIntegrityArtifactSchema,
  R1ptTimelineArtifactSchema,
  createDefaultR1ptTrustStore,
  type R1ptCompiledThemeArtifact,
  type R1ptIntegrityArtifact,
  type R1ptTimelineArtifact,
} from './r1pt-trust-and-sandbox';
import {
  verifyAndExtractR1ptInBrowser,
  type VerifiedOfflineR1ptBundle,
} from './r1pt-web-verifier';
import { scanOfflinePayloadSafety } from './r1pt-zip-audit';
import { compileThemeV4Safe } from './theme-compiler';
import {
  StageConfigV4Schema,
  adaptLegacyThemeV3,
  type CompiledThemeSystem,
  type StageConfigV4,
  type ThemeSpecV4,
} from './theme-stage';
import { compilePresentationTimeline, type PresentationTimeline } from './timeline-engine';
import { projectV4ToV3Compat, readPresentationAsV4 } from './v3-adapter';

// ─── Module-Level Font Cache (keeps offline exports working cleanly) ─────────

const cachedFontBytes = new Map<string, Uint8Array>();
const cachedLicenseTexts = new Map<string, string>();

// ─── URL Classification & Binary Image Helpers ────────────────────────────────

function isExternalRemoteUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (/^\/\/[a-z0-9.-]/i.test(trimmed)) return true;
  if (!/^https?:\/\//i.test(trimmed)) return false;
  if (typeof window !== 'undefined' && window.location?.origin) {
    try {
      return new URL(trimmed).origin !== window.location.origin;
    } catch {
      return true;
    }
  }
  return true;
}

function isLocalizableUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('./') ||
    trimmed.startsWith('../') ||
    (/^https?:\/\//i.test(trimmed) && !isExternalRemoteUrl(trimmed))
  );
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function bytesToBase64String(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.byteLength));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function parseDataUrlImage(dataUrl: string): { mimeType: string; bytes: Uint8Array } | null {
  const commaIdx = dataUrl.indexOf(',');
  if (!dataUrl.startsWith('data:') || commaIdx < 5) return null;
  const header = dataUrl.slice(5, commaIdx);
  const payload = dataUrl.slice(commaIdx + 1);
  const parts = header.split(';').map((p) => p.trim().toLowerCase());
  const rawMime = parts[0] || 'image/png';
  const isBase64 = parts.includes('base64');
  const bytes = isBase64
    ? decodeBase64ToBytes(payload)
    : new TextEncoder().encode(decodeURIComponent(payload));
  return { mimeType: rawMime, bytes };
}

function inferMimeFromBytesOrHeader(
  bytes: Uint8Array,
  headerMime?: string,
  options: { allowMedia?: boolean } = {},
): { mimeType: string; ext: string } | null {
  const raster = inspectRasterImage(bytes, { mimeType: headerMime });
  if (raster.ok) {
    return { mimeType: raster.mimeType, ext: raster.extension };
  }
  const svgCheck = inspectAssetBinary(bytes, 'image/svg+xml', 'graphic.svg');
  if (svgCheck.ok) return { mimeType: 'image/svg+xml', ext: 'svg' };

  if (options.allowMedia) {
    const cleanHeader = headerMime ? headerMime.split(';')[0].trim().toLowerCase() : undefined;
    const mediaCheck = inspectAssetBinary(bytes, cleanHeader, undefined);
    if (mediaCheck.ok && (mediaCheck.category === 'audio' || mediaCheck.category === 'video')) {
      return { mimeType: mediaCheck.mimeType, ext: mediaCheck.extension };
    }
  }

  if (headerMime && headerMime.startsWith('image/')) {
    const clean = headerMime.split(';')[0].trim().toLowerCase();
    const check = inspectAssetBinary(bytes, clean, 'asset');
    if (check.ok) {
      const ext = clean.includes('png')
        ? 'png'
        : clean.includes('jpeg') || clean.includes('jpg')
          ? 'jpg'
          : clean.includes('webp')
            ? 'webp'
            : clean.includes('gif')
              ? 'gif'
              : 'svg';
      return { mimeType: clean, ext };
    }
  }
  return null;
}

async function inlineLocalHtmlImages(
  html: string,
  fetchLocal: (url: string) => Promise<{ bytes: Uint8Array; mimeType?: string } | null>,
): Promise<string> {
  if (!html || !html.includes('<img')) return html;
  const imgSrcRe = /(<img\b[^>]*?\bsrc\s*=\s*["'])([^"']+)(["'][^>]*>)/gi;
  const matches = [...html.matchAll(imgSrcRe)];
  if (matches.length === 0) return html;
  let out = '';
  let lastIndex = 0;
  for (const m of matches) {
    const idx = m.index ?? 0;
    const rawUrl = (m[2] ?? '').trim();
    out += html.slice(lastIndex, idx);
    lastIndex = idx + m[0].length;
    if (rawUrl && !rawUrl.startsWith('data:') && isLocalizableUrl(rawUrl)) {
      const fetched = await fetchLocal(rawUrl).catch(() => null);
      if (fetched && fetched.bytes.byteLength > 0 && fetched.bytes.byteLength <= 2_000_000) {
        const mime = inferMimeFromBytesOrHeader(fetched.bytes, fetched.mimeType);
        if (mime && mime.mimeType !== 'image/svg+xml') {
          const b64 = bytesToBase64String(fetched.bytes);
          out += `${m[1]}data:${mime.mimeType};base64,${b64}${m[3]}`;
          continue;
        }
      }
    }
    out += m[0];
  }
  out += html.slice(lastIndex);
  return out;
}

// ─── Synchronous Studio Offline Readiness Audit ───────────────────────────────

export interface StudioDeckOfflineReadiness {
  readonly slideCount: number;
  readonly visibleSlideCount: number;
  readonly stageWidth: number;
  readonly stageHeight: number;
  readonly isRtl: boolean;
  readonly embeddedDataImages: number;
  readonly blobImages: number;
  readonly sameOriginImages: number;
  readonly remoteUrls: readonly string[];
  readonly referencedFontFamilies: readonly string[];
  readonly provisionedFonts: readonly ProvisionedFontPackEntry[];
  readonly readyForOfflineExport: boolean;
}

export function auditStudioDeckOfflineReadiness(doc: Presentation): StudioDeckOfflineReadiness {
  let embeddedDataImages = 0;
  let blobImages = 0;
  let sameOriginImages = 0;
  const remoteUrls: string[] = [];
  const fonts = new Set<string>();
  let isRtl = detectArabicScript(doc.title) || detectArabicScript(doc.story?.topic);

  if (doc.theme?.fontPair?.display) fonts.add(doc.theme.fontPair.display);
  if (doc.theme?.fontPair?.body) fonts.add(doc.theme.fontPair.body);

  const classifyUrl = (url: unknown) => {
    if (typeof url !== 'string' || !url.trim()) return;
    const t = url.trim();
    if (t.startsWith('data:')) embeddedDataImages += 1;
    else if (t.startsWith('blob:')) blobImages += 1;
    else if (isExternalRemoteUrl(t)) {
      if (!remoteUrls.includes(t)) remoteUrls.push(t);
    } else if (isLocalizableUrl(t)) {
      sameOriginImages += 1;
    }
  };

  const scanHtmlImages = (html?: string) => {
    if (!html) return;
    const re = /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      const url = m[1] ?? m[2];
      if (url) classifyUrl(url);
    }
  };

  for (const slide of doc.slides) {
    if (!isRtl && (detectArabicScript(slide.name) || detectArabicScript(slide.notes))) {
      isRtl = true;
    }
    classifyUrl(slide.background?.imageUrl);
    scanHtmlImages(slide.source?.html);
    for (const el of slide.elements) {
      classifyUrl(el.imageUrl);
      classifyUrl(el.imageSlot?.imageUrl);
      if (el.kind === 'html') {
        scanHtmlImages(el.code?.html);
      }
      if (el.text) {
        for (const p of el.text.paragraphs) {
          for (const r of p.runs) {
            if (r.fontFamily) fonts.add(r.fontFamily);
            if (!isRtl && detectArabicScript(r.text)) isRtl = true;
          }
        }
      }
    }
  }

  return {
    slideCount: doc.slides.length,
    visibleSlideCount: doc.slides.filter((s) => !s.hidden).length,
    stageWidth: doc.settings?.size?.w ?? 1280,
    stageHeight: doc.settings?.size?.h ?? 720,
    isRtl,
    embeddedDataImages,
    blobImages,
    sameOriginImages,
    remoteUrls,
    referencedFontFamilies: [...fonts],
    provisionedFonts: PROVISIONED_FONT_PACKS,
    readyForOfflineExport: remoteUrls.length === 0,
  };
}

// ─── Browser-Safe .r1pt Exporter ──────────────────────────────────────────────

export interface BrowserExportR1ptInput {
  presentation: Presentation | PresentationIRv4 | unknown;
  stage?: StageConfigV4;
  rtl?: boolean;
  reducedMotion?: boolean;
  deterministicTimestamp?: string;
  stripUnresolvedRemoteImages?: boolean;
  fetchUrl?: (url: string) => Promise<{ bytes: Uint8Array; mimeType?: string } | null>;
  readFontBytes?: (entry: ProvisionedFontPackEntry) => Promise<Uint8Array | null> | Uint8Array | null;
  readLicenseText?: (licensePublicPath: string) => Promise<string | null> | string | null;
}

export type BrowserExportR1ptResult =
  | {
      readonly ok: true;
      readonly buffer: Uint8Array;
      readonly filename: string;
      readonly packageSha256: string;
      readonly manifest: R1ptManifest;
      readonly presentation: PresentationIRv4;
      readonly compiledTheme: CompiledThemeSystem;
      readonly timeline: PresentationTimeline;
      readonly integrityArtifact: R1ptIntegrityArtifact;
      readonly fontLicenses: R1ptFontLicensesManifest;
      readonly signingStatus: 'unsigned-local';
      readonly embeddedAssetCount: number;
      readonly embeddedFontCount: number;
      readonly warnings: readonly string[];
      readonly verification: Extract<Awaited<ReturnType<typeof verifyAndExtractR1ptInBrowser>>, { ok: true }>;
    }
  | {
      readonly ok: false;
      readonly stage: string;
      readonly code: string;
      readonly error: string;
      readonly errors?: readonly string[];
    };

async function loadBrowserProvisionedFonts(
  readFontBytes?: BrowserExportR1ptInput['readFontBytes'],
  readLicenseText?: BrowserExportR1ptInput['readLicenseText'],
): Promise<{
  bytesById: Map<string, Uint8Array>;
  licenseByPath: Map<string, string>;
}> {
  const bytesById = new Map<string, Uint8Array>();
  const licenseByPath = new Map<string, string>();

  for (const entry of PROVISIONED_FONT_PACKS) {
    let bytes = cachedFontBytes.get(entry.id);
    if (!bytes) {
      if (readFontBytes) {
        const custom = await readFontBytes(entry);
        if (custom) bytes = custom;
      } else if (typeof globalThis.fetch === 'function') {
        try {
          const res = await globalThis.fetch(entry.publicPath);
          if (res.ok) bytes = new Uint8Array(await res.arrayBuffer());
        } catch {
          // Offline without cached fonts -> handled cleanly by strictRequiredFonts: false
        }
      }
      if (bytes) cachedFontBytes.set(entry.id, bytes);
    }
    if (bytes) bytesById.set(entry.id, bytes);

    if (!licenseByPath.has(entry.licensePublicPath)) {
      let lic = cachedLicenseTexts.get(entry.licensePublicPath);
      if (!lic) {
        if (readLicenseText) {
          const customLic = await readLicenseText(entry.licensePublicPath);
          if (customLic) lic = customLic;
        } else if (typeof globalThis.fetch === 'function') {
          try {
            const res = await globalThis.fetch(entry.licensePublicPath);
            if (res.ok) lic = await res.text();
          } catch {
            // Optional fallback handled below
          }
        }
        if (lic) cachedLicenseTexts.set(entry.licensePublicPath, lic);
      }
      if (lic) licenseByPath.set(entry.licensePublicPath, lic);
    }
  }

  return { bytesById, licenseByPath };
}

function buildThemeArtifact(compiled: CompiledThemeSystem): R1ptCompiledThemeArtifact {
  return R1ptCompiledThemeArtifactSchema.parse({
    schemaVersion: '1.0.0',
    compilerVersion: compiled.metadata.compilerVersion,
    themeId: compiled.metadata.id,
    contentHash: compiled.contentHash,
    spec: compiled.spec,
    metadata: compiled.metadata as unknown as Record<string, unknown>,
    tokens: compiled.tokens as unknown as Record<string, unknown>,
    typography: compiled.typography as unknown as Record<string, unknown>,
    layout: compiled.layout as unknown as Record<string, unknown>,
    motion: compiled.motion as unknown as Record<string, unknown>,
    contrast: compiled.contrast as unknown as Record<string, unknown>,
  });
}

function buildTimelineArtifact(timeline: PresentationTimeline): R1ptTimelineArtifact {
  const serializableSlides = timeline.slides.map((s) => {
    const { evaluateAt: _eval, ...serializableTransition } = s.transition;
    void _eval;
    return {
      ...s,
      transition: serializableTransition,
    } as unknown as Record<string, unknown>;
  });

  return R1ptTimelineArtifactSchema.parse({
    schemaVersion: '1.0.0',
    presentationId: timeline.presentationId,
    totalDurationMs: timeline.totalDurationMs,
    stage: {
      width: timeline.stage.width,
      height: timeline.stage.height,
    },
    motion: timeline.motion as unknown as Record<string, unknown>,
    slides: serializableSlides,
  });
}

function buildChoreographyArtifact(
  doc: PresentationIRv4,
  timeline: PresentationTimeline,
): Record<string, unknown> {
  return {
    schemaVersion: '1.0.0',
    presentationId: doc.id,
    motionProfile: timeline.motion.profile,
    slides: doc.slides.map((s, idx) => {
      const ts = timeline.slides.find((entry) => entry.slideId === s.id);
      return {
        slideIndex: idx,
        slideId: s.id,
        transition: s.transitionSpec ?? {
          kind: s.transition,
          runtime: 'css',
          durationMs: Math.round((s.transitionDuration ?? 0.45) * 1000),
          easing: s.transitionEasing ?? 'ease-out',
          fallbackTransitionKind: 'fade',
        },
        fragments: s.animation?.fragments ?? [],
        tracks: s.animation?.tracks ?? [],
        compiledDurationMs: ts?.durationMs ?? s.animation?.durationMs ?? 0,
      };
    }),
  };
}

/**
 * Package a Studio v3 `Presentation` (or `PresentationIRv4`) entirely inside
 * the browser/Electron renderer with zero Node APIs, localizing embedded/same-origin
 * images and verified SIL OFL 1.1 fonts into a deterministic `.r1pt` ZIP archive.
 */
export async function exportPresentationToR1ptBrowser(
  input: BrowserExportR1ptInput,
): Promise<BrowserExportR1ptResult> {
  const warnings: string[] = [];

  const adapted = readPresentationAsV4(input.presentation);
  if (!adapted.ok) {
    return {
      ok: false,
      stage: 'input-adaptation',
      code: 'invalid_presentation',
      error: adapted.errors[0] ?? 'Presentation could not be parsed.',
      errors: adapted.errors,
    };
  }

  let workingDoc = stripSharingSecretsV4(adapted.doc);
  if (input.stage) {
    const parsedStage = StageConfigV4Schema.parse(input.stage);
    workingDoc = {
      ...workingDoc,
      stage: parsedStage,
      settings: {
        ...workingDoc.settings,
        size: { w: parsedStage.width, h: parsedStage.height },
      },
    };
  }

  const timestamp =
    input.deterministicTimestamp?.trim() ||
    workingDoc.metadata.updatedAt?.trim() ||
    workingDoc.metadata.createdAt?.trim() ||
    '2026-12-07T00:00:00.000Z';

  // Localize data:/blob:/same-origin images into AssetRegistry before validation
  const registry = new AssetRegistry();
  const assetRecords = new Map<string, AssetRecord>();
  const assetBinaries = new Map<string, Uint8Array>();

  const fetchLocalAsset = async (
    rawUrl: string,
  ): Promise<{ bytes: Uint8Array; mimeType?: string } | null> => {
    if (input.fetchUrl) {
      return input.fetchUrl(rawUrl);
    }
    if (typeof globalThis.fetch === 'function') {
      const res = await globalThis.fetch(rawUrl);
      if (!res.ok) return null;
      return {
        bytes: new Uint8Array(await res.arrayBuffer()),
        mimeType: res.headers.get('content-type') ?? undefined,
      };
    }
    return null;
  };

  const localizeImageUrl = async (
    rawUrl: string,
    locationLabel: string,
    options: { allowMedia?: boolean } = {},
  ): Promise<{ ok: true; ref: AssetRef; mimeType: string } | { ok: false; code: string; error: string }> => {
    let rawBytes: Uint8Array | null = null;
    let hintMime: string | undefined;

    if (rawUrl.startsWith('data:')) {
      const parsed = parseDataUrlImage(rawUrl);
      if (!parsed) {
        return {
          ok: false,
          code: 'invalid_asset',
          error: `${locationLabel}: malformed inline data image URI.`,
        };
      }
      rawBytes = parsed.bytes;
      hintMime = parsed.mimeType;
    } else if (isLocalizableUrl(rawUrl)) {
      if (input.fetchUrl) {
        const fetched = await input.fetchUrl(rawUrl);
        if (fetched) {
          rawBytes = fetched.bytes;
          hintMime = fetched.mimeType;
        }
      } else if (typeof globalThis.fetch === 'function') {
        try {
          const res = await globalThis.fetch(rawUrl);
          if (!res.ok) {
            return {
              ok: false,
              code: 'asset_fetch_failed',
              error: `${locationLabel}: unable to fetch local/same-origin asset (${res.status}).`,
            };
          }
          rawBytes = new Uint8Array(await res.arrayBuffer());
          hintMime = res.headers.get('content-type') ?? undefined;
        } catch (err) {
          return {
            ok: false,
            code: 'asset_fetch_failed',
            error: `${locationLabel}: ${err instanceof Error ? err.message : 'failed loading asset'}`,
          };
        }
      }
    } else {
      return {
        ok: false,
        code: 'unresolved_remote_url',
        error: `${locationLabel} references external URL "${rawUrl}". Embed the image locally or enable remote URL stripping for strict offline export.`,
      };
    }

    if (!rawBytes || rawBytes.byteLength === 0) {
      return {
        ok: false,
        code: 'invalid_asset',
        error: `${locationLabel}: empty asset payload.`,
      };
    }

    const detected = inferMimeFromBytesOrHeader(rawBytes, hintMime, { allowMedia: options.allowMedia });
    if (!detected) {
      return {
        ok: false,
        code: 'invalid_asset',
        error: `${locationLabel}: unrecognized or corrupt binary asset header.`,
      };
    }

    const rec = registry.register({
      bytes: rawBytes,
      declaredMime: detected.mimeType,
      filename: `${locationLabel.replace(/[^a-z0-9_-]+/gi, '-')}.${detected.ext}`,
      sourceOrigin: 'embedded',
    });
    assetRecords.set(rec.assetId, rec);
    assetBinaries.set(rec.assetId, rawBytes);
    return {
      ok: true,
      ref: { assetId: rec.assetId, category: rec.category },
      mimeType: detected.mimeType,
    };
  };

  const defaultBgFill =
    workingDoc.theme.inlineSpec?.colors.bg ??
    workingDoc.theme.legacyTheme?.tokens?.bg ??
    '#ffffff';

  const localizedSlides: PresentationIRv4['slides'] = [];
  for (let si = 0; si < workingDoc.slides.length; si += 1) {
    const slide = workingDoc.slides[si];
    const background = slide.background
      ? { ...slide.background, fill: slide.background.fill || defaultBgFill }
      : { fill: defaultBgFill };
    let backgroundAssetRef = slide.backgroundAssetRef;

    if (!backgroundAssetRef && background.imageUrl) {
      if (isExternalRemoteUrl(background.imageUrl) && input.stripUnresolvedRemoteImages) {
        warnings.push(`slides[${si}]: stripped unresolved remote background image (${background.imageUrl}).`);
        delete background.imageUrl;
      } else {
        const loc = await localizeImageUrl(background.imageUrl, `slides-${si}-bg`);
        if (!loc.ok) {
          return { ok: false, stage: 'asset-collection', code: loc.code, error: loc.error };
        }
        backgroundAssetRef = loc.ref;
        delete background.imageUrl;
      }
    }

    let nextScene = slide.scene;
    if (nextScene?.source?.html) {
      const nextSceneHtml = await inlineLocalHtmlImages(nextScene.source.html, fetchLocalAsset);
      if (nextSceneHtml !== nextScene.source.html) {
        nextScene = {
          ...nextScene,
          source: {
            ...nextScene.source,
            html: nextSceneHtml,
          },
        };
      }
    }

    const nextElements: PresentationIRv4['slides'][number]['elements'] = [];
    for (let ei = 0; ei < slide.elements.length; ei += 1) {
      const el = { ...slide.elements[ei] };
      if (el.kind === 'html' && el.code?.html) {
        const nextCodeHtml = await inlineLocalHtmlImages(el.code.html, fetchLocalAsset);
        if (nextCodeHtml !== el.code.html) {
          el.code = { ...el.code, html: nextCodeHtml };
        }
      }
      if (!el.assetRef && el.imageUrl) {
        if (isExternalRemoteUrl(el.imageUrl) && input.stripUnresolvedRemoteImages) {
          warnings.push(`slides[${si}].elements[${ei}] (${el.id}): stripped remote imageUrl (${el.imageUrl}).`);
          delete el.imageUrl;
        } else {
          const allowMedia = el.kind === 'media-frame';
          const loc = await localizeImageUrl(el.imageUrl, `slides-${si}-${el.id}`, { allowMedia });
          if (!loc.ok) {
            return { ok: false, stage: 'asset-collection', code: loc.code, error: loc.error };
          }
          el.assetRef = loc.ref;
          if (loc.ref.category === 'video' || loc.ref.category === 'audio') {
            const existingMeta = (el.metadata && typeof el.metadata === 'object' ? el.metadata : {}) as Record<string, unknown>;
            const existingMedia = (existingMeta.media && typeof existingMeta.media === 'object' ? existingMeta.media : {}) as Record<string, unknown>;
            el.metadata = {
              ...existingMeta,
              media: {
                ...existingMedia,
                kind: loc.ref.category,
                mimeType: loc.mimeType,
              },
            };
          }
          delete el.imageUrl;
        }
      }
      if (el.imageSlot?.imageUrl) {
        if (isExternalRemoteUrl(el.imageSlot.imageUrl) && input.stripUnresolvedRemoteImages) {
          warnings.push(`slides[${si}].elements[${ei}].imageSlot: stripped remote URL.`);
          el.imageSlot = { ...el.imageSlot, status: 'missing' };
          delete el.imageSlot.imageUrl;
        } else {
          const loc = await localizeImageUrl(el.imageSlot.imageUrl, `slides-${si}-${el.id}-slot`);
          if (!loc.ok) {
            return { ok: false, stage: 'asset-collection', code: loc.code, error: loc.error };
          }
          el.assetRef = loc.ref;
          el.imageSlot = { ...el.imageSlot, assetId: loc.ref.assetId, status: 'filled' };
          delete el.imageSlot.imageUrl;
        }
      }
      nextElements.push(el);
    }

    localizedSlides.push({
      ...slide,
      ...(nextScene ? { scene: nextScene } : {}),
      background,
      backgroundAssetRef,
      elements: nextElements,
    });
  }

  workingDoc = {
    ...workingDoc,
    slides: localizedSlides,
  };

  // Load and register all available verified SIL OFL 1.1 offline fonts
  const { bytesById, licenseByPath } = await loadBrowserProvisionedFonts(
    input.readFontBytes,
    input.readLicenseText,
  );
  const loadedFontPacks = registerProvisionedFonts(
    registry,
    (entry) => bytesById.get(entry.id) ?? null,
    {
      scripts: ['latin', 'arabic'],
      readLicenseText: (licPath) => licenseByPath.get(licPath) ?? null,
    },
  );

  const baseThemeSpec: ThemeSpecV4 =
    workingDoc.theme.inlineSpec ??
    adaptLegacyThemeV3(workingDoc.theme.legacyTheme ?? { name: 'R1 Editorial' }).spec;

  const fontAssetsToPackage =
    loadedFontPacks.descriptors.length > 0
      ? [...loadedFontPacks.descriptors]
      : baseThemeSpec.typography.fontAssets;

  const fontCollection = collectPackageFonts({
    themeSpec: {
      ...baseThemeSpec,
      typography: {
        ...baseThemeSpec.typography,
        fontAssets: fontAssetsToPackage,
      },
    },
    registry,
    generatedAt: timestamp,
    fontNoticeTexts: loadedFontPacks.noticeTexts,
    strictRequiredFonts: false,
  });
  if (!fontCollection.ok) {
    const first = fontCollection.errors[0];
    return {
      ok: false,
      stage: 'font-collection',
      code: first?.code ?? 'font_collection_failed',
      error: first?.message ?? 'Font collection failed.',
    };
  }
  warnings.push(...fontCollection.warnings);

  for (const fontRec of fontCollection.embeddedRecords) {
    const fBytes = registry.getBytes(fontRec.assetId);
    if (fBytes) {
      assetRecords.set(fontRec.assetId, fontRec);
      assetBinaries.set(fontRec.assetId, fBytes);
    }
  }

  const themeCompileRes = compileThemeV4Safe(
    {
      ...baseThemeSpec,
      typography: {
        ...baseThemeSpec.typography,
        fontAssets: [...fontCollection.packagedFontAssets],
      },
    },
    {
      stage: workingDoc.stage,
      includeFontFaces: false,
    },
  );
  if (!themeCompileRes.ok) {
    return {
      ok: false,
      stage: 'theme-compilation',
      code: themeCompileRes.errors[0]?.code ?? 'theme_compile_failed',
      error: themeCompileRes.errors[0]?.message ?? 'Theme compilation failed.',
      errors: themeCompileRes.errors.map((e) => `${e.path}: ${e.message}`),
    };
  }
  const compiledTheme = themeCompileRes.artifacts;

  const timeline = compilePresentationTimeline(workingDoc, compiledTheme, {
    rtl: input.rtl,
    reducedMotion: input.reducedMotion,
  });

  const sortedAssetIds = [...assetRecords.keys()].sort();
  const packageAssetsObj: Record<string, AssetRecord> = {};
  for (const aid of sortedAssetIds) {
    packageAssetsObj[aid] = assetRecords.get(aid)!;
  }

  const finalPresentation = PresentationIRv4Schema.parse({
    ...workingDoc,
    metadata: {
      ...workingDoc.metadata,
      createdAt: workingDoc.metadata.createdAt || timestamp,
      updatedAt: workingDoc.metadata.updatedAt || timestamp,
    },
    theme: {
      themeId: compiledTheme.metadata.id,
      specVersion: compiledTheme.spec.specVersion,
      inlineSpec: compiledTheme.spec,
      legacyTheme: workingDoc.theme.legacyTheme,
    },
    assets: LocalAssetManifestSchema.parse({
      manifestVersion: '1.0.0',
      assets: packageAssetsObj,
    }),
  });

  const postIrCheck = validatePresentationIRv4(finalPresentation, { strictAssetRefs: true });
  if (!postIrCheck.valid) {
    return {
      ok: false,
      stage: 'validation',
      code: 'invalid_ir',
      error: postIrCheck.issues[0]?.message ?? 'IR v4 validation failed.',
      errors: postIrCheck.issues.map((i) => `${i.path}: ${i.message}`),
    };
  }

  const assetAudit = auditPresentationAssets(finalPresentation, registry);
  if (!assetAudit.readyForPackaging) {
    return {
      ok: false,
      stage: 'asset-collection',
      code: assetAudit.issues.find((i) => i.severity === 'error')?.code ?? 'invalid_asset',
      error:
        assetAudit.issues.find((i) => i.severity === 'error')?.message ??
        'Final asset packaging audit failed.',
      errors: assetAudit.issues.map((i) => `${i.path}: ${i.message}`),
    };
  }

  const mimetypeBytes = new TextEncoder().encode(R1PT_MIME_TYPE);
  const irBytes = canonicalizeJsonBytes(finalPresentation);
  const themeBytes = canonicalizeJsonBytes(buildThemeArtifact(compiledTheme));
  const themeCssBytes = new TextEncoder().encode(compiledTheme.stylesheetText);
  const frameMarkdownBytes = new TextEncoder().encode(compiledTheme.frameMarkdown);
  const timelineBytes = canonicalizeJsonBytes(buildTimelineArtifact(timeline));
  const choreographyBytes = canonicalizeJsonBytes(buildChoreographyArtifact(finalPresentation, timeline));
  const fontLicensesFile = fontCollection.licenseFiles.find(
    (f) => f.path === R1PT_FONT_LICENSES_PATH,
  )!;

  const assetDigests: R1ptIntegrityArtifact['assetDigests'] = {};
  for (const aid of sortedAssetIds) {
    const rec = assetRecords.get(aid)!;
    assetDigests[aid] = {
      path: rec.packagePath,
      sha256: rec.sha256,
      byteLength: rec.byteLength,
      mimeType: rec.mimeType,
      category: rec.category,
    };
  }

  const integrityArtifact = R1ptIntegrityArtifactSchema.parse({
    schemaVersion: '1.0.0',
    algorithm: 'sha256',
    generatedAt: timestamp,
    presentationId: finalPresentation.id,
    irSha256: sha256Hex(irBytes),
    themeSha256: sha256Hex(themeBytes),
    themeCssSha256: sha256Hex(themeCssBytes),
    timelineSha256: sha256Hex(timelineBytes),
    fontLicensesSha256: sha256Hex(fontLicensesFile.bytes),
    assetDigests,
    fontLicenseCount: fontCollection.licenseManifest.fonts.length,
    offlineReady: true,
  });
  const integrityBytes = canonicalizeJsonBytes(integrityArtifact);

  const payloadFiles: PackageFilePayload[] = [
    { path: R1PT_MIMETYPE_PATH, bytes: mimetypeBytes, mimeType: 'text/plain', role: 'mimetype' },
    { path: R1PT_PRESENTATION_IR_PATH, bytes: irBytes, mimeType: 'application/json', role: 'ir' },
    { path: R1PT_THEME_PATH, bytes: themeBytes, mimeType: 'application/json', role: 'theme' },
    { path: R1PT_THEME_CSS_PATH, bytes: themeCssBytes, mimeType: 'text/css', role: 'theme' },
    { path: R1PT_THEME_BRIEF_PATH, bytes: frameMarkdownBytes, mimeType: 'text/markdown', role: 'theme' },
    { path: R1PT_TIMELINE_PATH, bytes: timelineBytes, mimeType: 'application/json', role: 'timeline' },
    { path: R1PT_CHOREOGRAPHY_PATH, bytes: choreographyBytes, mimeType: 'application/json', role: 'timeline' },
    { path: R1PT_INTEGRITY_PATH, bytes: integrityBytes, mimeType: 'application/json', role: 'integrity' },
    ...fontCollection.licenseFiles,
  ];

  for (const aid of sortedAssetIds) {
    const rec = assetRecords.get(aid)!;
    const bin = assetBinaries.get(aid)!;
    payloadFiles.push({
      path: rec.packagePath,
      bytes: bin,
      mimeType: rec.mimeType,
      role: 'asset',
    });
  }

  for (const pf of payloadFiles) {
    const safety = scanOfflinePayloadSafety(pf.path, pf.bytes, pf.role);
    if (!safety.ok) {
      return { ok: false, stage: 'integrity', code: 'unsafe_payload', error: safety.error };
    }
  }

  const canonical = buildCanonicalR1ptManifest({
    createdAt: finalPresentation.metadata.createdAt || timestamp,
    updatedAt: finalPresentation.metadata.updatedAt || timestamp,
    presentation: {
      id: finalPresentation.id,
      title: finalPresentation.title,
      slideCount: finalPresentation.slides.length,
      stage: {
        width: finalPresentation.stage.width,
        height: finalPresentation.stage.height,
        aspectRatio: finalPresentation.stage.aspectRatio,
      },
    },
    runtime: finalPresentation.runtime,
    entrypoints: {
      ir: R1PT_PRESENTATION_IR_PATH,
      theme: R1PT_THEME_PATH,
      themeCss: R1PT_THEME_CSS_PATH,
      themeBrief: R1PT_THEME_BRIEF_PATH,
      timeline: R1PT_TIMELINE_PATH,
      choreography: R1PT_CHOREOGRAPHY_PATH,
      integrity: R1PT_INTEGRITY_PATH,
      fontLicenses: R1PT_FONT_LICENSES_PATH,
    },
    files: payloadFiles,
  });

  const zip = new JSZip();
  const payloadByPath = new Map(payloadFiles.map((f) => [f.path, f]));
  zip.file(R1PT_MIMETYPE_PATH, mimetypeBytes, {
    compression: 'STORE',
    createFolders: false,
    date: R1PT_DETERMINISTIC_ZIP_DATE,
  });
  for (const mf of canonical.manifest.files) {
    if (mf.path === R1PT_MIMETYPE_PATH) continue;
    const pf = payloadByPath.get(mf.path)!;
    const useStore = pf.role === 'asset' || pf.role === 'thumbnail';
    zip.file(pf.path, pf.bytes, {
      compression: useStore ? 'STORE' : 'DEFLATE',
      ...(useStore ? {} : { compressionOptions: { level: 6 } }),
      createFolders: false,
      date: R1PT_DETERMINISTIC_ZIP_DATE,
    });
  }
  zip.file(R1PT_MANIFEST_PATH, canonical.canonicalBytes, {
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
    createFolders: false,
    date: R1PT_DETERMINISTIC_ZIP_DATE,
  });
  for (const entry of Object.values(zip.files)) {
    entry.date = R1PT_DETERMINISTIC_ZIP_DATE;
  }

  const buffer = await zip.generateAsync({ type: 'uint8array', platform: 'UNIX' });
  const verification = await verifyAndExtractR1ptInBrowser(buffer, {
    trustStore: createDefaultR1ptTrustStore(),
    signaturePolicy: 'allow-unsigned',
    now: new Date(timestamp),
  });
  if (!verification.ok) {
    return {
      ok: false,
      stage: 'final-validation',
      code: verification.code,
      error: `Self-validation failed: ${verification.error}`,
      errors: verification.details,
    };
  }
  // Dispose intermediate verification assetLoader cleanly (caller consumes verification metadata)
  verification.assetLoader.dispose();

  return {
    ok: true,
    buffer,
    filename: r1ptFilename(finalPresentation.title),
    packageSha256: sha256Hex(buffer),
    manifest: canonical.manifest,
    presentation: finalPresentation,
    compiledTheme,
    timeline,
    integrityArtifact,
    fontLicenses: fontCollection.licenseManifest,
    signingStatus: 'unsigned-local',
    embeddedAssetCount: sortedAssetIds.length - fontCollection.embeddedRecords.length,
    embeddedFontCount: fontCollection.embeddedRecords.length,
    warnings,
    verification,
  };
}

// ─── Verified .r1pt -> Studio v3 Importer ─────────────────────────────────────

export interface ProjectedStudioR1ptResult {
  readonly ok: true;
  readonly doc: Presentation;
  readonly warnings: readonly string[];
  readonly hydratedAssetCount: number;
}

export function projectVerifiedR1ptToStudioDocument(
  bundle: VerifiedOfflineR1ptBundle,
): ProjectedStudioR1ptResult {
  const { doc: projected, warnings } = projectV4ToV3Compat(bundle.presentation);
  const allWarnings = [...warnings];
  let hydratedAssetCount = 0;

  const resolveForV3Url = (ref: AssetRef): string | null => {
    const resolved = bundle.registry.resolveLocalRef(ref, { verifyHash: true });
    if (!resolved.ok) return null;
    const b64 = bytesToBase64String(resolved.bytes);
    const dataUrl = `data:${resolved.record.mimeType};base64,${b64}`;
    if (dataUrl.length <= 1900) return dataUrl;
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      return URL.createObjectURL(
        new Blob([new Uint8Array(resolved.bytes)], { type: resolved.record.mimeType }),
      );
    }
    allWarnings.push(
      `Embedded asset "${resolved.record.originalFilename ?? ref.assetId}" exceeds Studio inline image URL cap in non-Blob runtime.`,
    );
    return null;
  };

  const v4SlidesById = new Map(bundle.presentation.slides.map((s) => [s.id, s]));

  const nextSlides = projected.slides.map((v3Slide) => {
    const v4Slide = v4SlidesById.get(v3Slide.id);
    const v4ElById = new Map((v4Slide?.elements ?? []).map((e) => [e.id, e]));

    let nextBg = v3Slide.background;
    if (v4Slide?.backgroundAssetRef) {
      const url = resolveForV3Url(v4Slide.backgroundAssetRef);
      if (url) {
        nextBg = { ...nextBg, imageUrl: url };
        hydratedAssetCount += 1;
      }
    }

    let nextSource = v3Slide.source;
    if (nextSource) {
      const san = sanitizeSlideSource(nextSource, slideSourceScope(v3Slide.id));
      if (san.ok && (san.value.html.trim().length > 0 || san.value.js.trim().length > 0)) {
        nextSource = {
          html: san.value.html,
          css: san.value.css,
          js: san.value.js,
          sourceVersion: nextSource.sourceVersion ?? 1,
        };
      } else {
        allWarnings.push(`slides[${v3Slide.id}]: removed non-canonical scene source before Studio import.`);
        nextSource = undefined;
      }
    }

    const nextElements = v3Slide.elements.map((el) => {
      let updatedEl = el;
      if (updatedEl.kind === 'html' && updatedEl.code) {
        const cleanCode = sanitizeCustomCode(updatedEl.code, customCodeScope(updatedEl.id));
        if (cleanCode.ok && (cleanCode.value.html.trim().length > 0 || cleanCode.value.js.trim().length > 0)) {
          updatedEl = { ...updatedEl, code: cleanCode.value };
        } else {
          const { code: _drop, ...restEl } = updatedEl;
          void _drop;
          updatedEl = restEl;
        }
      }
      const v4El = v4ElById.get(updatedEl.id);
      const ref =
        v4El?.assetRef ??
        (v4El?.imageSlot?.assetId
          ? ({ assetId: v4El.imageSlot.assetId, category: 'image' } as AssetRef)
          : undefined);
      if (!ref || (ref.category !== 'image' && ref.category !== 'graphic')) return updatedEl;
      const url = resolveForV3Url(ref);
      if (!url) return updatedEl;
      hydratedAssetCount += 1;
      if (updatedEl.kind === 'image-slot' && updatedEl.imageSlot) {
        return {
          ...updatedEl,
          imageSlot: {
            ...updatedEl.imageSlot,
            status: 'filled' as const,
            imageUrl: url,
          },
        };
      }
      return {
        ...updatedEl,
        imageUrl: url,
      };
    });

    return {
      ...v3Slide,
      background: nextBg,
      ...(nextSource ? { source: nextSource } : {}),
      elements: nextElements,
    };
  });

  const hydratedDoc: Presentation = {
    ...projected,
    slides: nextSlides,
  };

  const finalCheck = validatePresentation(hydratedDoc);
  if (!finalCheck.valid) {
    allWarnings.push(
      ...finalCheck.issues.map((issue) => `Studio import check (${issue.path}): ${issue.message}`),
    );
  }

  return {
    ok: true,
    doc: hydratedDoc,
    warnings: allWarnings,
    hydratedAssetCount,
  };
}
