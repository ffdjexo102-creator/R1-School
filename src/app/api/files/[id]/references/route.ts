import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';

async function ownedFile(supabase: any, fileId: string, userId: string) {
  return supabase.from('r1_files').select('id').eq('id', fileId).eq('owner_id', userId).is('deleted_at', null).maybeSingle();
}

/** GET /api/files/[id]/references — list application references. */
export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const supabase = createServerSupabaseClient();
  const { data: file } = await ownedFile(supabase, id, auth.user.id);
  if (!file) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  const { data, error } = await supabase
    .from('r1_file_references')
    .select('*')
    .eq('file_id', id)
    .order('created_at', { ascending: false });
  if (error) return NextResponse.json({ error: 'Could not list references.' }, { status: 500 });
  return NextResponse.json({
    references: (data ?? []).map((r: any) => ({
      id: r.id,
      fileId: r.file_id,
      application: r.application,
      applicationRefId: r.application_ref_id,
      purpose: r.purpose,
      createdAt: r.created_at,
    })),
  });
}

/**
 * POST /api/files/[id]/references { application, applicationRefId, purpose }
 * Attach an application reference. Never duplicates storage — one file, many refs.
 */
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({
    request: req,
    namespace: 'r1-files-references',
    limit: 60,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => null);
  const application = typeof body?.application === 'string' ? body.application.trim() : '';
  const applicationRefId = typeof body?.applicationRefId === 'string' ? body.applicationRefId.trim() : '';
  const purpose = typeof body?.purpose === 'string' ? body.purpose.trim().slice(0, 300) : '';
  if (!application || !applicationRefId) {
    return NextResponse.json({ error: 'application and applicationRefId are required.' }, { status: 400 });
  }

  const supabase = createServerSupabaseClient();
  const { data: file } = await ownedFile(supabase, id, auth.user.id);
  if (!file) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  const { data, error } = await supabase
    .from('r1_file_references')
    .insert({ file_id: id, application, application_ref_id: applicationRefId, purpose, created_by: auth.user.id })
    .select('*')
    .single();
  if (error) {
    if ((error as any)?.code === '23505') {
      return NextResponse.json({ error: 'Reference already exists.' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Could not attach reference.' }, { status: 500 });
  }
  return NextResponse.json({
    reference: {
      id: data.id,
      fileId: data.file_id,
      application: data.application,
      applicationRefId: data.application_ref_id,
      purpose: data.purpose,
      createdAt: data.created_at,
    },
  }, { status: 201 });
}

/** DELETE /api/files/[id]/references?referenceId= — remove a reference, NEVER the file. */
export async function DELETE(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const url = new URL(req.url);
  const referenceId = url.searchParams.get('referenceId')?.trim();
  if (!referenceId) return NextResponse.json({ error: 'referenceId is required.' }, { status: 400 });

  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const supabase = createServerSupabaseClient();
  const { data: file } = await ownedFile(supabase, id, auth.user.id);
  if (!file) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  const { error, count } = await supabase
    .from('r1_file_references')
    .delete({ count: 'exact' })
    .eq('id', referenceId)
    .eq('file_id', id);
  if (error) return NextResponse.json({ error: 'Could not remove reference.' }, { status: 500 });
  if (!count) return NextResponse.json({ error: 'Reference not found.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
