// R1 Presentation Studio: the Share dialog ���������������������������
// The professional sharing surface of the Studio: one dialog that shows the
// deck, the sharing status and every action the owner needs.
//
//   Private          - nobody but the owner can open the deck.
//   Public link      - anyone who has the link can open it (view / comment /
//                      edit, chosen by the owner).
//   Link revoked     - the link that was published no longer works.
//
// The dialog never invents a link: an existing, live link is shown as-is, and
// a new one is only minted when the owner asks for it (or asks for a
// replacement).

'use client';

import React, { useEffect, useRef } from 'react';
import { Check, Copy, ExternalLink, Link2, Link2Off, RefreshCw, X } from 'lucide-react';
import { useShareControls } from './SharePanels';
import { SelectField, Segmented, ToolButton } from './editor-ui';
import { useI18n } from '@/lib/i18n/provider';
import { ConfirmDialog, useConfirm } from '@/components/ui/useConfirm';
import { publicShareUrl } from '@/lib/presentations/sharing';
import type { SharedRole } from '@/lib/presentations/client';

export interface ShareDialogProps {
  open: boolean;
  presentationId: string;
  /** Deck title, shown at the top of the dialog. */
  title: string;
  onClose: () => void;
}

export function ShareDialog({ open, presentationId, title, onClose }: ShareDialogProps) {
  const { t } = useI18n();
  const { state, error, notice, busy, copied, refresh, update, copyLink } = useShareControls(presentationId);
  const { open: confirmOpen, dialogProps, confirm, close: closeConfirm } = useConfirm();
  const closeRef = useRef<HTMLButtonElement>(null);

  // Focus the safe action on open and restore the trigger on close.
  useEffect(() => {
    if (!open) return;
    const restore = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => restore?.focus?.();
  }, [open]);

  if (!open) return null;

  const link = state?.status === 'active' && state.token ? publicShareUrl(state.token) : null;
  const active = state?.status === 'active';
  const revoked = state?.status === 'revoked';

  const statusLabel = !state
    ? ''
    : active
      ? t('studio.share.statusActive')
      : revoked
        ? t('studio.share.statusRevoked')
        : t('studio.share.privateHint');

  const statusTone = !state
    ? 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
    : active
      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
      : revoked
        ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400';

  return (
    <div
      className="r1-anim-backdrop fixed inset-0 z-50 flex items-end justify-center bg-[var(--color-overlay)] p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:items-center sm:p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('studio.share.title')}
        data-testid="share-dialog"
        className="r1-anim-dialog max-h-[100dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-[var(--radius-container,12px)] border border-[var(--color-border-emphasized)] bg-[var(--color-background-card)] p-5 shadow-[var(--shadow-high)] sm:max-h-[90dvh]"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
        }}
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-element,6px)] bg-[var(--color-background-surface)] text-[var(--color-text-secondary)]" aria-hidden="true">
            <Link2 size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--color-text-primary)]">
              {t('studio.share.title')}
            </h2>
            <p className="mt-0.5 truncate text-[13px] text-[var(--color-text-secondary)]" data-testid="share-dialog-title">
              {title}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={t('studio.panel.close')}
            className="rounded p-1 text-[var(--color-text-disabled)] transition-colors hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)]"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {/* Sharing status */}
        <div className="mt-4">
          <p className="text-[10px] font-medium uppercase tracking-[0.1em] text-[var(--color-text-disabled)]">
            {t('studio.share.status')}
          </p>
          <p
            className={`mt-1.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${statusTone}`}
            data-testid="share-dialog-status"
            role="status"
          >
            {active ? <Check size={12} aria-hidden="true" /> : <Link2Off size={12} aria-hidden="true" />}
            {statusLabel}
          </p>
        </div>

        {/* Visibility */}
        <div className="mt-4">
          <Segmented
            ariaLabel={t('studio.share.visibility')}
            value={state?.visibility ?? 'private'}
            options={[
              { value: 'private', label: t('studio.share.private'), title: t('studio.share.privateHint') },
              { value: 'link', label: t('studio.share.link'), title: t('studio.share.linkHint') },
            ]}
            onChange={(v) => void update({ visibility: v })}
          />
        </div>

        {state?.visibility === 'link' && (
          <>
            <div className="mt-4">
              <SelectField
                label={t('studio.share.role')}
                value={state.linkRole}
                options={(['view', 'comment', 'edit'] as const).map((r) => ({
                  value: r,
                  label: t(`studio.share.role.${r}`),
                }))}
                onChange={(v) => void update({ visibility: 'link', linkRole: v as SharedRole })}
              />
              <p className="mt-1 text-[11px] leading-relaxed text-[var(--color-text-secondary)]">
                {t(`studio.share.roleDesc.${state.linkRole}`)}
              </p>
            </div>

            {link && (
              <div className="mt-4">
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-medium uppercase tracking-[0.1em] text-[var(--color-text-disabled)]">
                    {t('studio.share.linkLabel')}
                  </span>
                  <input
                    readOnly
                    value={link}
                    aria-label={t('studio.share.linkLabel')}
                    data-testid="share-dialog-link"
                    onFocus={(e) => e.target.select()}
                    className="h-8 w-full rounded-[5px] border border-[var(--color-border-control)] bg-[var(--color-background-surface)] px-2 font-mono text-[11px] text-[var(--color-text-primary)]"
                  />
                </label>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <ToolButton
                    label={copied ? t('studio.share.copied') : t('studio.share.copyLink')}
                    size="xs"
                    variant="primary"
                    disabled={busy}
                    onClick={() => void copyLink(state.token as string)}
                    icon={copied ? <Check size={13} strokeWidth={2} aria-hidden="true" /> : <Copy size={13} strokeWidth={1.75} aria-hidden="true" />}
                  />
                  <a
                    href={link}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="share-dialog-open"
                    className="inline-flex h-7 items-center gap-1 rounded-[5px] border border-[var(--color-border-control)] px-2 text-[11px] font-medium text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)]"
                  >
                    <ExternalLink size={13} strokeWidth={1.75} aria-hidden="true" />
                    Open
                  </a>
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--color-border)] pt-3">
              <ToolButton
                label={t('studio.share.regenerate')}
                size="xs"
                disabled={busy}
                onClick={() => {
                  confirm({
                    title: t('studio.share.regenerate'),
                    message: t('studio.share.regenerateConfirm'),
                    confirmLabel: t('studio.share.regenerate'),
                    destructive: false,
                    onConfirm: () => void update({ visibility: 'link', regenerate: true }),
                  });
                }}
                icon={<RefreshCw size={13} strokeWidth={1.75} aria-hidden="true" />}
              />
              <ToolButton
                label={t('studio.share.revoke')}
                size="xs"
                variant="danger"
                disabled={busy}
                onClick={() => {
                  confirm({
                    title: t('studio.share.revoke'),
                    message: t('studio.share.revokeConfirm'),
                    confirmLabel: t('studio.share.revoke'),
                    destructive: true,
                    onConfirm: () => void update({ visibility: 'private' }),
                  });
                }}
                icon={<Link2Off size={13} strokeWidth={1.75} aria-hidden="true" />}
              />
            </div>
          </>
        )}

        {/* Feedback */}
        {notice && (
          <p className="mt-3 text-[11px] font-medium text-[var(--color-success)]" role="status" data-testid="share-dialog-notice">
            {t(notice as Parameters<typeof t>[0])}
          </p>
        )}
        {error && (
          <p className="mt-3 text-[11px] text-[var(--color-error)]" role="alert" data-testid="share-dialog-error">
            {error}
          </p>
        )}

        <ConfirmDialog {...dialogProps} open={confirmOpen} onCancel={closeConfirm} />
      </div>
    </div>
  );
}
