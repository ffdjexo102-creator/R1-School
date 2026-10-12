'use client';

// ─── R1 University: mobile bottom navigation ──────────────────────────────────
// Reads the SAME registry as the desktop sidebar. This file previously kept its
// own hand-written list, and the two had already drifted: the sidebar said
// "Lessons" where this said "Learn", "Study Assistant" where this said
// "Assist", and the Course Generator and the three labs were missing entirely —
// so two whole destinations were unreachable on a phone.
//
// The sheet also got a real dismissal contract: Escape closes it, a press
// outside closes it, and focus returns to the trigger.

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MoreHorizontal, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';
import { useDismiss } from '@/lib/hooks/useDismiss';
import { useI18n } from '@/lib/i18n/provider';
import { activeNavHref, visibleSections, type NavItem } from '@/lib/navigation';
import { LanguageMenu } from './LanguageMenu';

export function MobileBottomNav() {
  const pathname = usePathname();
  const { user } = useAuth();
  const { t } = useI18n();
  const [moreOpen, setMoreOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const firstItemRef = useRef<HTMLDivElement | null>(null);

  const close = () => setMoreOpen(false);
  // One dismissal watcher for both elements. Two separate watchers would each
  // treat the other one's element as "outside", so pressing an item inside the
  // sheet would register as an outside click and close it immediately.
  useDismiss([triggerRef, sheetRef], close, moreOpen);

  useEffect(() => {
    if (moreOpen) firstItemRef.current?.focus();
  }, [moreOpen]);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moreOpen]);

  // The four phone-bar destinations, taken from the shared registry.
  const PRIMARY_IDS = ['dashboard', 'lessons', 'ai-tutor', 'chat'];
  const sections = visibleSections(user?.roles);
  const allItems = sections.flatMap((s) => s.items);
  const primary = PRIMARY_IDS.map((id) => allItems.find((i) => i.id === id)).filter(
    (i): i is NavItem => Boolean(i),
  );
  // Everything the bar does not show goes into the sheet, so adding a route to
  // the registry is enough to make it reachable on mobile.
  const more = allItems.filter((i) => !PRIMARY_IDS.includes(i.id));

  const activeHref = activeNavHref(pathname);
  const isActive = (href: string) => href === activeHref;

  return (
    <>
      <nav
        aria-label={t('nav.mobile')}
        className="mobile-bottom-nav md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
      >
        <div className="flex items-stretch justify-around h-16 pb-[env(safe-area-inset-bottom)]">
          {primary.map((item) => {
            const active = isActive(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.id}
                href={item.href}
                onClick={() => setMoreOpen(false)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex-1 flex flex-col items-center justify-center gap-0.5 min-w-0',
                  active ? 'text-primary' : 'text-slate-500 dark:text-slate-400',
                )}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2.4 : 2} />
                <span className="text-[10px] font-semibold leading-none max-w-full truncate px-1">
                  {t(item.labelKey)}
                </span>
              </Link>
            );
          })}
          <button
            ref={triggerRef}
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            aria-label={t('nav.section.more')}
            aria-expanded={moreOpen}
            aria-controls="r1-mobile-more-sheet"
            className={cn(
              'flex-1 flex flex-col items-center justify-center gap-0.5 min-w-0',
              moreOpen ? 'text-primary' : 'text-slate-500 dark:text-slate-400',
            )}
          >
            <MoreHorizontal className="h-5 w-5" />
            <span className="text-[10px] font-semibold leading-none">
              {t('nav.section.more')}
            </span>
          </button>
        </div>

        {moreOpen && (
          <div
            ref={sheetRef}
            id="r1-mobile-more-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={t('nav.section.more')}
            className="absolute bottom-full inset-x-0 mb-1 mx-2 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 shadow-elevated pb-[env(safe-area-inset-bottom)]"
          >
            {/* Keyboard focus lands inside the sheet, and returns to the More
                button when it closes. A sheet that only closes on Escape but
                strands focus on the body is unusable without a pointer. */}
            <div ref={firstItemRef} tabIndex={-1} className="sr-only">
              {t('nav.more.hint')}
            </div>
            <div className="grid grid-cols-2 gap-1">
              {more.map((item) => {
                const active = isActive(item.href);
                const Icon: LucideIcon = item.icon;
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => setMoreOpen(false)}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-2.5 px-3 py-3 rounded-md text-xs font-medium transition-colors',
                      active
                        ? 'bg-primary text-primary-foreground'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800',
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate flex items-center gap-1.5">
                      {t(item.labelKey)}
                      {item.beta && (
                        <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
                          {t('nav.beta')}
                        </span>
                      )}
                    </span>
                  </Link>
                );
              })}
            </div>
            <div className="mt-1 flex items-center justify-between border-t border-slate-200 pt-1 dark:border-slate-800">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                {t('settings.language')}
              </span>
              <LanguageMenu compact />
            </div>
          </div>
        )}
      </nav>
      {moreOpen && (
        <div className="md:hidden fixed inset-0 z-30" onClick={() => setMoreOpen(false)} aria-hidden />
      )}
    </>
  );
}