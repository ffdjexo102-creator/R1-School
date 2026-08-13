'use client';

import React from 'react';
import Link from 'next/link';
import { Sun, Moon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';

function getInitials(name?: string) {
  if (!name) return 'U';
  const parts = name.trim().split(' ');
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

/**
 * Mobile-only top bar (hidden ≥768px — desktop keeps the Sidebar brand + Header).
 * Shows the brand and a compact theme toggle + avatar shortcut to /profile.
 */
export function MobileHeader() {
  const { user, isAuthenticated } = useAuth();
  const { theme, toggleTheme } = useTheme();

  return (
    <header className="md:hidden h-14 shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md sticky top-0 z-20 px-4 flex items-center justify-between transition-colors duration-200">
      <Link href="/dashboard" className="flex items-center gap-2" aria-label="R1 School home">
        <img src="/logo.png" alt="R1 School" className="h-8 w-8 rounded-lg object-contain" />
        <span className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
          R1 School
        </span>
      </Link>

      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          onClick={toggleTheme}
          className="h-10 w-10 text-slate-600 dark:text-slate-300"
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? (
            <Sun className="h-5 w-5 text-amber-400" />
          ) : (
            <Moon className="h-5 w-5 text-slate-600" />
          )}
        </Button>

        {isAuthenticated && user ? (
          <Link href="/profile" aria-label="My Profile" className="ml-0.5">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.displayName}
                className="h-9 w-9 rounded-full object-cover border border-slate-200 dark:border-slate-700"
              />
            ) : (
              <div className="h-9 w-9 rounded-full bg-primary text-white font-bold text-xs flex items-center justify-center">
                {getInitials(user.displayName)}
              </div>
            )}
          </Link>
        ) : null}
      </div>
    </header>
  );
}