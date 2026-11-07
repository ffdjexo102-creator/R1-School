import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { brandToThemeTokens, validateBrandPayload } from '@/lib/files/brands';

export const runtime = 'nodejs';

/** GET /api/brand — list the caller's brand profiles. */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('r1_brand_profiles')
    .select('*')
    .eq('owner_id', auth.user.id)
    .order('updated_at', { ascending: false });
  if (error) return NextResponse.json({ error: 'Could not list brands.' }, { status: 500 });
  return NextResponse.json({ brands: data ?? [] });
}

/** POST /api/brand — create a brand profile. */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'r1-brand-create', limit: 30, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => null);
  const v = validateBrandPayload(body);
  if (!v.ok) return NextResponse.json({ error: v.errors[0], errors: v.errors }, { status: 400 });

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('r1_brand_profiles')
    .insert({ owner_id: auth.user.id, name: v.value!.name, payload: v.value! })
    .select('*')
    .single();
  if (error) return NextResponse.json({ error: 'Could not create brand.' }, { status: 500 });
  return NextResponse.json({ brand: data, tokens: brandToThemeTokens(v.value!) }, { status: 201 });
}

/** DELETE /api/brand?id= — delete a brand profile. */
export async function DELETE(req: NextRequest) {
  const url = new URL(req.url);
  const id = url.searchParams.get('id')?.trim();
  if (!id) return NextResponse.json({ error: 'id is required.' }, { status: 400 });
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const supabase = createServerSupabaseClient();
  const { error, count } = await supabase
    .from('r1_brand_profiles')
    .delete({ count: 'exact' })
    .eq('id', id)
    .eq('owner_id', auth.user.id);
  if (error) return NextResponse.json({ error: 'Could not delete brand.' }, { status: 500 });
  if (!count) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
