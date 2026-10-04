// ─── R1 University: leaderboard top-5 presentation ───────────────────────────
// The visible leaderboard shows exactly the top 5 eligible users.
//
// Scoring and ranking live in the database view `view_global_leaderboard`
// (DENSE_RANK() over xp_total DESC, teachers/admins excluded). Nothing here
// re-ranks, re-scores, deletes or modifies users — this module only decides
// which rows are SHOWN and which rank number is DISPLAYED.
//
// Tie rule (inherited from the view): users with equal XP share one
// `global_rank` (dense rank — the next rank is +1, never skipped). The UI must
// therefore render `entry.global_rank`, never `index + 1`.

import type { LeaderboardEntry } from '@/lib/supabase/social';

/** Number of rows the visible leaderboard ever shows. */
export const LEADERBOARD_TOP_N = 5;

/**
 * First N rows of an already rank-ordered leaderboard. Pure slice — no
 * re-sorting, no re-ranking, no user data touched.
 */
export function takeTopRanked(
  entries: LeaderboardEntry[],
  n: number = LEADERBOARD_TOP_N,
): LeaderboardEntry[] {
  if (n <= 0) return [];
  return entries.slice(0, n);
}

/**
 * Display rank for one row. Always the database dense rank, so tied users
 * show the same number (e.g. 1, 2, 2, 3, 4) instead of 1, 2, 3, 4, 5.
 */
export function displayRank(entry: LeaderboardEntry): number {
  return entry.global_rank;
}
