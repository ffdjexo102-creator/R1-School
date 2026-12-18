'use client';

import React, { useRef, useState } from 'react';
import {
  Check,
  CircleAlert,
  FileText,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  RotateCcw,
  Table2,
  X,
} from 'lucide-react';
import {
  MAX_SOURCE_FILES,
  SOURCE_FILE_ACCEPT,
  formatFileSize,
  uploadAndExtractSourceFile,
  validateSourceCandidate,
  type AttachedSourceFile,
} from './source-files';

export interface SourceFilesTrayProps {
  files: AttachedSourceFile[];
  onChange: React.Dispatch<React.SetStateAction<AttachedSourceFile[]>>;
  disabled?: boolean;
  compact?: boolean;
  excludeImages?: boolean;
  attachLabel?: string;
  hint?: string;
}

function nextLocalId(): string {
  return `sf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function SourceFilesTray({
  files,
  onChange,
  disabled = false,
  compact = false,
  excludeImages = false,
  attachLabel = 'Attach source files (PDF, PPTX, DOCX, XLSX, CSV, TXT, MD, Images)',
  hint = 'Facts & images stay grounded in your files; prompts still control design & layout.',
}: SourceFilesTrayProps) {
  const visibleFiles = excludeImages ? files.filter((f) => f.kind !== 'image') : files;
  const inputRef = useRef<HTMLInputElement>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const processFile = async (entry: AttachedSourceFile) => {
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
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      onChange((prev) =>
        prev.map((f) =>
          f.localId === entry.localId ? { ...f, status: 'error', error: msg } : f,
        ),
      );
    }
  };

  const addFileList = (list: FileList | File[]) => {
    if (disabled) return;
    setValidationError(null);
    const incoming = Array.from(list);
    if (incoming.length === 0) return;

    const remainingSlots = MAX_SOURCE_FILES - files.length;
    if (remainingSlots <= 0) {
      setValidationError(`Maximum ${MAX_SOURCE_FILES} source files per generation.`);
      return;
    }

    const toProcess: AttachedSourceFile[] = [];
    const errors: string[] = [];

    for (const file of incoming.slice(0, remainingSlots)) {
      const check = validateSourceCandidate(file);
      if (!check.ok) {
        errors.push(`${file.name}: ${check.error}`);
        continue;
      }
      toProcess.push({
        localId: nextLocalId(),
        file,
        name: file.name,
        extension: check.extension,
        kind: check.kind,
        sizeBytes: file.size,
        status: 'uploading',
      });
    }

    if (incoming.length > remainingSlots) {
      errors.push(`Only the first ${remainingSlots} file(s) were added (max ${MAX_SOURCE_FILES}).`);
    }
    if (errors.length > 0) {
      setValidationError(errors[0]);
    }
    if (toProcess.length > 0) {
      onChange((prev) => [...prev, ...toProcess]);
      for (const entry of toProcess) {
        void processFile(entry);
      }
    }
  };

  const removeEntry = (localId: string) => {
    setValidationError(null);
    onChange((prev) => prev.filter((f) => f.localId !== localId));
  };

  const retryEntry = (entry: AttachedSourceFile) => {
    onChange((prev) =>
      prev.map((f) =>
        f.localId === entry.localId ? { ...f, status: 'uploading', error: undefined } : f,
      ),
    );
    void processFile(entry);
  };

  const badgeIcon = (entry: AttachedSourceFile) => {
    if (entry.kind === 'image') return <ImageIcon size={12} className="shrink-0 text-[var(--color-success)]" aria-hidden="true" />;
    if (entry.kind === 'spreadsheet') return <Table2 size={12} className="shrink-0 text-[var(--color-accent)]" aria-hidden="true" />;
    return <FileText size={12} className="shrink-0 text-[var(--color-text-secondary)]" aria-hidden="true" />;
  };

  return (
    <div
      className={compact ? 'space-y-1.5' : 'space-y-2'}
      data-testid="source-files-tray"
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (!disabled && e.dataTransfer?.files?.length) {
          addFileList(e.dataTransfer.files);
        }
      }}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={SOURCE_FILE_ACCEPT}
        className="sr-only"
        aria-label={attachLabel}
        data-testid="source-files-input"
        disabled={disabled}
        onChange={(e) => {
          if (e.target.files?.length) addFileList(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          disabled={disabled || files.length >= MAX_SOURCE_FILES}
          onClick={() => inputRef.current?.click()}
          data-testid="source-files-attach"
          className={`inline-flex items-center gap-1.5 rounded-[7px] border px-2.5 text-[11.5px] font-medium transition-colors ${
            compact ? 'h-8' : 'h-10'
          } ${
            dragOver
              ? 'border-[var(--color-border-success)] bg-[var(--color-success-muted)] text-[var(--color-on-success-muted)]'
              : 'border-[var(--color-border-control)] bg-[var(--color-background-card)] text-[var(--color-text-primary)] hover:border-[var(--color-border-emphasized)] hover:bg-[var(--color-background-hover)]'
          } disabled:cursor-not-allowed disabled:opacity-50`}
        >
          <Paperclip size={13} aria-hidden="true" />
          <span>{compact ? 'Attach files' : attachLabel}</span>
          {visibleFiles.length > 0 && (
            <span className="rounded bg-[var(--color-background-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--color-text-secondary)]">
              {visibleFiles.length}/{MAX_SOURCE_FILES}
            </span>
          )}
        </button>

        {!compact && (
          <span className="text-[11px] text-[var(--color-text-disabled)]">{hint}</span>
        )}
      </div>

      {validationError && (
        <p
          role="alert"
          data-testid="source-files-error"
          className="flex items-center gap-1.5 rounded-[6px] border border-[var(--color-border-error)] bg-[var(--color-error-muted)] px-2.5 py-1.5 text-[11.5px] text-[var(--color-on-error-muted)]"
        >
          <CircleAlert size={12} className="shrink-0" aria-hidden="true" />
          <span>{validationError}</span>
        </p>
      )}

      {visibleFiles.length > 0 && (
        <ul className="space-y-1.5" data-testid="source-files-list">
          {visibleFiles.map((entry) => (
            <li
              key={entry.localId}
              data-testid={`source-file-item-${entry.status}`}
              className="flex items-center gap-2 rounded-[7px] border border-[var(--color-border)] bg-[var(--color-background-surface)] px-2.5 py-1.5 text-[11.5px]"
            >
              {badgeIcon(entry)}
              <span className="min-w-0 flex-1 truncate font-medium text-[var(--color-text-primary)]">
                {entry.name}
              </span>
              <span className="shrink-0 text-[10.5px] text-[var(--color-text-disabled)]">
                {formatFileSize(entry.sizeBytes)}
              </span>

              {(entry.status === 'uploading' || entry.status === 'extracting') && (
                <span className="inline-flex shrink-0 items-center gap-1 text-[10.5px] text-[var(--color-text-secondary)]">
                  <Loader2 size={11} className="animate-spin" aria-hidden="true" />
                  {entry.status === 'uploading' ? 'Uploading…' : 'Reading…'}
                </span>
              )}

              {entry.status === 'ready' && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded bg-[var(--color-success-muted)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-on-success-muted)]">
                  <Check size={10} strokeWidth={2.5} aria-hidden="true" />
                  {entry.kind === 'image'
                    ? 'Image ready'
                    : entry.tables && entry.tables > 0
                      ? `${entry.chunks ?? 0} sections · ${entry.tables} tables`
                      : `${entry.chunks ?? 0} sections`}
                </span>
              )}

              {entry.status === 'error' && (
                <span className="inline-flex shrink-0 items-center gap-1 text-[10.5px] text-[var(--color-error)]">
                  <CircleAlert size={11} aria-hidden="true" />
                  <span className="max-w-[140px] truncate" title={entry.error}>
                    {entry.error || 'Failed'}
                  </span>
                  {entry.file && (
                    <button
                      type="button"
                      onClick={() => retryEntry(entry)}
                      className="inline-flex items-center rounded p-0.5 hover:bg-[var(--color-error-muted)]"
                      aria-label={`Retry ${entry.name}`}
                    >
                      <RotateCcw size={11} aria-hidden="true" />
                    </button>
                  )}
                </span>
              )}

              <button
                type="button"
                onClick={() => removeEntry(entry.localId)}
                disabled={disabled}
                aria-label={`Remove ${entry.name}`}
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--color-text-disabled)] hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)]"
              >
                <X size={12} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
