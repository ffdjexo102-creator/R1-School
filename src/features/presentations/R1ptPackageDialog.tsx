'use client';

// ─── R1 Presentation Studio 4.0: Studio .r1pt Package Dialog ─────────────────
// Integrates Phase 1–6 `.r1pt` export, verification, offline preview, Publisher
// Trust status, and SIL OFL 1.1 font + embedded asset management directly into
// R1 Presentation Studio without altering Studio's existing playback or format.

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FolderOpen,
  Package,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  isDesktopR1ptAvailable,
  openDesktopR1ptFile,
  saveDesktopOrBrowserR1ptFile,
} from '@/lib/desktop/r1pt-bridge';
import type { Presentation } from '@/lib/presentations/schema';
import type { ProvisionedFontPackEntry } from '@/lib/presentations/v4/font-packs';
import {
  auditStudioDeckOfflineReadiness,
  exportPresentationToR1ptBrowser,
  projectVerifiedR1ptToStudioDocument,
} from '@/lib/presentations/v4/r1pt-browser-export';
import {
  createProductionR1ptTrustStore,
  summarizeTrustStore,
} from '@/lib/presentations/v4/r1pt-production-trust';
import type {
  R1ptAuthenticityReport,
  R1ptTrustStore,
} from '@/lib/presentations/v4/r1pt-trust-and-sandbox';
import {
  verifyAndExtractR1ptInBrowser,
  type VerifiedOfflineR1ptBundle,
} from '@/lib/presentations/v4/r1pt-web-verifier';
import { createDefaultStageConfig, type StagePresetName } from '@/lib/presentations/v4/theme-stage';
import { OfflineR1ptPlayer } from './OfflineR1ptPlayer';
import { Segmented, ToolButton } from './editor-ui';

export interface ImportedR1ptMeta {
  readonly fileName: string;
  readonly statusKey: 'verified-publisher' | 'unsigned' | 'untrusted';
  readonly label: string;
  readonly detail: string;
}

export interface R1ptPackageDialogProps {
  open: boolean;
  onClose: () => void;
  doc: Presentation;
  readOnly?: boolean;
  importedMeta?: ImportedR1ptMeta | null;
  onImported: (doc: Presentation, meta: ImportedR1ptMeta) => void;
  trustStore?: R1ptTrustStore;
  readFontBytes?: (entry: ProvisionedFontPackEntry) => Promise<Uint8Array | null> | Uint8Array | null;
  readLicenseText?: (licensePublicPath: string) => Promise<string | null> | string | null;
  fetchAssetUrl?: (url: string) => Promise<{ bytes: Uint8Array; mimeType?: string } | null>;
}

type PackageTab = 'export' | 'import' | 'assets';
type StageChoice = 'current' | StagePresetName;

function describeAuthenticity(auth: R1ptAuthenticityReport): Omit<ImportedR1ptMeta, 'fileName'> {
  if (auth.status === 'verified-publisher') {
    return {
      statusKey: 'verified-publisher',
      label: `Verified Publisher: ${auth.publisherLabel}`,
      detail: `Ed25519 signature verified (${auth.keyId} · ${auth.trustLevel}).`,
    };
  }
  if (auth.status === 'unsigned') {
    return {
      statusKey: 'unsigned',
      label: 'Unsigned Local Package',
      detail: 'SHA-256 integrity verified across all files, but no publisher digital signature is attached.',
    };
  }
  return {
    statusKey: 'untrusted',
    label: `Untrusted / Invalid Signature (${auth.status})`,
    detail: auth.reason,
  };
}

export function R1ptPackageDialog({
  open,
  onClose,
  doc,
  readOnly = false,
  importedMeta,
  onImported,
  trustStore,
  readFontBytes,
  readLicenseText,
  fetchAssetUrl,
}: R1ptPackageDialogProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastBuildRef = useRef<{
    doc: Presentation;
    stageChoice: StageChoice;
    stripRemote: boolean;
    readFontBytes: R1ptPackageDialogProps['readFontBytes'];
    readLicenseText: R1ptPackageDialogProps['readLicenseText'];
    fetchAssetUrl: R1ptPackageDialogProps['fetchAssetUrl'];
    result: Extract<Awaited<ReturnType<typeof exportPresentationToR1ptBrowser>>, { ok: true }>;
  } | null>(null);

  const [tab, setTab] = useState<PackageTab>('export');
  const [stageChoice, setStageChoice] = useState<StageChoice>('current');
  const [stripRemote, setStripRemote] = useState(false);

  const [busyExport, setBusyExport] = useState(false);
  const [exportStatus, setExportStatus] = useState<{ ok: boolean; message: string; sha256?: string } | null>(null);

  const [previewPackage, setPreviewPackage] = useState<{ bytes: Uint8Array; fileName: string } | null>(null);

  const [busyImport, setBusyImport] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [candidate, setCandidate] = useState<{
    fileName: string;
    bytes: Uint8Array;
    bundle: VerifiedOfflineR1ptBundle;
  } | null>(null);
  const [ackUntrusted, setAckUntrusted] = useState(false);

  const isDesktop = useSyncExternalStore(
    () => () => undefined,
    () => isDesktopR1ptAvailable(),
    () => false,
  );

  const effectiveTrustStore = useMemo<R1ptTrustStore>(() => {
    if (trustStore) {
      return createProductionR1ptTrustStore([], { extraRecords: trustStore.listKeys() });
    }
    return createProductionR1ptTrustStore();
  }, [trustStore]);

  const trustSummary = useMemo(
    () => summarizeTrustStore(effectiveTrustStore),
    [effectiveTrustStore],
  );

  const readiness = useMemo(() => auditStudioDeckOfflineReadiness(doc), [doc]);

  useEffect(() => {
    if (!open) {
      lastBuildRef.current = null;
      return;
    }
    const prev = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => prev?.focus?.();
  }, [open]);

  // Dispose any verified bundle assetLoader when replaced or unmounted
  useEffect(() => {
    return () => {
      candidate?.bundle.assetLoader.dispose();
    };
  }, [candidate]);

  if (!open) return null;

  const targetStage =
    stageChoice === 'current'
      ? undefined
      : createDefaultStageConfig(stageChoice);

  const runBrowserExport = async () => {
    const cached = lastBuildRef.current;
    if (
      cached &&
      cached.doc === doc &&
      cached.stageChoice === stageChoice &&
      cached.stripRemote === stripRemote &&
      cached.readFontBytes === readFontBytes &&
      cached.readLicenseText === readLicenseText &&
      cached.fetchAssetUrl === fetchAssetUrl
    ) {
      return cached.result;
    }
    const built = await exportPresentationToR1ptBrowser({
      presentation: doc,
      stage: targetStage,
      rtl: readiness.isRtl || undefined,
      stripUnresolvedRemoteImages: stripRemote,
      fetchUrl: fetchAssetUrl,
      readFontBytes,
      readLicenseText,
    });
    if (built.ok) {
      lastBuildRef.current = {
        doc,
        stageChoice,
        stripRemote,
        readFontBytes,
        readLicenseText,
        fetchAssetUrl,
        result: built,
      };
    }
    return built;
  };

  const handleExportR1pt = async () => {
    setBusyExport(true);
    setExportStatus(null);
    try {
      const built = await runBrowserExport();
      if (!built.ok) {
        setExportStatus({ ok: false, message: `${built.code}: ${built.error}` });
        return;
      }
      const saved = await saveDesktopOrBrowserR1ptFile(built.filename, built.buffer);
      if (!saved.ok) {
        if (saved.canceled) {
          setExportStatus({ ok: false, message: 'Export canceled.' });
        } else {
          setExportStatus({ ok: false, message: saved.error });
        }
        return;
      }
      setExportStatus({
        ok: true,
        message: `Exported ${saved.fileName} (${saved.byteLength.toLocaleString()} bytes · ${built.embeddedFontCount} fonts, ${built.embeddedAssetCount} assets · Unsigned Local)`,
        sha256: built.packageSha256,
      });
    } catch (err) {
      setExportStatus({
        ok: false,
        message: err instanceof Error ? err.message : 'Failed building .r1pt package.',
      });
    } finally {
      setBusyExport(false);
    }
  };

  const handlePreviewCurrentOffline = async () => {
    setBusyExport(true);
    setExportStatus(null);
    try {
      const built = await runBrowserExport();
      if (!built.ok) {
        setExportStatus({ ok: false, message: `${built.code}: ${built.error}` });
        return;
      }
      setPreviewPackage({ bytes: built.buffer, fileName: built.filename });
    } catch (err) {
      setExportStatus({
        ok: false,
        message: err instanceof Error ? err.message : 'Failed building offline preview.',
      });
    } finally {
      setBusyExport(false);
    }
  };

  const verifyIncomingBytes = async (bytes: Uint8Array, fileName: string) => {
    setBusyImport(true);
    setImportError(null);
    setAckUntrusted(false);
    setCandidate(null);
    try {
      const verdict = await verifyAndExtractR1ptInBrowser(bytes, {
        trustStore: effectiveTrustStore,
        signaturePolicy: 'inspect-only',
      });
      if (!verdict.ok) {
        setImportError(`${verdict.code}: ${verdict.error}`);
        return;
      }
      setCandidate({ fileName, bytes, bundle: verdict });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed verifying .r1pt archive.');
    } finally {
      setBusyImport(false);
    }
  };

  const handleDesktopImportClick = async () => {
    setImportError(null);
    const res = await openDesktopR1ptFile();
    if (!res.ok) {
      if (!res.canceled) setImportError(`${res.code}: ${res.error}`);
      return;
    }
    await verifyIncomingBytes(res.bytes, res.fileName);
  };

  const handleWebFileSelected = async (file: File | undefined | null) => {
    if (!file) return;
    const buf = new Uint8Array(await file.arrayBuffer());
    await verifyIncomingBytes(buf, file.name || 'presentation.r1pt');
  };

  const candidateTrust = candidate ? describeAuthenticity(candidate.bundle.authenticity) : null;
  const canCommitImport = Boolean(
    candidate &&
      !readOnly &&
      candidateTrust &&
      (candidateTrust.statusKey !== 'untrusted' || ackUntrusted),
  );

  const handleCommitImport = () => {
    if (!candidate || !candidateTrust || !canCommitImport) return;
    const projected = projectVerifiedR1ptToStudioDocument(candidate.bundle);
    onImported(projected.doc, {
      fileName: candidate.fileName,
      ...candidateTrust,
    });
    onClose();
  };

  return (
    <>
      <div
        className="r1-anim-backdrop fixed inset-0 z-50 flex items-end justify-center bg-[var(--color-overlay)] p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:items-center sm:p-4"
        onClick={onClose}
        role="presentation"
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Studio 4.0 .r1pt Package"
          data-testid="r1pt-package-dialog"
          className="r1-anim-dialog max-h-[100dvh] w-full max-w-xl overflow-y-auto overscroll-contain rounded-[var(--radius-container,12px)] border border-[var(--color-border-emphasized)] bg-[var(--color-background-card)] p-5 shadow-[var(--shadow-high)] sm:max-h-[90dvh]"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !previewPackage) onClose();
          }}
        >
          {/* Header */}
          <div className="flex items-start gap-3">
            <span
              className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] bg-[var(--color-accent-muted)] text-[var(--color-accent)]"
              aria-hidden="true"
            >
              <Package size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--color-text-primary)]">
                Studio 4.0 Offline Package (.r1pt)
              </h2>
              <p className="mt-0.5 truncate text-[12px] text-[var(--color-text-secondary)]">
                {doc.title} · {readiness.stageWidth}×{readiness.stageHeight} · {readiness.slideCount} slides
              </p>
            </div>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close .r1pt dialog"
              className="rounded p-1 text-[var(--color-text-disabled)] transition-colors hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)]"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          {importedMeta ? (
            <div
              data-testid="studio-r1pt-active-meta"
              className={`mt-3 flex items-center gap-2 rounded-[6px] border px-3 py-2 text-[11px] ${
                importedMeta.statusKey === 'verified-publisher'
                  ? 'border-[var(--color-border-success)] bg-[var(--color-success-muted)] text-[var(--color-on-success-muted)]'
                  : importedMeta.statusKey === 'unsigned'
                    ? 'border-[var(--color-border-warning)] bg-[var(--color-warning-muted)] text-[var(--color-on-warning-muted)]'
                    : 'border-[var(--color-border-error)] bg-[var(--color-error-muted)] text-[var(--color-on-error-muted)]'
              }`}
            >
              {importedMeta.statusKey === 'verified-publisher' ? (
                <ShieldCheck size={14} className="shrink-0" />
              ) : (
                <ShieldAlert size={14} className="shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <span className="font-semibold">Opened from {importedMeta.fileName}: </span>
                <span>{importedMeta.label}</span>
              </div>
            </div>
          ) : null}

          {/* Tabs */}
          <div className="mt-4">
            <Segmented
              ariaLabel=".r1pt package sections"
              value={tab}
              options={[
                { value: 'export', label: 'Export & Preview', title: 'Export .r1pt or preview offline' },
                { value: 'import', label: 'Import & Verify', title: 'Import and verify a .r1pt package' },
                { value: 'assets', label: 'Assets & Fonts', title: 'Inspect embedded assets, SIL OFL fonts, and trust keys' },
              ]}
              onChange={(v) => setTab(v as PackageTab)}
            />
          </div>

          {/* Tab 1: Export & Offline Preview */}
          {tab === 'export' && (
            <div className="mt-4 space-y-4" data-testid="r1pt-tab-export">
              <div className="rounded-md border border-[var(--color-border)] bg-[var(--color-background-surface)] p-3 text-[12px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-[var(--color-text-primary)]">
                    Offline Export Readiness
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      readiness.readyForOfflineExport
                        ? 'bg-[var(--color-success-muted)] text-[var(--color-on-success-muted)]'
                        : 'bg-[var(--color-warning-muted)] text-[var(--color-on-warning-muted)]'
                    }`}
                  >
                    {readiness.readyForOfflineExport ? 'Self-Contained Ready' : `${readiness.remoteUrls.length} Remote URL(s)`}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] text-[var(--color-text-secondary)]">
                  Bundles verified SIL OFL 1.1 fonts ({readiness.provisionedFonts.length} .woff2 packs),
                  localized images ({readiness.embeddedDataImages + readiness.blobImages + readiness.sameOriginImages}),
                  SHA-256 integrity manifest, and deterministic WAAPI/HyperFrames timeline. Exports are marked{' '}
                  <strong>Unsigned Local Package</strong> because publisher private keys never ship in client builds.
                </p>
                {readiness.isRtl ? (
                  <p className="mt-1 text-[11px] font-medium text-[var(--color-success)]">
                    Arabic script detected: RTL directional layout & IBM Plex Sans Arabic enabled.
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <span className="text-[10px] font-medium uppercase tracking-[0.1em] text-[var(--color-text-disabled)]">
                  Target Stage Resolution
                </span>
                <Segmented
                  ariaLabel="Target stage resolution"
                  value={stageChoice}
                  options={[
                    {
                      value: 'current',
                      label: `Current (${readiness.stageWidth}×${readiness.stageHeight})`,
                      title: 'Preserve current deck stage dimensions',
                    },
                    { value: 'hd-720p', label: '1280×720 HD', title: '1280×720 HD stage preset' },
                    { value: 'fhd-1080p', label: '1920×1080 FHD', title: '1920×1080 Full HD stage preset' },
                  ]}
                  onChange={(v) => setStageChoice(v as StageChoice)}
                />
              </div>

              {readiness.remoteUrls.length > 0 && (
                <label className="flex items-start gap-2 rounded-md border border-[var(--color-border-warning)] bg-[var(--color-warning-muted)] p-2.5 text-[11px] text-[var(--color-on-warning-muted)]">
                  <input
                    type="checkbox"
                    checked={stripRemote}
                    onChange={(e) => setStripRemote(e.target.checked)}
                    data-testid="studio-r1pt-strip-remote"
                    className="mt-0.5"
                  />
                  <span>
                    Strip {readiness.remoteUrls.length} external HTTP(S) image URL(s) during export (offline packages forbid remote network assets).
                  </span>
                </label>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <ToolButton
                  label={busyExport ? 'Building .r1pt…' : isDesktop ? 'Save .r1pt (Desktop)' : 'Export .r1pt'}
                  size="sm"
                  variant="primary"
                  disabled={busyExport}
                  onClick={() => void handleExportR1pt()}
                  data-testid="studio-r1pt-export-btn"
                  icon={<Download size={14} strokeWidth={1.75} aria-hidden="true" />}
                />
                <ToolButton
                  label="Preview Offline"
                  size="sm"
                  disabled={busyExport}
                  onClick={() => void handlePreviewCurrentOffline()}
                  data-testid="studio-r1pt-preview-btn"
                  icon={<Eye size={14} strokeWidth={1.75} aria-hidden="true" />}
                />
                <a
                  href="/play"
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="studio-r1pt-browser-player-link"
                  className="inline-flex h-7 items-center gap-1.5 rounded-[5px] border border-[var(--color-border-control)] px-2.5 text-[11px] font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-background-hover)]"
                >
                  <ExternalLink size={12} aria-hidden="true" />
                  Browser .r1pt Player (/play)
                </a>
              </div>

              {exportStatus && (
                <div
                  data-testid="studio-r1pt-export-status"
                  role={exportStatus.ok ? 'status' : 'alert'}
                  className={`rounded-md border p-2.5 text-[11px] ${
                    exportStatus.ok
                      ? 'border-[var(--color-border-success)] bg-[var(--color-success-muted)] text-[var(--color-on-success-muted)]'
                      : 'border-[var(--color-border-error)] bg-[var(--color-error-muted)] text-[var(--color-on-error-muted)]'
                  }`}
                >
                  <div>{exportStatus.message}</div>
                  {exportStatus.sha256 ? (
                    <div className="mt-1 font-mono text-[10px] opacity-80">
                      SHA-256: {exportStatus.sha256}
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Import & Verify */}
          {tab === 'import' && (
            <div className="mt-4 space-y-4" data-testid="r1pt-tab-import">
              <div className="flex flex-wrap items-center gap-2">
                {isDesktop ? (
                  <ToolButton
                    label="Open .r1pt (Desktop)"
                    size="sm"
                    variant="primary"
                    disabled={busyImport}
                    onClick={() => void handleDesktopImportClick()}
                    data-testid="studio-r1pt-desktop-import-btn"
                    icon={<FolderOpen size={14} strokeWidth={1.75} aria-hidden="true" />}
                  />
                ) : null}
                <ToolButton
                  label={busyImport ? 'Verifying Archive…' : 'Choose .r1pt File'}
                  size="sm"
                  variant={isDesktop ? 'ghost' : 'primary'}
                  disabled={busyImport}
                  onClick={() => fileInputRef.current?.click()}
                  data-testid="studio-r1pt-browse-btn"
                  icon={<FileArchive size={14} strokeWidth={1.75} aria-hidden="true" />}
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".r1pt,application/vnd.r1.presentation+zip,application/zip"
                  className="hidden"
                  data-testid="studio-r1pt-file-input"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleWebFileSelected(f);
                    e.currentTarget.value = '';
                  }}
                />
              </div>

              {importError && (
                <div
                  role="alert"
                  data-testid="studio-r1pt-import-error"
                  className="rounded-md border border-[var(--color-border-error)] bg-[var(--color-error-muted)] p-3 text-[12px] text-[var(--color-on-error-muted)]"
                >
                  <div className="font-semibold">Archive Verification Failed</div>
                  <div className="mt-1">{importError}</div>
                </div>
              )}

              {candidate && candidateTrust && (
                <div
                  data-testid="studio-r1pt-candidate-card"
                  className="space-y-3 rounded-md border border-[var(--color-border)] p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[13px] font-semibold text-[var(--color-text-primary)]">
                        {candidate.bundle.presentation.title}
                      </div>
                      <div className="text-[11px] text-[var(--color-text-secondary)]">
                        {candidate.fileName} · {candidate.bundle.presentation.slides.length} slides ·{' '}
                        {candidate.bundle.presentation.stage.width}×{candidate.bundle.presentation.stage.height} ·{' '}
                        {candidate.bundle.integrityReport.filesVerified} files SHA-256 verified
                      </div>
                    </div>
                  </div>

                  {/* Publisher Trust Verdict */}
                  <div
                    data-testid="studio-r1pt-trust-badge"
                    data-trust-status={candidateTrust.statusKey}
                    className={`rounded-md border p-2.5 text-[11px] ${
                      candidateTrust.statusKey === 'verified-publisher'
                        ? 'border-[var(--color-border-success)] bg-[var(--color-success-muted)] text-[var(--color-on-success-muted)]'
                        : candidateTrust.statusKey === 'unsigned'
                          ? 'border-[var(--color-border-warning)] bg-[var(--color-warning-muted)] text-[var(--color-on-warning-muted)]'
                          : 'border-[var(--color-border-error)] bg-[var(--color-error-muted)] text-[var(--color-on-error-muted)]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      {candidateTrust.statusKey === 'verified-publisher' ? (
                        <CheckCircle2 size={14} aria-hidden="true" />
                      ) : (
                        <AlertTriangle size={14} aria-hidden="true" />
                      )}
                      <span>{candidateTrust.label}</span>
                    </div>
                    <div className="mt-1">{candidateTrust.detail}</div>
                  </div>

                  {candidateTrust.statusKey === 'untrusted' && (
                    <label className="flex items-start gap-2 rounded border border-[var(--color-border-error)] bg-[var(--color-error-muted)] p-2 text-[11px] text-[var(--color-on-error-muted)]">
                      <input
                        type="checkbox"
                        checked={ackUntrusted}
                        onChange={(e) => setAckUntrusted(e.target.checked)}
                        data-testid="studio-r1pt-ack-untrusted"
                        className="mt-0.5"
                      />
                      <span>
                        I understand this signature could not be verified against the trust store and want to import its slides into Studio anyway.
                      </span>
                    </label>
                  )}

                  {readOnly && (
                    <p className="text-[11px] text-[var(--color-warning)]">
                      This workspace is read-only; you can preview the package offline but cannot replace the active deck.
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <ToolButton
                      label="Import into Studio"
                      size="sm"
                      variant="primary"
                      disabled={!canCommitImport}
                      onClick={handleCommitImport}
                      data-testid="studio-r1pt-commit-import-btn"
                    />
                    <ToolButton
                      label="Preview Offline"
                      size="sm"
                      onClick={() =>
                        setPreviewPackage({ bytes: candidate.bytes, fileName: candidate.fileName })
                      }
                      data-testid="studio-r1pt-preview-candidate-btn"
                      icon={<Eye size={14} strokeWidth={1.75} aria-hidden="true" />}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Embedded Assets & SIL OFL 1.1 Fonts */}
          {tab === 'assets' && (
            <div className="mt-4 space-y-3" data-testid="r1pt-tab-assets">
              <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                <div className="rounded border border-[var(--color-border)] p-2">
                  <div className="text-[15px] font-semibold text-[var(--color-text-primary)]">
                    {readiness.embeddedDataImages + readiness.blobImages + readiness.sameOriginImages}
                  </div>
                  <div className="text-[var(--color-text-secondary)]">Localizable Images</div>
                </div>
                <div className="rounded border border-[var(--color-border)] p-2">
                  <div className="text-[15px] font-semibold text-[var(--color-text-primary)]">
                    {readiness.provisionedFonts.length}
                  </div>
                  <div className="text-[var(--color-text-secondary)]">SIL OFL 1.1 Fonts</div>
                </div>
                <div className="rounded border border-[var(--color-border)] p-2">
                  <div className="text-[15px] font-semibold text-[var(--color-text-primary)]">
                    {trustSummary.activeOfficialCount + trustSummary.activeInstitutionCount}
                  </div>
                  <div className="text-[var(--color-text-secondary)]">Provisioned Keys</div>
                </div>
              </div>

              {readiness.remoteUrls.length > 0 && (
                <div className="rounded border border-[var(--color-border-warning)] bg-[var(--color-warning-muted)] p-2.5 text-[11px] text-[var(--color-on-warning-muted)]">
                  <div className="font-semibold">Unresolved External Image URLs</div>
                  <ul className="mt-1 list-disc space-y-0.5 ps-4 font-mono text-[10px]">
                    {readiness.remoteUrls.map((u) => (
                      <li key={u} className="truncate">{u}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <div className="mb-1.5 text-[10px] font-medium uppercase tracking-[0.1em] text-[var(--color-text-disabled)]">
                  Provisioned Offline Font Packs (SIL OFL-1.1)
                </div>
                <div className="max-h-48 space-y-1 overflow-y-auto rounded border border-[var(--color-border)] p-2 text-[11px]">
                  {readiness.provisionedFonts.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between gap-2 rounded px-1.5 py-1 odd:bg-[var(--color-background-surface)]"
                    >
                      <span className="truncate font-medium text-[var(--color-text-primary)]">
                        {f.family} ({f.script} · {f.weight})
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[var(--color-text-secondary)]">
                        {f.spdx} · {(f.byteLength / 1024).toFixed(1)} KB
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded border border-[var(--color-border)] p-2.5 text-[11px] text-[var(--color-text-secondary)]">
                Trust Store: {trustSummary.activeOfficialCount} active official key(s),{' '}
                {trustSummary.activeInstitutionCount} institution key(s),{' '}
                {trustSummary.revokedCount} revoked, {trustSummary.expiredCount} expired (private keys never bundled).
              </div>
            </div>
          )}
        </div>
      </div>

      {/* In-Studio Offline Player Preview Overlay */}
      {previewPackage ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Offline .r1pt Preview"
          data-testid="studio-r1pt-preview-overlay"
          className="r1-anim-backdrop fixed inset-0 z-[60] overflow-y-auto bg-[var(--color-background-body)]"
        >
          <div className="flex items-center justify-between border-b border-[var(--color-border)] bg-[var(--color-background-card)] px-4 py-2 text-xs text-[var(--color-text-primary)]">
            <span className="font-semibold">
              Studio Offline Preview · {previewPackage.fileName}
            </span>
            <button
              type="button"
              onClick={() => setPreviewPackage(null)}
              data-testid="studio-r1pt-preview-close"
              className="rounded border border-[var(--color-border-control)] px-3 py-1 text-xs font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-background-hover)]"
            >
              Back to Studio
            </button>
          </div>
          <OfflineR1ptPlayer
            initialBytes={previewPackage.bytes}
            initialFileName={previewPackage.fileName}
            trustStore={effectiveTrustStore}
          />
        </div>
      ) : null}
    </>
  );
}
