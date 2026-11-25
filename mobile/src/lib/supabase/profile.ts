/**
 * Profile data layer — direct Supabase access with the user's own JWT.
 *
 * Mirrors the web functions of the same names in `src/lib/supabase/social.ts`
 * (same tables, same columns, same RPCs) so native and web read/write
 * identical truth behind identical RLS policies.
 *
 * IMPORTANT (migration 20261110000003 & 20261110000005):
 * Table-level SELECT/UPDATE on `public.profiles` is revoked from client roles
 * so PII/welcome/integrity columns cannot be queried with `SELECT *` or forged.
 * All client-side profile writes MUST go through the self-scoped SECURITY
 * DEFINER RPC `update_my_profile(p_display_name, p_username, p_bio, p_avatar_url)`.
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
const AVATAR_BUCKET = 'avatars';
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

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

export interface UpdateProfileInput {
  displayName?: string;
  username?: string;
  bio?: string;
  avatarUrl?: string;
}

export type UpdateProfileResult =
  | { ok: true }
  | { ok: false; reason: 'username_taken' | 'rejected' };

/**
 * Self-scoped profile update via `update_my_profile` RPC.
 * Passing `undefined` leaves the existing column untouched (`NULL` per
 * migration 20261110000005).
 */
export async function updateMyProfile(input: UpdateProfileInput): Promise<UpdateProfileResult> {
  const client = getSupabaseClient();
  const { data, error } = await client.rpc('update_my_profile', {
    p_display_name: input.displayName !== undefined ? input.displayName.trim() : null,
    p_username: input.username !== undefined ? input.username.trim().toLowerCase().slice(0, 50) : null,
    p_bio: input.bio !== undefined ? input.bio.trim() : null,
    p_avatar_url: input.avatarUrl !== undefined ? input.avatarUrl.trim() : null,
  });
  if (error) throw error;

  const result = (data ?? {}) as { ok?: boolean; reason?: string };
  if (result.ok === false) {
    return { ok: false, reason: result.reason === 'username_taken' ? 'username_taken' : 'rejected' };
  }
  return { ok: true };
}

/**
 * Upsert/repair the caller's profile row on sign-in using `update_my_profile`.
 * Faithful port of web `syncProfileToDb`: retries once with a suffixed username
 * if `username_taken` is returned.
 */
export async function syncProfileToDb(profile: {
  id: string;
  displayName: string;
  username: string;
  bio?: string;
  avatarUrl?: string;
}): Promise<void> {
  const baseUsername =
    (profile.username || '').toLowerCase().slice(0, 50) || `user_${profile.id.slice(0, 8)}`;

  const sync = async (username: string): Promise<void> => {
    const res = await updateMyProfile({
      displayName: profile.displayName,
      username,
      bio: profile.bio ?? '',
      avatarUrl: profile.avatarUrl ?? '',
    });
    if (!res.ok) {
      throw new Error(
        res.reason === 'username_taken' ? 'username already taken' : 'profile update rejected',
      );
    }
  };

  try {
    await sync(baseUsername);
  } catch {
    const suffix = Date.now().toString(36).slice(-5);
    await sync(`${baseUsername.slice(0, 44)}_${suffix}`);
  }
}

function extensionFromMime(mimeType: string, fileUri: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('gif')) return 'gif';
  const match = fileUri.split('?')[0]?.match(/\.([a-z0-9]+)$/i);
  if (match && ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(match[1].toLowerCase())) {
    return match[1].toLowerCase();
  }
  return 'jpg';
}

/**
 * Upload a picked image URI (`file://` or `content://`) as the caller's
 * canonical avatar in the public `avatars` bucket (`<userId>/avatar.<ext>`)
 * and return its public URL (with a cache-busting timestamp query).
 */
export async function uploadProfileAvatar(
  userId: string,
  fileUri: string,
  mimeType = 'image/jpeg',
): Promise<string> {
  if (!userId || !fileUri) throw new Error('Missing avatar upload arguments.');
  const response = await fetch(fileUri);
  const bytes = await response.arrayBuffer();
  if (!bytes || bytes.byteLength === 0) throw new Error('Selected image file is empty.');
  if (bytes.byteLength > MAX_AVATAR_BYTES) throw new Error('Avatar image exceeds 5 MB limit.');

  const ext = extensionFromMime(mimeType, fileUri);
  const path = `${userId}/avatar.${ext}`;
  const supabase = getSupabaseClient();
  const { error } = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(path, bytes, { contentType: mimeType || 'image/jpeg', upsert: true });
  if (error) throw error;

  const { data } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path);
  return `${data.publicUrl}?t=${Date.now()}`;
}

/** Remove the caller's stored avatar object (best-effort cleanup). */
export async function deleteProfileAvatar(userId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const candidates = ['png', 'jpg', 'jpeg', 'webp', 'gif'].map(
    (ext) => `${userId}/avatar.${ext}`,
  );
  const { error } = await supabase.storage.from(AVATAR_BUCKET).remove(candidates);
  if (error) {
    const { data, error: listError } = await supabase.storage
      .from(AVATAR_BUCKET)
      .list(userId, { limit: 50 });
    if (listError || !data || data.length === 0) return;
    await supabase.storage
      .from(AVATAR_BUCKET)
      .remove(data.map((f) => `${userId}/${f.name}`));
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
