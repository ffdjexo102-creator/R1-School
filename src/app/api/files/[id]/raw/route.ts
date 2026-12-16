import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient, createServiceSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { R1_FILE_BUCKET } from '@/lib/files';
import { inspectRasterImage } from '@/lib/files/image-magic';
import { forwardToTrustedCloud, isDesktopCloudProxyActive } from '@/lib/desktop/cloud-proxy';

export const runtime = 'nodejs';

/**
 * GET /api/files/[id]/raw
 * Stream owner-verified raster image bytes directly from the private `r1-files`
 * bucket via same-origin authentication so generated slides and `<img>` scenes
 * remain cleanly isolated without third-party external URLs or leaking signed tokens
 * into persisted document markup.
 */
export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({
    request: req,
    namespace: 'r1-files-raw',
    limit: 240,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  if (isDesktopCloudProxyActive()) {
    const proxied = await forwardToTrustedCloud(req, { requireAuthToken: true, fallbackOnUnreachable: true });
    if (proxied) return proxied;
  }

  const supabase = createServerSupabaseClient();
  const { data: file } = await supabase
    .from('r1_files')
    .select('id, owner_id, original_name, mime_type, kind, bucket, object_key, deleted_at')
    .eq('id', id)
    .eq('owner_id', auth.user.id)
    .eq('kind', 'image')
    .is('deleted_at', null)
    .maybeSingle();

  if (!file || !file.object_key || file.object_key === 'pending') {
    return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  }

  const service = createServiceSupabaseClient();
  const bucket = typeof file.bucket === 'string' && file.bucket.trim() ? file.bucket : R1_FILE_BUCKET;
  const dl = await service.storage.from(bucket).download(file.object_key);
  if (dl.error || !dl.data) {
    return NextResponse.json({ error: 'Could not read image.' }, { status: 404 });
  }

  const bytes = new Uint8Array(await dl.data.arrayBuffer());
  const inspected = inspectRasterImage(bytes, {
    filename: typeof file.original_name === 'string' ? file.original_name : undefined,
    mimeType: typeof file.mime_type === 'string' ? file.mime_type : undefined,
    allowGif: true,
  });
  if (!inspected.ok) {
    return NextResponse.json({ error: inspected.error }, { status: 415 });
  }

  return new NextResponse(bytes, {
    status: 200,
    headers: {
      'Content-Type': inspected.mimeType,
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'inline',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}
