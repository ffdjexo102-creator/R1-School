/**
 * Profile data layer — direct Supabase access with the user's own JWT.
 *
 * These mirror the web functions of the same names in
 * `src/lib/supabase/social.ts` (same tables, same columns, same RPC) so native
 * and web read identical truth behind identical RLS policies. Nothing here
 * invents a table or a column: `profiles` is selected with exactly the columns
 * the web client selects, and roles come from `get_my_roles()`.
 */

import { getSupabaseClient } from '@/lib/supabase/client';
import type { PrimaryRole } from '@/lib/auth/profile';

/** Columns the web client selects from `profiles` — kept identical. */
export interface ProfileRow {
  id: string;
  display_name: string;
  username: string;
  bio: string;
  avatar_url: string;
  current_level: number;
  xp_total: number;
}

const PROFILE_COLUMNS = 'id, display_name, username, bio, avatar_url, current_level, xp_total';

/** Current user's TRUSTED roles (user_roles via a SECURITY DEFINER RPC). */
export async function getMyRoles(): Promise<string[]> {
  try {
    const { data } = await getSupabaseClient().rpc('get_my_roles');
    return Array.isArray(data) ? (data as string[]) : [];
  } catch {
    return [];
  }
}

export async function fetchProfile(userId: string): Promise<ProfileRow | null> {
  const { data, error } = await getSupabaseClient()
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return (data as ProfileRow | null) ?? null;
}

/**
 * Upsert the caller's profile row, repairing pre-existing auth users that never
 * got one. Faithful port of the web `syncProfileToDb`: own-row UPDATE first
 * (the column grant has no UPDATE(id)), then an ignore-duplicates insert.
 */
export async function syncProfileToDb(profile: {
  id: string;
  displayName: string;
  username: string;
  bio?: string;
  avatarUrl?: string;
}): Promise<void> {
  const client = getSupabaseClient();
  const payload = {
    id: profile.id,
    display_name: profile.displayName,
    username: (profile.username || '').toLowerCase().slice(0, 50) || `user_${profile.id.slice(0, 8)}`,
    bio: profile.bio || '',
    avatar_url: profile.avatarUrl || '',
  };

  const sync = async (p: typeof payload): Promise<void> => {
    const { id: _id, ...writable } = p;
    const { error, count } = await client
      .from('profiles')
      .update(writable, { count: 'exact' })
      .eq('id', profile.id);
    if (error) throw error;
    if ((count ?? 0) > 0) return;

    const { error: insertError } = await client
      .from('profiles')
      .upsert(p, { onConflict: 'id', ignoreDuplicates: true });
    if (insertError) throw insertError;
  };

  try {
    await sync(payload);
  } catch {
    const suffix = Date.now().toString(36).slice(-5);
    await sync({ ...payload, username: `${payload.username.slice(0, 44)}_${suffix}` });
  }
}

/** Dashboard stats derived from a real profile row — never fabricated. */
export interface ProfileStats {
  level: number;
  xpTotal: number;
}

export function statsFromProfile(profile: ProfileRow | null): ProfileStats {
  return {
    level: profile?.current_level ?? 1,
    xpTotal: profile?.xp_total ?? 0,
  };
}

export type { PrimaryRole };