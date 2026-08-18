'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  BookOpen,
  Sparkles,
  MessageSquare,
  MoreHorizontal,
  Trophy,
  Users,
  User,
  Settings as SettingsIcon,
  Shield,
  GraduationCap,
  FlaskConical,
  Building2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';
import { canAccessBeta } from '@/lib/beta/beta-access';

const PRIMARY_ITEMS = [
  { href: '/dashboard', label: 'Home', icon: Home },
  { href: '/lessons', label: 'Learn', icon: BookOpen },
  { href: '/ai-tutor', label: 'AI', icon: Sparkles },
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

  const moreItems: { href: string; label: string; icon: typeof Home }[] = [
    { href: '/lab', label: 'Physics Lab', icon: FlaskConical },
    { href: '/gamification', label: 'Leaderboard', icon: Trophy },
    { href: '/community', label: 'Community', icon: Users },
    { href: '/profile', label: 'My Profile', icon: User },
    { href: '/settings', label: 'Settings', icon: SettingsIcon },
  ];
  // Beta features (e.g. the Infinite Tower) are teachers+admins only.
  if (canAccessBeta(roles)) {
    moreItems.unshift({ href: '/tower', label: 'Infinite Tower', icon: Building2 });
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
        className="mobile-bottom-nav md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md"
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
          <div className="absolute bottom-full inset-x-0 mb-1 mx-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 shadow-elevated pb-[env(safe-area-inset-bottom)]">
            <div className="grid grid-cols-2 gap-1">
              {moreItems.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMoreOpen(false)}
                    className={cn(
                      'flex items-center gap-2.5 px-3 py-3 rounded-xl text-xs font-semibold transition-colors',
                      active
                        ? 'bg-primary/10 text-primary'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800',
                    )}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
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