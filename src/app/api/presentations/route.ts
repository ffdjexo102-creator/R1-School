import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { createPresentation } from '@/lib/presentations/schema';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'presentations-list', limit: 30, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('presentations')
    .select('id,title,version,updated_at,created_at')
    .eq('creator_id', auth.user.id)
    .order('updated_at', { ascending: false })
    .limit(100);
  if (error) return NextResponse.json({ error: 'Could not list presentations.' }, { status: 500 });
  return NextResponse.json({ presentations: data });
}

export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'presentations-create', limit: 20, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => ({}));
  const title = String(body.title ?? 'Untitled presentation').slice(0, 300) || 'Untitled presentation';
  const doc = createPresentation(title, auth.user.id);

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('presentations')
    .insert({ creator_id: auth.user.id, title: doc.title, document: { ...doc, slides: [] }, theme: doc.theme, version: 1 })
    .select('id,title,version,updated_at,created_at')
    .single();
  if (error || !data) return NextResponse.json({ error: 'Could not create presentation.' }, { status: 500 });
  return NextResponse.json({ presentation: data }, { status: 201 });
}
