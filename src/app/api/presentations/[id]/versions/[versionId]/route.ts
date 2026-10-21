// M9: checkpoint management. Renaming and deleting a saved version are
// owner-only, origin-guarded, rate-limited, and strictly label-bounded — a
// checkpoint is history, not user content, so nothing here parses documents.

import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';

const MAX_LABEL = 200;

async function ownedVersion(presentationId: string, versionId: string, userId: string) {
  const supabase = createServerSupabaseClient();
  const { data: pres } = await supabase
    .from('presentations')
    .select('id')
    .eq('id', presentationId)
    .eq('creator_id', userId)
    .maybeSingle();
  if (!pres) return { supabase, version: null };
  const { data: version } = await supabase
    .from('presentation_versions')
    .select('id,version,label,created_at')
    .eq('id', versionId)
    .eq('presentation_id', presentationId)
    .maybeSingle();
  return { supabase, version };
}

export async function PATCH(
  req: NextRequest,
  props: { params: Promise<{ id: string; versionId: string }> }
) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'presentations-version-manage', limit: 30, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => ({}));
  const label = String((body as Record<string, unknown>).label ?? '').trim().slice(0, MAX_LABEL);

  const { supabase, version } = await ownedVersion(params.id, params.versionId, auth.user.id);
  if (!version) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  const { data, error } = await supabase
    .from('presentation_versions')
    .update({ label })
    .eq('id', params.versionId)
    .eq('presentation_id', params.id)
    .select('id,version,label,created_at')
    .single();
  if (error || !data) return NextResponse.json({ error: 'Could not rename version.' }, { status: 500 });
  return NextResponse.json({ version: data });
}

export async function DELETE(
  req: NextRequest,
  props: { params: Promise<{ id: string; versionId: string }> }
) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'presentations-version-manage', limit: 30, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const { supabase, version } = await ownedVersion(params.id, params.versionId, auth.user.id);
  if (!version) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  const { error } = await supabase
    .from('presentation_versions')
    .delete()
    .eq('id', params.versionId)
    .eq('presentation_id', params.id);
  if (error) return NextResponse.json({ error: 'Could not delete version.' }, { status: 500 });
  return NextResponse.json({ ok: true, deleted: params.versionId });
}
