'use client';

// ─── R1 University: mobile bottom navigation (primary) ──────────────────────
// The ONE primary navigation system on a phone: a persistent, icon-only bar
// with exactly five destinations, read from the shared registry so its
// labels, icons and routes can never drift from the desktop sidebar.
//
//   Community · AI Assistance · Chat · Presentation Generator · Profile
//
// Visibility is a navigation policy, not a CSS accident:
//   - `mobileBarVisible(pathname, hideRequested)` hides the bar on
//     full-viewport surfaces (the assistant conversation, the lab canvases,
//     the presentation editor) and whenever a page requests it through
//     `useHideMobileBottomNav` (an open Chat conversation).
//   - While hidden it unmounts entirely (no focusable ghost, no layout
//     reservation) and `body.r1-mobile-nav-hidden` releases the workspace
//     bottom clearance that `.workspace-mobile-bottom` reserves.
//
// Accessibility: every item is a 56px-tall tap target, icon-only with an
// accessible name ("Go to Community"), `aria-current="page"` marks the active
// destination, and the bar carries `pb-[env(safe-area-inset-bottom)]` so it
// clears the home indicator on modern iPhones. Desktop never renders it
// (`md:hidden` plus the hard CSS rule in globals.css).

import React, { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/lib/i18n/provider';
import { activeNavHref } from '@/lib/navigation';
import { mobileBarVisible, mobilePrimaryItems } from '@/lib/mobile-navigation';
import { useMobileBottomNavHidden } from './MobileNavVisibility';

/** Marker class on <body> while the bar is hidden (workspace clearance CSS). */
export const MOBILE_NAV_HIDDEN_BODY_CLASS = 'r1-mobile-nav-hidden';

export function MobileBottomNav() {
  const pathname = usePathname();
  const { user } = useAuth();
  const { t } = useI18n();
  const hideRequested = useMobileBottomNavHidden();

  const items = mobilePrimaryItems(user?.roles);
  const activeHref = activeNavHref(pathname);
  const visible = mobileBarVisible(pathname, hideRequested);

  // Release the `.workspace-mobile-bottom` clearance while the bar is hidden
  // (Chat conversation, assistant): those composers sit at the true bottom
  // edge and must not keep a dead 68px band above the keyboard.
  useEffect(() => {
    document.body.classList.toggle(MOBILE_NAV_HIDDEN_BODY_CLASS, !visible);
    return () => document.body.classList.remove(MOBILE_NAV_HIDDEN_BODY_CLASS);
  }, [visible]);

  if (!visible) return null;

  return (
    <nav
      aria-label={t('nav.mobile')}
      className="mobile-bottom-nav md:hidden fixed inset-x-0 bottom-0 z-40 max-w-full border-t border-slate-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/90 pb-[env(safe-area-inset-bottom)] dark:border-slate-800 dark:bg-slate-950/95 dark:supports-[backdrop-filter]:bg-slate-950/90"
    >
      <ul className="flex h-14 items-stretch" role="list">
        {items.map((item) => {
          const active = item.href === activeHref;
          const Icon: LucideIcon = item.icon;
          const label = t(item.labelKey);
          return (
            <li key={item.id} className="min-w-0 flex-1">
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                aria-label={t('nav.goTo', { name: label })}
                title={label}
                className={cn(
                  'flex h-full min-w-0 items-center justify-center outline-offset-[-6px] transition-colors',
                  active
                    ? 'text-primary'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100',
                )}
              >
                <span className="relative flex h-full w-full items-center justify-center">
                  <Icon
                    className="h-[22px] w-[22px]"
                    strokeWidth={active ? 2.4 : 2}
                    aria-hidden="true"
                  />
                  {/* Active marker: a 4px dot in the same token colour — visible
                      without relying on colour alone (stroke weight also
                      changes), and it never shifts the icon when it appears. */}
                  <span
                    aria-hidden="true"
                    className={cn(
                      'absolute bottom-1 h-1 w-1 rounded-full transition-opacity',
                      active ? 'bg-primary opacity-100' : 'opacity-0',
                    )}
                  />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
