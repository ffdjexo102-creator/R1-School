'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { 
  LayoutDashboard, 
  GraduationCap,
  Trophy, 
  Bot, 
  MessageSquare, 
  Users, 
  User, 
  Settings, 
  Sparkles,
  ClipboardCheck,
  Shield,
  ChevronRight,
  FlaskConical,
  Building2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/context/AuthContext';
import { canAccessBeta } from '@/lib/beta/beta-access';
import { UserAvatar } from '@/components/ui/UserAvatar';

const navigation = [
  { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { name: 'Lessons', href: '/lessons', icon: GraduationCap },
  { name: 'Physics Lab', href: '/lab', icon: FlaskConical },
  { name: 'Gamification', href: '/gamification', icon: Trophy },
  // Beta features (teachers+admins only) are filtered at render time.
  { name: 'Infinite Tower', href: '/tower', icon: Building2, beta: true },
  { name: 'AI Tutor', href: '/ai-tutor', icon: Bot, isAI: true },
  { name: 'Chat', href: '/chat', icon: MessageSquare },
  { name: 'Community', href: '/community', icon: Users },
];

const secondaryNavigation = [
  { name: 'Profile', href: '/profile', icon: User },
  { name: 'Settings', href: '/settings', icon: Settings },
];

const staffNavigation = [
  { name: 'Teacher Dashboard', href: '/teacher', icon: ClipboardCheck, allowed: ['teacher', 'admin', 'super_admin'] },
  { name: 'Admin Panel', href: '/admin', icon: Shield, allowed: ['admin', 'super_admin'] },
];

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

  const isItemActive = (href: string) =>
    pathname === href || pathname.startsWith(href + '/');

  /** Shared link renderer — expanded mode is untouched; collapsed mode turns
   *  every row into a centered 44×44 icon tile with a rail tooltip. */
  const renderNavLink = (
    item: {
      name: string;
      href: string;
      icon: React.ComponentType<{ className?: string }>;
      isAI?: boolean;
      beta?: boolean;
    },
    variant: 'main' | 'account' | 'staff'
  ) => {
    const isActive = isItemActive(item.href);
    const Icon = item.icon;

    const link = (
      <Link
        key={item.name}
        href={item.href}
        aria-label={item.name}
        className={cn(
          "flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-all group",
          collapsed && "h-11 w-11 justify-center rounded-lg px-0 py-0",
          variant === 'main' &&
            (item.isAI
              ? isActive
                ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold"
                : "text-blue-600 dark:text-blue-400 hover:bg-blue-50/60 dark:hover:bg-blue-950/30"
              : isActive
              ? "bg-blue-50 dark:bg-blue-950/50 text-primary dark:text-blue-400 font-semibold"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"),
          variant === 'account' &&
            (isActive
              ? "bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-semibold"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"),
          variant === 'staff' &&
            (isActive
              ? "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 font-semibold"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"),
          // Collapsed (rail) refinements: stronger active tile + hover wash
          collapsed &&
            (variant === 'staff'
              ? isActive
                ? "bg-amber-100 dark:bg-amber-900/40"
                : "hover:bg-slate-100 dark:hover:bg-slate-800"
              : isActive
              ? "bg-blue-100 dark:bg-blue-900/50 text-primary dark:text-blue-300"
              : "hover:bg-slate-100 dark:hover:bg-slate-800")
        )}
      >
        <div className={cn("flex items-center min-w-0 gap-3", collapsed && "gap-0")}>
          <span className={cn("flex items-center justify-center shrink-0", collapsed ? "h-[22px] w-[22px]" : "h-4 w-4")}>
            <Icon
              className={cn(
                "h-full w-full transition-transform group-hover:scale-110",
                variant === 'main' &&
                (item.isAI
                  ? "text-blue-600 dark:text-blue-400"
                  : isActive
                  ? "text-primary dark:text-blue-400"
                  : collapsed
                  ? "text-slate-500 dark:text-slate-400"
                  : "text-slate-400 dark:text-slate-500"),
              variant === 'account' &&
                (collapsed && isActive
                  ? "text-primary dark:text-blue-400"
                  : collapsed
                  ? "text-slate-500 dark:text-slate-400"
                  : "text-slate-400 dark:text-slate-500"),
              variant === 'staff' &&
                (collapsed && isActive
                  ? "text-amber-600 dark:text-amber-300"
                  : "text-amber-500 dark:text-amber-400")
            )}
          />
          </span>
          <span className={cn("whitespace-nowrap transition-opacity duration-200", collapsed && "opacity-0 w-0 overflow-hidden")}>
            {item.name}
          </span>
        </div>
        {!collapsed && item.isAI && (
          <Badge variant="ai" className="text-[10px] py-0 px-1.5 flex items-center gap-1">
            <Sparkles className="h-2.5 w-2.5" /> NIM
          </Badge>
        )}
        {!collapsed && item.beta && (
          <Badge variant="warning" className="text-[10px] py-0 px-1.5">Beta</Badge>
        )}
      </Link>
    );

    return collapsed ? (
      <RailTooltip key={item.name} label={item.name}>{link}</RailTooltip>
    ) : (
      link
    );
  };

  return (
    <aside className={cn(
      "hidden md:flex border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex-col h-screen sticky top-0 z-30 select-none transition-[width,background-color,border-color] duration-300 ease-in-out",
      collapsed ? "w-[68px]" : "w-64"
    )}>
      {/* Brand Logo */}
      <div className={cn("h-16 flex items-center border-b border-slate-100 dark:border-slate-800 justify-between overflow-hidden", collapsed ? "px-2 justify-center" : "px-6")}>
        <Link href="/dashboard" className={cn("flex items-center gap-2.5 overflow-hidden", collapsed && "justify-center gap-0")} title="R1 University">
          <img src="/logo.png" alt="R1 University" className={cn("rounded-xl object-contain shrink-0 transition-all duration-300", collapsed ? "h-10 w-10" : "h-14 w-14")} />
          <div className={cn("min-w-0 transition-opacity duration-200", collapsed && "opacity-0 w-0 overflow-hidden")}>
            <span className="font-bold text-slate-900 dark:text-slate-100 text-lg tracking-tight block leading-none whitespace-nowrap">R1 University</span>
            <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500 uppercase tracking-widest block mt-0.5 whitespace-nowrap">Educational Platform</span>
          </div>
        </Link>
      </div>

      {/* Navigation — rail groups keep the same order, with separators */}
      <div className={cn(
        "flex-1 overflow-y-auto overflow-x-hidden px-4 py-6 space-y-8",
        collapsed && "px-2.5 py-5 space-y-4"
      )}>
        {/* Main Navigation — beta items are teachers+admins only */}
        <div>
          {!collapsed && (
            <p className="px-3 text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-3">Menu</p>
          )}
          <nav className={cn("space-y-1", collapsed && "flex flex-col items-center gap-1")}>
            {navigation
              .filter((item) => !item.beta || canAccessBeta(user?.roles ?? []))
              .map((item) => renderNavLink(item, 'main'))}
          </nav>
        </div>

        {/* Account */}
        <div>
          {collapsed && (
            <div className="mx-2 mb-4 h-px bg-slate-200 dark:bg-slate-800" />
          )}
          {!collapsed && (
            <p className="px-3 text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-3">Account</p>
          )}
          <nav className={cn("space-y-1", collapsed && "flex flex-col items-center gap-1")}>
            {secondaryNavigation.map((item) => renderNavLink(item, 'account'))}
          </nav>
        </div>

        {/* Staff navigation — role-gated (roles come from the DB, never the client) */}
        {(() => {
          const visible = staffNavigation.filter((item) => item.allowed.some((r) => user?.roles?.includes(r)));
          if (visible.length === 0) return null;
          return (
            <div>
              {collapsed && (
                <div className="mx-2 mb-4 h-px bg-slate-200 dark:bg-slate-800" />
              )}
              {!collapsed && (
                <p className="px-3 text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-3">Staff</p>
              )}
              <nav className={cn("space-y-1", collapsed && "flex flex-col items-center gap-1")}>
                {visible.map((item) => renderNavLink(item, 'staff'))}
              </nav>
            </div>
          );
        })()}
      </div>

      {/* User Quick Profile Footer */}
      {user && (
        <div className={cn(
          "border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50",
          collapsed ? "px-2 py-3" : "p-4"
        )}>
          <Link href="/profile" className={cn(
            "flex items-center gap-3 p-2 rounded-xl hover:bg-white dark:hover:bg-slate-800 hover:shadow-subtle transition-all",
            collapsed && "justify-center p-1.5 gap-0"
          )} title={collapsed ? user.displayName : undefined} aria-label={collapsed ? user.displayName : undefined}>
            <UserAvatar
              src={user.avatarUrl}
              name={user.displayName}
              size="sm"
              className="h-9 w-9 rounded-full border border-blue-200 dark:border-blue-900"
              fallbackClassName="bg-blue-100 text-primary dark:bg-blue-950 dark:text-blue-400"
            />
            <div className={cn("flex-1 min-w-0 transition-opacity duration-200", collapsed && "opacity-0 w-0 overflow-hidden")}>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{user.displayName}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{user.email}</p>
            </div>
            {!collapsed && <ChevronRight className="h-4 w-4 text-slate-400 dark:text-slate-500 shrink-0" />}
          </Link>
        </div>
      )}
    </aside>
  );
}