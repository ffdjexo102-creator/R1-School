'use client';

import React, { useEffect, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/lib/i18n/provider';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * In-app confirmation dialog aligned to the Astryx AlertDialog tokens.
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  destructive = true,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const { t } = useI18n();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    restoreRef.current = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    return () => {
      restoreRef.current?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="r1-anim-backdrop fixed inset-0 z-50 flex items-end justify-center bg-[var(--color-overlay)] p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:items-center sm:p-4"
      onClick={onCancel}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="r1-anim-dialog max-h-[100dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-[var(--radius-container,12px)] border border-[var(--color-border-emphasized)] bg-[var(--color-background-popover)] text-[color:var(--color-text-primary)] p-[var(--spacing-5,1.25rem)] shadow-[var(--shadow-high)] sm:max-h-[90dvh]"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onCancel();
        }}
      >
        <div className="flex items-start gap-3">
          {destructive && (
            <span
              className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-element,8px)] bg-[var(--color-error-muted)] text-[color:var(--color-on-error-muted)]"
              aria-hidden="true"
            >
              <AlertTriangle className="h-4 w-4" />
            </span>
          )}
          <div className="min-w-0">
            <h2 className="text-[length:var(--text-heading-3-size,1.0625rem)] font-semibold tracking-[-0.01em] text-[color:var(--color-text-primary)]">
              {title}
            </h2>
            <div className="mt-1.5 text-[length:var(--text-body-size,0.875rem)] leading-relaxed text-[color:var(--color-text-secondary)]">
              {message}
            </div>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button
            ref={cancelRef}
            type="button"
            variant="ghost"
            size="sm"
            onClick={onCancel}
            className="text-xs font-semibold"
          >
            {cancelLabel ?? t('common.cancel')}
          </Button>
          <Button
            type="button"
            variant={destructive ? 'destructive' : 'default'}
            size="sm"
            onClick={onConfirm}
            className="text-xs font-semibold"
          >
            {confirmLabel ?? (destructive ? t('common.delete') : t('common.save'))}
          </Button>
        </div>
      </div>
    </div>
  );
}
