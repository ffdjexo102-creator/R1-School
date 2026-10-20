// @vitest-environment jsdom
//
// R1TubeShell header — regression tests for the header overhaul:
//  - search form must share the header row (`flex-1 min-w-0`, never `w-full`,
//    which overflowed the 360px row and crushed the search input);
//  - the menu button's `aria-expanded`/`aria-controls` must describe the
//    control it actually toggles (drawer on mobile, guide rail on desktop);
//  - the mobile drawer must close on Escape and focus its close button;
//  - leaving the mobile layout must not leave a hidden-but-open drawer;
//  - the desktop guide must size below both app headers and keep Studio
//    reachable for creators.
//
// These are DOM/behavioral checks (jsdom has no layout engine, so they lock
// the structure that fixes the visual defects rather than measuring pixels).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { R1TubeShell } from './R1TubeShell';
import { I18nProvider } from '@/lib/i18n/provider';

const routerMock = vi.hoisted(() => ({ push: vi.fn() }));
const pathnameMock = vi.hoisted(() => ({ pathname: '/r1tube' }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerMock.push }),
  usePathname: () => pathnameMock.pathname,
}));

const authMock = vi.hoisted(() => ({
  user: null as null | {
    id: string;
    email: string;
    displayName: string;
    username: string;
    bio: string;
    role: 'student' | 'teacher';
    roles: string[];
    stage: string;
    level: number;
    xp: number;
    streak: number;
    completedLessons: number;
    totalLessons: number;
    avgScore: number;
    studyHours: number;
    joinedAt: string;
  },
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: authMock.user }),
}));

// Controllable matchMedia: the shell reads `(max-width: 767px)` to choose
// drawer (mobile) vs. collapsible rail (desktop).
const viewport = vi.hoisted(() => {
  let mobile = false;
  const listeners = new Set<() => void>();
  return {
    setMobile(v: boolean) {
      mobile = v;
      listeners.forEach((l) => l());
    },
    isMobile() {
      return mobile;
    },
    install() {
      vi.stubGlobal(
        'matchMedia',
        vi.fn((_query: string) => ({
          get matches() {
            return mobile;
          },
          media: _query,
          addEventListener: (type: string, l: () => void) => {
            if (type === 'change') listeners.add(l);
          },
          removeEventListener: (type: string, l: () => void) => {
            if (type === 'change') listeners.delete(l);
          },
          addListener: (l: () => void) => listeners.add(l),
          removeListener: (l: () => void) => listeners.delete(l),
          dispatchEvent: () => false,
        }))
      );
    },
  };
});

const student = {
  id: 'qa-student',
  email: 'qa-student@example.com',
  displayName: 'QA Student',
  username: 'qastudent',
  bio: '',
  role: 'student' as const,
  roles: ['student'],
  stage: 'stage-1',
  level: 1,
  xp: 0,
  streak: 0,
  completedLessons: 0,
  totalLessons: 0,
  avgScore: 0,
  studyHours: 0,
  joinedAt: '',
};

const teacher = { ...student, id: 'qa-teacher', email: 'qa-teacher@example.com', displayName: 'QA Teacher', role: 'teacher' as const, roles: ['teacher'] };

function shell(ui?: React.ReactNode) {
  return render(
    <I18nProvider>
      <R1TubeShell>{ui ?? <div>page body</div>}</R1TubeShell>
    </I18nProvider>
  );
}

beforeEach(() => {
  viewport.install();
  viewport.setMobile(false);
  authMock.user = student;
  pathnameMock.pathname = '/r1tube';
  localStorage.clear();
  window.history.pushState({}, '', '/r1tube');
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('R1TubeShell header', () => {
  it('search form shares the header row instead of overflowing it', () => {
    const { container } = shell();
    const form = container.querySelector('header form[role="search"]');
    expect(form).not.toBeNull();
    expect(form!.className).toContain('flex-1');
    expect(form!.className).toContain('min-w-0');
    expect(form!.className.split(/\s+/)).not.toContain('w-full');
    const input = screen.getByPlaceholderText(/search videos/i);
    expect(input.className).toContain('min-w-0');
  });

  it('sticky bar meets the scroll-container clamp instead of painting over content', () => {
    // Regression: the shell's negative margins pull the bar above the scroll
    // container's content-box top, where a sticky `top-0` bar gets clamped
    // down over the guide (verified in a real browser). The negative sticky
    // offset must mirror AppGroupLayout's p-4/sm:p-6/md:p-8 at every step —
    // the phone step needs top-[-16px], not the sm: step's -24px, or the
    // shell paints 8px past each viewport edge on phones (QA).
    const { container } = shell();
    const header = container.querySelector('header');
    expect(header).not.toBeNull();
    const tokens = header!.className.split(/\s+/);
    expect(tokens).toContain('top-[-16px]');
    expect(tokens).toContain('sm:top-[-24px]');
    expect(tokens).toContain('md:top-[-32px]');
    expect(tokens).not.toContain('top-0');
  });

  it('desktop menu button describes the guide rail and toggles it', () => {
    shell();
    const menu = screen.getByRole('button', { name: 'Menu' });
    expect(menu.getAttribute('aria-controls')).toBe('r1tube-guide');
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(menu);
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    expect(localStorage.getItem('r1-tube-guide-collapsed')).toBe('true');
    fireEvent.click(menu);
    expect(menu.getAttribute('aria-expanded')).toBe('true');
  });

  it('desktop guide sizes below both app headers and keeps Studio reachable', () => {
    authMock.user = teacher;
    const { container } = shell();
    const aside = container.querySelector('aside #r1tube-guide')?.closest('aside');
    expect(aside).not.toBeNull();
    // 3.5rem global app header + 3.5rem Tube bar = 7rem reserved.
    expect(aside!.className).toContain('h-[calc(100vh-7rem)]');
    expect(aside!.className).toContain('overflow-y-auto');
    expect(screen.getByRole('link', { name: 'Studio' })).toHaveProperty('href');
  });

  it('hides the Studio entry for students', () => {
    authMock.user = student;
    shell();
    expect(screen.queryByRole('link', { name: 'Studio' })).toBeNull();
  });

  it('submits search via the search button', () => {
    shell();
    fireEvent.change(screen.getByPlaceholderText(/search videos/i), { target: { value: 'physics' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(routerMock.push).toHaveBeenCalledWith('/r1tube?q=physics');
  });

  it('submits search via form submit (Enter)', () => {
    const { container } = shell();
    fireEvent.change(screen.getByPlaceholderText(/search videos/i), { target: { value: 'circuits 101' } });
    fireEvent.submit(container.querySelector('header form[role="search"]')!);
    expect(routerMock.push).toHaveBeenCalledWith('/r1tube?q=circuits%20101');
  });

  it('mirrors ?q= from the URL (back/forward navigation)', async () => {
    shell();
    const input = screen.getByPlaceholderText(/search videos/i) as HTMLInputElement;
    expect(input.value).toBe('');
    window.history.pushState({}, '', '/r1tube?q=biology');
    window.dispatchEvent(new Event('popstate'));
    await waitFor(() => expect((screen.getByPlaceholderText(/search videos/i) as HTMLInputElement).value).toBe('biology'));
  });
});

describe('R1TubeShell mobile drawer', () => {
  beforeEach(() => {
    viewport.setMobile(true);
  });

  async function openDrawer() {
    shell();
    const menu = await screen.findByRole('button', { name: 'Menu' });
    await waitFor(() => expect(menu.getAttribute('aria-controls')).toBe('r1tube-mobile-guide'));
    fireEvent.click(menu);
    return menu;
  }

  it('menu button describes the drawer and opens it', async () => {
    const menu = await openDrawer();
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    expect(await screen.findByRole('dialog')).toBeDefined();
  });

  it('Escape closes the drawer', async () => {
    await openDrawer();
    expect(await screen.findByRole('dialog')).toBeDefined();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('focus lands on the drawer close button when opened', async () => {
    await openDrawer();
    const dialog = await screen.findByRole('dialog');
    const close = dialog.querySelector('button[aria-label="Close menu"]');
    expect(close).not.toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(close));
  });

  it('leaving the mobile layout closes an open drawer', async () => {
    await openDrawer();
    expect(await screen.findByRole('dialog')).toBeDefined();
    viewport.setMobile(false);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
