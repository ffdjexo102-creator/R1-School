import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAdmin } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';

export const runtime = 'nodejs';

/**
 * Admin-only account deletion endpoint (Phase 1 RBAC).
 * Authorization is enforced HERE on the server via requireAdmin(); the
 * actual deletion runs as admin_delete_user() (SECURITY DEFINER) in the
 * database, which also guards against self-deletion / deleting admins.
 *
 *   POST /api/admin/users  → permanently delete { targetUserId }
 */

export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  let body: { targetUserId?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const targetUserId = String(body.targetUserId || '').trim();
  if (!targetUserId) {
    return NextResponse.json({ error: 'targetUserId is required.' }, { status: 400 });
  }

  const supabase = createServerSupabaseClient();
  const { data: deleted, error } = await supabase.rpc('admin_delete_user', {
    p_target_user_id: targetUserId,
  });

  if (error) {
    const status = error.code === '42501' ? 403 : 500;
    console.error('[api] admin_delete_user failed', error);
    return NextResponse.json(
      { error: status === 403 ? 'You do not have permission to perform this action.' : 'Failed to delete user.' },
      { status }
    );
  }

  if (!deleted) {
    return NextResponse.json(
      { error: 'Deletion rejected: cannot delete admins, your own account, or unknown users.' },
      { status: 422 }
    );
  }

  return NextResponse.json({ ok: true, targetUserId });
}