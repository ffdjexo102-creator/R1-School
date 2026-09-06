import { NextResponse } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '@/lib/supabase/server';

// ─── RBAC constants ───────────────────────────────────────────────────────────
// Single source of truth for the three Phase-1 roles. 'super_admin' stays
// reserved at the DB level and is never surfaced to the app.
export const ROLES = ['student', 'teacher', 'admin'] as const;
export type RoleName = (typeof ROLES)[number];

// Admin implicitly satisfies teacher-scoped requirements (mirrors the SQL
// is_teacher() helper). 'super_admin' from the DB is treated as admin here.
const ROLE_HIERARCHY: Record<string, string[]> = {
  teacher: ['teacher', 'admin', 'super_admin'],
  admin: ['admin', 'super_admin'],
};

export interface AuthResult {
  user: User;
  roles: RoleName[];
}

export type GuardResult =
  | { ok: true; user: User; roles: RoleName[] }
  | { ok: false; response: NextResponse };

const UNAUTHORIZED = NextResponse.json(
  { error: 'Authentication required.' },
  { status: 401 }
);

const FORBIDDEN = NextResponse.json(
  { error: 'Forbidden: you do not have the required role for this operation.' },
  { status: 403 }
);

/**
 * Resolve the CURRENT USER'S TRUSTED ROLES from the database (user_roles via
 * the get_my_roles SECURITY DEFINER RPC). The client can never tamper with
 * this — the roles come from server-side DB state, never from request
 * payloads, cookies, localStorage, or frontend state.
 */
export async function getServerRoles(): Promise<RoleName[]> {
  try {
    const supabase = createServerSupabaseClient();
    const result = await supabase.auth.getUser();
    const err: any = (result as any).error;
    if (err && err.name === 'AuthRetryableFetchError' && err.status === 0) {
      console.warn('[rbac] Supabase Auth endpoint temporarily unreachable — treating as no roles');
      return [];
    }
    const user = result.data.user;
    if (!user) return [];

    const { data, error } = await supabase.rpc('get_my_roles');
    if (error) {
      const e: any = error;
      if (e?.status === 0 || e?.message === 'fetch failed') {
        console.warn('[rbac] get_my_roles temporarily unreachable — treating as no roles');
        return [];
      }
    }
    const raw = Array.isArray(data) ? data : [];
    return raw
      .map((r) => (String(r) === 'super_admin' ? 'admin' : (r as RoleName)))
      .filter((r): r is RoleName => ROLES.includes(r));
  } catch {
    return [];
  }
}

export function satisfiesRole(userRoles: RoleName[], required: RoleName): boolean {
  return userRoles.includes(required) || ROLE_HIERARCHY[required]?.some((r) => userRoles.includes(r as RoleName)) === true;
}

/**
 * Central authorization guard for API routes / server components:
 * authenticate → identify user → resolve trusted role → check permission.
 *
 *   const guard = await requireAnyRole(['admin']);
 *   if (!guard.ok) return guard.response;
 */
export async function requireAnyRole(required: RoleName[]): Promise<GuardResult> {
  const supabase = createServerSupabaseClient();
  const result = await supabase.auth.getUser();
  const err: any = (result as any).error;
  if (err && err.name === 'AuthRetryableFetchError' && err.status === 0) {
    console.warn('[rbac] Supabase Auth endpoint temporarily unreachable — returning 503');
    return { ok: false, response: NextResponse.json({ error: 'Service temporarily unavailable — please retry' }, { status: 503 }) };
  }
  const user = result.data.user;
  if (!user) return { ok: false, response: UNAUTHORIZED };

  const roles = await getServerRoles();
  const allowed = required.some((r) => satisfiesRole(roles, r));
  if (!allowed) return { ok: false, response: FORBIDDEN };

  return { ok: true, user, roles };
}

export async function requireAdmin(): Promise<GuardResult> {
  return requireAnyRole(['admin']);
}

export async function requireAuth(): Promise<GuardResult> {
  const supabase = createServerSupabaseClient();
  const result = await supabase.auth.getUser();
  const err: any = (result as any).error;
  if (err && err.name === 'AuthRetryableFetchError' && err.status === 0) {
    console.warn('[rbac] Supabase Auth endpoint temporarily unreachable — returning 503');
    return { ok: false, response: NextResponse.json({ error: 'Service temporarily unavailable — please retry' }, { status: 503 }) };
  }
  const user = result.data.user;
  if (!user) return { ok: false, response: UNAUTHORIZED };
  return { ok: true, user, roles: await getServerRoles() };
}
