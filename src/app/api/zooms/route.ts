import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { buildSummaryOverview, resolveZooms, validateZoomLink, type ZoomLink } from '@/lib/zooms/zooms';

export const runtime = 'nodejs';

async function ownedPresentation(supabase: any, presentationId: string, userId: string) {
  return supabase
    .from('presentations')
    .select('document')
    .eq('id', presentationId)
    .eq('creator_id', userId)
    .maybeSingle();
}

function toLink(row: any): ZoomLink {
  return {
    id: row.id,
    presentationId: row.presentation_id,
    sourceSlideId: row.source_slide_id,
    type: row.type,
    targetId: row.target_id,
    sectionTitle: row.section_title ?? undefined,
    createdAt: row.created_at,
  };
}

/**
 * GET /api/zooms?presentationId=
 * Lists zoom links with live resolution (broken refs surface with reasons).
 */
export async function GET(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const url = new URL(req.url);
  const presentationId = url.searchParams.get('presentationId')?.trim() ?? '';
  if (!presentationId) return NextResponse.json({ error: 'presentationId is required.' }, { status: 400 });

  const supabase = createServerSupabaseClient();
  const { data: pres } = await ownedPresentation(supabase, presentationId, auth.user.id);
  if (!pres) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  const { data: rows } = await supabase
    .from('r1_zoom_links')
    .select('*')
    .eq('presentation_id', presentationId)
    .order('created_at', { ascending: true });
  const links = (rows ?? []).map(toLink);
  const slideIds: string[] = Array.isArray((pres.document as any)?.slides)
    ? (pres.document as any).slides.map((s: any) => s.id).filter(Boolean)
    : [];
  const slideNames = Array.isArray((pres.document as any)?.slides)
    ? (pres.document as any).slides.map((s: any) => ({ id: s.id, name: String(s.name ?? 'Untitled') })).filter((s: any) => s.id)
    : [];

  return NextResponse.json({
    zooms: resolveZooms(links, slideIds),
    summary: buildSummaryOverview(links, slideNames),
  });
}

/** POST /api/zooms — create a zoom link. */
export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'r1-zooms', limit: 60, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => null);
  const presentationId = typeof body?.presentationId === 'string' ? body.presentationId.trim() : '';
  const sourceSlideId = typeof body?.sourceSlideId === 'string' ? body.sourceSlideId.trim() : '';
  const targetId = typeof body?.targetId === 'string' ? body.targetId.trim() : '';
  const type = body?.type;
  const v = validateZoomLink({ presentationId, sourceSlideId, targetId, type, sectionTitle: body?.sectionTitle });
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });

  const supabase = createServerSupabaseClient();
  const { data: pres } = await ownedPresentation(supabase, presentationId, auth.user.id);
  if (!pres) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  const { data, error } = await supabase
    .from('r1_zoom_links')
    .insert({
      presentation_id: presentationId,
      source_slide_id: sourceSlideId,
      type,
      target_id: targetId,
      section_title: typeof body?.sectionTitle === 'string' ? body.sectionTitle.slice(0, 300) : null,
      created_by: auth.user.id,
    })
    .select('*')
    .single();
  if (error) return NextResponse.json({ error: 'Could not create zoom link.' }, { status: 500 });
  return NextResponse.json({ zoom: toLink(data) }, { status: 201 });
}

/** DELETE /api/zooms?id= — remove a zoom link. */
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
    .from('r1_zoom_links')
    .delete({ count: 'exact' })
    .eq('id', id);
  if (error) return NextResponse.json({ error: 'Could not delete zoom link.' }, { status: 500 });
  if (!count) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
