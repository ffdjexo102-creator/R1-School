import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { migratePresentation } from '@/lib/presentations/schema';

export const runtime = 'nodejs';

/** Owner-only comment moderation. Link holders add via /api/shared, they never delete. */
export async function DELETE(
  req: NextRequest,
  props: { params: Promise<{ id: string; commentId: string }> }
) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const supabase = createServerSupabaseClient();
  const { data: row } = await supabase
    .from('presentations')
    .select('document')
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
  const before = (doc.comments ?? []).length;
  doc.comments = (doc.comments ?? []).filter((c) => c.id !== params.commentId);
  if (doc.comments.length === before) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  const { error } = await supabase
    .from('presentations')
    .update({ document: doc })
    .eq('id', params.id)
    .eq('creator_id', auth.user.id);
  if (error) return NextResponse.json({ error: 'Could not delete comment.' }, { status: 500 });
  return NextResponse.json({ ok: true });
}
