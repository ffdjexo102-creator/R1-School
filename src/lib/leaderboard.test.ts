// ─── Leaderboard top-5 presentation: regression tests ────────────────────────
// Visible board shows exactly 5 when ≥5 eligible users exist, fewer otherwise,
// never mutates the input, and displays the database dense rank (ties share).

import { describe, expect, it } from 'vitest';
import { displayRank, isRankedEntry, LEADERBOARD_TOP_N, takeTopRanked } from './leaderboard';
import type { LeaderboardEntry } from '@/lib/supabase/social';

function entry(user_id: string, xp_total: number, global_rank: number): LeaderboardEntry {
  return {
    user_id,
    display_name: user_id,
    username: user_id,
    avatar_url: '',
    xp_total,
    current_level: 1,
    global_rank,
  };
}

describe('takeTopRanked', () => {
  it('shows exactly 5 when more than 5 eligible users exist', () => {
    const rows = [1, 2, 3, 4, 5, 6, 7, 8].map((i) =>
      entry(`u${i}`, 100 - i, i),
    );
    expect(LEADERBOARD_TOP_N).toBe(5);
    const top = takeTopRanked(rows);
    expect(top).toHaveLength(5);
    expect(top.map((e) => e.user_id)).toEqual(['u1', 'u2', 'u3', 'u4', 'u5']);
  });

  it('shows all rows when fewer than five exist', () => {
    const rows = [entry('a', 30, 1), entry('b', 20, 2), entry('c', 10, 3)];
    expect(takeTopRanked(rows)).toHaveLength(3);
  });

  it('handles the empty board', () => {
    expect(takeTopRanked([])).toEqual([]);
  });

  it('never mutates or reorders the input', () => {
    const rows = [entry('a', 30, 1), entry('b', 20, 2)];
    const snapshot = [...rows];
    takeTopRanked(rows);
    expect(rows).toEqual(snapshot);
  });

  it('keeps tied rows together at the cut without re-ranking', () => {
    // Dense ranks from the view: two users share rank 2.
    const rows = [
      entry('a', 50, 1),
      entry('b', 40, 2),
      entry('c', 40, 2),
      entry('d', 30, 3),
      entry('e', 20, 4),
      entry('f', 10, 5),
    ];
    const top = takeTopRanked(rows);
    expect(top).toHaveLength(5);
    expect(top.map(displayRank)).toEqual([1, 2, 2, 3, 4]);
  });
});

describe('displayRank', () => {
  it('uses the database dense rank, not the row index', () => {
    const tied = entry('t', 40, 2);
    expect(displayRank(tied)).toBe(2);
  });
});

describe('isRankedEntry — who counts as ranked (0-XP QA fix)', () => {
  it('rejects missing rows', () => {
    expect(isRankedEntry(null)).toBe(false);
    expect(isRankedEntry(undefined)).toBe(false);
  });

  it('rejects 0-XP rows: sharing the bottom dense rank is not earning a rank', () => {
    expect(isRankedEntry(entry('qa-user', 0, 5))).toBe(false);
  });

  it('rejects negative XP rows', () => {
    expect(isRankedEntry(entry('qa-user', -10, 5))).toBe(false);
  });

  it('accepts rows with earned XP without touching their dense rank', () => {
    const one = entry('qa-user', 1, 4);
    const top = entry('champ', 1425, 1);
    expect(isRankedEntry(one)).toBe(true);
    expect(isRankedEntry(top)).toBe(true);
    expect(displayRank(one)).toBe(4);
    expect(displayRank(top)).toBe(1);
  });
});
