import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { migratePresentation } from '@/lib/presentations/schema';
import { readQuality } from '@/lib/presentations/quality-contract';
import {
  embedQualityReport,
  persistableReportIssue,
  readPersistedQuality,
  snapshotFingerprint,
} from '@/lib/presentations/quality-snapshot';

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

  // One checkpoint's attached evidence (`?version=N`): the read path for a
  // persisted QualityReport. Without the parameter, list the checkpoints.
  const requested = new URL(req.url).searchParams.get('version');
  if (requested !== null) {
    const version = Number(requested);
    if (!Number.isInteger(version) || version < 1) {
      return NextResponse.json({ error: 'A checkpoint version is required.' }, { status: 400 });
    }
    const checkpoint = await readCheckpointQuality(supabase, params.id, version);
    if (!checkpoint) return NextResponse.json({ error: 'Version not found.' }, { status: 404 });
    return NextResponse.json(checkpoint);
  }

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

/**
 * Attach final rendered-verification evidence to an existing checkpoint.
 *
 * The report lives inside `snapshot.quality` (JSONB) — no schema change, no new
 * column. The server recomputes the snapshot fingerprint itself; the client
 * value is only a cheap optimistic guard. A partial or self-contradictory
 * report is refused, so a checkpoint can never advertise an unfinished pass.
 */
export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'presentations-version-attach', limit: 20, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => ({}));
  const version = Number((body as Record<string, unknown>).version);
  const claimed = String((body as Record<string, unknown>).documentFingerprint ?? '').slice(0, 80);
  if (!Number.isInteger(version) || version < 1) {
    return NextResponse.json({ error: 'A checkpoint version is required.' }, { status: 400 });
  }
  const report = readQuality((body as Record<string, unknown>).quality);
  const issue = persistableReportIssue(report);
  if (issue) return NextResponse.json({ error: issue }, { status: 422 });

  const supabase = createServerSupabaseClient();
  const { data: pres } = await supabase
    .from('presentations')
    .select('id')
    .eq('id', params.id)
    .eq('creator_id', auth.user.id)
    .maybeSingle();
  if (!pres) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  // A presentation can legitimately hold more than one row for a version (the
  // agent commit and a manual checkpoint); the newest is the one to annotate.
  const { data: row } = await supabase
    .from('presentation_versions')
    .select('id,snapshot')
    .eq('presentation_id', params.id)
    .eq('version', version)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!row) return NextResponse.json({ error: 'Version not found.' }, { status: 404 });

  const actual = snapshotFingerprint(row.snapshot);
  if (!claimed || claimed !== actual) {
    return NextResponse.json(
      { error: 'The verification does not describe this checkpoint’s document.' },
      { status: 409 },
    );
  }
  const nextSnapshot = embedQualityReport(row.snapshot, report);
  if (!nextSnapshot) {
    return NextResponse.json({ error: 'The verification could not be attached.' }, { status: 422 });
  }

  const { error } = await supabase
    .from('presentation_versions')
    .update({ snapshot: nextSnapshot })
    .eq('id', row.id)
    .eq('presentation_id', params.id);
  if (error) return NextResponse.json({ error: 'Could not attach verification.' }, { status: 500 });

  return NextResponse.json({ attached: true, version, documentFingerprint: actual });
}

/** Read one checkpoint's attached evidence. Older snapshots return `null`. */
async function readCheckpointQuality(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  presentationId: string,
  version: number,
) {
  const { data: row } = await supabase
    .from('presentation_versions')
    .select('snapshot')
    .eq('presentation_id', presentationId)
    .eq('version', version)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!row) return null;
  const quality = readPersistedQuality(row.snapshot);
  return {
    version,
    quality: quality?.report ?? null,
    documentFingerprint: quality?.documentFingerprint ?? null,
    matchesDocument: quality ? quality.documentFingerprint === snapshotFingerprint(row.snapshot) : false,
  };
}
