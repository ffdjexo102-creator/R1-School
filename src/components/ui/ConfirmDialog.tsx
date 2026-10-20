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
 * In-app confirmation dialog matching the R1 University design system.
 *
 * Replaces every browser-native `confirm()` so destructive actions get a real,
 * localised, keyboard-accessible modal. Focus moves to the least-destructive
 * action on open and is restored to the trigger on close; Escape and a backdrop
 * click cancel. The dialog is a sibling overlay, so it never depends on the
 * caller staying mounted.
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
    // Focus the safe action so Enter never confirms a destructive choice.
    cancelRef.current?.focus();
    return () => {
      restoreRef.current?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:items-center sm:p-4"
      onClick={onCancel}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        // The global `[role='dialog'] { max-height: 90dvh }` alone clips the
        // body on a phone (a localised message + 90dvh cap leaves the
        // confirm/cancel row below the fold with no scroll path, so a
        // destructive action becomes impossible to confirm). max-h + scroll +
        // overscroll-contain makes the sheet genuinely scrollable; safe-area
        // padding keeps the action row out of the home-indicator strip.
        className="max-h-[100dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-lg border border-slate-200 bg-white p-5 shadow-elevated sm:max-h-[90dvh] dark:border-slate-700 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onCancel();
        }}
      >
        <div className="flex items-start gap-3">
          {destructive && (
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400" aria-hidden="true">
              <AlertTriangle className="h-4 w-4" />
            </span>
          )}
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-slate-900 dark:text-white">
              {title}
            </h2>
            <div className="mt-1.5 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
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
