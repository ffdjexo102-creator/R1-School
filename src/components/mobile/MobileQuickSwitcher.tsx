'use client';

// ─── R1 University: mobile Quick Switcher (Agent 1, shared) ─────────────────
// The search index behind the header's Quick Switcher sheet. Indexes every
// authorized registry item — including routes nested under other sections —
// so a phone reaches exactly what the desktop sidebar reaches. Navigation
// uses Next.js <Link> (history push), so browser back/forward keep working
// and no page state is reset by the switcher itself.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Search, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/lib/i18n/provider';
import { activeNavHref, type NavItem } from '@/lib/navigation';
import { filterNavItems, searchableNavItems } from '@/lib/mobile-navigation';

export interface MobileQuickSwitcherProps {
  /** Close the parent search sheet (after navigation and on Escape). */
  onClose: () => void;
  /**
   * Close the panel from an Escape key inside the search field or results.
   * Defaults to onClose. The parent passes a focus-returning close so a
   * keyboard user who dismisses the panel from the search box lands back on
   * the trigger instead of losing focus to the body — navigation closes must
   * NOT return focus (the new page owns it), so the two paths stay separate.
   */
  onEscape?: () => void;
  /** Focus the search field when the panel opens. */
  autoFocus?: boolean;
  /** Test / storybook override for the authorized index. */
  items?: NavItem[];
}

function resultLinks(root: HTMLElement | null): HTMLAnchorElement[] {
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLAnchorElement>('a[data-qs-result]'));
}

export function MobileQuickSwitcher({ onClose, onEscape, autoFocus, items }: MobileQuickSwitcherProps) {
  const pathname = usePathname();
  const { user } = useAuth();
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const index = useMemo(
    () => items ?? searchableNavItems(user?.roles),
    // A new array literal from the provider would re-memoize; roles are the
    // real dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user?.roles?.join('|'), items],
  );

  const results = useMemo(
    () => filterNavItems(index, query, (item) => t(item.labelKey)),
    [index, query, t],
  );

  const activeHref = activeNavHref(pathname);
  const isActive = (href: string) => href === activeHref;

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  const focusResult = (i: number) => {
    const links = resultLinks(listRef.current);
    if (links.length === 0) return;
    const clamped = Math.max(0, Math.min(links.length - 1, i));
    links[clamped]?.focus();
  };

  const onInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusResult(0);
    } else if (e.key === 'Escape') {
      // The sheet also listens for Escape; stopping propagation keeps
      // one close (this one) instead of two stacked closes.
      e.stopPropagation();
      (onEscape ?? onClose)();
    }
  };

  const onResultKeyDown = (e: React.KeyboardEvent, i: number) => {
    const links = resultLinks(listRef.current).length;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusResult(i + 1 >= links ? 0 : i + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (i - 1 < 0) inputRef.current?.focus();
      else focusResult(i - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      focusResult(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      focusResult(links - 1);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      (onEscape ?? onClose)();
    }
  };

  return (
    <div className="r1-quick-switcher">
      <p id="r1-qs-hint" className="sr-only">
        {t('nav.quickSwitcher.hint')}
      </p>
      <div className="relative">
        <Search
          className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-icon-secondary)]"
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          type="search"
          role="searchbox"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onInputKeyDown}
          placeholder={t('nav.quickSwitcher.placeholder')}
          aria-label={t('nav.quickSwitcher.label')}
          aria-describedby="r1-qs-hint"
          aria-controls="r1-qs-results"
          className="h-11 w-full rounded-[var(--radius-element,8px)] border border-[var(--color-border-control)] bg-[var(--color-background-surface)] ps-9 pe-3 text-[13px] text-[var(--color-text-primary)] placeholder:text-[var(--color-text-disabled)] focus:border-[var(--color-accent)] focus:outline-none focus:shadow-[var(--shadow-inset-selected)]"
        />
      </div>

      <div
        ref={listRef}
        id="r1-qs-results"
        role="list"
        aria-label={query ? t('nav.quickSwitcher.label') : t('nav.quickSwitcher.allPages')}
        className="r1-qs-results mt-2 max-h-[38dvh] min-h-[96px] overflow-y-auto overscroll-contain"
      >
        {results.length === 0 ? (
          <p className="px-1 py-4 text-center text-xs text-[var(--color-text-secondary)]" role="status">
            {t('nav.quickSwitcher.empty')}
          </p>
        ) : (
          <ul className="space-y-0.5">
            {results.map((item, i) => {
              const active = isActive(item.href);
              const Icon: LucideIcon = item.icon;
              const label = t(item.labelKey);
              return (
                <li key={item.id} role="listitem">
                  <Link
                    href={item.href}
                    data-qs-result=""
                    onClick={onClose}
                    onKeyDown={(e) => onResultKeyDown(e, i)}
                    aria-current={active ? 'page' : undefined}
                    aria-label={t('nav.goTo', { name: label })}
                    className={cn(
                      'flex min-h-[44px] items-center gap-2.5 rounded-[var(--radius-element,8px)] px-3 py-2.5 text-[13px] font-medium transition-colors',
                      active
                        ? 'bg-[var(--color-accent-muted)] text-[var(--color-text-accent)] font-semibold'
                        : 'text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)]',
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                    {item.beta && (
                      <span className="shrink-0 rounded-[var(--radius-full)] bg-[var(--color-warning-muted)] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[var(--color-on-warning-muted)]">
                        {t('nav.beta')}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
