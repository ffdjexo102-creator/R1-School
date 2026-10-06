// ─── R1 University: Presentation Studio deck list ────────────────────────────
// The index of a learner's decks: one primary action to create, a register
// ledger of what exists. Same R1 editorial language as Dashboard and Lessons.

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

export default function PresentationsPage() {
  const { t, formatDate } = useI18n();
  const [rows, setRows] = useState<PresentationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const { open, dialogProps, confirm, close } = useConfirm();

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
      <R1Masthead
        kicker={t('presentations.kicker')}
        title={t('presentations.title')}
        lede={t('presentations.lede')}
      />
      <R1Section label={t('presentations.newPresentation')}>
        <div className="flex flex-col gap-2.5 border-t-2 border-slate-900 pt-5 sm:flex-row sm:items-center dark:border-slate-100">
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
        {error && <p className="mt-3 text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>}
      </R1Section>
      <R1Section
        label={t('presentations.myPresentations')}
        hint={loading ? undefined : String(rows.length)}
      >
        {loading ? (
          <p className="border-t border-slate-200 py-8 text-sm text-slate-500 dark:border-slate-800">{t('presentations.loading')}</p>
        ) : rows.length === 0 ? (
          <p className="border-t border-slate-200 py-8 text-sm text-slate-500 dark:border-slate-800">{t('presentations.empty')}</p>
        ) : (
          <ol className="mt-1">
            {rows.map((r) => (
              <li key={r.id} className="border-t border-slate-200 last:border-b dark:border-slate-800">
                <div className="flex items-center gap-4 py-4">
                  <Link href={`/presentations/${r.id}`} className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold hover:underline hover:underline-offset-4">{r.title}</span>
                    <span className="mt-0.5 block text-xs text-slate-500">
                      v{r.version} · {formatDate(r.updated_at)}
                    </span>
                  </Link>
                  <button
                    onClick={() => remove(r)}
                    className="text-slate-300 transition-colors hover:text-red-500"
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
      <ConfirmDialog {...dialogProps} open={open} onCancel={close} />
    </div>
  );
}