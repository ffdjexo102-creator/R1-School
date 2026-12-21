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
import { isAnonymousPresentationPath } from '@/lib/presentations/public-route';
import { PUBLIC_MARKETING_PATHS } from '@/lib/site-config';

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
  const isStandalonePage =
    (PUBLIC_MARKETING_PATHS as readonly string[]).includes(pathname ?? '') ||
    isAnonymousPresentationPath(pathname);
  // The presentation editor and active PhET simulation workspace are
  // full-viewport tools that own their own AI Tutor / Notes panels. The global
  // floating AI/note triggers would overlap canvas/simulation controls (such as
  // PhET's bottom-right Reset/Menu buttons), so they are suppressed there.
  const isEditorWorkspace =
    !!pathname &&
    (pathname.startsWith('/presentations/') || pathname.startsWith('/lab/sim/'));
  const showQuickAi = !isEditorWorkspace && !pathname?.startsWith('/ai-tutor');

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

  if (isAuthPage || isLandingPage || isWelcomePage || isStandalonePage) {
    return (
      <div className="min-h-screen w-full bg-[var(--color-background-body)] text-[var(--color-text-primary)] transition-colors duration-200">
        {children}
      </div>
    );
  }

  return (
    <ChatProvider>
      <WelcomeGate>
        <MobileNavVisibilityProvider>
          <div className="flex h-screen w-full overflow-hidden bg-[var(--color-background-body)] text-[var(--color-text-primary)] transition-colors duration-200">
            <Sidebar collapsed={sidebarCollapsed} />
            <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-[var(--color-background-body)]">
              <Header sidebarCollapsed={sidebarCollapsed} onToggleSidebar={handleToggleSidebar} />
              <MobileHeader />
              {/* Route-group layouts (app)/(workspace) supply the main element */}
              {children}
            </div>
            {showQuickAi && <GlobalQuickAI />}
            <MobileBottomNav />
            {!isEditorWorkspace && <GlobalQuickNote />}
          </div>
        </MobileNavVisibilityProvider>
      </WelcomeGate>
    </ChatProvider>
  );
}