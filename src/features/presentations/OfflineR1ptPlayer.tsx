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
  consumeDesktopPendingR1pt,
  isDesktopR1ptAvailable,
  openDesktopR1ptFile,
  saveDesktopOrBrowserR1ptFile,
  subscribeDesktopR1ptOpened,
} from '@/lib/desktop/r1pt-bridge';
import type { PresentationElement } from '@/lib/presentations/schema';
import { STAGE_BASELINE_CLASS, STAGE_BASELINE_CSS } from '@/lib/presentations/stage-baseline';
import { detectPresentationRtl, detectSlideRtl } from '@/lib/presentations/v4/font-packs';
import { evaluateFragmentStep } from '@/lib/presentations/v4/fragment-system';
import type { ElementV4, SlideV4 } from '@/lib/presentations/v4/ir';
import { computeSubCompositionScale } from '@/lib/presentations/v4/theme-stage';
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
import { SandboxedSceneFrame } from './SandboxedSceneFrame';

export interface OfflineR1ptPlayerProps {
  initialBytes?: Uint8Array;
  initialFileName?: string;
  trustStore?: R1ptTrustStore;
  defaultSignaturePolicy?: R1ptSignaturePolicy;
  initialReducedMotion?: boolean;
  clock?: PlaybackClock;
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

  if (assetRef && (assetRef.category === 'image' || assetRef.category === 'graphic')) {
    const resolved = bundle.assetLoader.resolveAssetUrl(assetRef, {
      preferDataUrl: true,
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
  bg: string;
  fg: string;
  border: string;
} {
  if (auth.status === 'verified-publisher') {
    return {
      statusKey: 'verified-publisher',
      label: `Verified Publisher: ${auth.publisherLabel}`,
      detail: `Ed25519 signed (${auth.keyId} · ${auth.trustLevel})`,
      bg: '#ecfdf5',
      fg: '#065f46',
      border: '#6ee7b7',
    };
  }
  if (auth.status === 'unsigned') {
    return {
      statusKey: 'unsigned',
      label: 'Unsigned Local Package',
      detail: 'SHA-256 integrity verified locally (no publisher digital signature).',
      bg: '#fffbeb',
      fg: '#92400e',
      border: '#fcd34d',
    };
  }
  return {
    statusKey: 'untrusted',
    label: `Untrusted / Invalid Signature (${auth.status})`,
    detail: auth.reason,
    bg: '#fef2f2',
    fg: '#991b1b',
    border: '#fca5a5',
  };
}

export function OfflineR1ptPlayer({
  initialBytes,
  initialFileName,
  trustStore,
  defaultSignaturePolicy = 'inspect-only',
  initialReducedMotion = false,
  clock,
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
  const isDesktopEnv = useSyncExternalStore(
    () => () => undefined,
    () => isDesktopR1ptAvailable(),
    () => false,
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const viewportHostRef = useRef<HTMLDivElement | null>(null);
  const [viewportWidth, setViewportWidth] = useState(0);

  const elementRefs = useRef<Map<string, HTMLElement>>(new Map());
  const stageSurfaceRef = useRef<HTMLDivElement | null>(null);

  // Consume pending Windows Explorer file & subscribe to incoming Desktop open notifications
  useEffect(() => {
    if (!isDesktopEnv || initialBytes) return;

    let alive = true;
    const loadPending = async () => {
      const res = await consumeDesktopPendingR1pt();
      if (!alive) return;
      if (res.ok) {
        setUserSelectedPackage({
          bytes: res.bytes,
          fileName: res.fileName,
          forPropBytes: initialBytes,
        });
        setManualActionError(null);
        setSaveMessage(null);
      }
    };
    void loadPending();

    const unsub = subscribeDesktopR1ptOpened(() => {
      void loadPending();
    });

    return () => {
      alive = false;
      unsub();
    };
  }, [isDesktopEnv, initialBytes]);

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

  // Verify `.r1pt` bytes asynchronously prior to extraction & rendering
  useEffect(() => {
    if (!rawPackage) return;
    let cancelled = false;
    const targetBytes = rawPackage.bytes;

    void verifyAndExtractR1ptInBrowser(targetBytes, {
      trustStore: effectiveTrustStore,
      signaturePolicy: effectivePolicy,
    }).then((res) => {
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
          error: { code: res.code, error: res.error, details: res.details },
        });
        return;
      }
      setVerifyState({
        forBytes: targetBytes,
        policy: effectivePolicy,
        trustKeySig,
        bundle: res,
        error: null,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [rawPackage, effectiveTrustStore, effectivePolicy, trustKeySig]);

  const isCurrentVerifyResult = Boolean(
    rawPackage &&
      verifyState &&
      verifyState.forBytes === rawPackage.bytes &&
      verifyState.policy === effectivePolicy &&
      verifyState.trustKeySig === trustKeySig,
  );
  const verifying = Boolean(rawPackage && !isCurrentVerifyResult);
  const bundle = isCurrentVerifyResult ? verifyState!.bundle : null;
  const loadError = manualActionError ?? (isCurrentVerifyResult ? verifyState!.error : null);

  // Dispose active assetLoader whenever superseded or unmounted
  useEffect(() => {
    return () => {
      verifyState?.bundle?.assetLoader.dispose();
    };
  }, [verifyState]);

  // Measure responsive stage viewport container cleanly
  useEffect(() => {
    const el = viewportHostRef.current;
    if (!el) return;
    const updateWidth = () => {
      const w = el.clientWidth;
      if (w > 0) setViewportWidth(w);
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, [bundle]);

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

  useEffect(() => {
    if (!controller || !currentSlide) return;
    controller.bindSlideTargets({
      resolveElement: (id) => elementRefs.current.get(id) ?? null,
      incomingStageEl: stageSurfaceRef.current,
      runEntranceTransition: true,
    });
    return () => {
      controller.unbindSlideTargets();
    };
  }, [controller, currentSlide, snapshot?.slideIndex]);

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

  const isDeckRtl = useMemo(
    () => (bundle ? detectPresentationRtl(bundle.presentation) : false),
    [bundle],
  );
  const isSlideRtl = useMemo(
    () => detectSlideRtl(currentSlide) || isDeckRtl,
    [currentSlide, isDeckRtl],
  );

  // Keyboard shortcuts while deck is active
  useEffect(() => {
    if (!controller) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      const tag = (ev.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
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
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [controller]);

  const handleOpenFileInput = async (file: File | undefined | null) => {
    if (!file) return;
    const buf = new Uint8Array(await file.arrayBuffer());
    setUserSelectedPackage({
      bytes: buf,
      fileName: file.name || 'presentation.r1pt',
      forPropBytes: initialBytes,
    });
    setManualActionError(null);
    setSaveMessage(null);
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
    const res = await saveDesktopOrBrowserR1ptFile(rawPackage.fileName, rawPackage.bytes);
    if (res.ok) {
      setSaveMessage(`Saved ${res.fileName} (${res.byteLength.toLocaleString()} bytes)`);
    } else if (!res.canceled) {
      setSaveMessage(`Save error: ${res.error}`);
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
  const stageScale = viewportWidth > 0 ? Math.min(1, viewportWidth / stageW) : 1;

  const currentScene = currentSlide?.scene;
  const subScale =
    currentScene && bundle && (currentScene.engine === 'hyperframes' || currentScene.engine === 'r1-html')
      ? computeSubCompositionScale(bundle.presentation.stage, currentScene.stageWidth, currentScene.stageHeight)
      : null;

  return (
    <div
      data-testid="r1pt-offline-player"
      style={{
        minHeight: '100vh',
        background: '#0f1412',
        color: '#f5f2eb',
        fontFamily: isSlideRtl
          ? '"IBM Plex Sans Arabic", "Inter", system-ui, sans-serif'
          : '"Inter", "IBM Plex Sans Arabic", system-ui, sans-serif',
        padding: '16px 20px 32px',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer?.files?.[0];
        if (f) void handleOpenFileInput(f);
      }}
    >
      {/* Top Bar */}
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '10px 14px',
          borderRadius: 12,
          border: '1px solid rgba(255,255,255,0.12)',
          background: '#171d1a',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 15, letterSpacing: '0.01em' }}>
            R1 Offline Presentation Player
          </strong>
          {rawPackage ? (
            <span
              data-testid="r1pt-filename"
              style={{
                fontSize: 12,
                padding: '2px 8px',
                borderRadius: 999,
                background: 'rgba(255,255,255,0.08)',
              }}
            >
              {rawPackage.fileName}
            </span>
          ) : null}
          <span
            style={{
              fontSize: 11,
              padding: '2px 8px',
              borderRadius: 999,
              background: '#12261e',
              color: '#86efac',
              border: '1px solid rgba(134,239,172,0.28)',
            }}
          >
            Offline Mode · Zero Auth
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {isDesktopEnv ? (
            <button
              type="button"
              data-testid="r1pt-desktop-open-btn"
              onClick={() => void handleDesktopOpenClick()}
              style={btnStyle('#166549', '#ffffff')}
            >
              Open .r1pt (Desktop)
            </button>
          ) : null}

          <button
            type="button"
            data-testid="r1pt-browse-btn"
            onClick={() => fileInputRef.current?.click()}
            style={btnStyle('#1f2924', '#f5f2eb')}
          >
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
              style={btnStyle('#1f2924', '#f5f2eb')}
            >
              Save .r1pt Copy
            </button>
          ) : null}

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, cursor: 'pointer' }}>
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
            style={btnStyle('#1f2924', '#d1d5db')}
          >
            Trust Keys ({effectiveTrustStore.listKeys().length})
          </button>
        </div>
      </header>

      {saveMessage ? (
        <div
          data-testid="r1pt-save-status"
          style={{
            padding: '8px 12px',
            borderRadius: 8,
            background: '#172821',
            border: '1px solid #34d399',
            fontSize: 12,
          }}
        >
          {saveMessage}
        </div>
      ) : null}

      {/* Pin Publisher Key Drawer */}
      {showPinForm ? (
        <form
          onSubmit={handlePinKeySubmit}
          data-testid="r1pt-pin-key-form"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            padding: 12,
            borderRadius: 10,
            border: '1px solid rgba(255,255,255,0.14)',
            background: '#141a17',
          }}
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
              style={inputStyle}
            />
            <input
              placeholder="Publisher label"
              value={pinLabel}
              onChange={(e) => setPinLabel(e.target.value)}
              style={inputStyle}
            />
          </div>
          <textarea
            placeholder="-----BEGIN PUBLIC KEY-----&#10;...&#10;-----END PUBLIC KEY-----"
            value={pinPem}
            onChange={(e) => setPinPem(e.target.value)}
            rows={3}
            required
            style={{ ...inputStyle, width: '100%', fontFamily: 'monospace' }}
          />
          {pinFormError ? (
            <div style={{ color: '#fca5a5', fontSize: 12 }}>{pinFormError}</div>
          ) : null}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" style={btnStyle('#166549', '#ffffff')}>
              Add Trusted Key
            </button>
            <button type="button" onClick={() => setShowPinForm(false)} style={btnStyle('#262f2b', '#e5e7eb')}>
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
          style={{
            padding: 16,
            borderRadius: 12,
            border: '1px solid #f87171',
            background: '#2b1215',
            color: '#fecaca',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <strong style={{ fontSize: 14 }}>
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

      {/* Empty Dropzone */}
      {!rawPackage && !verifying && !loadError ? (
        <section
          data-testid="r1pt-empty-dropzone"
          style={{
            padding: '48px 24px',
            borderRadius: 14,
            border: '2px dashed rgba(255,255,255,0.2)',
            background: '#141917',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 18 }}>Drop a `.r1pt` Presentation Here</h2>
          <p style={{ margin: 0, fontSize: 13, color: '#9ca3af', maxWidth: 520 }}>
            Packages are verified locally via ZIP structure inspection, SHA-256 content digests,
            and Ed25519 publisher signatures before rendering — 100% offline without sign-in.
          </p>
        </section>
      ) : null}

      {verifying ? (
        <div data-testid="r1pt-verifying" style={{ padding: 16, fontSize: 13, color: '#9ca3af' }}>
          Verifying ZIP security, SHA-256 digests, Ed25519 signature, and IR v4 payload…
        </div>
      ) : null}

      {/* Trust & Integrity Status Bar */}
      {bundle && trustBadge ? (
        <section
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            alignItems: 'stretch',
            justifyContent: 'space-between',
          }}
        >
          <div
            data-testid="r1pt-trust-badge"
            data-trust-status={trustBadge.statusKey}
            style={{
              flex: '1 1 320px',
              padding: '10px 14px',
              borderRadius: 10,
              background: trustBadge.bg,
              color: trustBadge.fg,
              border: `1px solid ${trustBadge.border}`,
              fontSize: 12,
            }}
          >
            <div style={{ fontWeight: 700, fontSize: 13 }}>{trustBadge.label}</div>
            <div>{trustBadge.detail}</div>
          </div>

          <div
            data-testid="r1pt-integrity-badge"
            data-offline-ready={String(bundle.offlineAudit.offlineReady)}
            style={{
              flex: '1 1 320px',
              padding: '10px 14px',
              borderRadius: 10,
              background: '#161f1b',
              border: '1px solid rgba(255,255,255,0.14)',
              fontSize: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <div>
              <div style={{ fontWeight: 700, color: '#a7f3d0' }}>
                SHA-256 Integrity Verified · {bundle.manifest.presentation.stage.width}×
                {bundle.manifest.presentation.stage.height}
              </div>
              <div style={{ color: '#cbd5e1' }}>
                {bundle.integrityReport.filesVerified} files ·{' '}
                {bundle.integrityReport.assetHashesVerified} assets ·{' '}
                {loadedFonts?.loaded.length ?? 0} embedded fonts · digest{' '}
                <code>{bundle.integrityReport.manifestSha256.slice(0, 12)}…</code>
              </div>
            </div>
            {bundle.fontLicenses && bundle.fontLicenses.fonts.length > 0 ? (
              <button
                type="button"
                data-testid="r1pt-licenses-btn"
                onClick={() => setShowLicenses((v) => !v)}
                style={btnStyle('#24302a', '#e5e7eb')}
              >
                Font Licenses ({bundle.fontLicenses.fonts.length})
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {showLicenses && bundle?.fontLicenses ? (
        <section
          data-testid="r1pt-font-licenses-panel"
          style={{
            padding: 12,
            borderRadius: 10,
            background: '#141917',
            border: '1px solid rgba(255,255,255,0.14)',
            fontSize: 12,
          }}
        >
          <strong>Embedded Font Attestations (ADR-007)</strong>
          <ul style={{ margin: '6px 0 0', paddingInlineStart: 18 }}>
            {bundle.fontLicenses.fonts.map((f) => (
              <li key={f.assetId}>
                {f.family} ({String(f.weight)} {f.style}, {f.script}) — <code>{f.spdx}</code> ·{' '}
                {f.byteLength.toLocaleString()} bytes
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Untrusted / Invalid Signature Explicit Security Gate */}
      {isUntrustedHold && bundle ? (
        <section
          data-testid="r1pt-untrusted-gate"
          role="alert"
          style={{
            padding: 20,
            borderRadius: 12,
            background: '#2b1215',
            border: '1px solid #f87171',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            alignItems: 'flex-start',
          }}
        >
          <strong style={{ fontSize: 15, color: '#fecaca' }}>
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
            style={btnStyle('#b91c1c', '#ffffff')}
          >
            Acknowledge Risk & View Sandboxed
          </button>
        </section>
      ) : null}

      {/* Presentation Stage & Playback */}
      {bundle && !isUntrustedHold && currentSlide && snapshot && controller ? (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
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

          {/* Responsive Stage Viewport */}
          <div
            ref={viewportHostRef}
            data-testid="r1pt-stage-viewport"
            data-stage-width={stageW}
            data-stage-height={stageH}
            style={{
              position: 'relative',
              width: '100%',
              maxWidth: stageW,
              margin: '0 auto',
              height: Math.round(stageH * stageScale),
              overflow: 'hidden',
              borderRadius: bundle.compiledTheme.layout.cardRadiusPx || 12,
              border: '1px solid rgba(255,255,255,0.12)',
              boxShadow: '0 20px 50px rgba(0,0,0,0.45)',
            }}
          >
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
                ...(bundle.compiledTheme.cssCustomProperties as React.CSSProperties),
                position: 'relative',
                width: stageW,
                height: stageH,
                transformOrigin: 'top left',
                transform: `scale(${stageScale})`,
                background: buildSlideBackgroundOffline(currentSlide, bundle),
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
                      />
                    ) : (
                      <ElementView el={projected} />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Playback Controls Bar */}
          <div
            data-testid="r1pt-playback-toolbar"
            role="toolbar"
            aria-label="Offline presentation controls"
            style={{
              maxWidth: stageW,
              width: '100%',
              margin: '0 auto',
              padding: '10px 14px',
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.12)',
              background: '#171d1a',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 12, minWidth: 44 }} data-testid="r1pt-time-elapsed">
                {formatMs(snapshot.globalTimeMs)}
              </span>
              <input
                type="range"
                data-testid="r1pt-seek-slider"
                aria-label="Seek presentation timeline"
                min={0}
                max={Math.max(100, Math.round(snapshot.totalDurationMs))}
                value={Math.min(Math.round(snapshot.totalDurationMs), Math.round(snapshot.globalTimeMs))}
                onChange={(e) => controller.seek(Number(e.target.value))}
                style={{ flex: 1 }}
              />
              <span style={{ fontSize: 12, minWidth: 44, textAlign: 'right' }} data-testid="r1pt-time-total">
                {formatMs(snapshot.totalDurationMs)}
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                <button
                  type="button"
                  data-testid="r1pt-prev-slide"
                  onClick={() => controller.prevSlide()}
                  disabled={snapshot.slideIndex <= 0}
                  style={btnStyle('#232b27', '#f5f2eb')}
                >
                  Prev Slide
                </button>
                <button
                  type="button"
                  data-testid="r1pt-prev-fragment"
                  onClick={() => controller.prevFragment()}
                  disabled={snapshot.slideIndex <= 0 && snapshot.fragmentStep <= 0}
                  style={btnStyle('#232b27', '#f5f2eb')}
                >
                  Prev Step
                </button>
                {snapshot.status === 'playing' ? (
                  <button
                    type="button"
                    data-testid="r1pt-pause-btn"
                    onClick={() => controller.pause()}
                    style={btnStyle('#166549', '#ffffff')}
                  >
                    Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="r1pt-play-btn"
                    onClick={() => controller.play()}
                    style={btnStyle('#166549', '#ffffff')}
                  >
                    Play
                  </button>
                )}
                <button
                  type="button"
                  data-testid="r1pt-stop-btn"
                  onClick={() => controller.stop()}
                  style={btnStyle('#232b27', '#f5f2eb')}
                >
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
                  style={btnStyle('#232b27', '#f5f2eb')}
                >
                  Next Step
                </button>
                <button
                  type="button"
                  data-testid="r1pt-next-slide"
                  onClick={() => controller.nextSlide()}
                  disabled={snapshot.slideIndex >= snapshot.slideCount - 1}
                  style={btnStyle('#232b27', '#f5f2eb')}
                >
                  Next Slide
                </button>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', fontSize: 12 }}>
                <span data-testid="r1pt-status-readout">
                  Slide {snapshot.slideIndex + 1}/{snapshot.slideCount} · Fragment{' '}
                  {snapshot.fragmentStep}/{snapshot.totalFragments} · {snapshot.status}
                </span>

                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  Speed
                  <select
                    data-testid="r1pt-speed-select"
                    aria-label="Playback speed"
                    value={String(snapshot.playbackRate)}
                    onChange={(e) => controller.setPlaybackRate(Number(e.target.value))}
                    style={inputStyle}
                  >
                    {SPEED_PRESETS.map((r) => (
                      <option key={r} value={String(r)}>
                        {r}x
                      </option>
                    ))}
                  </select>
                </label>

                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    data-testid="r1pt-reduced-motion-toggle"
                    checked={reducedMotion}
                    onChange={(e) => setReducedMotion(e.target.checked)}
                  />
                  Reduced Motion
                </label>
              </div>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function btnStyle(bg: string, color: string): React.CSSProperties {
  return {
    background: bg,
    color,
    border: '1px solid rgba(255,255,255,0.16)',
    borderRadius: 8,
    padding: '6px 12px',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
  };
}

const inputStyle: React.CSSProperties = {
  background: '#0f1412',
  color: '#f5f2eb',
  border: '1px solid rgba(255,255,255,0.2)',
  borderRadius: 6,
  padding: '5px 8px',
  fontSize: 12,
};
