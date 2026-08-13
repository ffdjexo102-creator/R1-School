import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAdmin, ROLES, type RoleName } from '@/lib/auth/rbac';

export const runtime = 'nodejs';

/**
 * Admin-only role management API (Phase 1 RBAC).
 * Authorization is enforced HERE on the server via requireAdmin() — the
 * trusted role is resolved from user_roles in the database, never from the
 * request body, cookies, localStorage, or frontend state.
 *
 *   GET    /api/admin/roles              → list all users with their roles
 *   POST   /api/admin/roles              → assign a role  { targetUserId, role }
 *   DELETE /api/admin/roles              → remove a role { targetUserId, role }
 */

interface AdminUser {
  user_id: string;
  display_name: string;
  email: string;
  roles: RoleName[];
}

export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.rpc('list_users_with_roles');

  if (error) {
    // Log the full server-side detail; surface only the safe DB message.
    // Postgres messages from the SECURITY DEFINER RPCs contain no secrets.
    console.error('[admin/roles] list_users_with_roles failed:', error.message);
    return NextResponse.json(
      { error: `Failed to load users: ${error.message}` },
      { status: 500 }
    );
  }

  const users: AdminUser[] = (data ?? []).map((u: AdminUser) => ({
    user_id: u.user_id,
    display_name: u.display_name,
    email: u.email ?? '',
    roles: (u.roles ?? []).filter((r) => ROLES.includes(r)),
  }));

  return NextResponse.json({ users });
}

export async function POST(req: NextRequest) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  let body: { targetUserId?: string; role?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const targetUserId = String(body.targetUserId || '').trim();
  const role = String(body.role || '').trim() as RoleName;

  if (!targetUserId) {
    return NextResponse.json({ error: 'targetUserId is required.' }, { status: 400 });
  }
  if (!ROLES.includes(role)) {
    return NextResponse.json(
      { error: `Role must be one of: ${ROLES.join(', ')}.` },
      { status: 400 }
    );
  }

  const supabase = createServerSupabaseClient();
  const { data: granted, error } = await supabase.rpc('assign_user_role', {
    p_target_user_id: targetUserId,
    p_role_name: role,
  });

  if (error) {
    // 42501 = insufficient privilege raised by the DB function (deny-by-default)
    const status = error.code === '42501' ? 403 : 500;
    return NextResponse.json({ error: error.message }, { status });
  }

  if (!granted) {
    return NextResponse.json(
      { error: 'Assignment rejected: reserved role, self-assignment of admin, or unknown user.' },
      { status: 422 }
    );
  }

  return NextResponse.json({ ok: true, targetUserId, role });
}

export async function DELETE(req: NextRequest) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  let body: { targetUserId?: string; role?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const targetUserId = String(body.targetUserId || '').trim();
  const role = String(body.role || '').trim() as RoleName;

  if (!targetUserId || !ROLES.includes(role)) {
    return NextResponse.json(
      { error: 'targetUserId and a valid role are required.' },
      { status: 400 }
    );
  }

  const supabase = createServerSupabaseClient();
  const { data: removed, error } = await supabase.rpc('remove_user_role', {
    p_target_user_id: targetUserId,
    p_role_name: role,
  });

  if (error) {
    const status = error.code === '42501' ? 403 : 500;
    return NextResponse.json({ error: error.message }, { status });
  }

  if (!removed) {
    return NextResponse.json(
      { error: 'Removal rejected: reserved role, self-demotion, last admin, or unknown user.' },
      { status: 422 }
    );
  }

  return NextResponse.json({ ok: true, targetUserId, role });
}
