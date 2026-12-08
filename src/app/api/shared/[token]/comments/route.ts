import { NextRequest, NextResponse } from 'next/server';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { appendComment, buildComment, canComment } from '@/lib/presentations/sharing';
import { findSharedPresentation, sharedRole } from '@/lib/presentations/share-server';
import { forwardToTrustedCloud, isDesktopCloudProxyActive } from '@/lib/desktop/cloud-proxy';

export const runtime = 'nodejs';

/** Read the discussion (any valid link). Post (comment/edit links only). */
export async function GET(req: NextRequest, props: { params: Promise<{ token: string }> }) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  if (isDesktopCloudProxyActive()) {
    const proxied = await forwardToTrustedCloud(req);
    if (proxied) return proxied;
  }
  const row = await findSharedPresentation(params.token);
  if (!row) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  return NextResponse.json({ comments: row.document.comments ?? [], role: sharedRole(row) });
}

export async function POST(req: NextRequest, props: { params: Promise<{ token: string }> }) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  if (isDesktopCloudProxyActive()) {
    const proxied = await forwardToTrustedCloud(req);
    if (proxied) return proxied;
  }
  const limited = await rateLimit({ request: req, namespace: 'shared-comments', limit: 20, windowMs: 60_000 });
  if (limited.response) return limited.response;

  const row = await findSharedPresentation(params.token);
  if (!row) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  const role = sharedRole(row);
  if (!canComment(role)) return NextResponse.json({ error: 'This link does not allow commenting.' }, { status: 403 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const b = (body ?? {}) as Record<string, unknown>;
  const built = buildComment({ body: b.body, author: b.author, slideId: b.slideId }, null);
  if (!built.comment) return NextResponse.json({ error: built.error ?? 'Invalid comment.' }, { status: 400 });

  const supabase = createServiceSupabaseClient();
  const comments = appendComment(row.document.comments ?? [], built.comment);
  const { error } = await supabase
    .from('presentations')
    .update({ document: { ...row.document, comments } })
    .eq('id', row.id);
  if (error) return NextResponse.json({ error: 'Could not save comment.' }, { status: 500 });
  return NextResponse.json({ comment: built.comment }, { status: 201 });
}
