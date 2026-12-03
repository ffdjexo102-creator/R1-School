import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient, createServiceSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { inspectRasterImage, isUploadBlobLike } from '@/lib/files/image-magic';

export const runtime = 'nodejs';

const MAX_BYTES = 6 * 1024 * 1024;

export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'presentations-images', limit: 30, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const supabase = createServerSupabaseClient();
  const { data: pres } = await supabase
    .from('presentations')
    .select('id')
    .eq('id', params.id)
    .eq('creator_id', auth.user.id)
    .maybeSingle();
  if (!pres) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!isUploadBlobLike(file)) return NextResponse.json({ error: 'No file provided.' }, { status: 400 });
  if (file.size === 0) return NextResponse.json({ error: 'Image file is empty.' }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'Image is larger than 6 MB.' }, { status: 413 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength === 0) return NextResponse.json({ error: 'Image file is empty.' }, { status: 400 });
  if (bytes.byteLength > MAX_BYTES) return NextResponse.json({ error: 'Image is larger than 6 MB.' }, { status: 413 });

  const inspected = inspectRasterImage(bytes, {
    filename: typeof file.name === 'string' ? file.name : undefined,
    mimeType: typeof file.type === 'string' ? file.type : undefined,
    allowGif: true,
  });
  if (!inspected.ok) {
    const status = inspected.reason === 'empty' ? 400 : inspected.reason === 'corrupted' ? 422 : 415;
    return NextResponse.json({ error: inspected.error }, { status });
  }

  const key = `presentations/${params.id}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${inspected.extension}`;

  const service = createServiceSupabaseClient();
  const { error: upErr } = await service.storage
    .from('presentation-images')
    .upload(key, bytes, { contentType: inspected.mimeType, upsert: false });
  if (upErr) return NextResponse.json({ error: 'Upload failed.' }, { status: 500 });

  const { data: signed, error: signErr } = await service.storage
    .from('presentation-images')
    .createSignedUrl(key, 60 * 60 * 24 * 365);
  if (signErr || !signed?.signedUrl) return NextResponse.json({ error: 'Could not sign URL.' }, { status: 500 });
  return NextResponse.json(
    {
      url: signed.signedUrl,
      key,
      mimeType: inspected.mimeType,
      width: inspected.width,
      height: inspected.height,
    },
    { status: 201 },
  );
}
