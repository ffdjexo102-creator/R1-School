'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronRight, ChevronLeft } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { activeNavHref, desktopSidebarItems, desktopSidebarPinnedItem, type NavItem } from '@/lib/navigation';
import { useI18n } from '@/lib/i18n/provider';

// The navigation itself lives in @/lib/navigation so the sidebar, the mobile
// bar and the mobile 'More' sheet can never drift apart again. This file is
// the desktop presentation of it: a 256px column, or a 68px icon rail.

/**
 * Icon rail tooltip: rendered through a portal so the sidebar's scroll
 * container can never clip it. Shows next to the rail on hover/focus with a
 * short fade/slide-in animation.
 */
function RailTooltip({ label, children }: { label: string; children: React.ReactNode }) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);

  const show = () => {
    const el = anchorRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({ top: r.top + r.height / 2, left: r.right + 10 });
  };

  const hide = () => setPos(null);

  // Once open, close it if the sidebar scrolls under the mouse.
  useEffect(() => {
    if (!pos) return;
    const onScroll = () => setPos(null);
    window.addEventListener('scroll', onScroll, true);
    return () => window.removeEventListener('scroll', onScroll, true);
  }, [pos]);

  return (
    <span
      ref={anchorRef}
      className="relative inline-flex"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      {pos &&
        createPortal(
          <span
            role="tooltip"
            style={{ top: pos.top, left: pos.left }}
            className="rail-tooltip pointer-events-none fixed z-[60] -translate-y-1/2 whitespace-nowrap rounded-lg border border-slate-700/60 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-100 shadow-lg shadow-black/25"
          >
            {label}
          </span>,
          document.body
        )}
    </span>
  );
}

export function Sidebar({ collapsed }: { collapsed: boolean }) {
  const pathname = usePathname();
  const { user } = useAuth();
  const { t, isRtl } = useI18n();

  // One registry, filtered by role. The desktop sidebar shows the primary
  // list plus Settings pinned to the bottom; the mobile surfaces read the
  // full registry, so the two viewports cannot disagree about what exists.
  const items = desktopSidebarItems(user?.roles);
  const pinnedItem = desktopSidebarPinnedItem(user?.roles);
  // One active row for the whole sidebar, not one per matching prefix.
  const activeHref = activeNavHref(pathname);

  /** Shared link renderer — used by both the primary list and the pinned
   *  bottom row. Expanded mode is a labelled row; collapsed mode turns every
   *  row into a centered 44×44 icon tile with a rail tooltip. */
  const renderNavLink = (item: NavItem) => {
    const isActive = item.href === activeHref;
    const label = t(item.desktopLabelKey ?? item.labelKey);
    const Icon = item.icon;

    const link = (
      <Link
        key={item.id}
        href={item.href}
        aria-label={t('nav.goTo', { name: label })}
        className={cn(
          "flex items-center justify-between px-3 py-1.5 rounded-md text-sm font-medium transition-colors group",
          collapsed && "h-11 w-11 justify-center rounded-md px-0 py-0 mx-auto",
          isActive
            ? "bg-primary text-primary-foreground shadow-sm"
            : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100",
          // Collapsed (rail) refinements
          collapsed &&
            (isActive
              ? "bg-primary text-primary-foreground"
              : "hover:bg-slate-100 dark:hover:bg-slate-800")
        )}
      >
        <div className={cn("flex items-center min-w-0 gap-3", collapsed && "gap-0")}>
          {/* The icon's own container: a fixed square that flex-centers the
              glyph, so every icon sits dead-center in its slot in both
              modes and every label starts at the same x offset. The slot is
              22px in BOTH modes — the crafted rail icon size — so expanded
              rows show the same icon size as the collapsed rail. */}
          <span className="flex h-[22px] w-[22px] items-center justify-center shrink-0">
            <Icon
              aria-hidden="true"
              className={cn(
                "h-full w-full",
                isActive
                  ? "text-primary-foreground"
                  : "text-slate-500 dark:text-slate-400"
              )}
            />
          </span>
          <span className={cn("whitespace-nowrap transition-opacity duration-200", collapsed && "opacity-0 w-0 overflow-hidden")}>
            {label}
          </span>
        </div>
        {!collapsed && item.isAI && (
          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
            {t('nav.aiBadge')}
          </span>
        )}
        {!collapsed && item.beta && (
          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
            {t('nav.beta')}
          </span>
        )}
      </Link>
    );

    return collapsed ? (
      <RailTooltip key={item.id} label={label}>{link}</RailTooltip>
    ) : (
      link
    );
  };

  return (
    <aside className={cn(
      "hidden md:flex border-e border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex-col h-screen z-30 select-none transition-[width,background-color,border-color] duration-200 ease-out",
      collapsed ? "w-[68px]" : "w-64"
    )}>
      {/* Brand — institutional lockup */}
      <div className={cn("h-14 flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 justify-between overflow-hidden shrink-0", collapsed ? "px-2 justify-center" : "px-4")}>
        <Link href="/dashboard" className={cn("flex min-w-0 flex-1 items-center gap-3 overflow-hidden", collapsed && "flex-none justify-center gap-0")} title={t('app.name')}>
          <img src="/logo.png" alt={t('app.name')} className="h-9 w-9 shrink-0 object-contain bg-transparent transition-all duration-300" />
          <div className={cn("min-w-0 transition-opacity duration-200", collapsed && "opacity-0 w-0 overflow-hidden")}>
            <span className="block truncate text-[15px] font-semibold leading-none tracking-tight text-slate-900 dark:text-slate-100">{t('app.name')}</span>
            <span className="mt-0.5 block truncate text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">{t('app.platform')}</span>
          </div>
        </Link>
      </div>

      {/* Navigation — the group of primary entries is vertically centered in
          the column: margin:auto absorbs the free space above and below, and
          collapses to zero when the list overflows, so short screens scroll
          from the top without the top items being clipped (justify-center
          would clip them). The visible scrollbar stays suppressed via
          r1-scroll-none; scrolling itself is preserved. */}
      <div className={cn(
        "flex-1 overflow-y-auto overscroll-contain overflow-x-hidden px-3 py-4 r1-scroll-none flex flex-col",
        collapsed && "px-2"
      )}>
        {/* The desktop sidebar's primary entries come from the shared
            registry — the same one the mobile bar and the header Quick
            Switcher render — so the three surfaces can never disagree about
            what exists. Settings renders below, pinned to the bottom.
            Collapsed, the nav becomes a centered flex column so the 44px
            tiles sit dead-center in the 68px rail (the portal-tooltip wrapper
            is an inline-flex box that text-align cannot center reliably). */}
        <nav aria-label={t('app.name')} className={cn("space-y-1 my-auto", collapsed && "flex flex-col items-center")}>
          {items.map((item) => renderNavLink(item))}
        </nav>
      </div>

      {/* Settings — pinned to the bottom of the column and visually separated
          from the primary nav by a hairline. It is the same registry item with
          the same role filter and active-state logic as the rows above; only
          its slot changes. Shrink-0 keeps it anchored even when the nav list
          above scrolls. */}
      {pinnedItem && (
        <div
          className={cn(
            "shrink-0 border-t border-slate-200 dark:border-slate-800 py-2",
            collapsed ? "px-2 flex justify-center" : "px-3"
          )}
        >
          {renderNavLink(pinnedItem)}
        </div>
      )}

      {/* User footer */}
      {user && (
        <div className={cn(
          "border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950",
          collapsed ? "px-2 py-3" : "p-2"
        )}>
          <Link href="/profile" className={cn(
            "flex items-center gap-3 p-2 rounded-md hover:bg-white dark:hover:bg-slate-800 border border-transparent hover:border-slate-200 dark:hover:border-slate-700 transition-colors",
            collapsed && "justify-center p-1.5 gap-0"
          )} title={collapsed ? user.displayName : undefined} aria-label={collapsed ? user.displayName : undefined}>
            <UserAvatar
              src={user.avatarUrl}
              name={user.displayName}
              size="sm"
              className="h-8 w-8 rounded border border-slate-200 dark:border-slate-700"
              fallbackClassName="bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
            />
            <div className={cn("flex-1 min-w-0 transition-opacity duration-200", collapsed && "opacity-0 w-0 overflow-hidden")}>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate leading-none">{user.displayName}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-1">{user.email}</p>
            </div>
            {!collapsed && (
              isRtl ? (
                <ChevronLeft className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
              ) : (
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
              )
            )}
          </Link>
        </div>
      )}
    </aside>
  );
}