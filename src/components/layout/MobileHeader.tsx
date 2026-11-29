'use client';

import React, { useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import { Search, Sun, Moon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { useI18n } from '@/lib/i18n/provider';
import { iconTapTarget, labelTapTarget } from '@/lib/touch-targets';
import { MobileSearchSheet } from '@/components/mobile';
import NotificationBell from '@/components/community/NotificationBell';

/**
 * Mobile-only top bar (hidden ≥768px — desktop keeps the Sidebar brand + Header).
 * Shows the brand, a Search button (the Quick Switcher sheet is the mobile
 * directory for every route, including those the five-item bar does not carry),
 * a compact theme toggle and an avatar shortcut to /profile.
 */
export function MobileHeader() {
  const { user, isAuthenticated } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { t } = useI18n();

  // Quick Switcher sheet (search). The trigger lives here; the sheet portals
  // to <body> so it clears the header's stacking context and the bottom bar.
  const [searchOpen, setSearchOpen] = useState(false);
  const searchBtnRef = useRef<HTMLButtonElement | null>(null);
  const closeSearch = useCallback((returnFocus = false) => {
    setSearchOpen(false);
    if (returnFocus) searchBtnRef.current?.focus();
  }, []);

  return (
    <>
      <header className="md:hidden h-14 shrink-0 border-b border-border bg-navigation text-foreground z-20 px-4 flex items-center justify-between transition-colors duration-200">
        <Link href="/community" className="flex items-center gap-2.5" aria-label={t('header.home')}>
          <img src="/logo.png" alt={t('app.name')} className="h-8 w-8 object-contain bg-transparent" />
          <span className="text-sm font-semibold text-foreground tracking-tight">
            {t('app.name')}
          </span>
        </Link>

        <div className="flex items-center gap-1">
          {/* Search is the one place EVERY route stays reachable on a phone;
              the bar itself is deliberately capped at five items. */}
          <Button
            ref={searchBtnRef}
            variant="ghost"
            size="icon"
            onClick={() => setSearchOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={searchOpen}
            aria-controls="r1-mobile-search-sheet"
            className={iconTapTarget('text-muted-foreground hover:text-foreground')}
            title={t('nav.quickSwitcher.label')}
            aria-label={t('nav.quickSwitcher.label')}
          >
            <Search className="h-5 w-5" aria-hidden="true" />
          </Button>

          {/* QA: iconTapTarget keeps the 44px hit box the global mobile rule
              promises — `size="icon"` alone is 36px wide, a 36×44 sliver. */}
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            className={iconTapTarget('text-muted-foreground hover:text-foreground')}
            title={theme === 'dark' ? t('header.switchToLight') : t('header.switchToDark')}
            aria-label={t('header.toggleTheme')}
          >
            {theme === 'dark' ? (
              <Sun className="h-5 w-5 text-muted-foreground" />
            ) : (
              <Moon className="h-5 w-5 text-muted-foreground" />
            )}
          </Button>

          {isAuthenticated && user ? (
            <>
              <NotificationBell userId={user.id} />
              <Link href="/profile" aria-label={t('header.myProfile')} className={labelTapTarget('ms-0.5 justify-center min-w-[44px]')}>
                <UserAvatar src={user.avatarUrl} name={user.displayName} size="sm" className="h-8 w-8 rounded border border-border" />
              </Link>
            </>
          ) : null}
        </div>
      </header>

      <MobileSearchSheet open={searchOpen} onClose={closeSearch} triggerRef={searchBtnRef} />
    </>
  );
}
