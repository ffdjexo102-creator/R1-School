import { NextRequest, NextResponse } from 'next/server';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { updateChannelSchema } from '@/lib/r1tube/validation';
import { requireStudio, loadChannelSettings, saveChannelSettings } from '@/lib/r1tube/studio';

export const runtime = 'nodejs';

/** GET /api/r1tube/studio/channel — the caller's channel identity. */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const studio = await requireStudio();
  if (!studio.ok) return studio.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-studio-channel',
    limit: 120,
    windowMs: 60_000,
    userId: studio.userId,
  });
  if (limited.response) return limited.response;

  try {
    return NextResponse.json({ settings: await loadChannelSettings(studio.userId) });
  } catch {
    return NextResponse.json({ error: 'Could not load channel settings.' }, { status: 500 });
  }
}

/**
 * PUT /api/r1tube/studio/channel — save the caller's channel identity.
 * Links are re-validated server-side (https-only, no credentials in the URL)
 * by the same zod schema the client uses; the DB CHECK caps the array at six.
 */
export async function PUT(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const studio = await requireStudio();
  if (!studio.ok) return studio.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-studio-channel-write',
    limit: 30,
    windowMs: 60_000,
    userId: studio.userId,
  });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => null);
  const parsed = updateChannelSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'invalid_input',
        details: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      },
      { status: 400 }
    );
  }

  try {
    const settings = await saveChannelSettings(studio.userId, {
      tagline: parsed.data.tagline,
      links: parsed.data.links,
      allowComments: parsed.data.allowComments,
    });
    return NextResponse.json({ settings });
  } catch {
    return NextResponse.json({ error: 'Could not save channel settings.' }, { status: 500 });
  }
}

/**
 * POST /api/r1tube/studio/channel — multipart banner upload.
 * Written straight to the private media bucket under a key derived from the
 * authenticated user id, so one creator can never overwrite another's object.
 */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const studio = await requireStudio();
  if (!studio.ok) return studio.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-studio-banner',
    limit: 10,
    windowMs: 60_000,
    userId: studio.userId,
  });
  if (limited.response) return limited.response;

  const form = await req.formData().catch(() => null);
  const file = form?.get('banner');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'banner_required' }, { status: 400 });
  }
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    return NextResponse.json({ error: 'unsupported_banner_type' }, { status: 400 });
  }
  if (file.size > 5 * 1024 * 1024) {
    return NextResponse.json({ error: 'banner_too_large' }, { status: 400 });
  }

  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  // Deterministic, owner-scoped key: no user-supplied path segments at all.
  const key = `banners/${studio.userId}.${ext}`;
  const bytes = Buffer.from(await file.arrayBuffer());

  const supabase = createServiceSupabaseClient();
  const { error } = await supabase.storage.from('r1tube-media').upload(key, bytes, {
    contentType: file.type,
    upsert: true,
  });
  if (error) return NextResponse.json({ error: 'Could not upload the banner.' }, { status: 500 });

  const { data: current } = await supabase
    .from('r1tube_channel_settings')
    .select('teacher_id, tagline, links, allow_comments, banner_key')
    .eq('teacher_id', studio.userId)
    .maybeSingle();

  const { error: writeError } = await supabase
    .from('r1tube_channel_settings')
    .upsert(
      {
        teacher_id: studio.userId,
        tagline: current?.tagline ?? '',
        links: current?.links ?? [],
        allow_comments: current?.allow_comments ?? true,
        banner_key: key,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'teacher_id' }
    );
  if (writeError) {
    return NextResponse.json({ error: 'Could not save the banner.' }, { status: 500 });
  }

  const { data: signed } = await supabase.storage.from('r1tube-media').createSignedUrl(key, 3600);
  return NextResponse.json({ bannerUrl: signed?.signedUrl ?? null, key });
}
