'use client';

import { createClient } from '@/lib/supabase/client';
import type { SupabaseClient } from '@supabase/supabase-js';

// ─── Shared client (one instance per browser session) ────────────────────────

let _client: SupabaseClient | null = null;
export function getSupabase(): SupabaseClient {
  if (!_client) _client = createClient();
  return _client;
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface SocialProfile {
  id: string;
  display_name: string;
  username: string;
  bio: string;
  avatar_url: string;
  current_level: number;
  xp_total: number;
}

export interface SocialMessage {
  id: string;
  room_id: string;
  sender_id: string;
  message_text: string;
  media_url: string | null;
  is_read: boolean;
  created_at: string;
}

export interface SocialRoom {
  id: string;
  is_group: boolean;
  name: string | null;
  creator_id?: string | null;
  created_at: string;
}

export interface SocialParticipant {
  room_id: string;
  user_id: string;
}

export interface SocialFriendRequest {
  id: string;
  sender_id: string;
  receiver_id: string;
  status: 'pending' | 'accepted' | 'rejected' | 'blocked';
  created_at: string;
}

export interface SocialFriend {
  id: string;
  user_id: string;
  friend_id: string;
}

// ─── Profiles ─────────────────────────────────────────────────────────────────

/**
 * Current user's TRUSTED roles from the database (user_roles via the
 * get_my_roles SECURITY DEFINER RPC). This is the only client-side role
 * source — it can never be tampered with, and the server re-checks roles on
 * every protected operation.
 */
export async function getMyRoles(): Promise<string[]> {
  try {
    const { data } = await getSupabase().rpc('get_my_roles');
    return Array.isArray(data) ? (data as string[]) : [];
  } catch {
    return [];
  }
}

export async function getAllProfiles(): Promise<SocialProfile[]> {
  const { data, error } = await getSupabase()
    .from('profiles')
    .select('id, display_name, username, bio, avatar_url, current_level, xp_total')
    .order('display_name');
  if (error) throw error;
  return (data || []) as SocialProfile[];
}

/** Fetch specific user profiles by ID so lookups never miss users beyond unpaginated directory caps. */
export async function getProfilesByIds(ids: string[]): Promise<SocialProfile[]> {
  const uniqueIds = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) return [];
  const { data, error } = await getSupabase()
    .from('profiles')
    .select('id, display_name, username, bio, avatar_url, current_level, xp_total')
    .in('id', uniqueIds);
  if (error) throw error;
  return (data || []) as SocialProfile[];
}

// ─── Dashboards: Projects, XP activity, leaderboard, lessons ───────────────

export type ProjectStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'published'
  | 'rejected';

export interface ProjectRow {
  id: string;
  student_id: string;
  title: string;
  description: string;
  status: ProjectStatus;
  evaluator_id: string | null;
  evaluation_score: number | null;
  evaluation_feedback: string | null;
  xp_awarded: number;
  submitted_at: string | null;
  evaluated_at: string | null;
  published_at: string | null;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface XpActivity {
  id: string;
  amount: number;
  source_type: string;
  source_id: string | null;
  description: string | null;
  created_at: string;
}

export interface LeaderboardEntry {
  user_id: string;
  display_name: string;
  username: string;
  avatar_url: string;
  xp_total: number;
  current_level: number;
  global_rank: number;
}

const PROJECT_SELECT =
  'id, student_id, title, description, status, evaluator_id, evaluation_score, evaluation_feedback, xp_awarded, submitted_at, evaluated_at, published_at, rejection_reason, created_at, updated_at';

export async function getMyProjects(studentId: string): Promise<ProjectRow[]> {
  const { data, error } = await getSupabase()
    .from('projects')
    .select(PROJECT_SELECT)
    .eq('student_id', studentId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as ProjectRow[];
}

export async function createProject(
  studentId: string,
  title: string,
  description: string
): Promise<ProjectRow> {
  const { data, error } = await getSupabase()
    .from('projects')
    .insert({ student_id: studentId, title, description })
    .select(PROJECT_SELECT)
    .single();
  if (error) throw error;
  return data as ProjectRow;
}

export async function updateProjectDraft(
  projectId: string,
  title: string,
  description: string
): Promise<void> {
  const { error } = await getSupabase()
    .from('projects')
    .update({ title, description })
    .eq('id', projectId);
  if (error) throw error;
}

export async function deleteProjectDraft(projectId: string): Promise<void> {
  const { error } = await getSupabase().from('projects').delete().eq('id', projectId);
  if (error) throw error;
}

/** Draft → submitted (publication request). RPC-enforced; students can never
 *  self-transition via direct writes (RLS WITH CHECK blocks it). */
export async function submitProject(projectId: string): Promise<boolean> {
  const { data, error } = await getSupabase().rpc('submit_project', {
    p_project_id: projectId,
  });
  if (error) throw error;
  return !!data;
}

export async function getMyXpActivity(studentId: string, limit = 8): Promise<XpActivity[]> {
  const { data, error } = await getSupabase()
    .from('xp_transactions')
    .select('id, amount, source_type, source_id, description, created_at')
    .eq('user_id', studentId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []) as XpActivity[];
}

export async function getLeaderboardPreview(myUserId: string): Promise<{
  top: LeaderboardEntry[];
  me: LeaderboardEntry | null;
}> {
  const { data, error } = await getSupabase()
    .from('view_global_leaderboard')
    .select('user_id, display_name, username, avatar_url, xp_total, current_level, global_rank')
    .order('global_rank')
    .limit(5);
  if (error) throw error;
  const top = (data || []) as LeaderboardEntry[];
  const me = top.find((e) => e.user_id === myUserId) ?? (await getMyLeaderboardEntry(myUserId));
  return { top, me };
}

/**
 * Visible student leaderboard (view excludes teachers/admins) ordered by rank.
 * The visible board shows only the top 5 — the view itself is untouched and no
 * user outside the top 5 is modified. Pass an explicit limit only when a
 * caller genuinely needs a different window (tests, diagnostics).
 */
export async function getGlobalLeaderboard(limit = 5): Promise<LeaderboardEntry[]> {
  const { data, error } = await getSupabase()
    .from('view_global_leaderboard')
    .select('user_id, display_name, username, avatar_url, xp_total, current_level, global_rank')
    .order('global_rank')
    .limit(limit);
  if (error) throw error;
  return (data || []) as LeaderboardEntry[];
}

/** One learner's own leaderboard row (dense rank included), wherever they sit. */
export async function getMyLeaderboardEntry(userId: string): Promise<LeaderboardEntry | null> {
  const { data, error } = await getSupabase()
    .from('view_global_leaderboard')
    .select('user_id, display_name, username, avatar_url, xp_total, current_level, global_rank')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return (data || null) as LeaderboardEntry | null;
}

/** Total eligible learners on the board (for "Rank #x of N" and counts). */
export async function getLeaderboardCount(): Promise<number> {
  const { count, error } = await getSupabase()
    .from('view_global_leaderboard')
    .select('user_id', { count: 'exact', head: true });
  if (error) throw error;
  return count ?? 0;
}

export interface LessonProgressRow {
  id: string;
  title: string;
  subject: string;
  stage: string;
  status: string;
  blueprint: unknown[];
  created_at: string;
  updated_at: string;
  parts_ready: number;
}

export async function getMyLessons(studentId: string): Promise<LessonProgressRow[]> {
  const supabase = getSupabase();
  const { data: lessons, error } = await supabase
    .from('ai_lessons')
    .select('id, title, subject, stage, status, blueprint, created_at, updated_at')
    .eq('creator_id', studentId)
    .order('updated_at', { ascending: false })
    .limit(20);
  if (error) throw error;

  const ids = (lessons || []).map((l) => l.id);
  if (ids.length === 0) return [];

  const { data: parts } = await supabase
    .from('ai_lesson_parts')
    .select('lesson_id, part_number')
    .in('lesson_id', ids);
  const counts = new Map<string, number>();
  (parts || []).forEach((p) =>
    counts.set(p.lesson_id, (counts.get(p.lesson_id) ?? 0) + 1)
  );

  return (lessons || []).map((l) => ({
    id: l.id,
    title: l.title,
    subject: l.subject,
    stage: l.stage,
    status: l.status,
    blueprint: Array.isArray(l.blueprint) ? l.blueprint : [],
    created_at: l.created_at,
    updated_at: l.updated_at,
    parts_ready: counts.get(l.id) ?? 0,
  }));
}

// ─── Teacher dashboard: evaluation queue + evaluated history ────────────────

export interface EvaluateResult {
  success: boolean;
  new_xp: number;
  new_level: number;
  leveled_up: boolean;
}

/** Projects awaiting evaluation: claimable (no evaluator) or mine, non-draft. */
export async function getEvaluationQueue(teacherId: string): Promise<ProjectRow[]> {
  const { data, error } = await getSupabase()
    .from('projects')
    .select(PROJECT_SELECT)
    .or(`evaluator_id.eq.${teacherId},evaluator_id.is.null`)
    .not('status', 'in', '("draft","rejected")')
    .is('evaluated_at', null)
    .order('submitted_at', { ascending: true });
  if (error) throw error;
  return (data || []) as ProjectRow[];
}

export async function getMyEvaluated(teacherId: string): Promise<ProjectRow[]> {
  const { data, error } = await getSupabase()
    .from('projects')
    .select(PROJECT_SELECT)
    .eq('evaluator_id', teacherId)
    .not('evaluated_at', 'is', null)
    .order('evaluated_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data || []) as ProjectRow[];
}

/** All projects a teacher is involved with (claimed or evaluated) — the
 *  "students managed" scope for this teacher. */
export async function getTeacherProjectHistory(teacherId: string): Promise<ProjectRow[]> {
  const { data, error } = await getSupabase()
    .from('projects')
    .select(PROJECT_SELECT)
    .eq('evaluator_id', teacherId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data || []) as ProjectRow[];
}

export async function evaluateProject(
  projectId: string,
  score: number,
  feedback: string,
  xp: number
): Promise<EvaluateResult> {
  const { data, error } = await getSupabase().rpc('evaluate_project', {
    p_project_id: projectId,
    p_score: score,
    p_feedback: feedback,
    p_xp: xp,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return row as EvaluateResult;
}

const TEACHER_PROJECT_SELECT =
  'id, student_id, title, description, status, evaluator_id, evaluation_score, evaluation_feedback, xp_awarded, submitted_at, evaluated_at, published_at, rejection_reason, created_at, updated_at, student:profiles!projects_student_id_fkey(display_name)';

/** Project row enriched with the submitting student's display name. */
export interface TeacherProjectRow extends ProjectRow {
  student?: { display_name?: string } | null;
}

/** Every student submission a teacher may evaluate (non-draft, oldest first). */
export async function getTeacherProjects(): Promise<TeacherProjectRow[]> {
  const { data, error } = await getSupabase()
    .from('projects')
    .select(TEACHER_PROJECT_SELECT)
    .not('status', 'in', '("draft","rejected")')
    .order('submitted_at', { ascending: true })
    .limit(200);
  if (error) throw error;
  return (data || []) as TeacherProjectRow[];
}

/** Live project events (submission, evaluation, publication…). */
export function subscribeToProjects(
  onEvent: (ev: { eventType: 'INSERT' | 'UPDATE' | 'DELETE'; new: any; old: any }) => void,
  onError?: () => void,
) {
  return getSupabase()
    .channel('projects-feed')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' },
      (payload) => onEvent({ eventType: payload.eventType!, new: payload.new, old: payload.old }))
    .subscribe((status, err) => {
      if ((status === 'SUBSCRIBED' || status === 'TIMED_OUT') && err) onError?.();
    });
}

// ─── Admin dashboard: moderation, platform stats, user directory ────────────

export interface AdminUserWithRoles {
  user_id: string;
  display_name: string;
  email: string;
  roles: string[];
}

export async function getUsersWithRoles(): Promise<AdminUserWithRoles[]> {
  const { data, error } = await getSupabase().rpc('list_users_with_roles');
  if (error) throw error;
  return (data || []) as AdminUserWithRoles[];
}

/** All projects, newest first (admin policy). */
export async function getAllProjectsAdmin(): Promise<ProjectRow[]> {
  const { data, error } = await getSupabase()
    .from('projects')
    .select(PROJECT_SELECT)
    .order('created_at', { ascending: false })
    .limit(300);
  if (error) throw error;
  return (data || []) as ProjectRow[];
}

/** Publication requests awaiting a decision. */
export async function getPublicationQueue(): Promise<ProjectRow[]> {
  const { data, error } = await getSupabase()
    .from('projects')
    .select(PROJECT_SELECT)
    .in('status', ['submitted', 'under_review'])
    .order('submitted_at', { ascending: true });
  if (error) throw error;
  return (data || []) as ProjectRow[];
}

export async function markProjectUnderReview(projectId: string): Promise<boolean> {
  const { data, error } = await getSupabase().rpc('mark_project_under_review', {
    p_project_id: projectId,
  });
  if (error) throw error;
  return !!data;
}

/** Admin approve/reject a publication request (RPC-enforced). */
export async function reviewPublication(
  projectId: string,
  approve: boolean,
  reason = ''
): Promise<boolean> {
  const { data, error } = await getSupabase().rpc('review_publication', {
    p_project_id: projectId,
    p_approve: approve,
    p_reason: reason,
  });
  if (error) throw error;
  return !!data;
}

export async function getProfileById(id: string): Promise<SocialProfile | null> {
  const { data, error } = await getSupabase()
    .from('profiles')
    .select('id, display_name, username, bio, avatar_url, current_level, xp_total')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return (data || null) as SocialProfile | null;
}

/**
 * Upsert the caller's profile row. Mirrors what the auth trigger does, but also
 * repairs pre-existing auth users who never got a profiles row (e.g. accounts
 * created before the database tables existed).
 * - The RLS "Users can create their own profile" policy lets the INSERT pass.
 * - If the chosen username collides with another user, we retry with a suffix
 *   so the repair NEVER silently fails.
 */
export async function syncProfileToDb(profile: {
  id: string;
  displayName: string;
  username: string;
  bio?: string;
  avatarUrl?: string;
}): Promise<void> {
  const client = getSupabase();
  const payload = {
    id: profile.id,
    display_name: profile.displayName,
    username: (profile.username || '').toLowerCase().slice(0, 50) || `user_${profile.id.slice(0, 8)}`,
    bio: profile.bio || '',
    avatar_url: profile.avatarUrl || '',
  };

  const sync = async (p: typeof payload): Promise<void> => {
    // Self-scoped write RPC (migration 20261110000003 / 00005).
    //
    // Why not a direct table write? The client role has NO table-level
    // SELECT on `profiles` (the PII / welcome columns are revoked and the
    // table-level grant stays revoked), and a PostgREST `count: 'exact'`
    // answers with `SELECT count(*)`, which a column-level grant cannot
    // satisfy - the update then failed with
    // "permission denied for table profiles".
    //
    // The RPC is SECURITY DEFINER and can only touch the caller's OWN row
    // (auth.uid()) and only the four ordinary profile columns, so the
    // integrity columns (r1_onboarded, r1_onboarded_at, is_verified,
    // xp_total, ...) stay unreachable and the mandatory Welcome gate cannot
    // be bypassed from the browser.
    const { data, error } = await client.rpc('update_my_profile', {
      p_display_name: p.display_name,
      p_username: p.username,
      p_bio: p.bio,
      p_avatar_url: p.avatar_url,
    });
    if (error) throw error;
    const result = (data ?? {}) as { ok?: boolean; reason?: string };
    if (result.ok === false) {
      // A structured refusal (the username belongs to somebody else) is
      // reported as an error so the caller can retry with a unique one.
      throw new Error(
        result.reason === 'username_taken' ? 'username already taken' : 'profile update rejected',
      );
    }
  };

  try {
    await sync(payload);
  } catch (error) {
    // Unique-username conflict (or any other transient error): retry once with
    // a suffixed username so pre-existing users can always repair their profile.
    console.warn('Profile upsert retry with unique username:', (error as Error).message);
    const suffix = Date.now().toString(36).slice(-5);
    await sync({ ...payload, username: `${payload.username.slice(0, 44)}_${suffix}` });
  }
}

// ─── Profile avatars (public bucket → permanent URL stored in avatar_url) ────

const AVATAR_BUCKET = 'avatars';

/**
 * Uploads a new profile photo as the user's single canonical file
 * (`<user_id>/avatar.<ext>`, upserted on change) and returns the permanent
 * public URL to store in `profiles.avatar_url`.
 */
export async function uploadProfileAvatar(userId: string, file: File): Promise<string> {
  const ext =
    file.name.split('.').pop() ||
    (file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg');
  const path = `${userId}/avatar.${ext}`;
  const supabase = getSupabase();
  const { error } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(path, file, { contentType: file.type || 'image/jpeg', upsert: true });
  if (error) throw error;
  const { data } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

/** Removes the user's stored avatar object (best-effort cleanup). */
export async function deleteProfileAvatar(userId: string): Promise<void> {
  const supabase = getSupabase();

  // The app stores a single canonical file `<user_id>/avatar.<ext>` (upload
  // upserts over it), so remove the known canonical names directly — this
  // works without requiring a storage LIST policy.
  const candidates = ['png', 'jpg', 'jpeg', 'webp', 'gif'].map(
    (ext) => `${userId}/avatar.${ext}`
  );
  const { error } = await supabase.storage.from(AVATAR_BUCKET).remove(candidates);
  if (error) {
    // Fallback for older uploads with arbitrary names: list + remove.
    const { data, error: listError } = await supabase.storage
      .from(AVATAR_BUCKET)
      .list(userId, { limit: 50 });
    if (listError || !data || data.length === 0) return;
    await supabase.storage
      .from(AVATAR_BUCKET)
      .remove(data.map((f) => `${userId}/${f.name}`));
  }
}

/** True when the avatar_url points into the avatars bucket (managed avatar). */
export function isManagedAvatar(url?: string | null): boolean {
  return !!url && url.includes('/storage/v1/object/public/avatars/');
}

// ─── Chat: rooms ──────────────────────────────────────────────────────────────

/** Find or create a 1:1 room between the current user and target. Both users become participants. */
export async function getOrCreateDirectRoom(targetUserId: string): Promise<string> {
  if (!targetUserId) throw new Error('Missing target user id for direct chat.');
  const client = getSupabase();
  const start = Date.now();
  interface FullError {
    message?: string;
    code?: string;
    details?: string;
    hint?: string;
    status?: number;
  }
  const { data, error } = await client.rpc('get_or_create_direct_room', {
    p_target_user_id: targetUserId,
  });
  const fullErr = (error as unknown) as FullError | null;
  console.log(
    `[chat:rpc] get_or_create_direct_room(elapsed=${Date.now() - start}ms) target=${targetUserId}`,
    fullErr
      ? {
          status: fullErr.status ?? null,
          code: fullErr.code ?? null,
          message: fullErr.message ?? null,
          details: fullErr.details ?? null,
          hint: fullErr.hint ?? null,
        }
      : { status: 200, data: JSON.stringify(data) },
  );
  if (error) {
    const reason =
      ((error as unknown) as FullError).message || 'Unknown Supabase error';
    const detail = ((error as unknown) as FullError).details
      ? ` (${((error as unknown) as FullError).details})`
      : '';
    throw new Error(
      `Could not create direct chat: ${reason}${detail} [code:${((error as unknown) as FullError).code ?? 'n/a'}, http:${((error as unknown) as FullError).status ?? 'n/a'}]`,
    );
  }
  // PostgREST returns the scalar room UUID; normalize defensively so callers
  // always get a plain room id (array/scalar/object shapes all supported).
  const roomId =
    typeof data === 'string'
      ? data
      : Array.isArray(data)
        ? typeof data[0] === 'string'
          ? data[0]
          : (data[0] as any)?.id ?? (data[0] as any)?.room_id ?? null
        : typeof data === 'object' && data !== null
          ? (data as any).id ?? (data as any).room_id ?? null
          : null;
  if (!roomId || typeof roomId !== 'string') {
    throw new Error('Could not obtain a direct chat room id from the server.');
  }
  return roomId;
}

/**
 * Create a group chat room with the current user as creator + members.
 * Returns the new room id. Runs as a SECURITY DEFINER RPC because
 * chat_participants has no RLS INSERT policy (membership is server-only).
 */
export async function createGroupRoom(name: string, memberIds: string[]): Promise<string> {
  interface FullError {
    status?: number | null;
    code?: string | null;
    message?: string | null;
    details?: string | null;
    hint?: string | null;
  }
  const { data, error } = await getSupabase().rpc('create_group_room', {
    p_name: name,
    p_member_ids: memberIds,
  });
  if (error) {
    const fullErr = error as FullError;
    const reason = fullErr.message || 'Unknown Supabase error';
    const detail = fullErr.details ? ` (${fullErr.details})` : '';
    throw new Error(
      `Could not create group chat: ${reason}${detail} [code:${fullErr.code ?? 'n/a'}, http:${fullErr.status ?? 'n/a'}]`,
    );
  }
  const roomId =
    typeof data === 'string'
      ? data
      : Array.isArray(data)
        ? typeof data[0] === 'string'
          ? data[0]
          : (data[0] as any)?.id ?? (data[0] as any)?.room_id ?? null
        : typeof data === 'object' && data !== null
          ? (data as any).id ?? (data as any).room_id ?? null
          : null;
  if (!roomId || typeof roomId !== 'string') {
    throw new Error('Could not obtain a group chat room id from the server.');
  }
  return roomId;
}

export async function getMyRooms(userId: string): Promise<SocialRoom[]> {
  const { data, error } = await getSupabase()
    .from('chat_participants')
    .select('room_id')
    .eq('user_id', userId);
  if (error) throw error;

  const roomIds = (data || []).map((p) => p.room_id as string);
  if (roomIds.length === 0) return [];

  const { data: rooms, error: roomErr } = await getSupabase()
    .from('chat_rooms')
    .select('id, is_group, name, creator_id, created_at')
    .in('id', roomIds)
    .order('created_at');
  if (roomErr) throw roomErr;
  return (rooms || []) as SocialRoom[];
}

export async function getRoomParticipants(roomIds: string[]): Promise<SocialParticipant[]> {
  if (roomIds.length === 0) return [];
  const { data, error } = await getSupabase()
    .from('chat_participants')
    .select('room_id, user_id')
    .in('room_id', roomIds);
  if (error) throw error;
  return (data || []) as SocialParticipant[];
}

export async function deleteChatRoom(roomId: string): Promise<void> {
  await getSupabase().rpc('delete_chat_room', { p_room_id: roomId });
}

// ─── Chat: messages ───────────────────────────────────────────────────────────

export async function sendMessage(
  roomId: string,
  senderId: string,
  text: string,
  mediaUrl?: string | null,
): Promise<SocialMessage> {
  const { data, error } = await getSupabase()
    .from('messages')
    .insert({
      room_id: roomId,
      sender_id: senderId,
      message_text: text.trim(),
      media_url: mediaUrl || null,
      is_read: false,
    })
    .select()
    .single();
  if (error) throw error;
  return data as SocialMessage;
}

export async function getMessagesForRooms(roomIds: string[]): Promise<SocialMessage[]> {
  if (roomIds.length === 0) return [];
  const { data, error } = await getSupabase()
    .from('messages')
    .select('id, room_id, sender_id, message_text, media_url, is_read, created_at')
    .in('room_id', roomIds)
    .order('created_at');
  if (error) throw error;
  return (data || []) as SocialMessage[];
}

// ─── Chat audio (private bucket, playback via signed URLs) ───────────────────

const AUDIO_BUCKET = 'chat-audio';

/**
 * True only for a well-formed room id: a 5-group UUID `8-4-4-4-12`.
 * Rejects local/offline rooms (`room_dm_*`, `room_group_*`), nullish
 * values and path-traversal input. (A target *user* id is also a UUID —
 * passing the wrong UUID still fails later at the RLS storage check.)
 */
export function isChatRoomId(roomId: unknown): boolean {
  return (
    typeof roomId === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(roomId)
  );
}

/** Uploads an audio Blob into this room's folder; returns the storage path (media_url). */
export async function uploadChatAudio(
  roomId: string,
  blob: Blob,
): Promise<string> {
  // Validate roomId is a UUID to prevent path traversal and satisfy RLS `is_room_participant` check
  if (!isChatRoomId(roomId)) throw new Error('Invalid room id');
  // Validate audio blob
  if (!blob || blob.size === 0) throw new Error('Empty audio recording');
  // 10 MB limit — ~5 minutes of opus at 128k, prevents abuse
  const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
  if (blob.size > MAX_AUDIO_BYTES) throw new Error('Audio too large (max 10 MB)');
  const type = blob.type || 'audio/webm';
  if (!type.startsWith('audio/')) throw new Error('Invalid audio type');
  // Map MIME to extension — handle variants like `audio/webm;codecs=opus` and `audio/mp4;codecs=mp4a.40.2`
  const lower = type.toLowerCase();
  let ext = 'webm';
  if (lower.includes('mp4') || lower.includes('m4a') || lower.includes('aac')) ext = 'm4a';
  else if (lower.includes('ogg')) ext = 'ogg';
  else if (lower.includes('webm')) ext = 'webm';
  else if (lower.includes('wav')) ext = 'wav';
  const path =
    `${roomId}/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${ext}`;
  const supabase = getSupabase();
  const { error } = await supabase.storage
    .from(AUDIO_BUCKET)
    .upload(path, blob, {
      contentType: type,
      cacheControl: '3600',
      upsert: false,
    });
  if (error) throw error;
  return path;
}

/** Short-lived playback URL for an audio object path. */
export async function getChatAudioUrl(path: string): Promise<string> {
  const supabase = getSupabase();
  const { data, error } = await supabase.storage
    .from(AUDIO_BUCKET)
    .createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) throw error || new Error('No signed URL');
  return data.signedUrl;
}

/** Removes an audio object (used when an audio message fails to send). */
export async function deleteChatAudio(path: string): Promise<void> {
  const { error } = await getSupabase().storage
    .from(AUDIO_BUCKET)
    .remove([path]);
  if (error) throw error;
}

// ─── Chat images (private bucket, playback via signed URLs) ─────────────────

/**
 * Storage-path marker prefix stored in `media_url` for image messages,
 * letting the UI distinguish images ("img:<path>") from audio messages
 * (plain "<path>").
 */
export const IMG_MEDIA_PREFIX = 'img:';

export function isChatImageMedia(mediaUrl?: string): boolean {
  return !!mediaUrl && mediaUrl.startsWith(IMG_MEDIA_PREFIX);
}

export function stripImageMediaPrefix(mediaUrl: string): string {
  return mediaUrl.startsWith(IMG_MEDIA_PREFIX)
    ? mediaUrl.slice(IMG_MEDIA_PREFIX.length)
    : mediaUrl;
}

const IMAGE_BUCKET = 'chat-images';

/** Uploads an image Blob/File into this room's folder; returns media_url (with prefix). */
export async function uploadChatImage(
  roomId: string,
  file: Blob,
): Promise<string> {
  const ext =
    (file instanceof File && file.name.split('.').pop()) ||
    (file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg');
  const path =
    `${roomId}/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${ext}`;
  const supabase = getSupabase();
  const { error } = await supabase.storage
    .from(IMAGE_BUCKET)
    .upload(path, file, {
      contentType: file.type || 'image/jpeg',
    });
  if (error) throw error;
  return `${IMG_MEDIA_PREFIX}${path}`;
}

/** Short-lived display URL for an image object path (stripping the prefix). */
export async function getChatImageUrl(mediaUrl: string): Promise<string> {
  const supabase = getSupabase();
  const { data, error } = await supabase.storage
    .from(IMAGE_BUCKET)
    .createSignedUrl(stripImageMediaPrefix(mediaUrl), 3600);
  if (error || !data?.signedUrl) {
    throw error || new Error('No signed URL');
  }
  return data.signedUrl;
}

/** Deletes one of my own message rows (RLS scopes it to the sender). */
export async function deleteChatMessage(messageId: string): Promise<void> {
  const { error } = await getSupabase()
    .from('messages')
    .delete()
    .eq('id', messageId);
  if (error) throw error;
}

/** Removes a chat image object (media_url carries the "img:" prefix). */
export async function deleteChatImage(mediaUrl: string): Promise<void> {
  const { error } = await getSupabase().storage
    .from(IMAGE_BUCKET)
    .remove([stripImageMediaPrefix(mediaUrl)]);
  if (error) throw error;
}

/** Removes a message's attached media (audio or image) by media_url. */
export async function deleteChatMedia(mediaUrl?: string | null): Promise<void> {
  if (!mediaUrl) return;
  if (isChatImageMedia(mediaUrl)) {
    await deleteChatImage(mediaUrl);
  } else {
    await deleteChatAudio(mediaUrl);
  }
}

export async function markRoomRead(roomId: string, userId: string): Promise<void> {
  const { error } = await getSupabase()
    .from('messages')
    .update({ is_read: true })
    .eq('room_id', roomId)
    .neq('sender_id', userId);
  if (error) throw error;
}

// ─── Friends / Invitations ────────────────────────────────────────────────────

/** Send a friend request (idempotent: re-sends when a previous one was rejected). */
export async function sendFriendRequest(senderId: string, receiverId: string): Promise<void> {
  const supabase = getSupabase();

  // Remove any stale rejected request first so the UNIQUE constraint allows a new one
  await supabase
    .from('friend_requests')
    .delete()
    .eq('sender_id', senderId)
    .eq('receiver_id', receiverId);

  const { error } = await supabase.from('friend_requests').insert({
    sender_id: senderId,
    receiver_id: receiverId,
    status: 'pending',
  });
  if (error) throw error;
}

export async function getFriendRequestsForUser(
  userId: string,
): Promise<SocialFriendRequest[]> {
  const { data, error } = await getSupabase()
    .from('friend_requests')
    .select('id, sender_id, receiver_id, status, created_at')
    .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as SocialFriendRequest[];
}

export async function respondToFriendRequest(
  requestId: string,
  status: 'accepted' | 'rejected',
): Promise<void> {
  const { data, error } = await getSupabase().rpc('respond_to_friend_request', {
    p_request_id: requestId,
    p_status: status,
  });
  if (error) throw error;
  if (data === false) {
    throw new Error('Invitation could not be updated.');
  }
}

/** Cancel a pending friend request sent by the current user via RLS-permitted DELETE. */
export async function cancelFriendRequest(requestId: string): Promise<void> {
  const { data, error } = await getSupabase()
    .from('friend_requests')
    .delete()
    .eq('id', requestId)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('Could not cancel invitation.');
  }
}

export async function getMyFriends(userId: string): Promise<SocialFriend[]> {
  const { data, error } = await getSupabase()
    .from('friends')
    .select('id, user_id, friend_id')
    .or(`user_id.eq.${userId},friend_id.eq.${userId}`);
  if (error) throw error;
  return (data || []) as SocialFriend[];
}

/** Accepted friends only — the OTHER side of each friendship row (both directions). */
export async function getFriendUserIds(userId: string): Promise<string[]> {
  const { data, error } = await getSupabase()
    .from('friends')
    .select('user_id, friend_id')
    .or(`user_id.eq.${userId},friend_id.eq.${userId}`);
  if (error) throw error;
  const ids = new Set<string>();
  (data || []).forEach((f: { user_id: string; friend_id: string }) => {
    const other = f.user_id === userId ? f.friend_id : f.user_id;
    if (other && other !== userId) ids.add(other);
  });
  return Array.from(ids);
}

/** Profiles of accepted friends (both directions of the friendship). */
export async function getFriendsProfiles(userId: string): Promise<SocialProfile[]> {
  const friendIds = await getFriendUserIds(userId);
  if (friendIds.length === 0) return [];
  const { data, error } = await getSupabase()
    .from('profiles')
    .select('id, display_name, username, bio, avatar_url, current_level, xp_total')
    .in('id', friendIds)
    .order('display_name');
  if (error) throw error;
  return (data || []) as SocialProfile[];
}

export async function removeFriend(userId: string, friendUserId: string): Promise<void> {
  const supabase = getSupabase();
  await supabase
    .from('friends')
    .delete()
    .eq('user_id', userId)
    .eq('friend_id', friendUserId);
  await supabase
    .from('friends')
    .delete()
    .eq('user_id', friendUserId)
    .eq('friend_id', userId);
}

/** Community post media: bare object paths stored in community_posts.media_urls */
const COMMUNITY_IMAGE_BUCKET = 'community-images';

/** Uploads an image for a community post; returns the bare object path. */
export async function uploadCommunityImage(
  authorId: string,
  file: Blob,
): Promise<string> {
  const ext =
    (file instanceof File && file.name.split('.').pop()) ||
    (file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg');
  const path = `${authorId}/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${ext}`;
  const { error } = await getSupabase()
    .storage
    .from(COMMUNITY_IMAGE_BUCKET)
    .upload(path, file, { contentType: file.type || 'image/jpeg' });
  if (error) throw error;
  return path;
}

/** Display URL for a community post image path (1h signed URL). */
export async function getCommunityImageUrl(path: string): Promise<string> {
  const { data, error } = await getSupabase()
    .storage
    .from(COMMUNITY_IMAGE_BUCKET)
    .createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) throw error || new Error('No signed URL');
  return data.signedUrl;
}

/** Lovable small cache of resolved post-image URLs (feed never re-signs twice). */
const communityImageUrlCache = new Map<string, string>();

export async function getCachedCommunityImageUrl(path: string): Promise<string> {
  const hit = communityImageUrlCache.get(path);
  if (hit) return hit;
  const url = await getCommunityImageUrl(path);
  communityImageUrlCache.set(path, url);
  return url;
}

/** Deletes a community image object (author removes their media). */
export async function deleteCommunityImage(path: string): Promise<void> {
  const { error } = await getSupabase()
    .storage
    .from(COMMUNITY_IMAGE_BUCKET)
    .remove([path]);
  if (error) throw error;
}

// ─── Realtime channels ────────────────────────────────────────────────────────

export interface RealtimeMessagePayload {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  new: Partial<SocialMessage>;
  old: Partial<SocialMessage>;
}

export function subscribeToMessages(
  onEvent: (event: RealtimeMessagePayload) => void,
  onError?: () => void,
) {
  const channel = getSupabase()
    .channel('chat-messages')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages' },
      (payload) => onEvent({ eventType: 'INSERT', new: payload.new as any, old: {} }),
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'messages' },
      (payload) => onEvent({ eventType: 'UPDATE', new: payload.new as any, old: payload.old as any }),
    )
    .subscribe((status, err) => {
      if ((status === 'SUBSCRIBED' || status === 'TIMED_OUT') && err) onError?.();
    });

  return channel;
}

/** Live profile changes (avatar/name updates re-hydrate chat rooms). */
export function subscribeToProfiles(onEvent: () => void) {
  return getSupabase()
    .channel('profiles-updates')
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, onEvent)
    .subscribe();
}

export function subscribeToFriendRequests(
  userId: string,
  onEvent: () => void,
) {
  return getSupabase()
    .channel(`friend-requests-${userId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'friend_requests', filter: `sender_id=eq.${userId}` },
      onEvent,
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'friend_requests', filter: `receiver_id=eq.${userId}` },
      onEvent,
    )
    .subscribe();
}

export function subscribeToMyChatRooms(userId: string, onEvent: () => void) {
  return getSupabase()
    .channel(`my-rooms-${userId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'chat_participants', filter: `user_id=eq.${userId}` },
      onEvent,
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'chat_participants', filter: `user_id=eq.${userId}` },
      onEvent,
    )
    .subscribe();
}

/** Realtime presence: returns [channel, unsubscribe] */
export function subscribeToPresence(
  userId: string,
  onPresence: (onlineUserIds: Set<string>) => void,
) {
  const channel = getSupabase()
    .channel('chat-presence')
    .on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState() as Record<string, any[]>;
      const online = new Set<string>();
      Object.values(state).forEach((users) =>
        users.forEach((u) => u?.user_id && online.add(u.user_id)),
      );
      onPresence(online);
    })
    .on('presence', { event: 'join' }, () => {})
    .on('presence', { event: 'leave' }, () => {})
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        channel.track({ user_id: userId });
      }
    });

  return channel;
}

// ─── Community posts / likes / comments (real, DB-backed) ────────────────────

export interface SocialPost {
  id: string;
  author_id: string;
  author_name?: string;
  author_avatar?: string | null;
  content: string;
  media_urls?: string[] | null;
  likes_count: number;
  comments_count: number;
  is_pinned: boolean;
  created_at: string;
  liked_by_me: boolean;
}

export interface SocialComment {
  id: string;
  post_id: string;
  author_id: string;
  author_name?: string;
  author_avatar?: string | null;
  content: string;
  parent_id: string | null;
  likes_count: number;
  created_at: string;
  liked_by_me: boolean;
}

/** Full community feed: pinned first, then newest. */
export async function getCommunityFeed(
  viewerId: string,
): Promise<SocialPost[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('community_posts')
    .select(
      `*, author:profiles(display_name, avatar_url),
       viewer_like:likes(user_id)`,
    )
    .filter('viewer_like.user_id', 'eq', viewerId)
    .order('is_pinned', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw error;

  return (data || []).map((row: any) => ({
    id: row.id,
    author_id: row.author_id,
    author_name: row.author?.display_name || 'Unknown',
    author_avatar: row.author?.avatar_url || null,
    content: row.content,
    media_urls: row.media_urls || null,
    likes_count: row.likes_count ?? 0,
    comments_count: row.comments_count ?? 0,
    is_pinned: row.is_pinned ?? false,
    created_at: row.created_at,
    liked_by_me: Array.isArray(row.viewer_like) ? row.viewer_like.length > 0 : !!row.viewer_like,
  }));
}

/** All comments on one post, oldest first (top-level; replies grouped by parent). */
export async function getPostComments(
  postId: string,
  viewerId: string,
): Promise<SocialComment[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('comments')
    .select(
      `*, author:profiles(display_name, avatar_url),
        user_like:likes(user_id)`,
    )
    .filter('user_like.user_id', 'eq', viewerId)
    .eq('post_id', postId)
    .order('created_at', { ascending: true })
    .limit(500);
  if (error) throw error;

  return (data || []).map((row: any) => ({
    id: row.id,
    post_id: row.post_id,
    author_id: row.author_id,
    author_name: row.author?.display_name || 'Unknown',
    author_avatar: row.author?.avatar_url || null,
    content: row.content,
    parent_id: row.parent_id,
    likes_count: row.likes_count ?? 0,
    created_at: row.created_at,
    liked_by_me: Array.isArray(row.user_like) ? row.user_like.length > 0 : !!row.user_like,
  }));
}

/** Inserts a post; returns the committed row (caller refreshes the list). */
export async function createCommunityPost(
  authorId: string,
  content: string,
  mediaUrls?: string[],
): Promise<SocialPost> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('community_posts')
    .insert({
      author_id: authorId,
      content: content.trim(),
      media_urls: mediaUrls && mediaUrls.length > 0 ? mediaUrls : null,
    })
    .select('*')
    .single();
  if (error) throw error;
  return {
    id: data.id,
    author_id: data.author_id,
    content: data.content,
    media_urls: data.media_urls,
    likes_count: data.likes_count ?? 0,
    comments_count: data.comments_count ?? 0,
    is_pinned: data.is_pinned ?? false,
    created_at: data.created_at,
    liked_by_me: false,
  };
}

/** Inserts a new comment; returns the created row. */
export async function createPostComment(
  authorId: string,
  postId: string,
  content: string,
  parentId?: string,
): Promise<SocialComment> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('comments')
    .insert({
      author_id: authorId,
      post_id: postId,
      content: content.trim(),
      parent_id: parentId || null,
    })
    .select('*')
    .single();
  if (error) throw error;
  return {
    id: data.id,
    post_id: data.post_id,
    author_id: data.author_id,
    content: data.content,
    parent_id: data.parent_id,
    likes_count: data.likes_count ?? 0,
    created_at: data.created_at,
    liked_by_me: false,
  };
}

/** Atomically toggles the caller's like on a post. Returns true = liked now. */
export async function togglePostLike(postId: string): Promise<boolean> {
  const { data, error } = await getSupabase()
    .rpc('toggle_like_post', { p_post_id: postId });
  if (error) throw error;
  return !!data;
}

/** Atomically toggles the caller's like on a comment. */
export async function toggleCommentLike(commentId: string): Promise<boolean> {
  const { data, error } = await getSupabase()
    .rpc('toggle_like_comment', { p_comment_id: commentId });
  if (error) throw error;
  return !!data;
}

/** Deletes one of my own posts (RLS scopes it to the author; comments + likes cascade). */
export async function deleteCommunityPost(postId: string): Promise<void> {
  const { error } = await getSupabase()
    .from('community_posts')
    .delete()
    .eq('id', postId);
  if (error) throw error;
}

/** Deletes one of my own comments (RLS scopes it to the author). */
export async function deleteCommunityComment(commentId: string): Promise<void> {
  const { error } = await getSupabase()
    .from('comments')
    .delete()
    .eq('id', commentId);
  if (error) throw error;
}

export interface CommunityFeedEvent {
  table: 'community_posts' | 'comments' | 'likes';
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  new: any;
  old: any;
}

/** Live community channel: posts, comments and like flips. */
export function subscribeToCommunityFeed(
  onEvent: (event: CommunityFeedEvent) => void,
  onError?: () => void,
) {
  return getSupabase()
    .channel('community-feed')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'community_posts' },
      (payload) => onEvent({ table: 'community_posts', eventType: payload.eventType!, new: payload.new, old: payload.old }))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'comments' },
      (payload) => onEvent({ table: 'comments', eventType: payload.eventType!, new: payload.new, old: payload.old }))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'likes' },
      (payload) => onEvent({ table: 'likes', eventType: payload.eventType!, new: payload.new, old: payload.old }))
    .subscribe((status, err) => {
      if ((status === 'SUBSCRIBED' || status === 'TIMED_OUT') && err) onError?.();
    });
}
