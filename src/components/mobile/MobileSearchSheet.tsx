'use client';

// ─── R1 University: mobile search sheet (Agent 1, shared) ───────────────────
// The Quick Switcher used to live in the radial panel's footer. The radial
// menu is retired in favour of the five-item bottom bar, so the switcher moves
// here: a top sheet that drops down under the mobile header, opened from the
// header's Search button. Same index (every authorized registry item, nested
// routes included), same keyboard model (↑/↓ through results, Escape closes),
// same RTL support — only the container changed. The language control travels
// with it because the radial footer was also its only mobile home.
//
// Dismissal model:
//   - Scrim press closes without touching focus (the pointer user's focus is
//     already wherever they tapped next).
//   - Escape closes and returns focus to the header trigger, so a keyboard
//     user is never stranded on the body.
//   - Any route change closes it without focus games — the new page owns focus.
//   - While open, the sheet locks body scroll so the page behind cannot drift.
//
// The sheet portals to <body> on purpose: the mobile header is a z-20 flex
// item (its own stacking context), so a fixed overlay rendered inside it would
// paint UNDER the z-40 bottom bar. The portal keeps the sheet above the bar,
// and below the shared Menu layer (z-70) the language dropdown uses.

import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import { useI18n } from '@/lib/i18n/provider';
import { MobileQuickSwitcher } from './MobileQuickSwitcher';
import { LanguageMenu } from '@/components/layout/LanguageMenu';

export interface MobileSearchSheetProps {
  open: boolean;
  /**
   * Close the sheet. Pass `true` to return focus to the header trigger
   * (Escape); scrim and navigation closes must NOT move focus — the tapped
   * element or the new page owns it.
   */
  onClose: (returnFocus?: boolean) => void;
  /** The header button that opened the sheet; Escape focuses it back. */
  triggerRef?: React.RefObject<HTMLElement | null>;
}

export function MobileSearchSheet({ open, onClose, triggerRef }: MobileSearchSheetProps) {
  const pathname = usePathname();
  const { t } = useI18n();

  // Route changes (Next.js push AND browser back/forward) close the sheet
  // without touching history or page state — Next.js owns both. The first
  // render is skipped so mounting while a navigation settles cannot close it.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    onClose(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Escape anywhere in the sheet closes it and hands focus back to the
  // trigger. The switcher stops propagation for its own Escape handling, so
  // this listener only fires for presses outside the search box.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Lock body scroll behind the sheet on phones. Desktop never opens this
  // tree, so desktop scroll is unaffected.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <>
      {/* Scrim: press outside the sheet closes it. Dimmed just enough to read
          as modal without hiding the page context. */}
      <div
        className="r1-search-scrim fixed inset-0 z-[55] bg-[var(--color-overlay)] md:hidden"
        onClick={() => onClose(false)}
        aria-hidden="true"
      />

      <div
        id="r1-mobile-search-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={t('nav.quickSwitcher.label')}
        className="r1-search-sheet fixed inset-x-0 top-14 z-[60] border-b border-[var(--color-border-emphasized)] bg-[var(--color-background-popover)] shadow-[var(--shadow-high)] md:hidden"
      >
        <div className="px-3 pb-3 pt-3">
          <MobileQuickSwitcher
            onClose={() => onClose(false)}
            onEscape={() => onClose(true)}
            autoFocus
          />
          <div className="mt-2 flex items-center justify-between border-t border-[var(--color-border)] pt-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]">
              {t('settings.language')}
            </span>
            <LanguageMenu compact />
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}
