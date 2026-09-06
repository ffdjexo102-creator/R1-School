'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  BookOpen,
  BookOpenCheck,
  MessageSquare,
  MoreHorizontal,
  Award,
  Users,
  User,
  Settings as SettingsIcon,
  Shield,
  GraduationCap,
  FlaskConical,
  Building2,
  Code2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';

const PRIMARY_ITEMS = [
  { href: '/dashboard', label: 'Home', icon: Home },
  { href: '/lessons', label: 'Learn', icon: BookOpen },
  { href: '/ai-tutor', label: 'Assist', icon: BookOpenCheck },
  { href: '/chat', label: 'Chat', icon: MessageSquare },
];

/**
 * Mobile-only fixed bottom navigation (hidden ≥768px — desktop keeps the
 * Sidebar). Five slots: Home / Learn / AI / Chat / More, where More opens a
 * sheet with the remaining destinations (secondary + role-gated staff links).
 * Respects the home-indicator safe area and hides while the user types.
 */
export function MobileBottomNav() {
  const pathname = usePathname();
  const { user } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);

  const roles = user?.roles ?? [];

  const isActive = (href: string) =>
    pathname === href || (href !== '/dashboard' && pathname.startsWith(href));

  const moreItems: { href: string; label: string; icon: typeof Home; isBeta?: boolean }[] = [
    { href: '/lab', label: 'Simulation Library', icon: FlaskConical },
    { href: '/gamification', label: 'Progress', icon: Award },
    { href: '/community', label: 'Community', icon: Users },
    { href: '/profile', label: 'My Profile', icon: User },
    { href: '/settings', label: 'Settings', icon: SettingsIcon },
  ];
  // Curriculum — Admin-only Beta (under development)
  if (roles.includes('admin') || roles.includes('super_admin')) {
    moreItems.unshift({ href: '/tower', label: 'Curriculum', icon: Building2, isBeta: true });
  }
  // R1 Studio — Admin-only Beta
  if (roles.includes('admin') || roles.includes('super_admin')) {
    // Insert after Curriculum if present, otherwise after Simulation Library
    const studioIndex = moreItems.findIndex((i) => i.href === '/tower') >= 0 ? 2 : 1;
    moreItems.splice(studioIndex, 0, { href: '/studio', label: 'R1 Studio', icon: Code2, isBeta: true });
  }
  if (roles.includes('teacher') || roles.includes('admin') || roles.includes('super_admin')) {
    moreItems.push({ href: '/teacher', label: 'Teacher Panel', icon: GraduationCap });
  }
  if (roles.includes('admin') || roles.includes('super_admin')) {
    moreItems.push({ href: '/admin', label: 'Admin Panel', icon: Shield });
  }

  return (
    <>
      <nav
        aria-label="Primary"
        className="mobile-bottom-nav md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
      >
        <div className="flex items-stretch justify-around h-16 pb-[env(safe-area-inset-bottom)]">
          {PRIMARY_ITEMS.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMoreOpen(false)}
                className={cn(
                  'flex-1 flex flex-col items-center justify-center gap-0.5 min-w-0',
                  active ? 'text-primary' : 'text-slate-500 dark:text-slate-400',
                )}
              >
                <item.icon className="h-5 w-5" strokeWidth={active ? 2.4 : 2} />
                <span className="text-[10px] font-semibold leading-none">{item.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            aria-label="More"
            aria-expanded={moreOpen}
            className={cn(
              'flex-1 flex flex-col items-center justify-center gap-0.5 min-w-0',
              moreOpen ? 'text-primary' : 'text-slate-500 dark:text-slate-400',
            )}
          >
            <MoreHorizontal className="h-5 w-5" />
            <span className="text-[10px] font-semibold leading-none">More</span>
          </button>
        </div>

        {moreOpen && (
          <div className="absolute bottom-full inset-x-0 mb-1 mx-2 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 shadow-elevated pb-[env(safe-area-inset-bottom)]">
            <div className="grid grid-cols-2 gap-1">
              {moreItems.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMoreOpen(false)}
                    className={cn(
                      'flex items-center gap-2.5 px-3 py-3 rounded-md text-xs font-medium transition-colors',
                      active
                        ? 'bg-primary text-primary-foreground'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800',
                    )}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <span className="truncate flex items-center gap-1.5">
                      {item.label}
                      {(item as { isBeta?: boolean }).isBeta && (
                        <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">Beta</span>
                      )}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </nav>
      {moreOpen && (
        <div
          className="md:hidden fixed inset-0 z-30"
          onClick={() => setMoreOpen(false)}
          aria-hidden
        />
      )}
    </>
  );
}