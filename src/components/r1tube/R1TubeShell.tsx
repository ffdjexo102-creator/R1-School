// ─── R1Tube shell ───────────────────────────────────────────────────────────
// The video-platform chrome inside the R1Tube routes only: a sticky top bar
// (menu, wordmark, search, Studio link) and a collapsible guide with the
// personal-library destinations. Every destination maps to a real, shipped
// data page — there are no decorative links. The global app sidebar stays
// untouched; this shell lives inside the (app) content area.

'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Clapperboard,
  Clock,
  History,
  Home,
  Menu,
  Search,
  ThumbsUp,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/i18n/provider';
import type { MessageKey } from '@/lib/i18n/provider';
import { useAuth } from '@/context/AuthContext';

const GUIDE_KEY = 'r1-tube-guide-collapsed';

interface GuideLink {
  href: string;
  labelKey: MessageKey;
  icon: LucideIcon;
  exact?: boolean;
}

const GUIDE_LINKS: GuideLink[] = [
  { href: '/r1tube', labelKey: 'r1tube.nav.home', icon: Home, exact: true },
  { href: '/r1tube/subscriptions', labelKey: 'r1tube.nav.subscriptions', icon: Users },
  { href: '/r1tube/history', labelKey: 'r1tube.nav.history', icon: History },
  { href: '/r1tube/later', labelKey: 'r1tube.nav.watchLater', icon: Clock },
  { href: '/r1tube/liked', labelKey: 'r1tube.nav.liked', icon: ThumbsUp },
];

function useGuideCollapsed() {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    setCollapsed(localStorage.getItem(GUIDE_KEY) === 'true');
  }, []);
  const toggle = () =>
    setCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem(GUIDE_KEY, String(next));
      return next;
    });
  return { collapsed, toggle };
}

function GuideNav({
  collapsed,
  onNavigate,
  showStudio,
}: {
  collapsed: boolean;
  onNavigate?: () => void;
  showStudio: boolean;
}) {
  const { t } = useI18n();
  const pathname = usePathname();

  const linkClass = (href: string, exact?: boolean) => {
    const active = exact ? pathname === href : pathname?.startsWith(href);
    return cn(
      'flex items-center gap-4 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
      active
        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
        : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800',
      collapsed && 'justify-center px-0'
    );
  };

  return (
    <nav aria-label={t('r1tube.nav.guide')} className="space-y-1">
      {GUIDE_LINKS.map(({ href, labelKey, icon: Icon, exact }) => (
        <Link key={href} href={href} onClick={onNavigate} className={linkClass(href, exact)} title={collapsed ? t(labelKey) : undefined}>
          <Icon className="h-5 w-5 shrink-0" aria-hidden={true} />
          {!collapsed && <span className="truncate">{t(labelKey)}</span>}
        </Link>
      ))}
      {showStudio && (
        <>
          <div className="my-3 border-t border-slate-200 dark:border-slate-800" />
          <Link href="/teacher/r1tube" onClick={onNavigate} className={linkClass('/teacher/r1tube')} title={collapsed ? t('r1tube.nav.studio') : undefined}>
            <Clapperboard className="h-5 w-5 shrink-0" aria-hidden={true} />
            {!collapsed && <span className="truncate">{t('r1tube.nav.studio')}</span>}
          </Link>
        </>
      )}
    </nav>
  );
}

export function R1TubeShell({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const router = useRouter();
  const { collapsed, toggle } = useGuideCollapsed();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const pathname = usePathname();

  const showStudio = user?.roles?.includes('teacher') || user?.roles?.includes('admin');

  // Adopt ?q= from the URL on mount, on navigation (pathname change), and on
  // browser back/forward (popstate) so the input always mirrors the active
  // query. A popstate listener keeps this working without useSearchParams,
  // which would force a Suspense boundary on these authed pages.
  useEffect(() => {
    const sync = () => {
      const current = new URLSearchParams(window.location.search).get('q') ?? '';
      setQuery(current);
    };
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [pathname]);

  // Close the mobile drawer on navigation.
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    router.push(q ? `/r1tube?q=${encodeURIComponent(q)}` : '/r1tube');
  };

  return (
    <div className="-mx-6 -mt-6 flex min-h-[calc(100vh-8rem)] flex-col md:-mx-8 md:-mt-8">
      {/* Top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-slate-200 bg-slate-50/95 px-3 backdrop-blur supports-[backdrop-filter]:bg-slate-50/80 md:px-4 dark:border-slate-800 dark:bg-slate-950/95 dark:supports-[backdrop-filter]:bg-slate-950/80">
        <button
          type="button"
          onClick={() => {
            if (window.matchMedia('(max-width: 767px)').matches) setDrawerOpen((v) => !v);
            else toggle();
          }}
          aria-label={t('r1tube.nav.menu')}
          aria-expanded={drawerOpen}
          className="rounded-full p-2 text-slate-700 hover:bg-slate-200/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 dark:text-slate-300 dark:hover:bg-slate-800 dark:focus-visible:ring-slate-100 dark:focus-visible:ring-offset-slate-950"
        >
          {drawerOpen ? <X className="h-5 w-5" aria-hidden={true} /> : <Menu className="h-5 w-5" aria-hidden={true} />}
        </button>

        <Link href="/r1tube" className="me-1 flex items-baseline gap-1.5 px-1">
          <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-700 dark:text-emerald-400">R1</span>
          <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">Tube</span>
        </Link>

        <form onSubmit={submitSearch} role="search" className="mx-auto flex w-full max-w-xl items-center">
          <div className="relative flex-1">
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('r1tube.search.placeholder')}
              aria-label={t('r1tube.search.placeholder')}
              className="h-10 w-full rounded-s-2xl border border-slate-300 bg-white px-4 text-sm text-slate-900 outline-none transition-colors focus:border-slate-500 focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:focus:border-slate-500 dark:focus-visible:ring-slate-100 dark:focus-visible:ring-offset-slate-950"
            />
          </div>
          <button
            type="submit"
            aria-label={t('r1tube.search.button')}
            className="flex h-10 w-14 items-center justify-center rounded-e-2xl border border-s-0 border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <Search className="h-5 w-5" aria-hidden={true} />
          </button>
        </form>

        <div className="w-8 shrink-0 md:w-20" aria-hidden="true" />
      </header>

      <div className="flex flex-1">
        {/* Desktop guide */}
        <aside
          className={cn(
            'sticky top-14 hidden h-[calc(100vh-3.5rem)] shrink-0 border-e border-slate-200 px-3 py-4 md:block dark:border-slate-800',
            collapsed ? 'w-20' : 'w-60'
          )}
        >
          <GuideNav collapsed={collapsed} showStudio={!!showStudio} />
        </aside>

        {/* Mobile drawer */}
        {drawerOpen && (
          <>
            <button
              type="button"
              aria-label={t('r1tube.nav.closeMenu')}
              onClick={() => setDrawerOpen(false)}
              className="fixed inset-0 z-40 bg-slate-950/40 md:hidden"
            />
            <aside className="fixed inset-y-0 start-0 z-50 w-64 overflow-y-auto border-e border-slate-200 bg-slate-50 p-4 md:hidden dark:border-slate-800 dark:bg-slate-950">
              <div className="mb-4 flex items-center justify-between">
                <Link href="/r1tube" className="flex items-baseline gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-700 dark:text-emerald-400">R1</span>
                  <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">Tube</span>
                </Link>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label={t('r1tube.nav.closeMenu')}
                  className="rounded-full p-2 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  <X className="h-5 w-5" aria-hidden={true} />
                </button>
              </div>
              <GuideNav collapsed={false} onNavigate={() => setDrawerOpen(false)} showStudio={!!showStudio} />
            </aside>
          </>
        )}

        {/* Page content */}
        <div className="min-w-0 flex-1 px-4 py-6 md:px-6">{children}</div>
      </div>
    </div>
  );
}
