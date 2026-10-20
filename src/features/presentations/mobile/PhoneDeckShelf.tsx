// ─── R1 Presentation Generator — the phone's entry point ────────────────────
// One primary action, then the decks that already exist.
//
// Two things this component is careful about:
//
//   1. The desktop list is NOT re-implemented here in a second place that could
//      disagree with it. Both read the same `rows` the page already fetched, so
//      a deck can never appear on one list and not the other, and the phone
//      adds no second network request.
//   2. The shortcut is a real one. "Blank deck" calls the same create route the
//      desktop create row calls and lands in the same Studio — it is a shorter
//      path to a known destination, not a stub.
//
// Touch targets are 44px (see `iconTapTarget`), the delete control is a real
// button with an accessible name, and the whole card is a link so the tap
// target is the title, not a 16px chevron.

'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, FilePlus2, Sparkles, Trash2 } from 'lucide-react';
import { useI18n } from '@/lib/i18n/provider';
import { cn } from '@/lib/utils';
import { iconTapTarget } from '@/lib/touch-targets';
import type { PresentationRow } from '@/lib/presentations/client';

export interface PhoneDeckShelfProps {
  rows: PresentationRow[];
  loading: boolean;
  /** Opens the guided creation flow. */
  onCreate: () => void;
  /** Creates an empty deck and sends the reader to the Studio. */
  onBlank: () => void;
  onDelete: (row: PresentationRow) => void;
}

export function PhoneDeckShelf({ rows, loading, onCreate, onBlank, onDelete }: PhoneDeckShelfProps) {
  const { t, formatDate } = useI18n();

  return (
    <div className="space-y-6" data-testid="phone-shelf">
      <div className="r1-pgen px-3 py-4">
        <p className="r1-kicker text-slate-400 dark:text-slate-500">{t('presentations.m.generator')}</p>
        <h2 className="r1-display mt-1.5 text-[22px] leading-tight text-slate-900 dark:text-white">
          {t('presentations.m.shelfTitle')}
        </h2>
        <p className="mt-1 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
          {t('presentations.m.shelfLede')}
        </p>
        <button
          type="button"
          onClick={onCreate}
          className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-md bg-slate-900 text-[13px] font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
          data-testid="phone-create"
        >
          <Sparkles size={15} aria-hidden="true" />
          {t('presentations.m.createCta')}
        </button>
        <button
          type="button"
          onClick={onBlank}
          className={cn(
            iconTapTarget('mt-1.5 w-full justify-center gap-2 rounded-md border border-slate-300 text-[13px] font-medium text-slate-700 hover:border-slate-500 dark:border-slate-600 dark:text-slate-200 dark:hover:border-slate-400'),
          )}
          data-testid="phone-blank"
        >
          <FilePlus2 size={15} aria-hidden="true" />
          {t('presentations.m.blankCta')}
        </button>
      </div>

      <section aria-label={t('presentations.m.myDecks')}>
        <h2 className="r1-section-label text-slate-500 dark:text-slate-400">
          {t('presentations.m.myDecks')}
          {!loading && <span className="ms-2 font-medium normal-case tracking-normal text-slate-400">{rows.length}</span>}
        </h2>
        <div className="mt-2">
          {loading ? (
            <ul className="space-y-2" aria-live="polite" aria-label={t('presentations.loading')}>
              {[0, 1, 2].map((i) => (
                <li key={i} className="h-[62px] animate-pulse rounded-md bg-slate-100 dark:bg-slate-800" aria-hidden="true" />
              ))}
            </ul>
          ) : rows.length === 0 ? (
            <p className="border-t border-slate-200 py-5 text-[13px] text-slate-500 dark:border-slate-700">
              {t('presentations.m.noDecks')}
            </p>
          ) : (
            <ul className="space-y-2">
              {rows.map((row) => (
                <li
                  key={row.id}
                  className="flex items-center gap-1 rounded-md border border-slate-200 bg-white ps-3 dark:border-slate-800 dark:bg-slate-900"
                >
                  <Link href={`/presentations/${row.id}`} className="min-w-0 flex-1 py-2.5" data-testid={`phone-deck-${row.id}`}>
                    <span className="block truncate text-[14px] font-semibold text-slate-900 dark:text-slate-100">{row.title}</span>
                    <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">
                      {t('presentations.m.versionLabel', { v: row.version })} · {formatDate(row.updated_at)}
                    </span>
                  </Link>
                  <ArrowRight size={14} aria-hidden="true" className="shrink-0 text-slate-300 dark:text-slate-600" />
                  <button
                    type="button"
                    onClick={() => onDelete(row)}
                    aria-label={t('presentations.m.deleteDeck', { name: row.title })}
                    className={iconTapTarget(
                      'shrink-0 rounded-md text-slate-300 hover:text-red-600 dark:text-slate-600 dark:hover:text-red-400',
                    )}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}