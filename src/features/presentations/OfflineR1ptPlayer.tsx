'use client';

// ─── R1 Presentation Studio 4.0: Dedicated Offline .r1pt Player ───────────────
// Standalone, offline-capable presentation player (no auth required per ADR-005):
//   - Accepts `.r1pt` packages from Desktop native Open Dialog, Windows Explorer
//     handoff, browser file input, drag-and-drop, or direct bytes prop (tests)
//   - Validates raw ZIP structure, SHA-256 manifest/file digests, IR v4, assets,
//     and WebCrypto Ed25519 publisher authenticity BEFORE any slide rendering
//   - Distinguishes Verified Publisher vs Unsigned Local vs Untrusted Signature
//   - Executes scenes strictly inside `<SandboxedSceneFrame>` (`allow-scripts`
//     without `allow-same-origin`) and resolves assets/fonts locally via
//     `PackageAssetLoader` with zero external network dependencies

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileCode2,
  FileText,
  FolderOpen,
  Key,
  Layers,
  Maximize2,
  Minimize2,
  MonitorDown,
  Pause,
  Play,
  ShieldAlert,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Square,
  Upload,
} from 'lucide-react';
import { createR1ptRuntimeAdapter } from '@/lib/desktop/electron-runtime-adapter';
import { exportBundleToStandaloneOfflineHtml } from '@/lib/presentations/v4/standalone-html-exporter';
import './offline-r1pt-player.css';
import {
  isDesktopR1ptAvailable,
  openDesktopR1ptFile,
  saveDesktopOrBrowserR1ptFile,
} from '@/lib/desktop/r1pt-bridge';
import type { PresentationElement } from '@/lib/presentations/schema';
import { customCodeScope, slideSourceScope } from '@/lib/presentations/custom-code';
import { STAGE_BASELINE_CLASS, STAGE_BASELINE_CSS } from '@/lib/presentations/stage-baseline';
import { themeCssVars } from '@/lib/presentations/themes';
import { AssetRefSchema, type AssetCategory } from '@/lib/presentations/v4/asset-registry';
import { R1PT_OFFLINE_PLAYER_PATH } from '@/lib/presentations/v4/package-contract';
import { readFileAsBytesWithLimit } from '@/lib/presentations/v4/browser-runtime-adapter';
import { detectSlideRtl } from '@/lib/presentations/v4/font-packs';
import { evaluateFragmentStep } from '@/lib/presentations/v4/fragment-system';
import type { ElementV4, SlideV4 } from '@/lib/presentations/v4/ir';
import type { R1ptRecentDeckMeta } from '@/lib/presentations/v4/runtime-adapter';
import { computeSubCompositionScale } from '@/lib/presentations/v4/theme-stage';
import { Select } from '@/components/ui/select';
import {
  PresentationPlaybackController,
  type PlaybackClock,
} from '@/lib/presentations/v4/playback-controller';
import {
  assertPublicKeyPemOnly,
  createProductionR1ptTrustStore,
} from '@/lib/presentations/v4/r1pt-production-trust';
import {
  TrustedKeyRecordSchema,
  type R1ptAuthenticityReport,
  type R1ptSignaturePolicy,
  type R1ptTrustStore,
  type TrustedKeyRecord,
} from '@/lib/presentations/v4/r1pt-trust-and-sandbox';
import {
  verifyAndExtractR1ptInBrowser,
  type VerifiedOfflineR1ptBundle,
} from '@/lib/presentations/v4/r1pt-web-verifier';
import { ElementView } from './ElementView';
import { EngineV321Stage, type EngineV321KeyTrustMeta } from './EngineV321Stage';
import { SandboxedInteractiveBundleFrame } from './SandboxedInteractiveBundleFrame';
import { SandboxedSceneFrame } from './SandboxedSceneFrame';
import {
  detectR1ptArchiveFormat,
  readR1ptPackageBrowser,
  type BrowserLoadedR1ptPackage,
} from '@r1/web-play';

export interface OfflineR1ptPlayerProps {
  initialBytes?: Uint8Array;
  initialFileName?: string;
  trustStore?: R1ptTrustStore;
  defaultSignaturePolicy?: R1ptSignaturePolicy;
  initialReducedMotion?: boolean;
  clock?: PlaybackClock;
  /** `'universal'` emphasizes standalone browser playback; `'offline'` emphasizes verified offline playback. */
  mode?: 'offline' | 'universal';
}

const SPEED_PRESETS = [0.5, 1, 1.5, 2] as const;

function sanitizeOfflineUrl(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) return undefined;
  const trimmed = rawUrl.trim();
  if (/^(?:https?:\/\/|\/\/)/i.test(trimmed)) return undefined;
  return trimmed;
}

function projectElementOffline(
  el: ElementV4,
  bundle: VerifiedOfflineR1ptBundle,
): PresentationElement {
  const base: Record<string, unknown> = {
    ...(el as unknown as Record<string, unknown>),
    imageUrl: sanitizeOfflineUrl(el.imageUrl),
  };

  if (el.imageSlot) {
    base.imageSlot = {
      ...el.imageSlot,
      imageUrl: sanitizeOfflineUrl(el.imageSlot.imageUrl),
    };
  }

  const assetRef =
    el.assetRef ??
    (el.imageSlot?.assetId ? { assetId: el.imageSlot.assetId, category: 'image' as const } : undefined);

  if (
    assetRef &&
    (assetRef.category === 'image' ||
      assetRef.category === 'graphic' ||
      assetRef.category === 'video' ||
      assetRef.category === 'audio')
  ) {
    const preferData = assetRef.category === 'image' || assetRef.category === 'graphic';
    const resolved = bundle.assetLoader.resolveAssetUrl(assetRef, {
      preferDataUrl: preferData,
      verifyHash: true,
    });
    if (resolved.ok) {
      if (el.kind === 'image-slot' && el.imageSlot) {
        base.imageSlot = {
          ...el.imageSlot,
          status: 'filled',
          imageUrl: resolved.url,
        };
      } else {
        base.imageUrl = resolved.url;
      }
    }
  }

  return base as unknown as PresentationElement;
}

function buildSlideBackgroundOffline(
  slide: SlideV4,
  bundle: VerifiedOfflineR1ptBundle,
): string {
  const baseFill = slide.background?.fill || bundle.compiledTheme.spec.colors.bg;
  if (slide.backgroundAssetRef) {
    const resolved = bundle.assetLoader.resolveAssetUrl(slide.backgroundAssetRef, {
      preferDataUrl: true,
      verifyHash: true,
    });
    if (resolved.ok) {
      return `url("${resolved.url}") center / cover no-repeat, ${baseFill}`;
    }
  }
  return baseFill;
}

function formatMs(ms: number): string {
  const safe = Math.max(0, Math.round(ms / 100) / 10);
  return `${safe.toFixed(1)}s`;
}

function describeTrustBadge(auth: R1ptAuthenticityReport): {
  statusKey: 'verified-publisher' | 'unsigned' | 'untrusted';
  label: string;
  detail: string;
} {
  if (auth.status === 'verified-publisher') {
    return {
      statusKey: 'verified-publisher',
      label: `Verified Publisher: ${auth.publisherLabel}`,
      detail: `Ed25519 signed (${auth.keyId} · ${auth.trustLevel})`,
    };
  }
  if (auth.status === 'unsigned') {
    return {
      statusKey: 'unsigned',
      label: 'Unsigned Local Package',
      detail: 'SHA-256 integrity verified locally (no publisher digital signature).',
    };
  }
  return {
    statusKey: 'untrusted',
    label: `Untrusted / Invalid Signature (${auth.status})`,
    detail: auth.reason,
  };
}

interface BeforeInstallPromptEventLike extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function OfflineR1ptPlayer({
  initialBytes,
  initialFileName,
  trustStore,
  defaultSignaturePolicy = 'inspect-only',
  initialReducedMotion = false,
  clock,
  mode = 'offline',
}: OfflineR1ptPlayerProps) {
  const [userSelectedPackage, setUserSelectedPackage] = useState<{
    bytes: Uint8Array;
    fileName: string;
    forPropBytes: Uint8Array | undefined;
  } | null>(null);
  const propPackage = useMemo(
    () =>
      initialBytes
        ? { bytes: initialBytes, fileName: initialFileName ?? 'presentation.r1pt' }
        : null,
    [initialBytes, initialFileName],
  );
  const rawPackage =
    userSelectedPackage && userSelectedPackage.forPropBytes === initialBytes
      ? userSelectedPackage
      : propPackage;

  const [pinnedKeys, setPinnedKeys] = useState<TrustedKeyRecord[]>([]);
  const [strictSignedOnly, setStrictSignedOnly] = useState(
    defaultSignaturePolicy === 'require-trusted',
  );
  const [acknowledgedForBytes, setAcknowledgedForBytes] = useState<Uint8Array | null>(null);
  const acknowledgedUntrusted = Boolean(rawPackage && acknowledgedForBytes === rawPackage.bytes);

  const [verifyState, setVerifyState] = useState<{
    forBytes: Uint8Array;
    policy: R1ptSignaturePolicy;
    trustKeySig: string;
    bundle: VerifiedOfflineR1ptBundle | null;
    v321Package: BrowserLoadedR1ptPackage | null;
    error: { code: string; error: string; details?: readonly string[] } | null;
  } | null>(null);
  const [manualActionError, setManualActionError] = useState<{
    code: string;
    error: string;
    details?: readonly string[];
  } | null>(null);

  const [reducedMotion, setReducedMotion] = useState(initialReducedMotion);
  const [showLicenses, setShowLicenses] = useState(false);
  const [showPinForm, setShowPinForm] = useState(false);
  const [pinKeyId, setPinKeyId] = useState('');
  const [pinLabel, setPinLabel] = useState('');
  const [pinPem, setPinPem] = useState('');
  const [pinFormError, setPinFormError] = useState<string | null>(null);

  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [recentDecks, setRecentDecks] = useState<readonly R1ptRecentDeckMeta[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [showSlideDrawer, setShowSlideDrawer] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<BeforeInstallPromptEventLike | null>(null);
  const [isStandalonePwa, setIsStandalonePwa] = useState(false);

  const isDesktopEnv = useSyncExternalStore(
    () => () => undefined,
    () => isDesktopR1ptAvailable(),
    () => false,
  );

  const runtimeAdapter = useMemo(() => createR1ptRuntimeAdapter(), []);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const playerShellRef = useRef<HTMLDivElement | null>(null);
  const viewportHostRef = useRef<HTMLDivElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [viewportAvailHeight, setViewportAvailHeight] = useState(0);

  const elementRefs = useRef<Map<string, HTMLElement>>(new Map());
  const stageSurfaceRef = useRef<HTMLDivElement | null>(null);

  // Register offline Service Worker (browser only), PWA install prompt & load recent decks
  useEffect(() => {
    let alive = true;
    void runtimeAdapter.registerOfflineRuntime?.();
    if (!initialBytes && runtimeAdapter.listRecent) {
      void runtimeAdapter.listRecent().then((items) => {
        if (alive) setRecentDecks(items);
      });
    }
    if (typeof window !== 'undefined') {
      const checkStandalone = () => {
        try {
          const standalone =
            (typeof window.matchMedia === 'function' &&
              window.matchMedia('(display-mode: standalone)').matches) ||
            (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
          if (alive) setIsStandalonePwa(Boolean(standalone));
        } catch {
          // ignore
        }
      };
      checkStandalone();

      const onBeforeInstall = (ev: Event) => {
        ev.preventDefault();
        if (alive) setDeferredInstallPrompt(ev as BeforeInstallPromptEventLike);
      };
      const onInstalled = () => {
        if (alive) {
          setDeferredInstallPrompt(null);
          setIsStandalonePwa(true);
        }
      };
      window.addEventListener('beforeinstallprompt', onBeforeInstall);
      window.addEventListener('appinstalled', onInstalled);
      return () => {
        alive = false;
        window.removeEventListener('beforeinstallprompt', onBeforeInstall);
        window.removeEventListener('appinstalled', onInstalled);
        runtimeAdapter.dispose?.();
      };
    }
    return () => {
      alive = false;
      runtimeAdapter.dispose?.();
    };
  }, [runtimeAdapter, initialBytes]);

  // Consume pending file from Desktop Explorer OR Web PWA file_handlers (`launchQueue`) & subscribe
  useEffect(() => {
    if (initialBytes) return;

    let alive = true;
    const applyLoaded = (fileName: string, bytes: Uint8Array) => {
      setUserSelectedPackage({
        bytes,
        fileName,
        forPropBytes: initialBytes,
      });
      setManualActionError(null);
      setSaveMessage(null);
    };

    if (runtimeAdapter.consumePending) {
      void runtimeAdapter.consumePending().then((res) => {
        if (!alive || !res || !res.ok) return;
        applyLoaded(res.fileName, res.bytes);
      });
    }

    const unsub = runtimeAdapter.subscribeIncoming?.((incoming) => {
      if (!alive) return;
      applyLoaded(incoming.fileName, incoming.bytes);
    });

    return () => {
      alive = false;
      unsub?.();
    };
  }, [runtimeAdapter, initialBytes]);

  // Build effective application TrustStore (provisioned R1 keys + caller overrides + user pins)
  const effectiveTrustStore = useMemo<R1ptTrustStore>(() => {
    const baseRecords = trustStore ? trustStore.listKeys() : [];
    if (trustStore) {
      return createProductionR1ptTrustStore(pinnedKeys, { extraRecords: baseRecords });
    }
    return createProductionR1ptTrustStore(pinnedKeys);
  }, [trustStore, pinnedKeys]);

  const effectivePolicy: R1ptSignaturePolicy = strictSignedOnly
    ? 'require-trusted'
    : defaultSignaturePolicy;
  const trustKeySig = effectiveTrustStore
    .listKeys()
    .map((k) => `${k.keyId}:${k.status}`)
    .join(',');

  const v321KeyTrustMeta = useMemo<Record<string, EngineV321KeyTrustMeta>>(() => {
    const out: Record<string, EngineV321KeyTrustMeta> = {};
    for (const rec of effectiveTrustStore.listKeys()) {
      out[rec.keyId] = {
        trustLevel: rec.trustLevel,
        label: rec.label,
      };
    }
    return out;
  }, [effectiveTrustStore]);

  // Verify `.r1pt` bytes asynchronously prior to extraction & rendering
  useEffect(() => {
    if (!rawPackage) return;
    let cancelled = false;
    const targetBytes = rawPackage.bytes;

    void (async () => {
      const detected = await detectR1ptArchiveFormat(targetBytes);
      if (cancelled) return;

      if (detected.kind === 'corrupt' || detected.kind === 'unsupported') {
        setVerifyState({
          forBytes: targetBytes,
          policy: effectivePolicy,
          trustKeySig,
          bundle: null,
          v321Package: null,
          error: {
            code:
              detected.kind === 'corrupt'
                ? /not a valid ZIP/i.test(detected.reason)
                  ? 'not_a_zip'
                  : 'corrupt_archive'
                : 'unsupported_schema_version',
            error: detected.reason,
          },
        });
        return;
      }

      if (detected.kind === 'engine-v3.2.1') {
        try {
          const nowMs = Date.now();
          const pinnedMap: Record<string, string> = {};
          for (const rec of effectiveTrustStore.listKeys()) {
            if (rec.status !== 'active' || !rec.publicKeyPem) continue;
            if (rec.notBefore) {
              const nb = Date.parse(rec.notBefore);
              if (Number.isFinite(nb) && nowMs < nb) continue;
            }
            if (rec.notAfter) {
              const na = Date.parse(rec.notAfter);
              if (Number.isFinite(na) && nowMs > na) continue;
            }
            pinnedMap[rec.keyId] = rec.publicKeyPem;
          }
          const loaded = await readR1ptPackageBrowser(targetBytes, {
            pinnedKeys: pinnedMap,
            requireTrustedSignature: effectivePolicy === 'require-trusted',
          });
          if (cancelled) return;
          setVerifyState({
            forBytes: targetBytes,
            policy: effectivePolicy,
            trustKeySig,
            bundle: null,
            v321Package: loaded,
            error: null,
          });
        } catch (err) {
          if (cancelled) return;
          const code =
            err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
              ? (err as { code: string }).code
              : 'v321_verification_failed';
          setVerifyState({
            forBytes: targetBytes,
            policy: effectivePolicy,
            trustKeySig,
            bundle: null,
            v321Package: null,
            error: {
              code,
              error: err instanceof Error ? err.message : String(err),
            },
          });
        }
        return;
      }

      // Legacy Studio 4.0 v3 / v4 path — 100% preserved
      const res = await verifyAndExtractR1ptInBrowser(targetBytes, {
        trustStore: effectiveTrustStore,
        signaturePolicy: effectivePolicy,
      });
      if (cancelled) {
        if (res.ok) res.assetLoader.dispose();
        return;
      }
      if (!res.ok) {
        setVerifyState({
          forBytes: targetBytes,
          policy: effectivePolicy,
          trustKeySig,
          bundle: null,
          v321Package: null,
          error: { code: res.code, error: res.error, details: res.details },
        });
        return;
      }
      setVerifyState({
        forBytes: targetBytes,
        policy: effectivePolicy,
        trustKeySig,
        bundle: res,
        v321Package: null,
        error: null,
      });

      // Persist verified user-opened .r1pt deck into bounded IndexedDB recent cache for instant offline replay
      if (
        rawPackage &&
        userSelectedPackage &&
        userSelectedPackage.bytes === targetBytes &&
        runtimeAdapter.saveRecent
      ) {
        const meta: R1ptRecentDeckMeta = {
          id: res.integrityReport.manifestSha256,
          fileName: rawPackage.fileName,
          title: res.presentation.title || rawPackage.fileName,
          slideCount: res.presentation.slides.filter((s) => !s.hidden).length,
          stageWidth: res.presentation.stage.width,
          stageHeight: res.presentation.stage.height,
          byteLength: targetBytes.byteLength,
          savedAt: new Date().toISOString(),
          sha256Prefix: res.integrityReport.manifestSha256.slice(0, 12),
        };
        void runtimeAdapter.saveRecent(meta, targetBytes).then((saved) => {
          if (saved && !cancelled && runtimeAdapter.listRecent) {
            void runtimeAdapter.listRecent().then((list) => {
              if (!cancelled) setRecentDecks(list);
            });
          }
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [rawPackage, effectiveTrustStore, effectivePolicy, trustKeySig, runtimeAdapter, userSelectedPackage]);

  const isCurrentVerifyResult = Boolean(
    rawPackage &&
      verifyState &&
      verifyState.forBytes === rawPackage.bytes &&
      verifyState.policy === effectivePolicy &&
      verifyState.trustKeySig === trustKeySig,
  );
  const verifying = Boolean(rawPackage && !isCurrentVerifyResult);
  const bundle = isCurrentVerifyResult ? verifyState!.bundle : null;
  const v321Package = isCurrentVerifyResult ? verifyState!.v321Package : null;
  const loadError = manualActionError ?? (isCurrentVerifyResult ? verifyState!.error : null);

  // Dispose active assetLoader whenever superseded or unmounted
  useEffect(() => {
    return () => {
      verifyState?.bundle?.assetLoader.dispose();
    };
  }, [verifyState]);

  // Measure responsive stage viewport container (both width and available height)
  useEffect(() => {
    const el = viewportHostRef.current;
    if (!el) return;
    const updateDims = () => {
      const w = el.clientWidth;
      if (w > 0) setViewportWidth(w);
      const winH = typeof window !== 'undefined' ? window.innerHeight : 0;
      if (winH > 0) {
        const reservedH = isFullscreen ? 112 : 258;
        setViewportAvailHeight(Math.max(320, winH - reservedH));
      }
    };
    updateDims();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateDims);
    ro.observe(el);
    window.addEventListener('resize', updateDims);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateDims);
    };
  }, [bundle, isFullscreen]);

  // Sync fullscreen state with browser Fullscreen API
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const trustBadge = useMemo(
    () => (bundle ? describeTrustBadge(bundle.authenticity) : null),
    [bundle],
  );

  const isUntrustedHold =
    bundle !== null &&
    trustBadge?.statusKey === 'untrusted' &&
    !acknowledgedUntrusted;

  // Create deterministic playback controller once bundle is approved for playback
  const controller = useMemo(() => {
    if (!bundle || isUntrustedHold) return null;
    return new PresentationPlaybackController({
      timeline: bundle.timeline,
      clock,
      reducedMotion,
      autoAdvanceSlides: true,
      loop: false,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reducedMotion syncs via setReducedMotion
  }, [bundle, isUntrustedHold, clock]);

  const subscribeController = useCallback(
    (onStoreChange: () => void) => {
      if (!controller) return () => undefined;
      return controller.subscribe(onStoreChange, { emitOnTick: true });
    },
    [controller],
  );
  const getControllerSnapshot = useCallback(
    () => (controller ? controller.getSnapshot() : null),
    [controller],
  );
  const snapshot = useSyncExternalStore(
    subscribeController,
    getControllerSnapshot,
    getControllerSnapshot,
  );

  useEffect(() => {
    if (!controller) return;
    const detachVis = controller.attachVisibilityHandler();
    return () => {
      detachVis();
      controller.dispose();
    };
  }, [controller]);

  useEffect(() => {
    controller?.setReducedMotion(reducedMotion);
  }, [controller, reducedMotion]);

  const visibleSlides = useMemo(
    () => (bundle ? bundle.presentation.slides.filter((s) => !s.hidden) : []),
    [bundle],
  );
  const currentSlide = snapshot
    ? visibleSlides[snapshot.slideIndex] ?? visibleSlides[0] ?? null
    : visibleSlides[0] ?? null;
  const currentSlideTimeline =
    bundle && snapshot
      ? bundle.timeline.slides[snapshot.slideIndex] ?? bundle.timeline.slides[0] ?? null
      : null;

  const interactiveBundleConfig = useMemo(() => {
    if (!bundle) return null;
    const ext = bundle.presentation.extensions?.r1InteractiveBundle;
    if (!ext || typeof ext !== 'object' || Array.isArray(ext)) return null;
    const rec = ext as Record<string, unknown>;
    if (
      rec.entrypoint !== R1PT_OFFLINE_PLAYER_PATH ||
      bundle.manifest.entrypoints.offlinePlayer !== R1PT_OFFLINE_PLAYER_PATH
    ) {
      return null;
    }
    const htmlBytes = bundle.extractedFiles.get(R1PT_OFFLINE_PLAYER_PATH);
    if (!htmlBytes) return null;
    const assetsRaw = rec.assets;
    const parsedAssets: Record<string, { assetId: string; category: AssetCategory }> = {};
    if (assetsRaw && typeof assetsRaw === 'object' && !Array.isArray(assetsRaw)) {
      for (const [k, v] of Object.entries(assetsRaw)) {
        const check = AssetRefSchema.safeParse(v);
        if (check.success) {
          parsedAssets[k] = { assetId: check.data.assetId, category: check.data.category };
        }
      }
    }
    return {
      playerHtml: new TextDecoder('utf-8', { fatal: false }).decode(htmlBytes),
      assets: parsedAssets,
    };
  }, [bundle]);

  const modelAttributionText = useMemo(() => {
    const raw = bundle?.extractedFiles.get('META-INF/licenses/model-attribution.txt');
    return raw ? new TextDecoder('utf-8', { fatal: false }).decode(raw) : null;
  }, [bundle]);

  useEffect(() => {
    if (!controller || !currentSlide) return;
    if (interactiveBundleConfig) return;
    controller.bindSlideTargets({
      resolveElement: (id) => elementRefs.current.get(id) ?? null,
      incomingStageEl: stageSurfaceRef.current,
      runEntranceTransition: true,
    });
    return () => {
      controller.unbindSlideTargets();
    };
  }, [controller, currentSlide, snapshot?.slideIndex, interactiveBundleConfig]);

  const registerElementNode = useCallback(
    (elementId: string) => (node: HTMLDivElement | null) => {
      if (node) elementRefs.current.set(elementId, node);
      else elementRefs.current.delete(elementId);
    },
    [],
  );

  // Embedded local fonts resolved as data: URIs (works offline under strict CSP & sandbox iframes)
  const loadedFonts = useMemo(() => {
    if (!bundle) return null;
    return bundle.assetLoader.loadThemeFonts(bundle.compiledTheme.spec, {
      preferDataUrl: true,
      registerDocumentFonts: true,
    });
  }, [bundle]);

  const fragmentEval = useMemo(() => {
    if (!currentSlideTimeline || !snapshot) return null;
    return evaluateFragmentStep(currentSlideTimeline.fragments, snapshot.fragmentStep);
  }, [currentSlideTimeline, snapshot]);

  const sortedElements = useMemo(() => {
    if (!currentSlide) return [];
    return [...currentSlide.elements]
      .filter((el) => !el.hidden)
      .sort((a, b) => a.layerIndex - b.layerIndex);
  }, [currentSlide]);

  const isSlideRtl = useMemo(
    () => detectSlideRtl(currentSlide),
    [currentSlide],
  );

  const toggleFullscreen = useCallback(async () => {
    if (typeof document === 'undefined') return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen?.();
      } else {
        const host = playerShellRef.current;
        if (host && typeof host.requestFullscreen === 'function') {
          await host.requestFullscreen();
        }
      }
    } catch {
      // Some embedded / headless browsers disallow fullscreen outside user gesture
    }
  }, []);

  // Keyboard shortcuts while deck is active
  useEffect(() => {
    if (!controller) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      const tag = (ev.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (interactiveBundleConfig) {
        if (ev.key === 'ArrowRight' || ev.key === ' ') {
          ev.preventDefault();
          controller.nextSlide();
        } else if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          controller.prevSlide();
        } else if (ev.key === 'f' || ev.key === 'F') {
          ev.preventDefault();
          void toggleFullscreen();
        }
        return;
      }
      if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        controller.nextFragment();
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        controller.prevFragment();
      } else if (ev.key === ' ') {
        ev.preventDefault();
        if (controller.getSnapshot().status === 'playing') controller.pause();
        else controller.play();
      } else if (ev.key === 'f' || ev.key === 'F') {
        ev.preventDefault();
        void toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [controller, toggleFullscreen, interactiveBundleConfig]);

  const handleOpenFileInput = useCallback(async (file: File | undefined | null) => {
    if (!file) return;
    const read = await readFileAsBytesWithLimit(file);
    if (!read.ok) {
      setManualActionError({ code: read.code, error: read.error });
      return;
    }
    setUserSelectedPackage({
      bytes: read.bytes,
      fileName: read.fileName,
      forPropBytes: initialBytes,
    });
    setManualActionError(null);
    setSaveMessage(null);
  }, [initialBytes]);

  // Clipboard paste support (`Ctrl+V` with a copied `.r1pt` file)
  useEffect(() => {
    if (initialBytes) return;
    const onPaste = (ev: ClipboardEvent) => {
      const file = ev.clipboardData?.files?.[0];
      if (file && file.name.toLowerCase().endsWith('.r1pt')) {
        ev.preventDefault();
        void handleOpenFileInput(file);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [initialBytes, handleOpenFileInput]);

  const handleChooseFileClick = async () => {
    // Prefer File System Access API when supported in standard browsers; fall back cleanly to <input type="file">
    if (!isDesktopEnv && runtimeAdapter.capabilities.fileSystemAccessApi) {
      const res = await runtimeAdapter.openPackage();
      if (res.ok) {
        setUserSelectedPackage({
          bytes: res.bytes,
          fileName: res.fileName,
          forPropBytes: initialBytes,
        });
        setManualActionError(null);
        setSaveMessage(null);
        return;
      }
      if (res.canceled) return;
    }
    fileInputRef.current?.click();
  };

  const handleOpenRecent = async (id: string) => {
    if (!runtimeAdapter.loadRecent) return;
    const loaded = await runtimeAdapter.loadRecent(id);
    if (!loaded) {
      setManualActionError({ code: 'recent_missing', error: 'Cached presentation could not be loaded.' });
      return;
    }
    setUserSelectedPackage({
      bytes: loaded.bytes,
      fileName: loaded.fileName,
      forPropBytes: initialBytes,
    });
    setManualActionError(null);
    setSaveMessage(null);
  };

  const handleDeleteRecent = async (id: string) => {
    if (!runtimeAdapter.deleteRecent || !runtimeAdapter.listRecent) return;
    await runtimeAdapter.deleteRecent(id);
    setRecentDecks(await runtimeAdapter.listRecent());
  };

  const handleClearRecent = async () => {
    if (!runtimeAdapter.clearRecent) return;
    await runtimeAdapter.clearRecent();
    setRecentDecks([]);
  };

  const handleDesktopOpenClick = async () => {
    const res = await openDesktopR1ptFile();
    if (!res.ok) {
      if (!res.canceled) {
        setManualActionError({ code: res.code, error: res.error });
      }
      return;
    }
    setUserSelectedPackage({
      bytes: res.bytes,
      fileName: res.fileName,
      forPropBytes: initialBytes,
    });
    setManualActionError(null);
    setSaveMessage(null);
  };

  const handleSaveCopyClick = async () => {
    if (!rawPackage) return;
    const res = isDesktopEnv
      ? await saveDesktopOrBrowserR1ptFile(rawPackage.fileName, rawPackage.bytes)
      : await runtimeAdapter.savePackage(rawPackage.fileName, rawPackage.bytes);
    if (res.ok) {
      setSaveMessage(`Saved ${res.fileName} (${res.byteLength.toLocaleString()} bytes)`);
    } else if (!res.canceled) {
      setSaveMessage(`Save error: ${res.error}`);
    }
  };

  const handleExportStandaloneHtml = () => {
    if (!bundle) return;
    try {
      const exported = exportBundleToStandaloneOfflineHtml(bundle);
      const blob = new Blob([exported.html], { type: 'text/html;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = exported.fileName;
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          /* ignore */
        }
      }, 1000);
      setSaveMessage(
        `Exported double-click offline HTML: ${exported.fileName} (${exported.byteLength.toLocaleString()} bytes)`,
      );
    } catch (err) {
      setSaveMessage(
        `Offline HTML export error: ${err instanceof Error ? err.message : 'Unable to export offline HTML.'}`,
      );
    }
  };

  const handleInstallPwaClick = async () => {
    if (!deferredInstallPrompt) return;
    try {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredInstallPrompt(null);
        setSaveMessage('R1 Player installed — you can now double-click .r1pt files offline.');
      }
    } catch {
      // ignore dismissed or blocked install prompt
    }
  };

  const handlePinKeySubmit = (ev: React.FormEvent) => {
    ev.preventDefault();
    setPinFormError(null);
    const pemCheck = assertPublicKeyPemOnly(pinPem.trim());
    if (!pemCheck.ok) {
      setPinFormError(pemCheck.error);
      return;
    }
    const parsed = TrustedKeyRecordSchema.safeParse({
      keyId: pinKeyId.trim(),
      algorithm: 'Ed25519',
      publicKeyPem: pemCheck.pem,
      trustLevel: 'user-pinned',
      label: pinLabel.trim() || pinKeyId.trim(),
      status: 'active',
    });
    if (!parsed.success) {
      setPinFormError(parsed.error.issues[0]?.message ?? 'Invalid Ed25519 public key record.');
      return;
    }
    if (effectiveTrustStore.resolve(parsed.data.keyId) && !pinnedKeys.some((k) => k.keyId === parsed.data.keyId)) {
      setPinFormError(`Key "${parsed.data.keyId}" is already controlled by the provisioned trust store.`);
      return;
    }
    setPinnedKeys((prev) => [...prev.filter((k) => k.keyId !== parsed.data.keyId), parsed.data]);
    setPinKeyId('');
    setPinLabel('');
    setPinPem('');
    setShowPinForm(false);
  };

  const stageW = bundle?.presentation.stage.width ?? 1280;
  const stageH = bundle?.presentation.stage.height ?? 720;
  const stageScale =
    viewportWidth > 0
      ? Math.min(
          1,
          viewportWidth / stageW,
          viewportAvailHeight > 0 ? viewportAvailHeight / stageH : 1,
        )
      : 1;

  const mergedStageCssVars = useMemo<Record<string, string>>(() => {
    if (!bundle) return {};
    const c = bundle.compiledTheme.spec.colors;
    return {
      ...themeCssVars({
        accent: c.accent,
        muted: c.muted,
        surface: c.surface,
        text: c.text,
        line: c.line,
      }),
      ...bundle.compiledTheme.cssCustomProperties,
    };
  }, [bundle]);

  const currentScene = currentSlide?.scene;
  const subScale =
    currentScene && bundle && (currentScene.engine === 'hyperframes' || currentScene.engine === 'r1-html')
      ? computeSubCompositionScale(bundle.presentation.stage, currentScene.stageWidth, currentScene.stageHeight)
      : null;

  const scrubberMax = Math.max(100, Math.round(snapshot?.totalDurationMs ?? 100));
  const scrubberVal = Math.min(scrubberMax, Math.round(snapshot?.globalTimeMs ?? 0));
  const scrubberPct = scrubberMax > 0 ? Math.min(100, Math.max(0, (scrubberVal / scrubberMax) * 100)) : 0;

  return (
    <div
      ref={playerShellRef}
      data-testid="r1pt-offline-player"
      data-player-mode={mode}
      data-drag-over={String(isDragOver)}
      data-fullscreen={String(isFullscreen)}
      className="r1p-shell"
      style={{
        fontFamily: isSlideRtl
          ? '"IBM Plex Sans Arabic", "Inter", system-ui, sans-serif'
          : '"Inter", "IBM Plex Sans Arabic", system-ui, sans-serif',
      }}
      onDragEnter={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDragOver) setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        const f = e.dataTransfer?.files?.[0];
        if (f) void handleOpenFileInput(f);
      }}
    >
      {/* Compact Studio Header */}
      <header className="r1p-header">
        <div className="r1p-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/r1pt-file-icon.png"
            alt="R1PT"
            width={28}
            height={28}
            className="r1p-brand-icon"
          />
          <h1 className="r1p-title">
            {mode === 'universal' ? 'R1 Browser Presentation Player' : 'R1 Offline Presentation Player'}
          </h1>
          {rawPackage ? (
            <span data-testid="r1pt-filename" className="r1p-file-pill" title={rawPackage.fileName}>
              {rawPackage.fileName}
            </span>
          ) : null}
          <span className="r1p-mode-pill">
            {mode === 'universal' ? 'Universal Web Runtime · Offline Ready' : 'Offline Mode · Zero Auth'}
          </span>
        </div>

        <div className="r1p-actions">
          {isDesktopEnv ? (
            <button
              type="button"
              data-testid="r1pt-desktop-open-btn"
              onClick={() => void handleDesktopOpenClick()}
              className="r1p-btn r1p-btn--primary"
            >
              <FolderOpen size={14} aria-hidden="true" />
              Open .r1pt (Desktop)
            </button>
          ) : null}

          <button
            type="button"
            data-testid="r1pt-browse-btn"
            onClick={() => void handleChooseFileClick()}
            className="r1p-btn"
          >
            <Upload size={14} aria-hidden="true" />
            Choose .r1pt File
          </button>
          <input
            ref={fileInputRef}
            data-testid="r1pt-file-input"
            type="file"
            accept=".r1pt,application/vnd.r1.presentation+zip,application/zip"
            style={{ display: 'none' }}
            onChange={(e) => {
              void handleOpenFileInput(e.target.files?.[0]);
              e.currentTarget.value = '';
            }}
          />

          {rawPackage ? (
            <button
              type="button"
              data-testid="r1pt-save-btn"
              onClick={() => void handleSaveCopyClick()}
              className="r1p-btn"
            >
              <Download size={14} aria-hidden="true" />
              Save .r1pt Copy
            </button>
          ) : null}

          {bundle && !isUntrustedHold ? (
            <button
              type="button"
              data-testid="r1pt-export-html-btn"
              onClick={handleExportStandaloneHtml}
              className="r1p-btn"
              title="Export a single self-contained .html file that opens offline on double-click in Brave, Chrome, Firefox, Edge, or Safari"
            >
              <FileCode2 size={14} aria-hidden="true" />
              Offline HTML
            </button>
          ) : null}

          {deferredInstallPrompt && !isStandalonePwa ? (
            <button
              type="button"
              data-testid="r1pt-install-pwa-btn"
              onClick={() => void handleInstallPwaClick()}
              className="r1p-btn r1p-btn--primary"
            >
              <MonitorDown size={14} aria-hidden="true" />
              Install App
            </button>
          ) : null}

          <label className="r1p-check-label">
            <input
              type="checkbox"
              data-testid="r1pt-strict-signed-toggle"
              checked={strictSignedOnly}
              onChange={(e) => setStrictSignedOnly(e.target.checked)}
            />
            Require Trusted Signature
          </label>

          <button
            type="button"
            data-testid="r1pt-pin-key-toggle"
            onClick={() => setShowPinForm((v) => !v)}
            className={showPinForm ? 'r1p-btn r1p-btn--active' : 'r1p-btn'}
          >
            <Key size={14} aria-hidden="true" />
            <span className="r1p-num">Trust Keys ({effectiveTrustStore.listKeys().length})</span>
          </button>
        </div>
      </header>

      {saveMessage ? (
        <div data-testid="r1pt-save-status" className="r1p-banner-ok" role="status">
          {saveMessage}
        </div>
      ) : null}

      {/* Pin Publisher Key Drawer */}
      {showPinForm ? (
        <form
          onSubmit={handlePinKeySubmit}
          data-testid="r1pt-pin-key-form"
          className="r1p-drawer"
        >
          <div style={{ fontSize: 13, fontWeight: 600 }}>
            Pin Trusted Ed25519 Publisher Public Key (PEM SPKI)
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              placeholder="keyId (e.g. r1-org-2026)"
              value={pinKeyId}
              onChange={(e) => setPinKeyId(e.target.value)}
              required
              className="r1p-input"
              style={{ flex: '1 1 200px' }}
            />
            <input
              placeholder="Publisher label"
              value={pinLabel}
              onChange={(e) => setPinLabel(e.target.value)}
              className="r1p-input"
              style={{ flex: '1 1 200px' }}
            />
          </div>
          <textarea
            placeholder="-----BEGIN PUBLIC KEY-----&#10;...&#10;-----END PUBLIC KEY-----"
            value={pinPem}
            onChange={(e) => setPinPem(e.target.value)}
            rows={3}
            required
            className="r1p-input"
            style={{ width: '100%', fontFamily: 'ui-monospace, monospace' }}
          />
          {pinFormError ? (
            <div style={{ color: '#fca5a5', fontSize: 12 }}>{pinFormError}</div>
          ) : null}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" className="r1p-btn r1p-btn--primary">
              Add Trusted Key
            </button>
            <button type="button" onClick={() => setShowPinForm(false)} className="r1p-btn">
              Close
            </button>
          </div>
        </form>
      ) : null}

      {/* Error State (Corrupted, Malicious, Untrusted Policy Rejection) */}
      {loadError ? (
        <section
          data-testid="r1pt-error-banner"
          role="alert"
          className="r1p-error-banner"
        >
          <strong style={{ fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <ShieldAlert size={16} aria-hidden="true" />
            Package Verification Refused ({loadError.code})
          </strong>
          <p style={{ margin: 0, fontSize: 13 }}>{loadError.error}</p>
          {loadError.details && loadError.details.length > 0 ? (
            <ul style={{ margin: '4px 0 0', paddingInlineStart: 20, fontSize: 12 }}>
              {loadError.details.slice(0, 5).map((d, idx) => (
                <li key={idx}>{d}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {/* Empty Dropzone + Universal Browser Guidance + Recent Offline Presentations */}
      {!rawPackage && !verifying && !loadError ? (
        <section data-testid="r1pt-empty-dropzone" className="r1p-dropzone">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/r1pt-file-icon.png"
            alt="R1PT presentation file"
            width={68}
            height={68}
            className="r1p-dropzone-emblem"
          />
          <h2 style={{ margin: 0, fontSize: 19, fontWeight: 600, letterSpacing: '-0.015em' }}>
            Drop or Choose a .r1pt Presentation
          </h2>
          <p style={{ margin: 0, fontSize: 13, color: '#a6b1ac', maxWidth: 560, lineHeight: 1.55 }}>
            Open self-contained .r1pt packages directly in Brave, Chrome, Edge, Firefox, or mobile browsers —
            verified for ZIP safety, SHA-256 digests, and Ed25519 signatures completely offline before rendering.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => void handleChooseFileClick()}
              className="r1p-btn r1p-btn--primary"
              style={{ minHeight: 38, padding: '8px 16px', fontSize: 13 }}
            >
              <Upload size={15} aria-hidden="true" />
              Browse Device for .r1pt
            </button>
            {deferredInstallPrompt && !isStandalonePwa ? (
              <button
                type="button"
                onClick={() => void handleInstallPwaClick()}
                className="r1p-btn"
                style={{ minHeight: 38, padding: '8px 16px', fontSize: 13 }}
              >
                <MonitorDown size={15} aria-hidden="true" />
                Install for Double-Click .r1pt
              </button>
            ) : null}
          </div>
          <p style={{ margin: 0, fontSize: 11.5, color: '#727d78', maxWidth: 580, lineHeight: 1.5 }}>
            Drag &amp; drop, paste (Ctrl+V), install in Brave/Chrome/Edge for direct double-click .r1pt launch offline,
            or click <strong>Offline HTML</strong> once opened to save a double-clickable single-file .html for every browser.
          </p>

          {recentDecks.length > 0 ? (
            <div data-testid="r1pt-recent-list" className="r1p-recent-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <strong style={{ fontSize: 12, color: '#6ee7b7' }}>
                  Recent Offline Presentations (Local Browser Cache)
                </strong>
                <button
                  type="button"
                  onClick={() => void handleClearRecent()}
                  className="r1p-btn r1p-btn--ghost"
                  style={{ minHeight: 24, padding: '2px 8px', fontSize: 11 }}
                >
                  Clear All
                </button>
              </div>
              {recentDecks.map((item) => (
                <div key={item.id} className="r1p-recent-row">
                  <button
                    type="button"
                    onClick={() => void handleOpenRecent(item.id)}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      textAlign: 'start',
                      background: 'transparent',
                      border: 0,
                      color: 'inherit',
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    <div
                      style={{
                        fontWeight: 600,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.title}
                    </div>
                    <div className="r1p-num" style={{ fontSize: 11, color: '#9aa5a0', marginTop: 2 }}>
                      {item.fileName} · {item.slideCount} slides · {item.stageWidth}×{item.stageHeight} ·{' '}
                      {item.sha256Prefix}…
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${item.fileName} from recents`}
                    onClick={() => void handleDeleteRecent(item.id)}
                    className="r1p-btn"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {verifying ? (
        <div
          data-testid="r1pt-verifying"
          className="r1p-drawer"
          style={{ flexDirection: 'row', alignItems: 'center', color: '#a6b1ac' }}
        >
          Verifying ZIP security, SHA-256 digests, Ed25519 signature, and IR v4 payload…
        </div>
      ) : null}

      {/* R1 Presentation Engine v3.2.1 Stage */}
      {v321Package ? (
        <EngineV321Stage
          pkg={v321Package}
          keyTrustMeta={v321KeyTrustMeta}
          reducedMotion={reducedMotion}
          onToggleReducedMotion={setReducedMotion}
          onClose={() => {
            setUserSelectedPackage(null);
            setVerifyState(null);
            setManualActionError(null);
          }}
        />
      ) : null}

      {/* Compact Trust & Integrity Strip */}
      {bundle && trustBadge ? (
        <section className="r1p-trust-strip">
          <div
            data-testid="r1pt-trust-badge"
            data-trust-status={trustBadge.statusKey}
            className={`r1p-trust-pill r1p-trust-pill--${trustBadge.statusKey}`}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
              {trustBadge.statusKey === 'verified-publisher' ? (
                <ShieldCheck size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
              ) : (
                <ShieldAlert size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
              )}
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 12.5 }}>{trustBadge.label}</div>
                <div style={{ opacity: 0.88, fontSize: 11.5 }}>{trustBadge.detail}</div>
              </div>
            </div>
          </div>

          <div
            data-testid="r1pt-integrity-badge"
            data-offline-ready={String(bundle.offlineAudit.offlineReady)}
            className="r1p-integrity-pill"
          >
            <div>
              <div className="r1p-num" style={{ fontWeight: 600, color: '#6ee7b7' }}>
                SHA-256 Integrity Verified · {bundle.manifest.presentation.stage.width}×
                {bundle.manifest.presentation.stage.height}
              </div>
              <div className="r1p-num" style={{ color: '#a6b1ac', fontSize: 11.5 }}>
                {bundle.integrityReport.filesVerified} files ·{' '}
                {bundle.integrityReport.assetHashesVerified} assets ·{' '}
                {loadedFonts?.loaded.length ?? 0} embedded fonts · digest{' '}
                <code>{bundle.integrityReport.manifestSha256.slice(0, 12)}…</code>
              </div>
            </div>
            {(bundle.fontLicenses && bundle.fontLicenses.fonts.length > 0) || modelAttributionText ? (
              <button
                type="button"
                data-testid="r1pt-licenses-btn"
                onClick={() => setShowLicenses((v) => !v)}
                className={showLicenses ? 'r1p-btn r1p-btn--active' : 'r1p-btn'}
              >
                {modelAttributionText
                  ? `Licenses & Attributions (${(bundle.fontLicenses?.fonts.length ?? 0) + 1})`
                  : `Font Licenses (${bundle.fontLicenses?.fonts.length ?? 0})`}
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {showLicenses && (bundle?.fontLicenses || modelAttributionText) ? (
        <section data-testid="r1pt-font-licenses-panel" className="r1p-drawer">
          {bundle?.fontLicenses && bundle.fontLicenses.fonts.length > 0 ? (
            <div>
              <strong>Embedded Font Attestations (ADR-007)</strong>
              <ul style={{ margin: '6px 0 0', paddingInlineStart: 18 }}>
                {bundle.fontLicenses.fonts.map((f) => (
                  <li key={f.assetId}>
                    {f.family} ({String(f.weight)} {f.style}, {f.script}) — <code>{f.spdx}</code> ·{' '}
                    <span className="r1p-num">{f.byteLength.toLocaleString()} bytes</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {modelAttributionText ? (
            <div data-testid="r1pt-model-attribution-section">
              <strong>Embedded 3D Model Attribution (CC BY-SA 4.0)</strong>
              <pre
                style={{
                  margin: '6px 0 0',
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: '#0a0d0c',
                  border: '1px solid rgba(244, 240, 232, 0.08)',
                  color: '#cbd5e1',
                  whiteSpace: 'pre-wrap',
                  fontSize: 11,
                  maxHeight: 220,
                  overflow: 'auto',
                }}
              >
                {modelAttributionText}
              </pre>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Untrusted / Invalid Signature Explicit Security Gate */}
      {isUntrustedHold && bundle ? (
        <section
          data-testid="r1pt-untrusted-gate"
          role="alert"
          className="r1p-error-banner"
          style={{ padding: 20, alignItems: 'flex-start', gap: 10 }}
        >
          <strong style={{ fontSize: 15 }}>
            Security Notice: Package Signature Could Not Be Verified
          </strong>
          <p style={{ margin: 0, fontSize: 13, color: '#fee2e2' }}>
            All SHA-256 content hashes inside this archive match its manifest, but publisher
            authenticity failed ({bundle.authenticity.status}). You may pin the publisher public key
            above or open the presentation inside an isolated sandbox without network access.
          </p>
          <button
            type="button"
            data-testid="r1pt-acknowledge-untrusted"
            onClick={() => rawPackage && setAcknowledgedForBytes(rawPackage.bytes)}
            className="r1p-btn r1p-btn--danger"
          >
            Acknowledge Risk & View Sandboxed
          </button>
        </section>
      ) : null}

      {/* Presentation Stage & Playback */}
      {bundle && !isUntrustedHold && currentSlide && snapshot && controller ? (
        <section className="r1p-stage-section">
          <style data-testid="r1pt-font-styles">{loadedFonts?.fontFaceCss ?? ''}</style>
          <style data-testid="r1pt-theme-styles">
            {[
              STAGE_BASELINE_CSS,
              bundle.themeCss,
              '.r1-stage [data-r1-fragment-visible="false"] { opacity: 0; visibility: hidden; pointer-events: none; }',
            ]
              .filter(Boolean)
              .join('\n\n')}
          </style>

          {/* Responsive Stage Viewport (supports mobile swipe navigation) */}
          <div
            ref={viewportHostRef}
            data-testid="r1pt-stage-viewport"
            data-stage-width={stageW}
            data-stage-height={stageH}
            className="r1p-stage-viewport"
            onTouchStart={(e) => {
              if (interactiveBundleConfig) return;
              touchStartXRef.current = e.touches?.[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              if (interactiveBundleConfig) return;
              const startX = touchStartXRef.current;
              touchStartXRef.current = null;
              const endX = e.changedTouches?.[0]?.clientX;
              if (startX === null || endX === undefined) return;
              const dx = endX - startX;
              if (Math.abs(dx) < 48) return;
              if (dx < 0) controller.nextSlide();
              else controller.prevSlide();
            }}
            style={{
              maxWidth: interactiveBundleConfig
                ? undefined
                : isFullscreen
                  ? Math.round(stageW * stageScale)
                  : stageW,
              height: interactiveBundleConfig
                ? isFullscreen
                  ? Math.max(440, viewportAvailHeight)
                  : Math.max(360, viewportAvailHeight || 560)
                : Math.round(stageH * stageScale),
              borderRadius: bundle.compiledTheme.layout.cardRadiusPx || 12,
            }}
          >
            {interactiveBundleConfig ? (
              <SandboxedInteractiveBundleFrame
                playerHtml={interactiveBundleConfig.playerHtml}
                bundleAssets={interactiveBundleConfig.assets}
                registry={bundle.registry}
                fontFaceCss={loadedFonts?.fontFaceCss}
                slideIndex={snapshot.slideIndex}
                reducedMotion={snapshot.reducedMotion}
                onChapterChange={(index) => controller.goToSlide(index, 0)}
                onRequestFullscreen={() => void toggleFullscreen()}
              />
            ) : (
              <div
                ref={stageSurfaceRef}
                data-slide-stage
                data-r1-motion-stage
                data-slide-id={currentSlide.id}
                data-testid="r1pt-slide-stage"
                data-rtl={String(isSlideRtl)}
                dir={isSlideRtl ? 'rtl' : 'ltr'}
                className={STAGE_BASELINE_CLASS}
                style={{
                  ...(mergedStageCssVars as React.CSSProperties),
                  position: 'relative',
                  width: stageW,
                  height: stageH,
                  transformOrigin: 'top left',
                  transform: `scale(${stageScale})`,
                  background: buildSlideBackgroundOffline(currentSlide, bundle),
                  colorScheme: 'normal',
                }}
              >
                {/* Sandboxed Scene Layer (opaque iframe sandbox="allow-scripts") */}
                {currentScene &&
                (currentScene.engine === 'hyperframes' || currentScene.engine === 'r1-html') &&
                currentScene.source ? (
                  <SandboxedSceneFrame
                    compositionId={currentScene.compositionId ?? currentScene.sceneId}
                    html={currentScene.source.html}
                    css={currentScene.source.css}
                    js={currentScene.source.js}
                    durationMs={currentScene.durationMs}
                    width={currentScene.stageWidth}
                    height={currentScene.stageHeight}
                    left={subScale?.offsetX ?? 0}
                    top={subScale?.offsetY ?? 0}
                    scale={subScale?.uniformScale ?? 1}
                    slideTimeMs={snapshot.slideTimeMs}
                    fragmentIndex={snapshot.fragmentStep}
                    playing={snapshot.status === 'playing'}
                    reducedMotion={snapshot.reducedMotion}
                    fontFaceCss={loadedFonts?.fontFaceCss}
                    themeCss={bundle.themeCss}
                    scopeClass={slideSourceScope(currentSlide.id)}
                    includeStageBaseline={true}
                    dir={isSlideRtl ? 'rtl' : 'ltr'}
                    stageBackground={
                      currentScene.engine === 'r1-html'
                        ? buildSlideBackgroundOffline(currentSlide, bundle)
                        : undefined
                    }
                    cssVars={mergedStageCssVars}
                    onHotspot={(targetSlideId) => {
                      if (!targetSlideId) return;
                      const idx = visibleSlides.findIndex((s) => s.id === targetSlideId);
                      if (idx >= 0) controller.goToSlide(idx, 0);
                    }}
                  />
                ) : null}

                {/* Authoring Elements Layer */}
                {sortedElements.map((el) => {
                  const isFragVisible = fragmentEval ? fragmentEval.visibleElementIds.has(el.id) : true;
                  const projected = projectElementOffline(el, bundle);
                  const isHtmlEl = el.kind === 'html' && el.code;
                  return (
                    <div
                      key={el.id}
                      ref={registerElementNode(el.id)}
                      data-r1-el-id={el.id}
                      data-r1-animated="true"
                      data-r1-fragment-visible={isFragVisible ? 'true' : 'false'}
                      dir={isSlideRtl ? 'rtl' : 'auto'}
                      style={{
                        position: 'absolute',
                        left: el.x,
                        top: el.y,
                        width: el.w,
                        height: el.h,
                        transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
                      }}
                    >
                      {isHtmlEl ? (
                        <SandboxedSceneFrame
                          compositionId={el.id}
                          html={el.code!.html}
                          css={el.code!.css}
                          js={el.code!.js}
                          durationMs={currentSlideTimeline?.durationMs ?? 5000}
                          width={el.w}
                          height={el.h}
                          slideTimeMs={snapshot.slideTimeMs}
                          fragmentIndex={snapshot.fragmentStep}
                          playing={snapshot.status === 'playing'}
                          reducedMotion={snapshot.reducedMotion}
                          fontFaceCss={loadedFonts?.fontFaceCss}
                          themeCss={bundle.themeCss}
                          scopeClass={customCodeScope(el.id)}
                          includeStageBaseline={true}
                          dir={isSlideRtl ? 'rtl' : 'ltr'}
                          cssVars={mergedStageCssVars}
                        />
                      ) : (
                        <ElementView el={projected} />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Precision Playback Controls Bar */}
          <div
            data-testid="r1pt-playback-toolbar"
            role="toolbar"
            aria-label="Offline presentation controls"
            className="r1p-toolbar"
            style={{ maxWidth: interactiveBundleConfig ? undefined : stageW }}
          >
            <div className="r1p-scrubber-row">
              <span className="r1p-timecode" data-testid="r1pt-time-elapsed">
                {formatMs(snapshot.globalTimeMs)}
              </span>
              <input
                type="range"
                data-testid="r1pt-seek-slider"
                aria-label="Seek presentation timeline"
                className="r1p-scrubber"
                min={0}
                max={scrubberMax}
                value={scrubberVal}
                onChange={(e) => controller.seek(Number(e.target.value))}
                style={{ '--r1p-progress': `${scrubberPct.toFixed(2)}%` } as React.CSSProperties}
              />
              <span className="r1p-timecode" style={{ textAlign: 'right' }} data-testid="r1pt-time-total">
                {formatMs(snapshot.totalDurationMs)}
              </span>
            </div>

            <div className="r1p-controls-row">
              <div className="r1p-transport-group">
                <button
                  type="button"
                  data-testid="r1pt-prev-slide"
                  onClick={() => controller.prevSlide()}
                  disabled={snapshot.slideIndex <= 0}
                  className="r1p-btn"
                >
                  <SkipBack size={13} aria-hidden="true" />
                  Prev Slide
                </button>
                <button
                  type="button"
                  data-testid="r1pt-prev-fragment"
                  onClick={() => controller.prevFragment()}
                  disabled={snapshot.slideIndex <= 0 && snapshot.fragmentStep <= 0}
                  className="r1p-btn"
                >
                  <ChevronLeft size={13} aria-hidden="true" />
                  Prev Step
                </button>
                {snapshot.status === 'playing' ? (
                  <button
                    type="button"
                    data-testid="r1pt-pause-btn"
                    onClick={() => controller.pause()}
                    className="r1p-btn r1p-btn--primary"
                  >
                    <Pause size={13} aria-hidden="true" />
                    Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="r1pt-play-btn"
                    onClick={() => controller.play()}
                    className="r1p-btn r1p-btn--primary"
                  >
                    <Play size={13} aria-hidden="true" />
                    Play
                  </button>
                )}
                <button
                  type="button"
                  data-testid="r1pt-stop-btn"
                  onClick={() => controller.stop()}
                  className="r1p-btn"
                >
                  <Square size={12} aria-hidden="true" />
                  Stop
                </button>
                <button
                  type="button"
                  data-testid="r1pt-next-fragment"
                  onClick={() => controller.nextFragment()}
                  disabled={
                    snapshot.slideIndex >= snapshot.slideCount - 1 &&
                    snapshot.fragmentStep >= snapshot.totalFragments
                  }
                  className="r1p-btn"
                >
                  Next Step
                  <ChevronRight size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  data-testid="r1pt-next-slide"
                  onClick={() => controller.nextSlide()}
                  disabled={snapshot.slideIndex >= snapshot.slideCount - 1}
                  className="r1p-btn"
                >
                  Next Slide
                  <SkipForward size={13} aria-hidden="true" />
                </button>
              </div>

              <div className="r1p-utility-group">
                <span data-testid="r1pt-status-readout" className="r1p-num" style={{ color: '#a6b1ac' }}>
                  Slide {snapshot.slideIndex + 1}/{snapshot.slideCount} · Fragment{' '}
                  {snapshot.fragmentStep}/{snapshot.totalFragments} · {snapshot.status}
                </span>

                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ color: '#9aa5a0' }}>Speed</span>
                  <Select
                    size="xs"
                    data-testid="r1pt-speed-select"
                    aria-label="Playback speed"
                    value={String(snapshot.playbackRate)}
                    onChange={(e) => controller.setPlaybackRate(Number(e.target.value))}
                    className="w-[74px] border-white/15 bg-[#0a0d0c] text-[#f3efe6]"
                  >
                    {SPEED_PRESETS.map((r) => (
                      <option key={r} value={String(r)}>
                        {r}x
                      </option>
                    ))}
                  </Select>
                </div>

                <label className="r1p-check-label">
                  <input
                    type="checkbox"
                    data-testid="r1pt-reduced-motion-toggle"
                    checked={reducedMotion}
                    onChange={(e) => setReducedMotion(e.target.checked)}
                  />
                  Reduced Motion
                </label>

                <button
                  type="button"
                  data-testid="r1pt-slides-drawer-btn"
                  onClick={() => setShowSlideDrawer((v) => !v)}
                  className={showSlideDrawer ? 'r1p-btn r1p-btn--active' : 'r1p-btn'}
                >
                  <Layers size={13} aria-hidden="true" />
                  <span className="r1p-num">Slides ({snapshot.slideCount})</span>
                </button>

                <button
                  type="button"
                  data-testid="r1pt-notes-btn"
                  onClick={() => setShowNotes((v) => !v)}
                  className={showNotes ? 'r1p-btn r1p-btn--active' : 'r1p-btn'}
                >
                  <FileText size={13} aria-hidden="true" />
                  Notes
                </button>

                <button
                  type="button"
                  data-testid="r1pt-fullscreen-btn"
                  onClick={() => void toggleFullscreen()}
                  className="r1p-btn"
                >
                  {isFullscreen ? (
                    <>
                      <Minimize2 size={13} aria-hidden="true" />
                      Exit Fullscreen
                    </>
                  ) : (
                    <>
                      <Maximize2 size={13} aria-hidden="true" />
                      Fullscreen
                    </>
                  )}
                </button>
              </div>
            </div>

            {showSlideDrawer ? (
              <div
                data-testid="r1pt-slides-drawer"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 6,
                  paddingTop: 8,
                  borderTop: '1px solid rgba(244, 240, 232, 0.08)',
                }}
              >
                {visibleSlides.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => controller.goToSlide(idx, 0)}
                    className={idx === snapshot.slideIndex ? 'r1p-btn r1p-btn--primary' : 'r1p-btn'}
                  >
                    {idx + 1}. {s.name || `Slide ${idx + 1}`}
                  </button>
                ))}
              </div>
            ) : null}

            {showNotes ? (
              <div
                data-testid="r1pt-notes-panel"
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: '#0a0d0c',
                  border: '1px solid rgba(244, 240, 232, 0.1)',
                  fontSize: 12,
                  color: '#cbd5e1',
                  whiteSpace: 'pre-wrap',
                }}
              >
                <strong style={{ color: '#6ee7b7', display: 'block', marginBottom: 4 }}>
                  Speaker Notes — Slide {snapshot.slideIndex + 1}
                </strong>
                {currentSlide.notes?.trim() || 'No speaker notes on this slide.'}
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}
