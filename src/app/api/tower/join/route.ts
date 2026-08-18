import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { resolveWelcomeCompleted, WELCOME_REQUIRED_MESSAGE } from '@/lib/r1/guard';
import { canAccessBeta } from '@/lib/beta/beta-access';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';

/** POST /api/tower/join — join a Faculty Tower (sets profiles.faculty_id).
 *  Beta-gated: teachers and admins only. */
export async function POST(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const supabase = createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const welcome = await resolveWelcomeCompleted(user.id, supabase);
    if (welcome === false) {
      return NextResponse.json({ error: WELCOME_REQUIRED_MESSAGE }, { status: 403 });
    }

    const { data: roleRows } = await supabase.rpc('get_my_roles');
    const roles = Array.isArray(roleRows) ? roleRows.map(String) : [];
    if (!canAccessBeta(roles)) {
      return NextResponse.json(
        { error: 'The Infinite Tower is in beta — available to teachers and admins only.' },
        { status: 403 },
      );
    }

    const limited = await rateLimit({
      request: req,
      namespace: 'tower-join',
      limit: 5,
      windowMs: 60_000,
      userId: user.id,
    });
    if (limited.response) return limited.response;

    const body = await req.json();
    const towerId = String(body.towerId || '').trim();
    if (!towerId) {
      return NextResponse.json({ error: 'Missing tower id.' }, { status: 400 });
    }

    const { data, error } = await supabase.rpc('tower_join_faculty', {
      p_tower_id: towerId,
    });
    if (error) throw error;

    return NextResponse.json({ joined: data === true });
  } catch (err: any) {
    console.error('[tower:join]', err);
    return NextResponse.json(
      { error: 'Failed to join the tower. Please try again.' },
      { status: 500 },
    );
  }
}