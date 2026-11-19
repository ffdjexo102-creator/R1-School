'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { MobileHeader } from '@/components/layout/MobileHeader';
// Agent 1 shared mobile shell: the five-item bottom bar is the ONE primary
// mobile navigation. `MobileNavVisibilityProvider` carries page-driven hide
// requests (an open Chat conversation) up to the bar; the bar itself decides
// route-based visibility via `mobileBarVisible`.
import { MobileBottomNav, MobileNavVisibilityProvider } from '@/components/mobile';
import { ChatProvider } from '@/context/ChatContext';
import { WelcomeGate } from '@/components/r1/WelcomeGate';
import { GlobalQuickAI } from '@/components/ai/GlobalQuickAI';
import { GlobalQuickNote } from '@/components/quick-note/GlobalQuickNote';
import { isPublicSharePath } from '@/lib/presentations/public-route';

const SIDEBAR_STORAGE_KEY = 'r1-sidebar-collapsed';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isAuthPage = pathname?.startsWith('/auth');
  const isLandingPage = pathname === '/';
  const isWelcomePage = pathname === '/welcome' || pathname === '/connect-ai';
  // Standalone public pages with their own full-bleed design (no app chrome,
  // no sidebar, body-level scroll). Same branch as the landing page.
  //
  // A public presentation share link belongs here too: it is served to
  // anonymous visitors, so it must not render the authenticated workspace
  // (sidebar, header, account menus, the floating AI/note triggers, the chat
  // provider) and must not be wrapped in the Welcome gate, which would send
  // every visitor without a session to the sign-in page.
  const isStandalonePage = pathname === '/portfolio' || isPublicSharePath(pathname);
  // The presentation editor is a full-viewport workspace that owns its own AI
  // agent. The global floating AI/note triggers would sit on top of the editor's
  // docked composer — covering its Send control — and would offer a second,
  // competing way into the same agent, so they are suppressed there.
  const isEditorWorkspace = !!pathname && pathname.startsWith('/presentations/');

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

  if (isLandingPage || isWelcomePage || isStandalonePage) {
    return <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 w-full transition-colors duration-200">{children}</div>;
  }

  return (
    <ChatProvider>
      <WelcomeGate>
        <MobileNavVisibilityProvider>
          <div className="flex h-screen w-full overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200">
            <Sidebar collapsed={sidebarCollapsed} />
            <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
              <Header sidebarCollapsed={sidebarCollapsed} onToggleSidebar={handleToggleSidebar} />
              <MobileHeader />
              {/* Route-group layouts (app)/(workspace) supply the main element */}
              {children}
            </div>
            <MobileBottomNav />
            {!isEditorWorkspace && <GlobalQuickAI />}
            {!isEditorWorkspace && <GlobalQuickNote />}
          </div>
        </MobileNavVisibilityProvider>
      </WelcomeGate>
    </ChatProvider>
  );
}