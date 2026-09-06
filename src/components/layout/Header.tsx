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

export function Header({ sidebarCollapsed, onToggleSidebar }: { sidebarCollapsed: boolean; onToggleSidebar: () => void }) {
  const { user, isAuthenticated, signOut, allAccounts, switchAccount } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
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
    <header className="hidden md:flex h-14 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 z-20 px-6 items-center justify-between">
      {/* Left Controls */}
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleSidebar}
          className="h-8 w-8 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
          title={sidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          aria-label={sidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          aria-expanded={!sidebarCollapsed}
        >
          {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </Button>
        <div className="h-5 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />
        <span className="hidden lg:inline text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Academic year 2025–2026
        </span>
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={toggleTheme}
          className="h-8 w-8 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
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

            <div className="h-5 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />

            {/* User Profile Menu */}
            <div className="relative">
              <Button 
                variant="ghost" 
                className="flex items-center gap-2 pl-1.5 pr-2.5 h-8 dark:text-slate-200 dark:hover:bg-slate-800"
                onClick={() => setUserMenuOpen(!userMenuOpen)}
              >
                <UserAvatar src={user.avatarUrl} name={user.displayName} size="sm" className="h-7 w-7 rounded border border-slate-200 dark:border-slate-700" />
                <span className="text-sm font-medium text-slate-800 dark:text-slate-200">{user.displayName.split(' ')[0]}</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
              </Button>

              {userMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1.5 shadow-elevated z-50 space-y-1">
                  <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 mb-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{user.displayName}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{user.email}</p>
                  </div>

                  <Link 
                    href="/profile" 
                    onClick={() => setUserMenuOpen(false)} 
                    className="flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    <User className="h-4 w-4 text-slate-400 dark:text-slate-500" /> My Profile
                  </Link>

                  <Link 
                    href="/settings" 
                    onClick={() => setUserMenuOpen(false)} 
                    className="flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    <SettingsIcon className="h-4 w-4 text-slate-400 dark:text-slate-500" /> Account Settings
                  </Link>

                  {/* Account Switcher Section */}
                  {otherAccounts.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 mt-1">
                      <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1">Switch Account</p>
                      {otherAccounts.map((acc) => (
                        <button
                          key={acc.email}
                          onClick={() => handleSwitchAccount(acc.email)}
                          className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-md text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-left"
                        >
                          <div className="h-6 w-6 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-bold flex items-center justify-center">
                            {getInitials(acc.displayName)}
                          </div>
                          <div className="truncate flex-1">
                            <p className="font-semibold truncate leading-none">{acc.displayName}</p>
                            <p className="text-[10px] text-slate-400 truncate">{acc.email}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="pt-1 border-t border-slate-100 dark:border-slate-800 mt-1">
                    <button
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                    >
                      <LogOut className="h-4 w-4 text-red-500 dark:text-red-400" /> Log Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="flex items-center gap-3">
            <Link href="/auth/login">
              <Button variant="ghost" className="font-semibold text-xs gap-1.5 dark:text-slate-300">
                <LogIn className="h-4 w-4" /> Sign In
              </Button>
            </Link>
            <Link href="/auth/signup">
              <Button className="font-semibold text-xs shadow-sm">
                Create Account
              </Button>
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
