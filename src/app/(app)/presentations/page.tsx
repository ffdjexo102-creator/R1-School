// ─── R1 University: Presentation Studio deck list ────────────────────────────
// The index of a learner's decks: one primary action to create, a register
// ledger of what exists. Same R1 editorial language as Dashboard and Lessons.
//
// ── Phone (Presentation Generator) ──────────────────────────────────────────
// Below `md` the same data is rendered as a PHONE layout — a primary creation
// action plus a card list — and "create" opens a guided four-step flow
// (brief → design → build → preview) that ends in the existing Studio.
//
// Desktop is untouched, structurally: the masthead and both `R1Section`s below
// are byte-identical and merely wrapped in `hidden md:block`. Those wrappers
// are `display:block` at every width at or above 768px, and `space-y-10` on
// the page still sees the same number of direct children, so a 1440px render
// lays out exactly as it did before. The phone branch is CSS-hidden on desktop
// AND its flow is gated on `isPhone`, so no phone-only component, model
// catalogue fetch or generation request can run in a desktop session.

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, Loader2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { R1Masthead, R1Section } from '@/components/r1/R1';
import { ConfirmDialog, useConfirm } from '@/components/ui/useConfirm';
import { createPresentationRemote, listPresentations } from '@/lib/presentations/client';
import type { PresentationRow } from '@/lib/presentations/client';
import { useI18n } from '@/lib/i18n/provider';
import { useIsPhoneLayout } from '@/lib/hooks/useMediaQuery';
import { MobilePresentationGenerator } from '@/features/presentations/mobile/MobilePresentationGenerator';
import { PhoneDeckShelf } from '@/features/presentations/mobile/PhoneDeckShelf';

export default function PresentationsPage() {
  const { t, formatDate } = useI18n();
  const [rows, setRows] = useState<PresentationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const { open, dialogProps, confirm, close } = useConfirm();
  /* Phone only: the guided creation flow replaces the shelf while it is open.
     Gated on `isPhone` so a desktop session can never mount the flow, which
     would otherwise fetch the model catalogue and open a generation request
     path on a machine that will never use it. */
  const isPhone = useIsPhoneLayout();
  const [flowOpen, setFlowOpen] = useState(false);
  const phoneFlow = isPhone && flowOpen;

  /* Browser Back is the phone's back gesture. Opening the flow adds one
     history entry so Back closes the flow and returns to the shelf instead of
     leaving the page (and abandoning a generated deck). Closing from a control
     pops that same entry; when the browser already popped it, no second
     navigation is issued. The state is merged, not replaced, so Next's own
     routing state on the entry survives. */
  const openFlow = useCallback(() => {
    window.history.pushState(
      { ...(window.history.state ?? {}), r1PresentationFlow: true },
      '',
    );
    setFlowOpen(true);
  }, []);

  const closeFlow = useCallback(() => {
    setFlowOpen(false);
    if (window.history.state?.r1PresentationFlow) window.history.back();
  }, []);

  useEffect(() => {
    if (!phoneFlow) return;
    const onPopState = () => setFlowOpen(false);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [phoneFlow]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await listPresentations());
    } catch {
      setError(t('presentations.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => { void refresh(); }, [refresh]);

  const create = async () => {
    if (creating) return;
    setCreating(true);
    setError('');
    try {
      // The fallback title is stored, so it stays a stable token; the visible
      // empty state below is what the reader sees.
      const row = await createPresentationRemote(title.trim() || 'Untitled');
      window.location.href = `/presentations/${row.id}`;
    } catch (e) {
      setError(e instanceof Error ? e.message : t('presentations.createError'));
      setCreating(false);
    }
  };

  /** Phone shortcut: the shortest real path to the existing Studio. */
  const createBlank = useCallback(async () => {
    if (creating) return;
    setCreating(true);
    setError('');
    try {
      const row = await createPresentationRemote(t('presentations.m.untitledDeck'));
      window.location.href = `/presentations/${row.id}`;
    } catch (e) {
      setError(e instanceof Error ? e.message : t('presentations.createError'));
      setCreating(false);
    }
  }, [creating, t]);

  const remove = (row: PresentationRow) => {
    confirm({
      title: t('presentations.title'),
      message: t('presentations.deleteConfirm', { name: row.title }),
      confirmLabel: t('common.delete'),
      destructive: true,
      onConfirm: async () => {
        const res = await fetch(`/api/presentations/${row.id}`, { method: 'DELETE' });
        if (res.ok) void refresh();
      },
    });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      {/* The flow owns the whole screen on a phone, masthead included. */}
      {!phoneFlow && (
        <R1Masthead
          kicker={t('presentations.kicker')}
          title={t('presentations.title')}
          lede={isPhone ? undefined : t('presentations.lede')}
        />
      )}
      <div className="hidden md:block">
        <R1Section label={t('presentations.newPresentation')}>
          <div className="flex flex-col gap-2.5 border-t-2 border-[var(--color-border-emphasized)] pt-5 sm:flex-row sm:items-center">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void create()}
              placeholder={t('presentations.titlePlaceholder')}
              aria-label={t('presentations.titleLabel')}
              className="h-12 flex-1"
            />
            <Button onClick={() => void create()} disabled={creating} className="h-12 gap-1.5 px-6">
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              {creating ? t('presentations.creating') : t('presentations.create')}
            </Button>
          </div>
          {error && <p className="mt-3 text-sm text-[var(--color-error)]" role="alert">{error}</p>}
        </R1Section>
      </div>
      <div className="hidden md:block">
        <R1Section
          label={t('presentations.myPresentations')}
          hint={loading ? undefined : String(rows.length)}
        >
          {loading ? (
            <p className="border-t border-[var(--color-border)] py-8 text-sm text-[var(--color-text-secondary)]">{t('presentations.loading')}</p>
          ) : rows.length === 0 ? (
            <p className="border-t border-[var(--color-border)] py-8 text-sm text-[var(--color-text-secondary)]">{t('presentations.empty')}</p>
          ) : (
            <ol className="mt-1">
              {rows.map((r) => (
                <li key={r.id} className="border-t border-[var(--color-border)] last:border-b">
                  <div className="flex items-center gap-4 py-4">
                    <Link href={`/presentations/${r.id}`} className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold text-[var(--color-text-primary)] hover:underline hover:underline-offset-4">{r.title}</span>
                      <span className="mt-0.5 block text-xs text-[var(--color-text-secondary)]">
                        v{r.version} · {formatDate(r.updated_at)}
                      </span>
                    </Link>
                    <button
                      onClick={() => remove(r)}
                      className="text-[var(--color-text-disabled)] transition-colors hover:text-[var(--color-error)]"
                      title={t('presentations.delete')}
                      aria-label={t('presentations.deleteConfirm', { name: r.title })}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </R1Section>
      </div>

      {/* Phone only. Two gates, deliberately: `md:hidden` is what the stylesheet
          uses, and `isPhone` keeps the branch out of the desktop DOM entirely so
          a 1440px session pays nothing for it. Both flip in the same commit, so
          the swap has no visible gap. */}
      {isPhone && (
        <div className="md:hidden">
          {phoneFlow ? (
            <MobilePresentationGenerator onClose={closeFlow} />
          ) : (
            <>
              <PhoneDeckShelf
                rows={rows}
                loading={loading}
                onCreate={openFlow}
                onBlank={() => void createBlank()}
                onDelete={remove}
              />
              {error && (
                <p className="mt-3 text-[13px] text-[var(--color-error)]" role="alert">
                  {error}
                </p>
              )}
            </>
          )}
        </div>
      )}

      <ConfirmDialog {...dialogProps} open={open} onCancel={close} />
    </div>
  );
}