'use client';

import { getSupabase } from '@/lib/supabase/social';

// ─── Infinite Tower — client-side reads (views) + RPC calls ──────────────────
// Views are owner-privileged and expose safe columns only; every WRITE goes
// through the tower API routes (originGuard → requireAuth → rateLimit → RPC).

export interface TowerInfo {
  id: string;
  slug: string;
  name: string;
  description: string;
  color: string;
  icon: string;
  position: number;
}

export interface MyTowerProgress {
  tower_id: string;
  tower_slug: string;
  tower_name: string;
  color: string;
  icon: string;
  position: number;
  tower_xp: number;
  current_floor: number;
  highest_floor: number;
  exercises_solved: number;
  stage: number | null;
  level: number | null;
  faculty_id: string | null;
  faculty_slug: string | null;
  faculty_name: string | null;
  solved_on_current_floor: number;
  exercises_per_floor: number;
  floor_difficulty: string;
}

export interface TowerLeaderboardRow {
  tower_id: string;
  user_id: string;
  display_name: string;
  username: string;
  avatar_url: string;
  faculty_id: string | null;
  faculty_name: string | null;
  tower_xp: number;
  highest_floor: number;
  exercises_solved: number;
  stage: number | null;
  level: number | null;
  tower_rank: number;
}

export interface TowerRecord {
  record_id: string;
  tower_id: string;
  tower_name: string;
  tower_slug: string;
  floor: number;
  score: number;
  difficulty: string;
  achieved_at: string;
  holder_user_id: string;
  holder_name: string;
  student_faculty_id: string | null;
  holder_faculty_name: string | null;
  is_cross_faculty: boolean;
  previous_record_id: string | null;
  locked_until: string | null;
  lock_blocks_faculty_id: string | null;
  lock_blocks_faculty_name: string | null;
  previous_floor: number | null;
  previous_score: number | null;
}

export interface FacultyScore {
  tower_id: string;
  name: string;
  slug: string;
  color: string;
  icon: string;
  position: number;
  member_xp: number;
  records_held: number;
  impossible_solved: number;
  cross_faculty_records: number;
  faculty_score: number;
  faculty_rank: number;
}

export interface ImpossibleEntry {
  id: number;
  label: string;
  tower_id: string;
  tower_name: string;
  tower_slug: string;
  floor: number;
  title: string;
  generator_label: string;
  created_at: string;
  solved: boolean;
  first_solver_id: string | null;
  first_solver_name: string | null;
  solver_faculty_name: string | null;
  solved_at: string | null;
}

export async function getTowers(): Promise<TowerInfo[]> {
  const { data, error } = await getSupabase()
    .from('view_towers')
    .select('*')
    .order('position', { ascending: true });
  if (error) throw error;
  return (data ?? []) as TowerInfo[];
}

export async function getMyTowerProgress(): Promise<MyTowerProgress[]> {
  const { data, error } = await getSupabase()
    .from('view_my_tower_progress')
    .select('*')
    .order('position', { ascending: true });
  if (error) throw error;
  return (data ?? []) as MyTowerProgress[];
}

export async function getTowerLeaderboard(towerId: string): Promise<TowerLeaderboardRow[]> {
  const { data, error } = await getSupabase()
    .from('view_tower_leaderboard')
    .select('*')
    .eq('tower_id', towerId)
    .order('tower_rank', { ascending: true })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as TowerLeaderboardRow[];
}

export async function getFacultyLeaderboard(towerId: string): Promise<TowerLeaderboardRow[]> {
  const { data, error } = await getSupabase()
    .from('view_faculty_leaderboard')
    .select('*')
    .eq('tower_id', towerId)
    .order('faculty_rank', { ascending: true })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as TowerLeaderboardRow[];
}

export async function getTowerRecords(): Promise<TowerRecord[]> {
  const { data, error } = await getSupabase()
    .from('view_tower_records')
    .select('*');
  if (error) throw error;
  return (data ?? []) as TowerRecord[];
}

export async function getFacultyScores(): Promise<FacultyScore[]> {
  const { data, error } = await getSupabase()
    .from('view_faculty_scores')
    .select('*')
    .order('faculty_rank', { ascending: true });
  if (error) throw error;
  return (data ?? []) as FacultyScore[];
}

export async function getImpossibleArchive(): Promise<ImpossibleEntry[]> {
  const { data, error } = await getSupabase()
    .from('view_impossible_archive')
    .select('*')
    .order('id', { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as ImpossibleEntry[];
}

export async function joinFaculty(towerId: string): Promise<boolean> {
  const { data, error } = await getSupabase().rpc('tower_join_faculty', {
    p_tower_id: towerId,
  });
  if (error) throw error;
  return data === true;
}

export async function floorXpPreview(floor: number, difficulty: string): Promise<number> {
  const { data, error } = await getSupabase().rpc('floor_xp', {
    p_floor: floor,
    p_difficulty: difficulty,
  });
  if (error) return 0;
  return typeof data === 'number' ? data : 0;
}

// ─── Staff insight views (migration 20260821000001) ─────────────────────────
// Read-only aggregates for teachers/admins. No answer keys, no PII.

export interface TowerFloorStat {
  tower_id: string;
  tower_slug: string;
  tower_name: string;
  floor: number;
  difficulty: string;
  attempts: number;
  correct: number;
  solve_pct: number;
  avg_time_ms: number | null;
  avg_hints: number | null;
  climbers: number;
}

export interface RecentTowerExercise {
  id: string;
  tower_id: string;
  tower_slug: string;
  tower_name: string;
  floor: number;
  difficulty: string;
  status: string;
  title_preview: string;
  created_at: string;
  attempt_count: number;
  in_impossible_archive: boolean;
}

export async function getTowerFloorStats(): Promise<TowerFloorStat[]> {
  const { data, error } = await getSupabase()
    .from('view_tower_floor_stats')
    .select('*')
    .order('floor', { ascending: true });
  if (error) throw error;
  return (data ?? []) as TowerFloorStat[];
}

export async function getRecentTowerExercises(limit = 50): Promise<RecentTowerExercise[]> {
  const { data, error } = await getSupabase()
    .from('view_tower_recent_exercises')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as RecentTowerExercise[];
}