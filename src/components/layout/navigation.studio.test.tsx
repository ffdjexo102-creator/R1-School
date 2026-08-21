// @vitest-environment jsdom
/**
 * Regression tests — R1 Studio discoverability (v0.8.0 Blocker 2).
 *
 * /studio was fully implemented (route prerendered, welcome-gated by
 * middleware, chrome-free via AppShell) but had NO entry point anywhere in
 * the normal R1 University UI: it was missing from the desktop Sidebar and
 * from the mobile More sheet. These tests pin the nav entries on both
 * surfaces. Access itself stays enforced by middleware — the links are for
 * authenticated app users and simply land on the same gates as every other
 * app route.
 */
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { Sidebar } from '@/components/layout/Sidebar';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';

const mockUser = {
  id: 'u1',
  displayName: 'Test Student',
  email: 'student@r1.test',
  avatarUrl: null as string | null,
  roles: ['student'],
};

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    isAuthenticated: true,
    loading: false,
  }),
}));

afterEach(() => cleanup());

describe('Studio navigation visibility', () => {
  it('desktop sidebar exposes an R1 Studio link to /studio', () => {
    render(<Sidebar collapsed={false} />);
    const link = screen.getByRole('link', { name: 'R1 Studio' });
    expect(link).toBeTruthy();
    expect(link.getAttribute('href')).toBe('/studio');
  });

  it('desktop sidebar still lists the other core destinations', () => {
    render(<Sidebar collapsed={false} />);
    for (const name of ['Dashboard', 'Lessons', 'Infinite Tower', 'Physics Lab', 'Community']) {
      expect(screen.getByRole('link', { name })).toBeTruthy();
    }
    // A plain student must NOT see staff-only entries.
    expect(screen.queryByRole('link', { name: 'Admin Panel' })).toBeNull();
  });

  it('collapsed desktop rail keeps the Studio tile with an accessible label', () => {
    render(<Sidebar collapsed={true} />);
    expect(screen.getByRole('link', { name: 'R1 Studio' })).toBeTruthy();
  });

  it('mobile More sheet exposes R1 Studio pointing to /studio', () => {
    render(<MobileBottomNav />);
    // Open the "More" sheet first.
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    const link = screen.getByRole('link', { name: 'R1 Studio' });
    expect(link).toBeTruthy();
    expect(link.getAttribute('href')).toBe('/studio');
  });
});
