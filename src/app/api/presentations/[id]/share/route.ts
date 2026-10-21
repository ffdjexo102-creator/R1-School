import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { migratePresentation } from '@/lib/presentations/schema';
import { validatePresentation } from '@/lib/presentations/validator';
import { getSharing, isShareRole, newShareToken } from '@/lib/presentations/sharing';

export const runtime = 'nodejs';

/**
 * Owner-only sharing controls. GET returns the current state (token included
 * — the owner needs it to copy the link). PUT updates visibility / role and
 * mints or rotates the secret. The token is NEVER accepted from the client:
 * it is minted here or preserved from storage, so a forged token cannot be
 * injected through the owner save path either.
 */
export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const supabase = createServerSupabaseClient();
  const { data } = await supabase
    .from('presentations')
    .select('document')
    .eq('id', params.id)
    .eq('creator_id', auth.user.id)
    .maybeSingle();
  if (!data) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  let doc;
  try {
    doc = migratePresentation(data.document);
  } catch {
    return NextResponse.json({ error: 'Invalid document.' }, { status: 422 });
  }
  const s = getSharing(doc);
  return NextResponse.json({
    sharing: {
      visibility: s.visibility,
      linkRole: s.linkRole,
      token: s.visibility === 'link' ? (s.token ?? null) : null,
      updatedAt: s.updatedAt ?? '',
    },
  });
}

export async function PUT(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'presentations-share', limit: 30, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const b = (body ?? {}) as Record<string, unknown>;
  const visibility = b.visibility === 'link' ? 'link' : 'private';
  const linkRole = isShareRole(b.linkRole) ? b.linkRole : undefined;
  const regenerate = b.regenerate === true;

  const supabase = createServerSupabaseClient();
  const { data: row } = await supabase
    .from('presentations')
    .select('document,version')
    .eq('id', params.id)
    .eq('creator_id', auth.user.id)
    .maybeSingle();
  if (!row) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  let doc;
  try {
    doc = migratePresentation(row.document);
  } catch {
    return NextResponse.json({ error: 'Invalid document.' }, { status: 422 });
  }
  const current = getSharing(doc);
  const token = visibility === 'link' ? (regenerate || !current.token ? newShareToken() : current.token) : current.token;
  doc.sharing = {
    visibility,
    linkRole: linkRole ?? current.linkRole,
    ...(token ? { token } : {}),
    updatedAt: new Date().toISOString(),
  };
  const check = validatePresentation(doc);
  if (!check.valid) {
    return NextResponse.json({ error: `Invalid document: ${check.issues[0]?.message ?? 'unknown'}` }, { status: 422 });
  }
  const { error } = await supabase.from('presentations').update({ document: doc }).eq('id', params.id).eq('creator_id', auth.user.id);
  if (error) return NextResponse.json({ error: 'Could not update sharing.' }, { status: 500 });
  const s = getSharing(doc);
  return NextResponse.json({
    sharing: {
      visibility: s.visibility,
      linkRole: s.linkRole,
      token: s.visibility === 'link' ? (s.token ?? null) : null,
      updatedAt: s.updatedAt ?? '',
    },
  });
}
