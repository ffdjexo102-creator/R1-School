// @vitest-environment jsdom
/**
 * Regression tests — R1 Studio Admin-only Beta.
 *
 * /studio was originally implemented for all authenticated users (v0.8.0
 * Blocker 2 pinned nav entries on both desktop and mobile). With the
 * Admin-only Beta conversion, R1 Studio must be hidden from students and
 * teachers and exposed ONLY to admins (with a Beta badge). Access itself
 * is enforced by middleware + API requireAdmin — these tests pin the UI
 * visibility contract.
 */
import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { Sidebar } from '@/components/layout/Sidebar';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
}));

let mockRoles: string[] = ['student'];
vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'u1',
      displayName: 'Test User',
      email: 'test@r1.test',
      avatarUrl: null as string | null,
      roles: mockRoles,
      role: mockRoles.includes('admin') ? 'admin' : mockRoles.includes('teacher') ? 'teacher' : 'student',
    },
    isAuthenticated: true,
    loading: false,
  }),
}));

afterEach(() => cleanup());

describe('Studio navigation visibility — Admin-only Beta', () => {
  it('admin desktop sidebar exposes R1 Studio link to /studio with Beta badge', () => {
    mockRoles = ['admin'];
    render(<Sidebar collapsed={false} />);
    const link = screen.getByRole('link', { name: 'R1 Studio' });
    expect(link).toBeTruthy();
    expect(link.getAttribute('href')).toBe('/studio');
    // Now 2 Beta badges (Curriculum + Studio) — ensure at least Studio's is present
    expect(screen.getAllByText('Beta').length).toBeGreaterThanOrEqual(1);
    expect(link.textContent).toContain('Beta');
  });

  it('student desktop sidebar does NOT expose R1 Studio', () => {
    mockRoles = ['student'];
    render(<Sidebar collapsed={false} />);
    expect(screen.queryByRole('link', { name: 'R1 Studio' })).toBeNull();
  });

  it('teacher desktop sidebar does NOT expose R1 Studio', () => {
    mockRoles = ['teacher'];
    render(<Sidebar collapsed={false} />);
    expect(screen.queryByRole('link', { name: 'R1 Studio' })).toBeNull();
  });

  it('desktop sidebar still lists the other core destinations for student (Curriculum hidden — admin-only beta)', () => {
    mockRoles = ['student'];
    render(<Sidebar collapsed={false} />);
    for (const name of ['Dashboard', 'Lessons', 'Simulation Library', 'Community']) {
      expect(screen.getByRole('link', { name })).toBeTruthy();
    }
    expect(screen.queryByRole('link', { name: 'Curriculum' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Admin Panel' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'R1 Studio' })).toBeNull();
  });

  it('admin desktop sidebar exposes Curriculum with Beta badge (admin-only)', () => {
    mockRoles = ['admin'];
    render(<Sidebar collapsed={false} />);
    const link = screen.getByRole('link', { name: 'Curriculum' });
    expect(link).toBeTruthy();
    expect(link.getAttribute('href')).toBe('/tower');
    expect(link.textContent).toContain('Beta');
  });

  it('teacher desktop sidebar does NOT expose Curriculum (admin-only)', () => {
    mockRoles = ['teacher'];
    render(<Sidebar collapsed={false} />);
    expect(screen.queryByRole('link', { name: 'Curriculum' })).toBeNull();
  });

  it('collapsed desktop rail shows Studio tile for admin with accessible label', () => {
    mockRoles = ['admin'];
    render(<Sidebar collapsed={true} />);
    expect(screen.getByRole('link', { name: 'R1 Studio' })).toBeTruthy();
  });

  it('collapsed desktop rail hides Studio tile for student', () => {
    mockRoles = ['student'];
    render(<Sidebar collapsed={true} />);
    expect(screen.queryByRole('link', { name: 'R1 Studio' })).toBeNull();
  });

  it('admin mobile More sheet exposes R1 Studio pointing to /studio with Beta badge', () => {
    mockRoles = ['admin'];
    render(<MobileBottomNav />);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    const link = screen.getByRole('link', { name: /R1 Studio/ });
    expect(link).toBeTruthy();
    expect(link.getAttribute('href')).toBe('/studio');
    expect(link.textContent).toContain('Beta');
  });

  it('student mobile More sheet does NOT expose R1 Studio', () => {
    mockRoles = ['student'];
    render(<MobileBottomNav />);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.queryByRole('link', { name: /R1 Studio/ })).toBeNull();
  });

  it('teacher mobile More sheet does NOT expose R1 Studio', () => {
    mockRoles = ['teacher'];
    render(<MobileBottomNav />);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.queryByRole('link', { name: /R1 Studio/ })).toBeNull();
  });

  it('admin mobile More sheet exposes Curriculum with Beta (admin-only)', () => {
    mockRoles = ['admin'];
    render(<MobileBottomNav />);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    const link = screen.getByRole('link', { name: /Curriculum/ });
    expect(link).toBeTruthy();
    expect(link.getAttribute('href')).toBe('/tower');
    expect(link.textContent).toContain('Beta');
  });

  it('student mobile More sheet does NOT expose Curriculum', () => {
    mockRoles = ['student'];
    render(<MobileBottomNav />);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.queryByRole('link', { name: /Curriculum/ })).toBeNull();
  });

  it('teacher mobile More sheet does NOT expose Curriculum (admin-only)', () => {
    mockRoles = ['teacher'];
    render(<MobileBottomNav />);
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.queryByRole('link', { name: /Curriculum/ })).toBeNull();
  });
});
