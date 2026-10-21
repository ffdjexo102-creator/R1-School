import { NextRequest, NextResponse } from 'next/server';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { canEdit } from '@/lib/presentations/sharing';
import { findSharedPresentation, sharedRole } from '@/lib/presentations/share-server';

export const runtime = 'nodejs';

const MAX_BYTES = 6 * 1024 * 1024;
const ALLOWED = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

/** Link-shared image upload (edit role only). Same validation + bucket as owners. */
export async function POST(req: NextRequest, props: { params: Promise<{ token: string }> }) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const limited = await rateLimit({ request: req, namespace: 'shared-images', limit: 30, windowMs: 60_000 });
  if (limited.response) return limited.response;

  const row = await findSharedPresentation(params.token);
  if (!row) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  if (!canEdit(sharedRole(row))) return NextResponse.json({ error: 'This link does not allow editing.' }, { status: 403 });

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'No file provided.' }, { status: 400 });
  if (!ALLOWED.has(file.type)) return NextResponse.json({ error: 'Only PNG, JPEG, WebP, or GIF images are allowed.' }, { status: 415 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'Image is larger than 6 MB.' }, { status: 413 });

  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : file.type === 'image/gif' ? 'gif' : 'jpg';
  const key = `presentations/${row.id}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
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
