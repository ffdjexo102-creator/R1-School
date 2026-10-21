import { NextRequest, NextResponse } from 'next/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { resolveViewer } from '@/lib/r1tube/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { ChannelInfo } from '@/lib/r1tube/types';

export const runtime = 'nodejs';

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/r1tube/channels/[id] — public channel header.
 * Counts come from live tables (never client input); `subscribed` is the
 * viewer's own row, or false when signed out.
 */
export async function GET(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const viewer = await resolveViewer();
  if (!viewer.ok) return viewer.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-channel',
    limit: 120,
    windowMs: 60_000,
    userId: viewer.viewer.userId,
  });
  if (limited.response) return limited.response;

  if (!/^[0-9a-f-]{36}$/i.test(params.id)) {
    return NextResponse.json({ error: 'channel_not_found' }, { status: 404 });
  }

  const supabase = createServerSupabaseClient();

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, display_name, username, avatar_url')
    .eq('id', params.id)
    .maybeSingle();

  if (!profile) return NextResponse.json({ error: 'channel_not_found' }, { status: 404 });

  const [{ count: subscriberCount }, { count: videoCount }, { data: sub }] = await Promise.all([
    supabase
      .from('r1tube_subscriptions')
      .select('subscriber_id', { count: 'exact', head: true })
      .eq('teacher_id', params.id),
    supabase
      .from('r1tube_videos')
      .select('id', { count: 'exact', head: true })
      .eq('owner_id', params.id)
      .eq('status', 'published'),
    supabase
      .from('r1tube_subscriptions')
      .select('subscriber_id')
      .eq('teacher_id', params.id)
      .eq('subscriber_id', viewer.viewer.userId)
      .maybeSingle(),
  ]);

  const channel: ChannelInfo = {
    teacherId: profile.id,
    displayName: profile.display_name || profile.username || null,
    username: profile.username || null,
    avatarUrl: profile.avatar_url || null,
    subscriberCount: subscriberCount ?? 0,
    videoCount: videoCount ?? 0,
    subscribed: !!sub,
  };

  return NextResponse.json({ channel });
}
