// Restore a saved checkpoint of a presentation you own. The snapshot is
// re-parsed and re-validated server-side (never trusted as stored), the
// pre-restore state is snapshotted first so a restore is itself reversible,
// and the restored document is returned so the editor can commit it as one
// undo step.

import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { migratePresentation } from '@/lib/presentations/schema';
import { canonicalizeDocumentCode } from '@/lib/presentations/custom-code';
import { validatePresentation } from '@/lib/presentations/validator';

export const runtime = 'nodejs';

export async function POST(
  req: NextRequest,
  props: { params: Promise<{ id: string; versionId: string }> }
) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'presentations-restore', limit: 20, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const supabase = createServerSupabaseClient();

  // Ownership gate: the presentation must belong to the caller.
  const { data: pres } = await supabase
    .from('presentations')
    .select('id,title,document,version')
    .eq('id', params.id)
    .eq('creator_id', auth.user.id)
    .maybeSingle();
  if (!pres) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  // The version row must belong to that same presentation (no cross-deck restore).
  const { data: version } = await supabase
    .from('presentation_versions')
    .select('id,version,label,snapshot')
    .eq('id', params.versionId)
    .eq('presentation_id', params.id)
    .maybeSingle();
  if (!version) return NextResponse.json({ error: 'Version not found.' }, { status: 404 });

  let restored;
  try {
    restored = migratePresentation(version.snapshot);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Stored version is unreadable.' }, { status: 422 });
  }
  // A stored snapshot is untrusted input like any other: canonicalize its code.
  try {
    canonicalizeDocumentCode(restored);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Stored version has invalid custom code.' }, { status: 422 });
  }
  const check = validatePresentation(restored);
  if (!check.valid) {
    return NextResponse.json({ error: `Stored version is invalid: ${check.issues[0]?.message ?? 'unknown'}` }, { status: 422 });
  }

  // Snapshot the current state first: restoring must never be a dead end.
  await supabase.from('presentation_versions').insert({
    presentation_id: params.id,
    version: (pres.version ?? 1) + 1,
    label: `Before restore of v${version.version}`,
    snapshot: pres.document,
  });

  const { data: saved, error } = await supabase
    .from('presentations')
    .update({ document: restored, theme: restored.theme, title: restored.title, version: (pres.version ?? 1) + 1 })
    .eq('id', params.id)
    .eq('creator_id', auth.user.id)
    .select('id,version,updated_at')
    .single();
  if (error || !saved) return NextResponse.json({ error: 'Could not restore version.' }, { status: 500 });

  return NextResponse.json({
    restored: { id: saved.id, version: saved.version, label: version.label, fromVersion: version.version },
    document: restored,
  });
}
