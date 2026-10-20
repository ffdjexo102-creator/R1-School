// @vitest-environment jsdom
//
// Mobile Profile (Agent 2) — contract tests.
//
// The phone record is a separate composition from the desktop document, so
// these tests pin the things a single responsive file could silently lose:
// identity + account actions, graceful long-name / missing-avatar / no-bio
// handling, the shared activity ledger (loading, loaded, empty, failed), the
// role-gated Role management row, touch-target floors, the sign-out
// confirmation, and — as a regression guard — that the retired R1 Placement
// card never comes back to the Profile page.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import { ProfileMobile } from './ProfileMobile';
import { I18nProvider } from '@/lib/i18n/provider';
import type { UserProfile } from '@/context/AuthContext';
import type { XpActivity } from '@/lib/supabase/social';

const { push, signOut } = vi.hoisted(() => ({
  push: vi.fn(),
  signOut: vi.fn(async () => {}),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ signOut }),
}));

const BASE_USER: UserProfile = {
  id: 'user-1',
  email: 'member@r1.test',
  displayName: 'Amina Zaytoun',
  username: 'amina',
  avatarUrl: '',
  bio: 'Physics and mathematics, stage one.',
  role: 'student',
  roles: ['student'],
  stage: 'Stage 1',
  level: 4,
  xp: 1240,
  streak: 9,
  completedLessons: 12,
  totalLessons: 40,
  avgScore: 87,
  studyHours: 20,
  joinedAt: 'October 2025',
  provider: 'email',
};

const ENTRY: XpActivity = {
  id: 'x1',
  amount: 10,
  source_type: 'lesson_completion',
  source_id: null,
  description: 'Foundations of mechanics',
  created_at: '2026-10-12T10:00:00.000Z',
};

function renderProfile(
  user: Partial<UserProfile> = {},
  opts: {
    xp?: number;
    level?: number;
    activity?: XpActivity[] | null;
    activityError?: boolean;
    onRetryActivity?: () => void;
    locale?: 'en' | 'fr' | 'ar';
  } = {},
) {
  return render(
    <I18nProvider initialLocale={opts.locale ?? 'en'}>
      <ProfileMobile
        user={{ ...BASE_USER, ...user }}
        xp={opts.xp ?? 1240}
        level={opts.level ?? 4}
        activity={opts.activity === undefined ? [] : opts.activity}
        activityError={opts.activityError}
        onRetryActivity={opts.onRetryActivity}
      />
    </I18nProvider>,
  );
}

beforeEach(() => {
  push.mockClear();
  signOut.mockClear();
});

afterEach(() => {
  cleanup();
});

describe('identity', () => {
  it('renders the member: name, handle, role/level/joined chips and bio', () => {
    renderProfile();
    expect(screen.getByRole('heading', { level: 1, name: 'Amina Zaytoun' })).toBeTruthy();
    expect(screen.getByText('@amina')).toBeTruthy();
    const identity = screen.getByRole('region', { name: 'Identity' });
    expect(within(identity).getByText('Student account')).toBeTruthy();
    expect(within(identity).getByText('Level 4')).toBeTruthy();
    expect(within(identity).getByText('Joined October 2025')).toBeTruthy();
    expect(screen.getByText('Physics and mathematics, stage one.')).toBeTruthy();
  });

  it('exposes the two profile actions with their real destinations', () => {
    renderProfile();
    expect(screen.getByRole('link', { name: /edit profile/i }).getAttribute('href')).toBe(
      '/settings#account',
    );
    expect(screen.getByRole('link', { name: /progress/i }).getAttribute('href')).toBe(
      '/gamification',
    );
  });

  it('keeps the 44px tap floors on the action links', () => {
    renderProfile();
    expect(screen.getByRole('link', { name: /edit profile/i }).className).toContain('min-h-[44px]');
    expect(screen.getByRole('link', { name: /progress/i }).className).toContain('min-h-[44px]');
  });

  it('wraps a very long name instead of letting it force overflow', () => {
    const longName = 'Willemijn-Alexandra van der Bergh-de Graaf';
    renderProfile({ displayName: longName });
    const title = screen.getByRole('heading', { level: 1, name: longName });
    expect(title.className).toContain('[overflow-wrap:anywhere]');
  });

  it('localises the account type and keeps the handle and joined month readable in Arabic', () => {
    renderProfile({}, { locale: 'ar' });
    const identity = screen.getByRole('region', { name: 'الهوية' });
    expect(within(identity).getByText('حساب طالب')).toBeTruthy();
    expect(within(identity).getByText('@amina').getAttribute('dir')).toBe('ltr');
    const joined = within(identity).getByText(/انضم في/);
    expect(joined.textContent).not.toMatch(/October/);
  });

  it('falls back to initials when the member has no avatar', () => {
    renderProfile({ avatarUrl: '', displayName: 'Amina Zaytoun' });
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText('AM')).toBeTruthy();
  });

  it('explains the empty biography instead of leaving a blank line', () => {
    renderProfile({ bio: '' });
    expect(screen.getByText(/no bio provided yet/i)).toBeTruthy();
  });
});

describe('standing', () => {
  it('reports the four numbers and the level meter from the same thresholds as Progress', () => {
    renderProfile({}, { xp: 1240, level: 4 });
    expect(screen.getByText('1,240')).toBeTruthy();
    expect(screen.getByText('12')).toBeTruthy();
    expect(screen.getByText('87%')).toBeTruthy();
    expect(screen.getByText('9')).toBeTruthy();
    // Level 4 spans 900 → 1600 XP: 1240 sits 340 into the band (49%).
    const meter = screen.getByRole('progressbar', { name: /level 4 progress/i });
    expect(meter.getAttribute('aria-valuenow')).toBe('49');
    expect(screen.getByText(/360 XP to Level 5 · 340 XP in level/)).toBeTruthy();
  });

  it('caps the meter and keeps "needed" non-negative at the band ceiling', () => {
    renderProfile({}, { xp: 1600, level: 4 });
    expect(
      screen.getByRole('progressbar', { name: /level 4 progress/i }).getAttribute('aria-valuenow'),
    ).toBe('100');
    expect(screen.getByText(/0 XP to Level 5/)).toBeTruthy();
  });

  it('renders all four statistics as definitions for assistive technology', () => {
    renderProfile({}, { xp: 1240, level: 4 });
    const stats = screen.getAllByRole('definition').map((el) => el.textContent);
    expect(stats).toEqual(['1,240', '12', '87%', '9']);
  });
});

describe('recent activity', () => {
  it('shows the skeleton while the page-owned ledger is still loading', () => {
    renderProfile({}, { activity: null });
    expect(screen.getByLabelText(/loading/i)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Amina Zaytoun' })).toBeTruthy();
  });

  it('lists the ledger rows the page passes in, newest first, at most three', () => {
    const rows: XpActivity[] = [
      ENTRY,
      { ...ENTRY, id: 'x2', amount: 15, description: 'Quiz: kinematics' },
      { ...ENTRY, id: 'x3', amount: 5, description: 'Exercise set' },
      { ...ENTRY, id: 'x4', amount: 30, description: 'Fourth event (hidden)' },
    ];
    renderProfile({}, { activity: rows });
    expect(screen.getByText('Foundations of mechanics')).toBeTruthy();
    expect(screen.getByText('+10 XP')).toBeTruthy();
    expect(screen.queryByText('Fourth event (hidden)')).toBeNull();
  });

  it('humanises a raw source type when the ledger row has no description', () => {
    renderProfile({}, { activity: [{ ...ENTRY, description: null }] });
    expect(screen.getByText('lesson completion')).toBeTruthy();
  });

  it('falls back to the quiet empty state when there is no activity', () => {
    renderProfile({}, { activity: [] });
    expect(screen.getByText(/no recent activity/i)).toBeTruthy();
  });

  it('offers the page retry when the ledger read failed', () => {
    const onRetryActivity = vi.fn();
    renderProfile({}, { activity: [], activityError: true, onRetryActivity });
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(onRetryActivity).toHaveBeenCalledTimes(1);
  });
});

describe('account', () => {
  it('shows the signed-in address and the Settings row', () => {
    renderProfile();
    expect(screen.getByText('member@r1.test')).toBeTruthy();
    expect(screen.getByRole('link', { name: /settings/i }).getAttribute('href')).toBe('/settings');
  });

  it('hides Role management from students and shows it to admins', () => {
    renderProfile();
    expect(screen.queryByRole('link', { name: /role management/i })).toBeNull();
    cleanup();
    renderProfile({ role: 'admin' });
    expect(screen.getByRole('link', { name: /role management/i }).getAttribute('href')).toBe(
      '/admin/users',
    );
  });

  it('confirms before signing out, then calls signOut and leaves for /auth/login', async () => {
    renderProfile();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/sign you out of your supabase session/i)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
    expect(push).toHaveBeenCalledWith('/auth/login');
  });

  it('dismisses the sign-out dialog without signing out', () => {
    renderProfile();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(signOut).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('achievements and the retired R1 Placement card', () => {
  it('keeps the honest achievements empty state', () => {
    renderProfile();
    expect(screen.getByText(/0 achievements unlocked/i)).toBeTruthy();
  });

  it('never renders an R1 Placement block', () => {
    renderProfile();
    expect(screen.queryByText(/placement/i)).toBeNull();
  });

  it('keeps placement retired from the page while keeping the mobile record wired in', () => {
    const page = fs.readFileSync(
      path.join(process.cwd(), 'src', 'app', '(app)', 'profile', 'page.tsx'),
      'utf8',
    );
    expect(page).not.toContain('R1PlacementCard');
    expect(page).toContain("from '@/features/profile/ProfileMobile'");
    expect(page).toContain('<ProfileMobile');
  });
});
