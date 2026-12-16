import { NextResponse } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getSupabaseUrl } from '@/lib/supabase/public-config';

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

function unauthorized(): NextResponse {
  return NextResponse.json(
    { error: 'Authentication required.' },
    { status: 401 }
  );
}

function forbidden(): NextResponse {
  return NextResponse.json(
    { error: 'Forbidden: you do not have the required role for this operation.' },
    { status: 403 }
  );
}

function isRetryableAuthNetworkError(err: unknown): boolean {
  const e = err as { name?: string; status?: number; message?: string; cause?: { code?: string; message?: string } } | null;
  if (!e) return false;
  if (e.name === 'AuthRetryableFetchError' && e.status === 0) return true;
  if (typeof e.message === 'string' && e.message.includes('fetch failed')) return true;
  if (e.cause?.message === 'fetch failed') return true;
  return false;
}

function authHost(): string {
  try {
    return new URL(getSupabaseUrl()).host || 'unknown';
  } catch {
    return 'unknown';
  }
}

const AUTH_RETRY_DELAYS_MS = [400, 900] as const;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Verify the session token with the Supabase Auth server, tolerating ONE
 * transient network/DNS blip (single retry after a short delay). A
 * persistent outage still returns an honest 503 — the dependency really is
 * unavailable — but a momentary blip no longer fails the request.
 *
 * Exported so the Welcome guard (`requireWelcomeCompleted`) uses the SAME
 * transient-tolerant lookup instead of a bare getUser() that marked users
 * "unauthenticated" during a momentary network blip.
 */
export async function getVerifiedUser(supabase: ReturnType<typeof createServerSupabaseClient>): Promise<{
  user: User | null;
  unreachable: boolean;
}> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const delayMs = AUTH_RETRY_DELAYS_MS[attempt - 1];
    try {
      const result = await supabase.auth.getUser();
      const err = (result as { error?: unknown }).error;
      if (err && isRetryableAuthNetworkError(err)) {
        if (delayMs !== undefined) {
          await sleep(delayMs);
          continue;
        }
        console.warn(
          `[rbac] Supabase Auth endpoint unreachable (host=${authHost()}, attempts=3) — returning 503`
        );
        return { user: null, unreachable: true };
      }
      return { user: result.data.user, unreachable: false };
    } catch (e) {
      if (isRetryableAuthNetworkError(e) && delayMs !== undefined) {
        await sleep(delayMs);
        continue;
      }
      if (isRetryableAuthNetworkError(e)) {
        console.warn(
          `[rbac] Supabase Auth endpoint unreachable (host=${authHost()}, attempts=3) — returning 503`
        );
        return { user: null, unreachable: true };
      }
      return { user: null, unreachable: false };
    }
  }
  return { user: null, unreachable: true };
}

function serviceUnavailable(): NextResponse {
  return NextResponse.json({ error: 'Service temporarily unavailable — please retry' }, { status: 503 });
}

async function fetchRolesFromClient(
  supabase: ReturnType<typeof createServerSupabaseClient>,
): Promise<RoleName[]> {
  try {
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

/**
 * Resolve the CURRENT USER'S TRUSTED ROLES from the database (user_roles via
 * the get_my_roles SECURITY DEFINER RPC). The client can never tamper with
 * this — the roles come from server-side DB state, never from request
 * payloads, cookies, localStorage, or frontend state.
 */
export async function getServerRoles(): Promise<RoleName[]> {
  try {
    const supabase = createServerSupabaseClient();
    const { user, unreachable } = await getVerifiedUser(supabase);
    if (unreachable) {
      console.warn('[rbac] Supabase Auth endpoint temporarily unreachable — treating as no roles');
      return [];
    }
    if (!user) return [];

    return fetchRolesFromClient(supabase);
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
  const { user, unreachable } = await getVerifiedUser(supabase);
  if (unreachable) return { ok: false, response: serviceUnavailable() };
  if (!user) return { ok: false, response: unauthorized() };

  const roles = await fetchRolesFromClient(supabase);
  const allowed = required.some((r) => satisfiesRole(roles, r));
  if (!allowed) return { ok: false, response: forbidden() };

  return { ok: true, user, roles };
}

export async function requireAdmin(): Promise<GuardResult> {
  return requireAnyRole(['admin']);
}

export async function requireAuth(): Promise<GuardResult> {
  const supabase = createServerSupabaseClient();
  const { user, unreachable } = await getVerifiedUser(supabase);
  if (unreachable) return { ok: false, response: serviceUnavailable() };
  if (!user) return { ok: false, response: unauthorized() };
  return { ok: true, user, roles: await fetchRolesFromClient(supabase) };
}
