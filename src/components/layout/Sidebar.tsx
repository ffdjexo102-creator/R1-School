'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { 
  LayoutDashboard, 
  GraduationCap,
  Award, 
  BookOpenCheck, 
  MessageSquare, 
  Users, 
  User, 
  Settings, 
  ClipboardCheck,
  Shield,
  ChevronRight,
  FlaskConical,
  Building2,
  Code2,
  CreditCard,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/context/AuthContext';
import { UserAvatar } from '@/components/ui/UserAvatar';

const navigation = [
  { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { name: 'Lessons', href: '/lessons', icon: GraduationCap },
  { name: 'Curriculum', href: '/tower', icon: Building2, allowed: ['admin', 'super_admin'], isBeta: true },
  { name: 'Simulation Library', href: '/lab', icon: FlaskConical },
  { name: 'R1 Studio', href: '/studio', icon: Code2, allowed: ['admin', 'super_admin'], isBeta: true },
  { name: 'Progress', href: '/gamification', icon: Award },
  { name: 'Plans', href: '/plans', icon: CreditCard },
  { name: 'Study Assistant', href: '/ai-tutor', icon: BookOpenCheck, isAI: true },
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
      isBeta?: boolean;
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
          "flex items-center justify-between px-3 py-2 rounded-md text-sm font-medium transition-colors group",
          collapsed && "h-11 w-11 justify-center rounded-md px-0 py-0",
          variant === 'main' &&
            (isActive
              ? "bg-primary text-primary-foreground shadow-sm"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"),
          variant === 'account' &&
            (isActive
              ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-medium"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"),
          variant === 'staff' &&
            (isActive
              ? "bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900/50 font-medium"
              : "text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"),
          // Collapsed (rail) refinements
          collapsed &&
            (variant === 'staff'
              ? isActive
                ? "bg-amber-100 dark:bg-amber-900/30"
                : "hover:bg-slate-100 dark:hover:bg-slate-800"
              : isActive
              ? "bg-primary text-primary-foreground"
              : "hover:bg-slate-100 dark:hover:bg-slate-800")
        )}
      >
        <div className={cn("flex items-center min-w-0 gap-3", collapsed && "gap-0")}>
          <span className={cn("flex items-center justify-center shrink-0", collapsed ? "h-[22px] w-[22px]" : "h-4 w-4")}>
            <Icon
              className={cn(
                "h-full w-full",
                variant === 'main' &&
                (isActive
                  ? "text-primary-foreground"
                  : collapsed
                  ? "text-slate-500 dark:text-slate-400"
                  : "text-slate-500 dark:text-slate-400"),
              variant === 'account' &&
                (isActive
                  ? "text-white dark:text-slate-900"
                  : collapsed
                  ? "text-slate-500 dark:text-slate-400"
                  : "text-slate-400 dark:text-slate-500"),
              variant === 'staff' &&
                (isActive
                  ? "text-amber-600 dark:text-amber-300"
                  : "text-amber-600/70 dark:text-amber-400/70")
            )}
          />
          </span>
          <span className={cn("whitespace-nowrap transition-opacity duration-200", collapsed && "opacity-0 w-0 overflow-hidden")}>
            {item.name}
          </span>
        </div>
        {!collapsed && item.isAI && (
          <Badge variant="secondary" className="text-[10px] py-0 px-1.5 font-normal border">
            Assist
          </Badge>
        )}
        {!collapsed && (item as { isBeta?: boolean }).isBeta && (
          <Badge variant="secondary" className="text-[10px] py-0 px-1.5 font-normal border bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 border-amber-200 dark:border-amber-800">
            Beta
          </Badge>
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
      "hidden md:flex border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex-col h-screen sticky top-0 z-30 select-none transition-[width,background-color,border-color] duration-200 ease-out",
      collapsed ? "w-[68px]" : "w-64"
    )}>
      {/* Brand — institutional lockup */}
      <div className={cn("h-14 flex items-center border-b border-slate-200 dark:border-slate-800 justify-between overflow-hidden shrink-0", collapsed ? "px-2 justify-center" : "px-5")}>
        <Link href="/dashboard" className={cn("flex items-center gap-3 overflow-hidden", collapsed && "justify-center gap-0")} title="R1 University">
          <img src="/logo.png" alt="R1 University" className={cn("object-contain shrink-0 bg-transparent transition-all duration-300", collapsed ? "h-9 w-9" : "h-9 w-9")} />
          <div className={cn("min-w-0 transition-opacity duration-200", collapsed && "opacity-0 w-0 overflow-hidden")}>
            <span className="font-semibold text-slate-900 dark:text-slate-100 text-[15px] tracking-tight block leading-none whitespace-nowrap">R1 University</span>
            <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-[0.14em] block mt-0.5 whitespace-nowrap">Academic Platform</span>
          </div>
        </Link>
      </div>

      {/* Navigation */}
      <div className={cn(
        "flex-1 overflow-y-auto overflow-x-hidden px-3 py-5 space-y-7",
        collapsed && "px-2 py-4 space-y-4"
      )}>
        {/* Primary academic navigation */}
        <div>
          {!collapsed && (
            <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">Academics</p>
          )}
          <nav className={cn("space-y-1", collapsed && "flex flex-col items-center gap-1")}>
            {navigation
              .filter((item) => !(item as { allowed?: string[] }).allowed || (item as { allowed?: string[] }).allowed!.some((r) => user?.roles?.includes(r)))
              .map((item) => renderNavLink(item, 'main'))}
          </nav>
        </div>

        {/* Account */}
        <div>
          {collapsed && (
            <div className="mx-2 mb-3 h-px bg-slate-200 dark:bg-slate-800" />
          )}
          {!collapsed && (
            <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">Account</p>
          )}
          <nav className={cn("space-y-1", collapsed && "flex flex-col items-center gap-1")}>
            {secondaryNavigation.map((item) => renderNavLink(item, 'account'))}
          </nav>
        </div>

        {/* Staff navigation — role-gated */}
        {(() => {
          const visible = staffNavigation.filter((item) => item.allowed.some((r) => user?.roles?.includes(r)));
          if (visible.length === 0) return null;
          return (
            <div>
              {collapsed && (
                <div className="mx-2 mb-3 h-px bg-slate-200 dark:bg-slate-800" />
              )}
              {!collapsed && (
                <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">Faculty</p>
              )}
              <nav className={cn("space-y-1", collapsed && "flex flex-col items-center gap-1")}>
                {visible.map((item) => renderNavLink(item, 'staff'))}
              </nav>
            </div>
          );
        })()}
      </div>

      {/* User footer */}
      {user && (
        <div className={cn(
          "border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50",
          collapsed ? "px-2 py-3" : "p-3"
        )}>
          <Link href="/profile" className={cn(
            "flex items-center gap-3 p-2 rounded-md hover:bg-white dark:hover:bg-slate-800 border border-transparent hover:border-slate-200 dark:hover:border-slate-700 transition-colors",
            collapsed && "justify-center p-1.5 gap-0"
          )} title={collapsed ? user.displayName : undefined} aria-label={collapsed ? user.displayName : undefined}>
            <UserAvatar
              src={user.avatarUrl}
              name={user.displayName}
              size="sm"
              className="h-8 w-8 rounded border border-slate-200 dark:border-slate-700"
              fallbackClassName="bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
            />
            <div className={cn("flex-1 min-w-0 transition-opacity duration-200", collapsed && "opacity-0 w-0 overflow-hidden")}>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate leading-none">{user.displayName}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-1">{user.email}</p>
            </div>
            {!collapsed && <ChevronRight className="h-4 w-4 text-slate-400 dark:text-slate-500 shrink-0" />}
          </Link>
        </div>
      )}
    </aside>
  );
}