'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  Clapperboard,
  LayoutDashboard,
  ListVideo,
  MessageSquare,
  Settings,
  Sparkles,
  Type,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useI18n, type MessageKey } from '@/lib/i18n/provider';

interface StudioNavItem {
  id: string;
  href: string;
  labelKey: MessageKey;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
}

/**
 * Studio navigation. Ordered the way a creator actually works: check how the
 * channel is doing, manage the library, read the numbers, then respond to the
 * audience and tune the channel.
 */
export const STUDIO_NAV: readonly StudioNavItem[] = [
  { id: 'dashboard', href: '/teacher/r1tube', labelKey: 'r1studio.nav.dashboard', icon: LayoutDashboard },
  { id: 'content', href: '/teacher/r1tube/content', labelKey: 'r1studio.nav.content', icon: Clapperboard },
  { id: 'analytics', href: '/teacher/r1tube/analytics', labelKey: 'r1studio.nav.analytics', icon: BarChart3 },
  { id: 'comments', href: '/teacher/r1tube/comments', labelKey: 'r1studio.nav.comments', icon: MessageSquare },
  { id: 'playlists', href: '/teacher/r1tube/playlists', labelKey: 'r1studio.nav.playlists', icon: ListVideo },
  { id: 'customization', href: '/teacher/r1tube/channel', labelKey: 'r1studio.nav.customization', icon: Type },
  { id: 'settings', href: '/teacher/r1tube/settings', labelKey: 'r1studio.nav.settings', icon: Settings },
];

function isActive(pathname: string, href: string): boolean {
  if (href === '/teacher/r1tube') return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function StudioNav() {
  const pathname = usePathname() ?? '';
  const { t } = useI18n();

  return (
    <nav
      aria-label={t('r1studio.nav.label')}
      className="lg:sticky lg:top-4 lg:self-start"
    >
      {/* Brand line — the only place the studio names itself. */}
      <div className="hidden items-center gap-2 px-3 pb-3 lg:flex">
        <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden />
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
          {t('studio.title')}
        </span>
      </div>

      <ul className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 r1-tab-scroll lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0 lg:pb-0">
        {STUDIO_NAV.map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <li key={item.id} className="shrink-0">
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-2.5 whitespace-nowrap rounded-[6px] px-3 py-2 text-[13px] font-medium transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-primary/10 text-primary dark:bg-primary/15 dark:text-primary'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                )}
              >
                <Icon className={cn('h-4 w-4 shrink-0', active ? 'text-primary' : 'text-slate-400 dark:text-slate-500')} aria-hidden />
                <span>{t(item.labelKey)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function StudioShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:gap-7">
      <div className="min-w-0 lg:w-52 lg:shrink-0">
        <StudioNav />
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export interface StudioHeaderProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}

/** Page-level top bar: what this screen is for, plus the actions it owns. */
export function StudioHeader({ title, description, actions }: StudioHeaderProps) {
  return (
    <header className="mb-5 flex flex-col gap-3 border-b border-slate-200 pb-4 dark:border-slate-800 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="truncate text-[19px] font-semibold tracking-[-0.015em] text-slate-900 dark:text-white">
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
