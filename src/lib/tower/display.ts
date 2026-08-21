// ─── Infinite Tower — display helpers ────────────────────────────────────────
// Pure presentation mappings for the academic tower UI. The canonical values
// (difficulty keys, floor bands, XP curve) stay server-authoritative; these
// only translate them into human labels for the interface.

import { calculateFloorXp, type TowerDifficulty } from './xp';

/** Canonical → display label ladder (academic register). */
const DIFFICULTY_LABELS: Record<TowerDifficulty, string> = {
  GUIDED: 'Guided',
  EASY: 'Easy',
  MEDIUM: 'Intermediate',
  HARD: 'Expert',
  IMPOSSIBLE: 'Impossible',
};

export function difficultyLabel(difficulty: string): string {
  return DIFFICULTY_LABELS[difficulty as TowerDifficulty] ?? difficulty;
}

/**
 * Mirror of the SQL `floor_difficulty` bands (migration 20260816000006):
 * 1–4 GUIDED · 5–9 EASY · 10–19 MEDIUM · 20–999 HARD · 1000+ IMPOSSIBLE.
 * Display-only — the server derives the real value.
 */
export function floorDifficulty(floor: number): TowerDifficulty {
  if (floor >= 1000) return 'IMPOSSIBLE';
  if (floor >= 20) return 'HARD';
  if (floor >= 10) return 'MEDIUM';
  if (floor >= 5) return 'EASY';
  return 'GUIDED';
}

/** Full XP a correct solve on this floor is worth at climb position (×1). */
export function floorXpFor(floor: number): number {
  return calculateFloorXp(floor, floorDifficulty(floor));
}

/** Tailwind classes per difficulty tier — restrained, no neon. */
export function difficultyClasses(difficulty: string): string {
  switch (difficulty) {
    case 'GUIDED':
      return 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
    case 'EASY':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900';
    case 'MEDIUM':
      return 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900';
    case 'HARD':
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900';
    case 'IMPOSSIBLE':
      return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900';
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}
