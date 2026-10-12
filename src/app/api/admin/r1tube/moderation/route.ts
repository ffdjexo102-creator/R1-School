import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { requireAdmin } from '@/lib/auth/rbac';
import { moderationSchema } from '@/lib/r1tube/validation';
import { rpcErrorResponse, toStudioVideo } from '@/lib/r1tube/server';
import type { ModerationEventRow, VideoRow } from '@/lib/r1tube/types';

export const runtime = 'nodejs';

interface QueueRow extends VideoRow {
  teacher_name?: string | null;
  teacher_username?: string | null;
}

/**
 * GET /api/admin/r1tube/moderation — the review queue.
 * Every non-published video is visible to admins via RLS, newest submission
 * first (index idx_r1tube_videos_review_queue).
 */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-admin-moderation',
    limit: 60,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  const status = req.nextUrl.searchParams.get('status') ?? 'pending';
  const VALID_STATUSES = ['draft', 'pending', 'approved', 'published', 'rejected', 'archived'];
  if (!VALID_STATUSES.includes(status)) {
    return NextResponse.json({ error: 'invalid_query' }, { status: 400 });
  }
  const supabase = createServerSupabaseClient();

  // Newest submissions first — the old ascending order buried fresh videos
  // past the 200-row cap.
  let query = supabase
    .from('r1tube_videos')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200)
    .eq('status', status);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: 'Could not load the queue.' }, { status: 500 });

  const rows = (data ?? []) as QueueRow[];
  const ownerIds = [...new Set(rows.map((r) => r.owner_id))];
  const teachers = new Map<string, { name: string | null; username: string | null }>();
  if (ownerIds.length) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, display_name, username')
      .in('id', ownerIds);
    for (const p of (profiles ?? []) as { id: string; display_name: string | null; username: string | null }[]) {
      teachers.set(p.id, { name: p.display_name, username: p.username });
    }
  }

  const items = rows.map((row) => ({
    ...toStudioVideo(row),
    teacherName: teachers.get(row.owner_id)?.name ?? null,
    teacherUsername: teachers.get(row.owner_id)?.username ?? null,
  }));

  return NextResponse.json({ items });
}

/**
 * POST /api/admin/r1tube/moderation — apply a moderation action.
 * Status transitions are executed by the SECURITY DEFINER function, which
 * also appends to r1tube_moderation_events (who, what, when, why), so the
 * audit trail cannot be skipped by calling the table directly.
 */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-admin-moderate',
    limit: 60,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => null);
  const parsed = moderationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'invalid_input', details: parsed.error.issues.map((i) => i.message) },
      { status: 400 }
    );
  }
  const { videoId, action, reason } = parsed.data;

  if ((action === 'reject' || action === 'request_changes') && !reason?.trim()) {
    return NextResponse.json({ error: 'rejection_reason_required' }, { status: 400 });
  }

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.rpc('r1tube_moderate_video', {
    p_video_id: videoId,
    p_action: action,
    p_reason: reason ?? null,
  });
  if (error) return rpcErrorResponse(error, 'Could not apply the moderation action.');

  const { data: updated } = await supabase
    .from('r1tube_videos')
    .select('*')
    .eq('id', videoId)
    .maybeSingle<VideoRow>();

  return NextResponse.json({ ok: true, result: data, video: updated ? toStudioVideo(updated) : null });
}

/** GET with ?history=1 on a video returns its moderation audit trail. */
export async function PUT(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => null);
  const videoId = String(body?.videoId ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(videoId)) {
    return NextResponse.json({ error: 'invalid_video_id' }, { status: 400 });
  }

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('r1tube_moderation_events')
    .select('*')
    .eq('video_id', videoId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) return NextResponse.json({ error: 'Could not load history.' }, { status: 500 });
  return NextResponse.json({ events: (data ?? []) as ModerationEventRow[] });
}
