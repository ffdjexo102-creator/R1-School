'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Award, LogOut, ChevronDown, User, Settings as SettingsIcon, LogIn, Sun, Moon, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { Menu, MenuDivider, MenuItem, MenuLabel } from '@/components/ui/menu';
import { LanguageMenu } from './LanguageMenu';
import NotificationBell from '@/components/community/NotificationBell';
import { useI18n } from '@/lib/i18n/provider';

export function Header({ sidebarCollapsed, onToggleSidebar }: { sidebarCollapsed: boolean; onToggleSidebar: () => void }) {
  const { user, isAuthenticated, signOut, allAccounts, switchAccount } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const { t } = useI18n();
  const router = useRouter();

  const handleLogout = async () => {
    setUserMenuOpen(false);
    await signOut();
    router.push('/auth/login');
  };

  const handleSwitchAccount = (email: string) => {
    setUserMenuOpen(false);
    switchAccount(email);
    router.refresh();
  };

  const getInitials = (name?: string) => {
    if (!name) return 'U';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  const otherAccounts = allAccounts.filter((a) => a.email.toLowerCase() !== user?.email.toLowerCase());

  return (
    <header className="hidden md:flex h-14 shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 z-20 px-6 items-center justify-between">
      {/* Left Controls */}
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleSidebar}
          className="h-8 w-8 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
          title={sidebarCollapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
          aria-label={sidebarCollapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
          aria-expanded={!sidebarCollapsed}
        >
          {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </Button>
        <div className="h-5 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />
        <span className="hidden lg:inline text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {t('header.academicYear')}
        </span>
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-3">
        {/* Language lives in the nav bar, not the sidebar: the sidebar is a
            68px icon rail when collapsed, where the control had nowhere to go,
            and the nav bar is visible in every sidebar state. Icon-only, beside
            the theme toggle. */}
        <LanguageMenu compact />

        <Button
          variant="ghost"
          size="icon"
          onClick={toggleTheme}
          className="h-8 w-8 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
          title={theme === 'dark' ? t('header.switchToLight') : t('header.switchToDark')}
          aria-label={theme === 'dark' ? t('header.switchToLight') : t('header.switchToDark')}
        >
          {theme === 'dark' ? (
            <Sun className="h-4 w-4 text-slate-400" />
          ) : (
            <Moon className="h-4 w-4 text-slate-600" />
          )}
        </Button>

        {isAuthenticated && user ? (
          <>
            {/* Academic progress — restrained */}
            <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-md bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium">
              <Award className="h-3.5 w-3.5 text-slate-500" />
              <span className="tabular-nums">Level {user.level} · {user.xp.toLocaleString()} pts</span>
            </div>

            <NotificationBell userId={user.id} />

            <div className="h-5 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />
            {/* Account menu - shared Menu primitive: portalled, Escape,
                outside-click and roving focus all come from the primitive. */}
            <Menu
              label={t('account.menu')}
              open={userMenuOpen}
              onOpenChange={setUserMenuOpen}
              align="end"
              width="w-64"
              // The trigger carries an avatar, a first name and a chevron, so it
              // sizes itself instead of inheriting the icon-only square.
              triggerClassName="h-9 px-1.5"
              trigger={
                <span className="flex items-center gap-2">
                  <UserAvatar
                    src={user.avatarUrl}
                    name={user.displayName}
                    size="sm"
                    className="h-7 w-7 rounded border border-slate-200 dark:border-slate-700"
                  />
                  <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    {user.displayName.split(' ')[0]}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                </span>
              }
            >
              {(closeMenu) => (
                <>
                  <div className="px-2 py-2 border-b border-slate-100 dark:border-slate-800 mb-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {user.displayName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{user.email}</p>
                  </div>

                  <MenuItem
                    label={t('nav.profile')}
                    icon={<User className="h-4 w-4" />}
                    onSelect={() => {
                      closeMenu();
                      router.push('/profile');
                    }}
                  />
                  <MenuItem
                    label={t('nav.settings')}
                    icon={<SettingsIcon className="h-4 w-4" />}
                    onSelect={() => {
                      closeMenu();
                      router.push('/settings');
                    }}
                  />

                  <MenuDivider />
                  <LanguageMenu />
                  <MenuDivider />

                  {otherAccounts.length > 0 && (
                    <>
                      <MenuLabel>{t('account.switchAccount')}</MenuLabel>
                      {otherAccounts.map((acc) => (
                        <MenuItem
                          key={acc.email}
                          label={acc.displayName}
                          hint={acc.email}
                          onSelect={() => {
                            closeMenu();
                            handleSwitchAccount(acc.email);
                          }}
                        />
                      ))}
                      <MenuDivider />
                    </>
                  )}

                  <MenuItem
                    label={t('account.signOut')}
                    icon={<LogOut className="h-4 w-4" />}
                    danger
                    onSelect={() => {
                      closeMenu();
                      void handleLogout();
                    }}
                  />
                </>
              )}
            </Menu>
          </>
        ) : (
          <div className="flex items-center gap-3">
            <Link href="/auth/login">
              <Button variant="ghost" className="font-semibold text-xs gap-1.5 dark:text-slate-300">
                <LogIn className="h-4 w-4" /> {t('header.signIn')}
              </Button>
            </Link>
            <Link href="/auth/signup">
              <Button className="font-semibold text-xs shadow-sm">
                {t('header.createAccount')}
              </Button>
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
