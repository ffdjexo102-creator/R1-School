'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CircleAlert,
  ImagePlus,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  MAX_SOURCE_FILES,
  formatFileSize,
  uploadAndExtractSourceFile,
  validateSourceCandidate,
  type AttachedSourceFile,
} from './source-files';
import { useStudio } from './Studio';

const IMAGE_MEDIA_ACCEPT = 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp';

function nextMediaId(): string {
  return `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export interface AgentMediaTrayProps {
  files: AttachedSourceFile[];
  onChange: React.Dispatch<React.SetStateAction<AttachedSourceFile[]>>;
  disabled?: boolean;
}

/**
 * Dedicated image gallery for user-supplied presentation photos inside the AI
 * Agent panel. Uploaded images stay in the shared attachment list (`fileIds`)
 * so the Presentation Agent automatically incorporates them into slide covers,
 * showcases, KPI bridges, and closing layouts without manual URL pasting.
 */
export function AgentMediaTray({ files, onChange, disabled = false }: AgentMediaTrayProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { uploadFor } = useStudio();
  const [dragOver, setDragOver] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [insertingId, setInsertingId] = useState<string | null>(null);

  const imageEntries = useMemo(
    () => files.filter((f) => f.kind === 'image'),
    [files],
  );

  // Maintain short-lived local object URLs without accessing refs during render
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const latestBlobUrlsRef = useRef<Record<string, string>>({});
  useEffect(() => {
    latestBlobUrlsRef.current = blobUrls;
  }, [blobUrls]);

  useEffect(() => {
    return () => {
      for (const url of Object.values(latestBlobUrlsRef.current)) {
        if (typeof URL.revokeObjectURL === 'function') {
          try { URL.revokeObjectURL(url); } catch { /* noop */ }
        }
      }
    };
  }, []);

  const previewMap = useMemo(() => {
    const next = new Map<string, string>();
    for (const entry of imageEntries) {
      if (blobUrls[entry.localId]) {
        next.set(entry.localId, blobUrls[entry.localId]);
      } else if (entry.fileId) {
        next.set(entry.localId, `/api/files/${encodeURIComponent(entry.fileId)}/raw`);
      }
    }
    return next;
  }, [imageEntries, blobUrls]);

  const processImage = async (entry: AttachedSourceFile) => {
    if (!entry.file) return;
    try {
      const result = await uploadAndExtractSourceFile(entry.file, {
        onPhase: (phase) => {
          onChange((prev) =>
            prev.map((f) => (f.localId === entry.localId ? { ...f, status: phase, error: undefined } : f)),
          );
        },
      });
      onChange((prev) =>
        prev.map((f) =>
          f.localId === entry.localId
            ? {
                ...f,
                fileId: result.fileId,
                kind: result.kind,
                status: 'ready',
                chunks: result.chunks,
                tables: result.tables,
                images: result.images,
                warnings: result.warnings,
                error: undefined,
              }
            : f,
        ),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Image upload failed.';
      onChange((prev) =>
        prev.map((f) =>
          f.localId === entry.localId ? { ...f, status: 'error', error: msg } : f,
        ),
      );
    }
  };

  const addImageFiles = (list: FileList | File[]) => {
    if (disabled) return;
    setValidationError(null);
    const incoming = Array.from(list);
    if (incoming.length === 0) return;

    const remainingSlots = MAX_SOURCE_FILES - files.length;
    if (remainingSlots <= 0) {
      setValidationError(`Maximum ${MAX_SOURCE_FILES} total files/images per deck request.`);
      return;
    }

    const toAdd: AttachedSourceFile[] = [];
    const errors: string[] = [];

    for (const file of incoming.slice(0, remainingSlots)) {
      const check = validateSourceCandidate(file);
      if (!check.ok) {
        errors.push(`${file.name}: ${check.error}`);
        continue;
      }
      if (check.kind !== 'image') {
        errors.push(`${file.name}: choose a PNG, JPEG, WebP, or GIF image.`);
        continue;
      }
      toAdd.push({
        localId: nextMediaId(),
        file,
        name: file.name,
        extension: check.extension,
        kind: 'image',
        sizeBytes: file.size,
        status: 'uploading',
      });
    }

    if (incoming.length > remainingSlots) {
      errors.push(`Only the first ${remainingSlots} image(s) were added (max ${MAX_SOURCE_FILES}).`);
    }
    if (errors.length > 0) setValidationError(errors[0]);

    if (toAdd.length > 0) {
      if (typeof URL.createObjectURL === 'function') {
        const created: Record<string, string> = {};
        for (const entry of toAdd) {
          if (entry.file) {
            try {
              created[entry.localId] = URL.createObjectURL(entry.file);
            } catch {
              /* noop */
            }
          }
        }
        if (Object.keys(created).length > 0) {
          setBlobUrls((prev) => ({ ...prev, ...created }));
        }
      }
      onChange((prev) => [...prev, ...toAdd]);
      for (const entry of toAdd) {
        void processImage(entry);
      }
    }
  };

  const removeEntry = (localId: string) => {
    setValidationError(null);
    setBlobUrls((prev) => {
      const existing = prev[localId];
      if (!existing) return prev;
      if (typeof URL.revokeObjectURL === 'function') {
        try { URL.revokeObjectURL(existing); } catch { /* noop */ }
      }
      const next = { ...prev };
      delete next[localId];
      return next;
    });
    onChange((prev) => prev.filter((f) => f.localId !== localId));
  };

  const placeOnSlide = async (entry: AttachedSourceFile) => {
    if (!entry.file || disabled) return;
    setInsertingId(entry.localId);
    try {
      await uploadFor({ kind: 'new' }, entry.file);
    } finally {
      setInsertingId(null);
    }
  };

  return (
    <div
      className="flex flex-col gap-2.5 rounded-[var(--radius-container,10px)] border border-[var(--color-border)] bg-[var(--color-background-surface)] p-2.5"
      data-testid="agent-media-tray"
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (!disabled && e.dataTransfer?.files?.length) {
          addImageFiles(e.dataTransfer.files);
        }
      }}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={IMAGE_MEDIA_ACCEPT}
        className="sr-only"
        aria-label="Upload presentation images"
        data-testid="agent-media-input"
        disabled={disabled}
        onChange={(e) => {
          if (e.target.files?.length) addImageFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--color-text-primary)]">
            <Sparkles size={12} className="shrink-0 text-[var(--color-accent)]" aria-hidden="true" />
            <span>Your Deck Images</span>
            {imageEntries.length > 0 && (
              <span className="rounded-full bg-[var(--color-accent-muted)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--color-accent)]">
                {imageEntries.length}
              </span>
            )}
          </p>
          <p className="text-[10.5px] leading-snug text-[var(--color-text-secondary)]">
            Photos added here are automatically embedded by the AI across covers & showcase slides.
          </p>
        </div>
        <button
          type="button"
          disabled={disabled || files.length >= MAX_SOURCE_FILES}
          onClick={() => inputRef.current?.click()}
          data-testid="agent-media-upload"
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[7px] bg-[var(--color-accent)] px-2.5 text-[11px] font-semibold text-[var(--color-on-accent)] transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ImagePlus size={13} aria-hidden="true" />
          <span>Add photos</span>
        </button>
      </div>

      {validationError && (
        <p
          role="alert"
          data-testid="agent-media-error"
          className="flex items-center gap-1.5 rounded-[6px] border border-[var(--color-border-error)] bg-[var(--color-error-muted)] px-2 py-1 text-[11px] text-[var(--color-on-error-muted)]"
        >
          <CircleAlert size={12} className="shrink-0" aria-hidden="true" />
          <span>{validationError}</span>
        </p>
      )}

      {imageEntries.length === 0 ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          className={`flex flex-col items-center justify-center gap-1 rounded-[var(--radius-element,8px)] border border-dashed px-3 py-4 text-center transition-colors ${
            dragOver
              ? 'border-[var(--color-border-success)] bg-[var(--color-success-muted)] text-[var(--color-on-success-muted)]'
              : 'border-[var(--color-border-control)] bg-[var(--color-background-card)] text-[var(--color-text-secondary)] hover:border-[var(--color-border-emphasized)] hover:text-[var(--color-text-primary)]'
          }`}
        >
          <ImagePlus size={18} strokeWidth={1.6} aria-hidden="true" />
          <span className="text-[11.5px] font-medium">Drop photos here or click to browse</span>
          <span className="text-[10px] text-[var(--color-text-disabled)]">PNG · JPG · WebP (up to {MAX_SOURCE_FILES} assets)</span>
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-2" data-testid="agent-media-grid">
          {imageEntries.map((entry) => {
            const thumbUrl = previewMap.get(entry.localId);
            return (
              <div
                key={entry.localId}
                data-testid={`agent-media-card-${entry.status}`}
                className="group relative flex flex-col overflow-hidden rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-card)]"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--color-background-surface)]">
                  {thumbUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={thumbUrl}
                      alt={entry.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[var(--color-text-disabled)]">
                      <ImagePlus size={18} aria-hidden="true" />
                    </div>
                  )}

                  <div className="absolute inset-x-1 top-1 flex items-center justify-between gap-1">
                    {entry.status === 'ready' ? (
                      <span className="inline-flex items-center gap-0.5 rounded bg-[var(--color-success)] px-1.5 py-0.5 text-[9.5px] font-semibold text-white shadow-sm">
                        <Check size={9} strokeWidth={2.5} aria-hidden="true" />
                        AI Ready
                      </span>
                    ) : entry.status === 'error' ? (
                      <span
                        title={entry.error || 'Upload failed.'}
                        className="inline-flex items-center gap-0.5 rounded bg-[var(--color-error)] px-1.5 py-0.5 text-[9.5px] font-semibold text-white shadow-sm"
                      >
                        <CircleAlert size={9} aria-hidden="true" />
                        Error
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded bg-black/80 px-1.5 py-0.5 text-[9.5px] font-medium text-white">
                        <Loader2 size={9} className="animate-spin" aria-hidden="true" />
                        Uploading
                      </span>
                    )}

                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => removeEntry(entry.localId)}
                      aria-label={`Remove image ${entry.name}`}
                      className="inline-flex h-5 w-5 items-center justify-center rounded bg-black/70 text-white transition-colors hover:bg-[var(--color-error)] disabled:opacity-50"
                    >
                      <Trash2 size={10} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                  <div className="min-w-0">
                    <p className="truncate text-[10.5px] font-medium text-[var(--color-text-primary)]" title={entry.name}>
                      {entry.name}
                    </p>
                    <p className="text-[9.5px] text-[var(--color-text-disabled)]">{formatFileSize(entry.sizeBytes)}</p>
                    {entry.status === 'error' && entry.error && (
                      <p
                        data-testid="agent-media-error-reason"
                        className="mt-0.5 line-clamp-2 text-[9.5px] leading-tight text-[var(--color-error)]"
                        title={entry.error}
                      >
                        {entry.error}
                      </p>
                    )}
                  </div>

                  {entry.status === 'error' && entry.file ? (
                    <button
                      type="button"
                      onClick={() => void processImage(entry)}
                      aria-label={`Retry image ${entry.name}`}
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[var(--color-border-error)] text-[var(--color-error)] hover:bg-[var(--color-error-muted)]"
                    >
                      <RotateCcw size={11} aria-hidden="true" />
                    </button>
                  ) : entry.file && entry.status === 'ready' ? (
                    <button
                      type="button"
                      disabled={disabled || insertingId === entry.localId}
                      onClick={() => void placeOnSlide(entry)}
                      title="Place image directly on current slide"
                      aria-label={`Place ${entry.name} on slide`}
                      className="inline-flex h-6 shrink-0 items-center gap-0.5 rounded border border-[var(--color-border-control)] px-1.5 text-[10px] font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-background-hover)] disabled:opacity-50"
                    >
                      <Plus size={10} aria-hidden="true" />
                      Slide
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
