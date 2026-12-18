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
        <p className="r1-kicker text-[var(--color-text-disabled)]">{t('presentations.m.generator')}</p>
        <h2 className="r1-display mt-1.5 text-[22px] leading-tight text-[var(--color-text-primary)]">
          {t('presentations.m.shelfTitle')}
        </h2>
        <p className="mt-1 text-[13px] leading-relaxed text-[var(--color-text-secondary)]">
          {t('presentations.m.shelfLede')}
        </p>
        <button
          type="button"
          onClick={onCreate}
          className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-[var(--radius-element,6px)] bg-[var(--color-accent)] text-[13px] font-semibold text-[var(--color-on-accent)] transition-colors hover:bg-[var(--color-accent-hover)]"
          data-testid="phone-create"
        >
          <Sparkles size={15} aria-hidden="true" />
          {t('presentations.m.createCta')}
        </button>
        <button
          type="button"
          onClick={onBlank}
          className={cn(
            iconTapTarget('mt-1.5 w-full justify-center gap-2 rounded-[var(--radius-element,6px)] border border-[var(--color-border-control)] text-[13px] font-medium text-[var(--color-text-primary)] hover:border-[var(--color-border-emphasized)]'),
          )}
          data-testid="phone-blank"
        >
          <FilePlus2 size={15} aria-hidden="true" />
          {t('presentations.m.blankCta')}
        </button>
      </div>

      <section aria-label={t('presentations.m.myDecks')}>
        <h2 className="r1-section-label text-[var(--color-text-secondary)]">
          {t('presentations.m.myDecks')}
          {!loading && <span className="ms-2 font-medium normal-case tracking-normal text-[var(--color-text-disabled)]">{rows.length}</span>}
        </h2>
        <div className="mt-2">
          {loading ? (
            <ul className="space-y-2" aria-live="polite" aria-label={t('presentations.loading')}>
              {[0, 1, 2].map((i) => (
                <li key={i} className="h-[62px] animate-pulse rounded-[var(--radius-element,6px)] bg-[var(--color-background-surface)]" aria-hidden="true" />
              ))}
            </ul>
          ) : rows.length === 0 ? (
            <p className="border-t border-[var(--color-border)] py-5 text-[13px] text-[var(--color-text-secondary)]">
              {t('presentations.m.noDecks')}
            </p>
          ) : (
            <ul className="space-y-2">
              {rows.map((row) => (
                <li
                  key={row.id}
                  className="flex items-center gap-1 rounded-[var(--radius-element,6px)] border border-[var(--color-border)] bg-[var(--color-background-card)] ps-3"
                >
                  <Link href={`/presentations/${row.id}`} className="min-w-0 flex-1 py-2.5" data-testid={`phone-deck-${row.id}`}>
                    <span className="block truncate text-[14px] font-semibold text-[var(--color-text-primary)]">{row.title}</span>
                    <span className="mt-0.5 block text-[11px] text-[var(--color-text-secondary)]">
                      {t('presentations.m.versionLabel', { v: row.version })} · {formatDate(row.updated_at)}
                    </span>
                  </Link>
                  <ArrowRight size={14} aria-hidden="true" className="shrink-0 text-[var(--color-text-disabled)]" />
                  <button
                    type="button"
                    onClick={() => onDelete(row)}
                    aria-label={t('presentations.m.deleteDeck', { name: row.title })}
                    className={iconTapTarget(
                      'shrink-0 rounded-[var(--radius-element,6px)] text-[var(--color-text-disabled)] hover:text-[var(--color-error)]',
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