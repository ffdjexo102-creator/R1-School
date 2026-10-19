/**
 * Identity helpers — turn a Supabase user into the app's session profile.
 *
 * Only fields that genuinely exist are surfaced: the display name, username
 * and avatar come from the user's own metadata (populated at sign-up or by the
 * OAuth provider), and roles come from the database via the `get_my_roles`
 * SECURITY DEFINER RPC. Application stats (XP, level) are NOT guessed here —
 * they are read from the `profiles` row by `src/lib/supabase/profile.ts`, so a
 * brand-new account shows zeros because that is what the database says.
 */

import type { User } from '@supabase/supabase-js';

import { getMyRoles } from '@/lib/supabase/profile';

export type PrimaryRole = 'student' | 'teacher' | 'admin';

export interface SessionProfile {
  id: string;
  email: string;
  displayName: string;
  username: string;
  avatarUrl: string;
  bio: string;
  /** Full trusted role list from the database. */
  roles: string[];
  /** The single highest role, for simple UI gating. Never a security boundary. */
  role: PrimaryRole;
  provider: string;
}

/** Pure: build the identity portion of the session profile from a Supabase user. */
export function buildProfile(user: User): SessionProfile {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const str = (key: string): string => (typeof meta[key] === 'string' ? (meta[key] as string) : '');
  const fallbackName = user.email ? user.email.split('@')[0] : '';

  return {
    id: user.id,
    email: user.email ?? '',
    displayName: str('full_name') || str('name') || str('display_name') || fallbackName,
    username: str('username') || str('preferred_username') || fallbackName,
    avatarUrl: str('avatar_url') || str('picture'),
    bio: str('bio'),
    roles: ['student'],
    role: 'student',
    provider: (user.app_metadata?.provider as string) || 'email',
  };
}

/** Pure: which single role wins for UI purposes. */
export function primaryRoleFor(roles: readonly string[]): PrimaryRole {
  if (roles.includes('admin') || roles.includes('super_admin')) return 'admin';
  if (roles.includes('teacher')) return 'teacher';
  return 'student';
}

/** Fetch trusted roles and fold them onto a profile. */
export async function applyDbRoles(profile: SessionProfile): Promise<SessionProfile> {
  const roles = await getMyRoles();
  const normalized = roles.length ? roles : ['student'];
  return { ...profile, roles: normalized, role: primaryRoleFor(normalized) };
}