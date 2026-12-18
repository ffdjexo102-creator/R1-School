// ─── R1Tube shell ───────────────────────────────────────────────────────────
// The video-platform chrome inside the R1Tube routes only: a sticky top bar
// (menu, wordmark, search) and a collapsible guide with the
// personal-library destinations (plus the Studio entry for creators).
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

/**
 * Tracks the mobile breakpoint so the menu button can pick the right
 * behavior: a slide-over drawer below `md`, the collapsible guide rail on
 * desktop. Initialized to `false` (desktop) so server and first client paint
 * agree — the correct value arrives after mount without a hydration mismatch.
 */
function useIsMobile() {
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  return isMobile;
}

function GuideNav({
  collapsed,
  onNavigate,
  showStudio,
  id,
}: {
  collapsed: boolean;
  onNavigate?: () => void;
  showStudio: boolean;
  id?: string;
}) {
  const { t } = useI18n();
  const pathname = usePathname();

  const linkClass = (href: string, exact?: boolean) => {
    const active = exact ? pathname === href : pathname?.startsWith(href);
    return cn(
      'flex items-center gap-4 rounded-[var(--radius-element,12px)] px-3 py-2.5 text-sm font-medium transition-colors',
      active
        ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)]'
        : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)]',
      collapsed && 'justify-center px-0'
    );
  };

  return (
    <nav id={id} aria-label={t('r1tube.nav.guide')} className="space-y-1">
      {GUIDE_LINKS.map(({ href, labelKey, icon: Icon, exact }) => (
        <Link key={href} href={href} onClick={onNavigate} className={linkClass(href, exact)} title={collapsed ? t(labelKey) : undefined}>
          <Icon className="h-5 w-5 shrink-0" aria-hidden={true} />
          {!collapsed && <span className="truncate">{t(labelKey)}</span>}
        </Link>
      ))}
      {showStudio && (
        <>
          <div className="my-3 border-t border-[var(--color-border)]" />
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
  const isMobile = useIsMobile();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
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

  // Close the mobile drawer when leaving the mobile layout (e.g. rotating a
  // tablet or stretching the window past `md` while the drawer is open) so a
  // hidden-but-open dialog never lingers into the desktop rail.
  useEffect(() => {
    if (!isMobile) setDrawerOpen(false);
  }, [isMobile]);

  // Close the mobile drawer with Escape, returning focus to the trigger that
  // opened it. A sheet that only closes but strands focus on the body is
  // unusable without a pointer.
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setDrawerOpen(false);
        menuRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    router.push(q ? `/r1tube?q=${encodeURIComponent(q)}` : '/r1tube');
  };

  return (
    <div className="-mx-4 -mt-4 flex min-h-[calc(100vh-8rem)] flex-col sm:-mx-6 sm:-mt-6 md:-mx-8 md:-mt-8">
      {/* Top bar.
          Sticky offset is negative on purpose: the shell's negative margins
          pull this bar above the scroll container's content-box top (the
          AppGroupLayout p-4/sm:p-6/md:p-8 zone), and a sticky `top-0` bar in
          that position gets clamped down by the browser — painting over the
          guide/content without reflowing it. The negative sticky offsets meet
          the clamp exactly, so the bar renders flush at rest and stays flush
          while stuck. These magnitudes must mirror AppGroupLayout's padding
          at every breakpoint (QA: the p-4 phone step needs -mt-4/top-[-16px],
          not the -mt-6/top-[-24px] of the sm: step — otherwise the shell
          paints 8px past each viewport edge on phones). */}
      <header className="sticky top-[-16px] z-30 flex h-14 shrink-0 items-center gap-1.5 border-b border-[var(--color-border)] bg-[var(--color-background-surface)] px-2 backdrop-blur sm:top-[-24px] md:top-[-32px] md:gap-2 md:px-4">
        <button
          ref={menuRef}
          type="button"
          onClick={() => {
            if (isMobile) setDrawerOpen((v) => !v);
            else toggle();
          }}
          aria-label={t('r1tube.nav.menu')}
          aria-expanded={isMobile ? drawerOpen : !collapsed}
          aria-controls={isMobile ? 'r1tube-mobile-guide' : 'r1tube-guide'}
          className="shrink-0 rounded-full p-2 text-[var(--color-text-secondary)] hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2 min-h-[44px] min-w-[44px] flex items-center justify-center"
        >
          {isMobile && drawerOpen ? <X className="h-5 w-5" aria-hidden={true} /> : <Menu className="h-5 w-5" aria-hidden={true} />}
        </button>

        <Link href="/r1tube" className="me-1 flex shrink-0 items-baseline gap-1.5 px-1">
          <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--color-accent)]">R1</span>
          <span className="text-lg font-bold tracking-tight text-[var(--color-text-primary)]">Tube</span>
        </Link>

        <form onSubmit={submitSearch} role="search" className="mx-auto flex min-w-0 flex-1 max-w-xl items-center">
          <div className="relative min-w-0 flex-1">
            <input
              ref={searchRef}
              type="search"
              name="q"
              autoComplete="off"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('r1tube.search.placeholder')}
              aria-label={t('r1tube.search.placeholder')}
              className="h-10 w-full min-w-0 rounded-s-2xl border border-[var(--color-border-control)] bg-[var(--color-background-card)] px-4 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-disabled)] outline-none transition-colors focus:border-[var(--color-border-emphasized)] focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-1"
            />
          </div>
          <button
            type="submit"
            aria-label={t('r1tube.search.button')}
            className="flex h-10 w-12 shrink-0 items-center justify-center rounded-e-2xl border border-s-0 border-[var(--color-border-control)] bg-[var(--color-background-surface)] text-[var(--color-text-secondary)] hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)] md:w-14 min-h-[44px]"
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
            'sticky top-14 hidden h-[calc(100vh-7rem)] shrink-0 overflow-y-auto border-e border-[var(--color-border)] px-3 py-4 md:block',
            collapsed ? 'w-20' : 'w-60'
          )}
        >
          <GuideNav id="r1tube-guide" collapsed={collapsed} showStudio={!!showStudio} />
        </aside>

        {/* Mobile drawer */}
        {drawerOpen && (
          <>
            <button
              type="button"
              aria-label={t('r1tube.nav.closeMenu')}
              onClick={() => setDrawerOpen(false)}
              className="fixed inset-0 z-40 bg-black/40 md:hidden"
            />
<aside role="dialog" aria-modal="true" aria-label={t('r1tube.nav.guide')} className="fixed inset-y-0 start-0 z-50 w-64 overflow-y-auto border-e border-[var(--color-border)] bg-[var(--color-background-surface)] p-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)] md:hidden">
              <div className="mb-4 flex items-center justify-between">
                <Link href="/r1tube" className="flex shrink-0 items-baseline gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--color-accent)]">R1</span>
                  <span className="text-lg font-bold tracking-tight text-[var(--color-text-primary)]">Tube</span>
                </Link>
                <button
                  type="button"
                  autoFocus
                  onClick={() => setDrawerOpen(false)}
                  aria-label={t('r1tube.nav.closeMenu')}
                  className="-me-2 rounded-full p-2 text-[var(--color-text-secondary)] hover:bg-[var(--color-background-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <GuideNav id="r1tube-mobile-guide" collapsed={false} onNavigate={() => setDrawerOpen(false)} showStudio={!!showStudio} />
            </aside>
          </>
        )}

        {/* Page content */}
        <div className="min-w-0 flex-1 px-4 py-6 md:px-6">{children}</div>
      </div>
    </div>
  );
}
