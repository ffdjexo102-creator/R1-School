'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import { ChatProvider } from '@/context/ChatContext';
import { WelcomeGate } from '@/components/r1/WelcomeGate';
import { GlobalQuickAI } from '@/components/ai/GlobalQuickAI';

const SIDEBAR_STORAGE_KEY = 'r1-sidebar-collapsed';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAuthPage = pathname?.startsWith('/auth');
  const isLandingPage = pathname === '/';
  const isWelcomePage = pathname === '/welcome' || pathname === '/connect-ai';
  // R1 Studio is a full-viewport IDE — it renders without the app chrome.
  const isStudioPage = pathname?.startsWith('/studio') ?? false;

  // Desktop sidebar collapsed state — persisted so it survives navigation/refresh.
  // Initialized after mount to avoid SSR hydration mismatches.
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    setSidebarCollapsed(localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true');
  }, []);

  const handleToggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      return next;
    });
  };

  if (isAuthPage) {
    return <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 w-full transition-colors duration-200">{children}</div>;
  }

  if (isStudioPage) {
    // R1 Studio is a first-class R1 University section — keep the university shell
    // (sidebar, header, mobile nav) and render the IDE workbench in the main pane.
    // The workbench itself manages its own full-viewport layout inside that pane.
    return (
      <ChatProvider>
        <WelcomeGate>
          <div className="flex h-screen w-full overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200">
            <Sidebar collapsed={sidebarCollapsed} />
            <div className="flex flex-1 min-w-0 flex-col overflow-hidden">
              <Header sidebarCollapsed={sidebarCollapsed} onToggleSidebar={handleToggleSidebar} />
              <MobileHeader />
              <div className="flex flex-1 min-h-0 flex-col overflow-hidden bg-[#0b1120]">{children}</div>
            </div>
            <MobileBottomNav />
          </div>
        </WelcomeGate>
      </ChatProvider>
    );
  }

  if (isLandingPage || isWelcomePage) {
    return <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 w-full transition-colors duration-200">{children}</div>;
  }

  return (
    <ChatProvider>
      <WelcomeGate>
        <div className="flex h-screen w-full overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200">
          <Sidebar collapsed={sidebarCollapsed} />
          <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
            <Header sidebarCollapsed={sidebarCollapsed} onToggleSidebar={handleToggleSidebar} />
            <MobileHeader />
            {/* Route-group layouts (app)/(workspace) supply the main element */}
            {children}
          </div>
          <MobileBottomNav />
          <GlobalQuickAI />
        </div>
      </WelcomeGate>
    </ChatProvider>
  );
}