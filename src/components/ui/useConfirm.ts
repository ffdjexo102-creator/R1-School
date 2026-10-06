'use client';

import { useCallback, useState } from 'react';
import { ConfirmDialog, type ConfirmDialogProps } from './ConfirmDialog';

export interface ConfirmOptions {
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
}

export interface UseConfirmResult {
  /** Whether the dialog is currently open. */
  open: boolean;
  /** Dialog content + confirm handler. Spread onto <ConfirmDialog />. */
  dialogProps: Omit<ConfirmDialogProps, 'open' | 'onCancel'>;
  /** Open the dialog. `onConfirm` fires only when the user confirms. */
  confirm: (options: ConfirmOptions) => void;
  /** Dismiss the dialog without confirming. */
  close: () => void;
}

/**
 * Centralised confirmation state so every destructive flow shares one dialog
 * and one code path. `confirm()` opens the dialog; the action runs only on an
 * explicit confirm, never on open or on cancel.
 */
export function useConfirm(): UseConfirmResult {
  const [state, setState] = useState<ConfirmOptions | null>(null);

  const confirm = useCallback((options: ConfirmOptions) => setState(options), []);
  const close = useCallback(() => setState(null), []);

  const dialogProps: UseConfirmResult['dialogProps'] = state
    ? {
        title: state.title,
        message: state.message,
        confirmLabel: state.confirmLabel,
        cancelLabel: state.cancelLabel,
        destructive: state.destructive ?? true,
        onConfirm: () => {
          const action = state.onConfirm;
          setState(null);
          action();
        },
      }
    : { title: '', message: null, onConfirm: () => {} };

  return { open: Boolean(state), dialogProps, confirm, close };
}

export { ConfirmDialog };
