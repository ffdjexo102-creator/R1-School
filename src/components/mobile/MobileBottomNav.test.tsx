// @vitest-environment jsdom
//
// MobileBottomNav — contract tests (Agent 1):
//  - exactly five icon-only destinations, in the agreed registry order
//    (Community, AI Assistance, Chat, Presentation Studio, Profile), so the
//    bar can never overcrowd a 320px phone and search never becomes a sixth
//    slot (search lives in the header sheet);
//  - icon-only: no visible text, accessible names from `nav.goTo`;
//  - the current destination carries `aria-current="page"`;
//  - full-screen routes (/ai-tutor, /lab*, /presentations/:id) unmount the bar
//    and release the workspace bottom clearance via body class;
//  - a page-driven hide (open Chat conversation) does the same and restores on
//    cleanup — "My Bar returns on every path out";
//  - desktop isolation (`md:hidden`).

import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MobileBottomNav } from './MobileBottomNav';
import { MobileNavVisibilityProvider, useHideMobileBottomNav } from './MobileNavVisibility';
import { I18nProvider } from '@/lib/i18n/provider';

const pathnameMock = vi.hoisted(() => ({ pathname: '/dashboard' }));

vi.mock('next/navigation', () => ({
  usePathname: () => pathnameMock.pathname,
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { roles: ['student'] } }),
}));

function Providers({ children }: { children: React.ReactNode }) {
  return (
    <I18nProvider initialLocale="en">
      <MobileNavVisibilityProvider>{children}</MobileNavVisibilityProvider>
    </I18nProvider>
  );
}

function renderBar() {
  return render(
    <Providers>
      <MobileBottomNav />
    </Providers>,
  );
}

afterEach(() => {
  cleanup();
  document.body.className = '';
  pathnameMock.pathname = '/dashboard';
});

describe('MobileBottomNav', () => {
  it('renders exactly five icon-only destinations in the agreed order', () => {
    renderBar();
    const nav = screen.getByRole('navigation', { name: /mobile navigation/i });
    expect(nav.className).toContain('mobile-bottom-nav');
    expect(nav.className).toContain('md:hidden');
    expect(nav.className).toContain('env(safe-area-inset-bottom)');
    expect(nav.querySelector('ul')?.className).toContain('h-14');

    const links = within(nav).getAllByRole('link');
    expect(links).toHaveLength(5);
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      '/community',
      '/ai-tutor',
      '/chat',
      '/presentations',
      '/profile',
    ]);
    for (const link of links) {
      // Icon-only: nothing is rendered as text; the name is on the link.
      expect(link.textContent?.trim()).toBe('');
      expect(link.getAttribute('aria-label')).toMatch(/^Go to /);
    }
    // Search must never be smuggled in as a sixth bar item.
    expect(links.some((l) => /search|switch/i.test(l.getAttribute('aria-label') ?? ''))).toBe(false);
  });

  it('marks the current destination with aria-current="page"', () => {
    pathnameMock.pathname = '/chat';
    renderBar();
    expect(screen.getByRole('link', { name: 'Go to Chat' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(
      screen.getByRole('link', { name: 'Go to Community' }).getAttribute('aria-current'),
    ).toBeNull();
  });

  it('unmounts on full-screen surfaces and releases the workspace clearance', () => {
    pathnameMock.pathname = '/ai-tutor';
    renderBar();
    expect(screen.queryByRole('navigation', { name: /mobile navigation/i })).toBeNull();
    expect(document.body.classList.contains('r1-mobile-nav-hidden')).toBe(true);
  });

  it('honours a page-driven hide and restores the bar when the state clears', () => {
    function Harness({ hidden }: { hidden: boolean }) {
      useHideMobileBottomNav(hidden);
      return <MobileBottomNav />;
    }

    const { rerender } = render(
      <Providers>
        <Harness hidden={false} />
      </Providers>,
    );
    expect(screen.getByRole('navigation', { name: /mobile navigation/i })).toBeTruthy();
    expect(document.body.classList.contains('r1-mobile-nav-hidden')).toBe(false);

    rerender(
      <Providers>
        <Harness hidden={true} />
      </Providers>,
    );
    expect(screen.queryByRole('navigation', { name: /mobile navigation/i })).toBeNull();
    expect(document.body.classList.contains('r1-mobile-nav-hidden')).toBe(true);

    rerender(
      <Providers>
        <Harness hidden={false} />
      </Providers>,
    );
    expect(screen.getByRole('navigation', { name: /mobile navigation/i })).toBeTruthy();
    expect(document.body.classList.contains('r1-mobile-nav-hidden')).toBe(false);
  });

  it('clears the body class when the shell unmounts', () => {
    pathnameMock.pathname = '/lab/circuits';
    const { unmount } = renderBar();
    expect(document.body.classList.contains('r1-mobile-nav-hidden')).toBe(true);
    unmount();
    expect(document.body.classList.contains('r1-mobile-nav-hidden')).toBe(false);
  });
});
