// @vitest-environment jsdom
//
// MobileHeader touch targets (Agent 6 QA):
// the theme toggle and the profile avatar shortcut must expose a >=44px hit
// box on both axes. The global mobile rule only raises min-height, so the
// width has to come from the shared touch-target recipes.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MobileHeader } from './MobileHeader';
import { I18nProvider } from '@/lib/i18n/provider';

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'u1',
      email: 's@example.com',
      displayName: 'Student',
      username: 'student',
      avatarUrl: null,
    },
    isAuthenticated: true,
  }),
}));

vi.mock('@/context/ThemeContext', () => ({
  useTheme: () => ({ theme: 'light', toggleTheme: vi.fn(), setTheme: vi.fn() }),
}));

function renderHeader() {
  return render(
    <I18nProvider initialLocale="en">
      <MobileHeader />
    </I18nProvider>,
  );
}

afterEach(() => {
  cleanup();
});

describe('MobileHeader touch targets', () => {
  it('theme toggle is at least 44px on both axes', () => {
    renderHeader();
    const btn = screen.getByRole('button', { name: /toggle theme/i });
    expect(btn.className).toContain('min-h-[44px]');
    expect(btn.className).toContain('min-w-[44px]');
  });

  it('profile shortcut exposes a 44px hit area around the avatar', () => {
    renderHeader();
    const link = screen.getByRole('link', { name: /my profile/i });
    expect(link.className).toContain('min-h-[44px]');
    expect(link.className).toContain('min-w-[44px]');
  });
});
