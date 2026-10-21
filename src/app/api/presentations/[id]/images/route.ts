import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient, createServiceSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';

const MAX_BYTES = 6 * 1024 * 1024;
const ALLOWED = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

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
  if (!(file instanceof File)) return NextResponse.json({ error: 'No file provided.' }, { status: 400 });
  if (!ALLOWED.has(file.type)) return NextResponse.json({ error: 'Only PNG, JPEG, WebP, or GIF images are allowed.' }, { status: 415 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'Image is larger than 6 MB.' }, { status: 413 });

  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : file.type === 'image/gif' ? 'gif' : 'jpg';
  const key = `presentations/${params.id}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const bytes = new Uint8Array(await file.arrayBuffer());

  const service = createServiceSupabaseClient();
  const { error: upErr } = await service.storage.from('presentation-images').upload(key, bytes, { contentType: file.type, upsert: false });
  if (upErr) return NextResponse.json({ error: 'Upload failed.' }, { status: 500 });

  const { data: signed, error: signErr } = await service.storage
    .from('presentation-images')
    .createSignedUrl(key, 60 * 60 * 24 * 365);
  if (signErr || !signed?.signedUrl) return NextResponse.json({ error: 'Could not sign URL.' }, { status: 500 });
  return NextResponse.json({ url: signed.signedUrl, key }, { status: 201 });
}
