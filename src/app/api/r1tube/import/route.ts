import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { requireAnyRole } from '@/lib/auth/rbac';
import { importVideoSchema } from '@/lib/r1tube/validation';
import { parseExternalVideoUrl, checkExternalVideo } from '@/lib/r1tube/external-video';
import { toStudioVideo } from '@/lib/r1tube/server';
import type { VideoRow } from '@/lib/r1tube/types';

export const runtime = 'nodejs';

/**
 * POST /api/r1tube/import — import a YouTube link as a draft.
 *
 * The URL is parsed against the host allowlist, verified against YouTube's
 * oEmbed endpoint (hardcoded host, timeout, redirect re-check), and only the
 * validated 11-character video id is stored. The raw URL is never fetched by
 * the server and never embedded anywhere.
 */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const auth = await requireAnyRole(['teacher']);
  if (!auth.ok) return auth.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-import',
    limit: 15,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => null);
  const parsed = importVideoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_url' }, { status: 400 });
  }

  const external = parseExternalVideoUrl(parsed.data.url);
  if (!external) {
    return NextResponse.json({ error: 'unsupported_external_url' }, { status: 400 });
  }

  const check = await checkExternalVideo(external);
  if (!check.available) {
    return NextResponse.json({ error: `external_video_${check.reason}` }, { status: 400 });
  }

  const supabase = createServerSupabaseClient();

  // Reject an id the same teacher already imported (per-user dedupe).
  const { data: existing } = await supabase
    .from('r1tube_videos')
    .select('id, status')
    .eq('owner_id', auth.user.id)
    .eq('external_provider', external.provider)
    .eq('external_id', external.id)
    .maybeSingle();
  if (existing) {
    return NextResponse.json(
      { error: 'already_imported', videoId: existing.id },
      { status: 409 }
    );
  }

  const { data, error } = await supabase
    .from('r1tube_videos')
    .insert({
      owner_id: auth.user.id,
      title: check.title ?? 'Imported video',
      description: '',
      media_kind: 'external',
      access_mode: 'free',
      price_cents: 0,
      external_provider: external.provider,
      external_id: external.id,
      thumbnail_key: check.thumbnailUrl,
      processing_state: 'ready',
      // status stays 'draft' — RLS forces it; publish happens after review
    })
    .select('*')
    .single<VideoRow>();

  if (error || !data) {
    return NextResponse.json({ error: 'import_failed' }, { status: 500 });
  }

  return NextResponse.json({ video: toStudioVideo(data) }, { status: 201 });
}
