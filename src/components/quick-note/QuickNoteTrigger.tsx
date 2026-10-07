'use client';

/**
 * R1 University — Quick Note trigger.
 *
 * A small, visually subtle tab pinned to the inline-end edge, level with the
 * top of the Quick Note panel (just under the 56px header). It never
 * navigates and never disturbs page layout/scroll — it only toggles the
 * Quick Note panel. Native <button> so it is keyboard-accessible with the
 * standard R1 focus ring.
 *
 * `end-0` rather than a physical `right`, so the tab follows the panel to
 * the left-hand side when the document is mirrored for Arabic.
 */

import { NotebookPen, X } from 'lucide-react';
import { useQuickNote } from '@/context/QuickNoteContext';
import { useI18n } from '@/lib/i18n/provider';
import { cn } from '@/lib/utils';

export function QuickNoteTrigger() {
  const { open, toggle } = useQuickNote();
  const { t } = useI18n();
  const label = open ? t('quickNote.close') : t('quickNote.open');

  return (
    <div className="fixed end-0 top-14 z-50">
      <button
        id="r1-quick-note-trigger"
        type="button"
        onClick={toggle}
        aria-label={label}
        aria-expanded={open}
        aria-controls="r1-quick-note-panel"
        title={label}
        className={cn(
          'flex h-7 w-6 items-center justify-center border-e-0',
          // Square against the screen edge, rounded where it meets the panel.
          'rounded-s-md ltr:border-r-0 rtl:border-l-0 rtl:rounded-e-md rtl:rounded-s-none',
          'border-slate-200 bg-white text-slate-500 shadow-subtle transition-colors',
          'hover:bg-slate-50 hover:text-slate-900',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
          'dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400',
          'dark:hover:bg-slate-800 dark:hover:text-slate-100',
        )}
      >
        {open ? (
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
