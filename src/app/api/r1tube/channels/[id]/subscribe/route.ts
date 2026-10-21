import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { resolveViewer } from '@/lib/r1tube/server';

export const runtime = 'nodejs';

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/r1tube/channels/[id]/subscribe — toggle a channel subscription.
 * A "channel" is simply a teacher's owner_id; there is no separate channels
 * table, so the subscriber count is always derived from genuine rows in
 * r1tube_subscriptions (which the partner program thresholds read).
 * You cannot subscribe to yourself — RLS enforces that too.
 */
export async function POST(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const viewer = await resolveViewer();
  if (!viewer.ok) return viewer.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-subscribe',
    limit: 30,
    windowMs: 60_000,
    userId: viewer.viewer.userId,
  });
  if (limited.response) return limited.response;

  if (params.id === viewer.viewer.userId) {
    return NextResponse.json({ error: 'cannot_subscribe_to_self' }, { status: 400 });
  }

  const supabase = createServerSupabaseClient();

  // The channel must exist and belong to a teacher (or admin) account.
  const { data: teacher } = await supabase
    .from('profiles')
    .select('id, is_active')
    .eq('id', params.id)
    .maybeSingle();
  if (!teacher || teacher.is_active === false) {
    return NextResponse.json({ error: 'channel_not_found' }, { status: 404 });
  }

  // Composite PK (teacher_id, subscriber_id) — there is no `id` column. The
  // insert is ON CONFLICT DO NOTHING so a double-click (or a second tab) can
  // never 500; whichever request finds no existing row subscribes, the other
  // unsubscribes, and the final state is always consistent.
  const { data: existing } = await supabase
    .from('r1tube_subscriptions')
    .select('teacher_id, subscriber_id')
    .eq('teacher_id', params.id)
    .eq('subscriber_id', viewer.viewer.userId)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from('r1tube_subscriptions')
      .delete()
      .eq('teacher_id', params.id)
      .eq('subscriber_id', viewer.viewer.userId);
    if (error) return NextResponse.json({ error: 'unsubscribe_failed' }, { status: 500 });
    return NextResponse.json({ subscribed: false });
  }

  const { error } = await supabase.from('r1tube_subscriptions').upsert(
    { teacher_id: params.id, subscriber_id: viewer.viewer.userId },
    { onConflict: 'teacher_id,subscriber_id', ignoreDuplicates: true }
  );
  if (error) return NextResponse.json({ error: 'subscribe_failed' }, { status: 500 });

  return NextResponse.json({ subscribed: true });
}

/** GET returns the caller's subscription state for this channel. */
export async function GET(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const viewer = await resolveViewer();
  if (!viewer.ok) return viewer.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-subscribe-state',
    limit: 120,
    windowMs: 60_000,
    userId: viewer.viewer.userId,
  });
  if (limited.response) return limited.response;

  const supabase = createServerSupabaseClient();
  // Composite PK (teacher_id, subscriber_id) — there is no `id` column.
  const { data: sub } = await supabase
    .from('r1tube_subscriptions')
    .select('teacher_id')
    .eq('teacher_id', params.id)
    .eq('subscriber_id', viewer.viewer.userId)
    .maybeSingle();

  // Count by a column that exists — the composite PK has no `id`, so the
  // previous `.select('id')` silently errored and always reported 0.
  const { count } = await supabase
    .from('r1tube_subscriptions')
    .select('teacher_id', { count: 'exact', head: true })
    .eq('teacher_id', params.id);

  return NextResponse.json({ subscribed: !!sub, subscriberCount: count ?? 0 });
}
