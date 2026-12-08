import { NextRequest, NextResponse } from 'next/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { migratePresentation } from '@/lib/presentations/schema';
import { canonicalizeDocumentCode } from '@/lib/presentations/custom-code';
import { validatePresentation } from '@/lib/presentations/validator';
import { canEdit, publicDocument } from '@/lib/presentations/sharing';
import { findSharedPresentation, saveSharedDocument, sharedRole } from '@/lib/presentations/share-server';
import { forwardToTrustedCloud, isDesktopCloudProxyActive } from '@/lib/desktop/cloud-proxy';

export const runtime = 'nodejs';

const MAX_DOC_BYTES = 2_000_000;

/**
 * Token-scoped responses are never cached: the body is the presentation
 * behind a capability URL, and it must stop being served the moment the
 * owner revokes or rotates the link.
 */
const NO_STORE = { 'Cache-Control': 'private, no-store, max-age=0, must-revalidate' };

/**
 * Link-holder access. No login required: the unguessable token IS the
 * credential, validated server-side against the stored secret on every
 * request. Owner identity is never selected, never returned.
 */
export async function GET(req: NextRequest, props: { params: Promise<{ token: string }> }) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  if (isDesktopCloudProxyActive()) {
    const proxied = await forwardToTrustedCloud(req);
    if (proxied) return proxied;
  }
  // Token resolution is the sensitive surface: an anonymous visitor can hit
  // it as often as they like, so it is rate limited per client.
  const limited = await rateLimit({ request: req, namespace: 'shared-read', limit: 120, windowMs: 60_000 });
  if (limited.response) return limited.response;
  const row = await findSharedPresentation(params.token);
  if (!row) return NextResponse.json({ error: 'Not found.' }, { status: 404, headers: NO_STORE });
  return NextResponse.json(
    {
      presentation: {
        id: row.id,
        title: row.title,
        document: publicDocument(row.document),
        version: row.version,
        updated_at: row.updated_at,
      },
      role: sharedRole(row),
    },
    { headers: NO_STORE },
  );
}

export async function PATCH(req: NextRequest, props: { params: Promise<{ token: string }> }) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  if (isDesktopCloudProxyActive()) {
    const proxied = await forwardToTrustedCloud(req);
    if (proxied) return proxied;
  }
  const limited = await rateLimit({ request: req, namespace: 'shared-save', limit: 30, windowMs: 60_000 });
  if (limited.response) return limited.response;

  const row = await findSharedPresentation(params.token);
  if (!row) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  const role = sharedRole(row);
  // Forged edit attempts from view/comment links stop here, server-side.
  if (!canEdit(role)) return NextResponse.json({ error: 'This link does not allow editing.' }, { status: 403 });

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

  let doc;
  try {
    doc = migratePresentation(document);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Invalid document.' }, { status: 422 });
  }
  try {
    canonicalizeDocumentCode(doc);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Invalid custom code.' }, { status: 422 });
  }
  // Link editors own the canvas, never the sharing config or the discussion:
  // both are restored from storage so a forged payload cannot rotate the
  // secret, escalate the role, or rewrite the comment thread.
  doc.sharing = row.document.sharing;
  doc.comments = row.document.comments;
  const check = validatePresentation(doc);
  if (!check.valid) {
    return NextResponse.json({ error: `Invalid document: ${check.issues[0]?.message ?? 'unknown'}` }, { status: 422 });
  }
  const saved = await saveSharedDocument(row, doc, title);
  if (!saved) return NextResponse.json({ error: 'Could not save.' }, { status: 500 });
  return NextResponse.json({ presentation: { id: row.id, title: title ?? row.title, version: saved.version } });
}
