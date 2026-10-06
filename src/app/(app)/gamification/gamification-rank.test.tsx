// @vitest-environment jsdom
//
// Gamification rank consistency — regression tests for the 0-XP contradiction:
// a learner with 0 earned XP must read as unranked everywhere (no numeric
// "Rank #5" next to "not yet ranked"), while a ranked learner keeps the exact
// dense rank from the server view.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { I18nProvider } from '@/lib/i18n/provider';
import type { LeaderboardEntry } from '@/lib/supabase/social';
import GamificationPage from '@/app/(app)/gamification/page';

const mocks = vi.hoisted(() => ({
  user: {
    id: 'qa-user',
    email: 'qa@example.com',
    displayName: 'QA',
    username: 'qa',
    bio: '',
    role: 'student',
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
  },
  getMyProjects: vi.fn(async () => []),
  getGlobalLeaderboard: vi.fn<() => Promise<LeaderboardEntry[]>>(async () => []),
  getMyLeaderboardEntry: vi.fn<() => Promise<LeaderboardEntry | null>>(async () => null),
  getLeaderboardCount: vi.fn(async () => 0),
  getProfileById: vi.fn(async () => null),
  getMyXpActivity: vi.fn(async () => []),
}));

vi.mock('@/context/AuthContext', () => ({
  // Stable reference across renders so the page's load effect fires once.
  useAuth: () => ({ user: mocks.user }),
}));

vi.mock('@/context/ChatContext', () => ({
  useChat: () => ({ byRealtime: false }),
}));

vi.mock('@/lib/supabase/social', () => ({
  getMyProjects: mocks.getMyProjects,
  getTeacherProjects: vi.fn(async () => []),
  getGlobalLeaderboard: mocks.getGlobalLeaderboard,
  getMyLeaderboardEntry: mocks.getMyLeaderboardEntry,
  getLeaderboardCount: mocks.getLeaderboardCount,
  getProfileById: mocks.getProfileById,
  getMyXpActivity: mocks.getMyXpActivity,
  evaluateProject: vi.fn(async () => ({ success: false })),
  subscribeToProjects: vi.fn(() => ({ unsubscribe: vi.fn() })),
}));

function boardRow(userId: string, name: string, xp: number, rank: number) {
  return {
    user_id: userId,
    display_name: name,
    username: name.toLowerCase().replace(/[^a-z0-9]+/g, ''),
    avatar_url: '',
    xp_total: xp,
    current_level: 1,
    global_rank: rank,
  };
}

const TOP_FIVE = [
  boardRow('u1', 'Top Learner', 1425, 1),
  boardRow('u2', 'Second A', 30, 2),
  boardRow('u3', 'Second B', 30, 2),
  boardRow('u4', 'Second C', 30, 2),
  boardRow('u5', 'Second D', 30, 2),
];

function renderPage() {
  return render(
    <I18nProvider initialLocale="en">
      <GamificationPage />
    </I18nProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('gamification rank consistency', () => {
  it('0-XP learner with a bottom dense-rank row reads as unranked everywhere', async () => {
    mocks.getGlobalLeaderboard.mockResolvedValueOnce(TOP_FIVE);
    mocks.getMyLeaderboardEntry.mockResolvedValueOnce({
      ...boardRow('qa-user', 'QA', 0, 5),
    });
    mocks.getLeaderboardCount.mockResolvedValueOnce(138);
    renderPage();

    // Unranked state is consistent: the shared bottom dense rank (#5) must
    // not appear anywhere as the learner's rank.
    await screen.findByText('You are not yet ranked. Your current XP is 0.');
    expect(screen.queryByText(/Rank #\d+/)).toBeNull();
    expect(screen.queryByText('Not ranked yet')).not.toBeNull();
    expect(
      screen.queryByText('Earn XP through lessons and projects to appear on the leaderboard.'),
    ).not.toBeNull();
    // The visible top-5 board itself is untouched.
    expect(screen.getByText('Top Learner')).not.toBeNull();
  });

  it('ranked learner keeps the exact server dense rank everywhere', async () => {
    const me = boardRow('qa-user', 'QA Champ', 1425, 1);
    mocks.getGlobalLeaderboard.mockResolvedValueOnce([me, ...TOP_FIVE.slice(1)]);
    mocks.getMyLeaderboardEntry.mockResolvedValueOnce(me);
    mocks.getLeaderboardCount.mockResolvedValueOnce(138);
    renderPage();

    // Standing hint and personal note carry the server dense rank (#1);
    // the unranked copy is gone everywhere.
    await screen.findByText('0 XP · Rank #1 · 0 projects');
    expect(screen.queryByText(/not yet ranked/i)).toBeNull();
    expect(screen.queryByText('Not ranked yet')).toBeNull();
    expect(screen.queryByText(/You hold 1,425 XP at Level 1\./)).not.toBeNull();
  });
});
