import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { migratePresentation } from '@/lib/presentations/schema';
import { canonicalizeDocumentCode } from '@/lib/presentations/custom-code';
import { validatePresentation } from '@/lib/presentations/validator';

export const runtime = 'nodejs';

const MAX_DOC_BYTES = 2_000_000;

async function owned(id: string, userId: string) {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('presentations')
    .select('id,title,document,theme,version,updated_at')
    .eq('id', id)
    .eq('creator_id', userId)
    .maybeSingle();
  if (error || !data) return null;
  return data;
}

export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const row = await owned(params.id, auth.user.id);
  if (!row) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  return NextResponse.json({ presentation: row });
}

export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'presentations-save', limit: 60, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const raw = await req.text();
  if (raw.length > MAX_DOC_BYTES) {
    return NextResponse.json({ error: 'Document is too large (max 2 MB).' }, { status: 413 });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const document = (body as Record<string, unknown>).document;
  const title = typeof (body as Record<string, unknown>).title === 'string'
    ? String((body as Record<string, unknown>).title).slice(0, 300)
    : undefined;

  // The link secret is minted/rotated exclusively by the share endpoint: a
  // document arriving here can never inject or rotate a token. Preserve the
  // stored sharing block (secret + config) across ordinary saves.
  const supabaseRead = createServerSupabaseClient();
  const { data: current } = await supabaseRead
    .from('presentations')
    .select('document')
    .eq('id', params.id)
    .eq('creator_id', auth.user.id)
    .maybeSingle();
  if (!current) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  let doc;
  try {
    doc = migratePresentation(document);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Invalid document.' }, { status: 422 });
  }
  try {
    const stored = migratePresentation(current.document);
    doc.sharing = stored.sharing;
  } catch {
    // Stored document unreadable: keep the incoming sharing block but drop
    // any token it claims — secrets are never accepted from the client.
    if (doc.sharing && typeof doc.sharing === 'object' && 'token' in (doc.sharing as Record<string, unknown>)) {
      const { token: _dropped, ...rest } = doc.sharing as Record<string, unknown>;
      void _dropped;
      doc.sharing = rest as typeof doc.sharing;
    }
  }
  // A document can arrive from outside the command layer (API write, import),
  // so authored custom code is put through the same sanitizer here. Otherwise
  // the validator would reject the whole write as "not in sanitized form".
  try {
    canonicalizeDocumentCode(doc);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Invalid custom code.' }, { status: 422 });
  }
  const check = validatePresentation(doc);
  if (!check.valid) {
    return NextResponse.json({ error: `Invalid document: ${check.issues[0]?.message ?? 'unknown'}`, issues: check.issues.slice(0, 5) }, { status: 422 });
  }

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('presentations')
    .update({ document: doc, theme: doc.theme, ...(title ? { title } : {}) })
    .eq('id', params.id)
    .eq('creator_id', auth.user.id)
    .select('id,title,version,updated_at')
    .single();
  if (error || !data) return NextResponse.json({ error: 'Could not save.' }, { status: 500 });

  // Bump version counter (monotonic, cheap).
  await supabase
    .from('presentations')
    .update({ version: (data.version ?? 1) + 1 })
    .eq('id', params.id)
    .eq('creator_id', auth.user.id);

  return NextResponse.json({ presentation: { ...data, version: (data.version ?? 1) + 1 } });
}

export async function DELETE(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from('presentations')
    .delete()
    .eq('id', params.id)
    .eq('creator_id', auth.user.id);
  if (error) return NextResponse.json({ error: 'Could not delete.' }, { status: 500 });
  return NextResponse.json({ ok: true });
}
