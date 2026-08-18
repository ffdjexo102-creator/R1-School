// ─── Infinite Tower — pure XP / progression / record logic mirrors ──────────
// Server-authoritative versions live in the database (floor_xp,
// tower_stage_level, tower_submit_answer). These mirrors power the UI's
// *display* of expected values and the regression tests; they are NEVER
// trusted for awarding anything. Defaults must stay in sync with the
// tower_config rows seeded in migration 20260816000002.

export const TOWER_DIFFICULTIES = [
  'GUIDED',
  'EASY',
  'MEDIUM',
  'HARD',
  'IMPOSSIBLE',
] as const;
export type TowerDifficulty = (typeof TOWER_DIFFICULTIES)[number];

export const TOWER_FACULTY_SLUGS = [
  'mathematics',
  'physics',
  'svt',
  'st',
  'cybersecurity',
  'coding',
  'medicine',
] as const;

export interface XpCurveConfig {
  base_factor: number;
  difficulty_multipliers: Record<TowerDifficulty, number>;
}

export interface ProgressionConfig {
  levels_per_stage: number;
  per_level_xp_base: number;
  generation_window: number;
  lock_hours: number;
}

export interface FacultyScoreConfig {
  member_xp_weight: number;
  record_weight: number;
  impossible_weight: number;
  cross_faculty_weight: number;
}

export const DEFAULT_XP_CURVE: XpCurveConfig = {
  base_factor: 0.8,
  difficulty_multipliers: {
    GUIDED: 0.5,
    EASY: 0.75,
    MEDIUM: 1,
    HARD: 1.25,
    IMPOSSIBLE: 2,
  },
};

export const DEFAULT_PROGRESSION: ProgressionConfig = {
  levels_per_stage: 9,
  per_level_xp_base: 100,
  generation_window: 10,
  lock_hours: 24,
};

export const DEFAULT_FACULTY_SCORE: FacultyScoreConfig = {
  member_xp_weight: 1,
  record_weight: 2500,
  impossible_weight: 5000,
  cross_faculty_weight: 1000,
};

/** Mirrors SQL floor_xp: GREATEST(1, ROUND(base_factor · floor · mult)). */
export function calculateFloorXp(
  floor: number,
  difficulty: TowerDifficulty,
  cfg: XpCurveConfig = DEFAULT_XP_CURVE,
): number {
  const f = Math.max(1, Math.floor(floor));
  const mult = cfg.difficulty_multipliers[difficulty] ?? 1;
  return Math.max(1, Math.round(cfg.base_factor * f * mult));
}

/**
 * Mirrors SQL tower_stage_level: Level 1..9 per stage, level resets to 1 when
 * a stage completes. Closed forms:
 *   K = base·L·(L+1)/2        (stage s total = K·s)
 *   stage = ⌊(√(1+8T/K)+1)/2⌋,  level = clamp(⌊(√(1+8R/(base·s))−1)/2⌋, 1..L)
 */
export function towerStageLevel(
  xp: number,
  cfg: ProgressionConfig = DEFAULT_PROGRESSION,
): { stage: number; level: number } {
  const L = cfg.levels_per_stage;
  const B = cfg.per_level_xp_base;
  const T = Math.max(0, Math.floor(xp));
  const K = (B * L * (L + 1)) / 2;
  const stage = Math.max(1, Math.floor((Math.sqrt(1 + (8 * T) / K) + 1) / 2));
  const R = T - (K * (stage - 1) * stage) / 2;
  const level = Math.min(L, Math.max(1, Math.floor((Math.sqrt(1 + (8 * R) / (B * stage)) - 1) / 2)));
  return { stage, level };
}

/** Cumulative XP required to fully complete stage s. */
export function stageCompletionXp(s: number, cfg: ProgressionConfig = DEFAULT_PROGRESSION): number {
  const L = cfg.levels_per_stage;
  const B = cfg.per_level_xp_base;
  const K = (B * L * (L + 1)) / 2;
  return K * s;
}

// ─── Climb rules (mirror of tower_submit_answer) ─────────────────────────────

export type ClimbPosition = 'climb' | 'review' | 'preview';

/** 1 = full XP (in-order climb), 0.25 = review, 0 = preview ahead of climb. */
export function climbPosition(floor: number, highestFloor: number): ClimbPosition {
  if (floor === highestFloor + 1) return 'climb';
  if (floor <= highestFloor) return 'review';
  return 'preview';
}

export function xpMultiplierFor(floor: number, highestFloor: number): number {
  const pos = climbPosition(floor, highestFloor);
  return pos === 'climb' ? 1 : pos === 'review' ? 0.25 : 0;
}

export interface TowerRecordLike {
  id: string;
  floor: number;
  score: number;
  student_id: string;
  student_faculty_id: string | null;
  tower_id: string;
  locked_until: string | null;
  lock_blocks_faculty_id: string | null;
}

export interface RecordChallengeInput {
  record: TowerRecordLike | null;
  floor: number;
  score: number;
  isClimb: boolean;
  myUserId: string;
  myFacultyId: string | null;
  now: Date;
  lockHours: number;
}

export interface RecordChallengeResult {
  beats: boolean;
  eligible: boolean;
  locked: boolean;
  crossFaculty: boolean;
  lock: { until: Date; blocksFacultyId: string | null } | null;
}

/**
 * Mirrors the record logic inside tower_submit_answer:
 *  - only in-order climb completions may set records;
 *  - a cross-faculty takeover locks the defending faculty for `lockHours`;
 *  - the lock blocks ONLY the defending faculty (not the holder) from beating
 *    the record while it is active.
 */
export function evaluateRecordChallenge(input: RecordChallengeInput): RecordChallengeResult {
  const { record, floor, score, isClimb, myUserId, myFacultyId, now, lockHours } = input;
  const beats =
    !record ||
    floor > record.floor ||
    (floor === record.floor && score > record.score);

  if (!beats || !isClimb) {
    return { beats, eligible: isClimb && beats, locked: false, crossFaculty: false, lock: null };
  }

  const locked =
    !!record &&
    now.getTime() < new Date(record.locked_until ?? 0).getTime() &&
    record.lock_blocks_faculty_id === myFacultyId &&
    record.student_id !== myUserId;

  if (locked) {
    return {
      beats,
      eligible: true,
      locked: true,
      crossFaculty: false,
      lock: null,
    };
  }

  const crossFaculty =
    !!record && myFacultyId !== null && myFacultyId !== record.student_faculty_id;

  return {
    beats,
    eligible: true,
    locked: false,
    crossFaculty,
    lock: crossFaculty
      ? { until: new Date(now.getTime() + lockHours * 3600_000), blocksFacultyId: record?.student_faculty_id ?? null }
      : null,
  };
}

/** Mirrors tower_stage_level + record scoring: 1000 − hints·100 − time penalty. */
export function attemptScore(timeMs: number, hintsUsed: number): number {
  const t = Math.max(0, Math.floor(timeMs));
  const h = Math.min(10, Math.max(0, Math.floor(hintsUsed)));
  return Math.max(0, 1000 - h * 100 - Math.min(Math.floor(t / 60000) * 60, 500));
}

// ─── Faculty score mirror (view_faculty_scores) ──────────────────────────────

export interface FacultyScoreInput {
  memberXp: number;
  recordsHeld: number;
  impossibleSolved: number;
  crossFacultyRecords: number;
}

export function facultyScore(
  input: FacultyScoreInput,
  cfg: FacultyScoreConfig = DEFAULT_FACULTY_SCORE,
): number {
  return Math.round(
    input.memberXp * cfg.member_xp_weight +
      input.recordsHeld * cfg.record_weight +
      input.impossibleSolved * cfg.impossible_weight +
      input.crossFacultyRecords * cfg.cross_faculty_weight,
  );
}