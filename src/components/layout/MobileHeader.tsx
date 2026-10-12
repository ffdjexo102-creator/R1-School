'use client';

import React from 'react';
import Link from 'next/link';
import { Sun, Moon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { useI18n } from '@/lib/i18n/provider';

/**
 * Mobile-only top bar (hidden ≥768px — desktop keeps the Sidebar brand + Header).
 * Shows the brand and a compact theme toggle + avatar shortcut to /profile.
 */
export function MobileHeader() {
  const { user, isAuthenticated } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { t } = useI18n();

  return (
    <header className="md:hidden h-14 shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 z-20 px-4 flex items-center justify-between">
      <Link href="/dashboard" className="flex items-center gap-2.5" aria-label={t('header.home')}>
        <img src="/logo.png" alt={t('app.name')} className="h-8 w-8 object-contain bg-transparent" />
        <span className="text-sm font-semibold text-slate-900 dark:text-white tracking-tight">
          {t('app.name')}
        </span>
      </Link>

      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          onClick={toggleTheme}
          className="h-9 w-9 text-slate-500 dark:text-slate-400"
          title={theme === 'dark' ? t('header.switchToLight') : t('header.switchToDark')}
          aria-label={t('header.toggleTheme')}
        >
          {theme === 'dark' ? (
            <Sun className="h-5 w-5 text-slate-400" />
          ) : (
            <Moon className="h-5 w-5 text-slate-600" />
          )}
        </Button>

        {isAuthenticated && user ? (
          <Link href="/profile" aria-label={t('header.myProfile')} className="ml-0.5">
            <UserAvatar src={user.avatarUrl} name={user.displayName} size="sm" className="h-8 w-8 rounded border border-slate-200 dark:border-slate-700" />
          </Link>
        ) : null}
      </div>
    </header>
  );
}