import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { migratePresentation } from '@/lib/presentations/schema';

export const runtime = 'nodejs';

export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const supabase = createServerSupabaseClient();
  const { data: pres } = await supabase
    .from('presentations')
    .select('id')
    .eq('id', params.id)
    .eq('creator_id', auth.user.id)
    .maybeSingle();
  if (!pres) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  const { data, error } = await supabase
    .from('presentation_versions')
    .select('id,version,label,created_at')
    .eq('presentation_id', params.id)
    .order('version', { ascending: false })
    .limit(50);
  if (error) return NextResponse.json({ error: 'Could not list versions.' }, { status: 500 });
  return NextResponse.json({ versions: data });
}

export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'presentations-version', limit: 20, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => ({}));
  const label = String(body.label ?? '').slice(0, 200);
  let snapshot: unknown = body.snapshot ?? null;

  const supabase = createServerSupabaseClient();
  if (!snapshot) {
    const { data: pres } = await supabase
      .from('presentations')
      .select('document,version')
      .eq('id', params.id)
      .eq('creator_id', auth.user.id)
      .maybeSingle();
    if (!pres) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
    snapshot = pres.document;
  }
  try {
    migratePresentation(snapshot);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Invalid snapshot.' }, { status: 422 });
  }
  const { data: pres } = await supabase
    .from('presentations')
    .select('version')
    .eq('id', params.id)
    .eq('creator_id', auth.user.id)
    .maybeSingle();
  if (!pres) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  const { data, error } = await supabase
    .from('presentation_versions')
    .insert({ presentation_id: params.id, version: (pres.version ?? 1) + 1, label, snapshot })
    .select('id,version,label,created_at')
    .single();
  if (error || !data) return NextResponse.json({ error: 'Could not save version.' }, { status: 500 });
  return NextResponse.json({ version: data }, { status: 201 });
}
