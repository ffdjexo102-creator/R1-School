// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

// The application shell decides whether a page is rendered inside the
// AUTHENTICATED workspace (sidebar, header, chat provider, the floating
// AI/note triggers and the Welcome gate) or standalone.
//
// A public presentation share link must be standalone: it is served to
// anonymous visitors, so rendering the workspace chrome around it would leak
// the authenticated UI - and the Welcome gate inside it would redirect every
// visitor without a session to the sign-in page.

let pathname = '/presentation/share/abc123';

vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

// The Welcome gate asks Supabase for a local session. In the anonymous case
// there is none, and it would navigate to /auth/login - exactly what must NOT
// happen on a share link.
const replace = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/components/r1/WelcomeGate', () => ({
  WelcomeGate: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="welcome-gate">{children}</div>
  ),
}));

vi.mock('@/components/layout/Sidebar', () => ({
  Sidebar: () => <div data-testid="app-sidebar" />,
}));
vi.mock('@/components/layout/Header', () => ({
  Header: () => <div data-testid="app-header" />,
}));
vi.mock('@/components/layout/MobileHeader', () => ({
  MobileHeader: () => <div data-testid="mobile-header" />,
}));
vi.mock('@/components/mobile', () => ({
  MobileBottomNav: () => <div data-testid="mobile-bottom-nav" />,
  MobileNavVisibilityProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/ai/GlobalQuickAI', () => ({
  GlobalQuickAI: () => <div data-testid="global-quick-ai" />,
}));
vi.mock('@/components/quick-note/GlobalQuickNote', () => ({
  GlobalQuickNote: () => <div data-testid="global-quick-note" />,
}));
vi.mock('@/context/ChatContext', () => ({
  ChatProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { AppShell } from './AppShell';

beforeAll(() => {
  // The shell reads the collapsed-sidebar flag from localStorage. Node 26
  // ships a global `localStorage` stub that shadows jsdom's, so
  // `window.localStorage` is undefined in this environment - give the
  // component a working Storage instead of depending on it.
  if (!window.localStorage) {
    const store = new Map<string, string>();
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => (store.has(k) ? store.get(k) : null),
        setItem: (k: string, v: string) => void store.set(k, String(v)),
        removeItem: (k: string) => void store.delete(k),
        clear: () => store.clear(),
        key: () => null,
        length: 0,
      },
    });
  }
});

beforeEach(() => {
  pathname = '/presentation/share/abc123';
  replace.mockClear();
});

afterEach(() => cleanup());

describe('AppShell - public presentation share routes', () => {
  it('renders the share route standalone: no authenticated workspace chrome', () => {
    render(
      <AppShell>
        <div data-testid="public-viewer">deck</div>
      </AppShell>,
    );
    expect(screen.getByTestId('public-viewer')).toBeTruthy();
    // No sidebar, no header, no floating triggers, and - above all - no
    // Welcome gate that could send an anonymous visitor to /auth/login.
    expect(screen.queryByTestId('app-sidebar')).toBeNull();
    expect(screen.queryByTestId('app-header')).toBeNull();
    expect(screen.queryByTestId('mobile-bottom-nav')).toBeNull();
    expect(screen.queryByTestId('global-quick-ai')).toBeNull();
    expect(screen.queryByTestId('global-quick-note')).toBeNull();
    expect(screen.queryByTestId('welcome-gate')).toBeNull();
  });

  it('treats the legacy /s/<token> short link as standalone too', () => {
    pathname = '/s/abc123';
    render(
      <AppShell>
        <div data-testid="public-viewer">deck</div>
      </AppShell>,
    );
    expect(screen.getByTestId('public-viewer')).toBeTruthy();
    expect(screen.queryByTestId('app-sidebar')).toBeNull();
    expect(screen.queryByTestId('welcome-gate')).toBeNull();
  });

  it('keeps the authenticated workspace intact for private routes', () => {
    pathname = '/dashboard';
    render(
      <AppShell>
        <div data-testid="private-page">dashboard</div>
      </AppShell>,
    );
    expect(screen.getByTestId('private-page')).toBeTruthy();
    expect(screen.getByTestId('app-sidebar')).toBeTruthy();
    expect(screen.getByTestId('app-header')).toBeTruthy();
    expect(screen.getByTestId('welcome-gate')).toBeTruthy();
  });

  it('keeps the private presentations workspace authenticated', () => {
    pathname = '/presentations/abc';
    render(
      <AppShell>
        <div data-testid="studio-page">studio</div>
      </AppShell>,
    );
    expect(screen.getByTestId('studio-page')).toBeTruthy();
    expect(screen.getByTestId('app-sidebar')).toBeTruthy();
    expect(screen.getByTestId('welcome-gate')).toBeTruthy();
  });

  it('does not treat /settings or /studio as a public share route', () => {
    for (const p of ['/settings', '/studio', '/presentations']) {
      pathname = p;
      const { unmount } = render(
        <AppShell>
          <div data-testid="x">x</div>
        </AppShell>,
      );
      expect(screen.getByTestId('app-sidebar')).toBeTruthy();
      unmount();
      cleanup();
    }
  });
});
