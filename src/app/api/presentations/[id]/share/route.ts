import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { migratePresentation } from '@/lib/presentations/schema';
import type { Presentation, ShareRole } from '@/lib/presentations/schema';
import { validatePresentation } from '@/lib/presentations/validator';
import { getSharing, isShareRole, publicShareUrl } from '@/lib/presentations/sharing';
import {
  findActiveShareForPresentation,
  findLatestShareForPresentation,
  insertShare,
  revokeActiveShares,
  revokeShare,
} from '@/lib/presentations/share-repo-server';
import {
  decryptPublicToken,
  encryptPublicToken,
  hashPublicToken,
  newPublicToken,
} from '@/lib/presentations/share-token-server';
import { forwardToTrustedCloud, isDesktopCloudProxyActive } from '@/lib/desktop/cloud-proxy';

export const runtime = 'nodejs';

/**
 * Owner-only sharing controls.
 *
 * GET  returns the current state. The plaintext secret is returned to the
 *      OWNER only (it is decrypted from the share row on the server) so the
 *      owner can copy a link that was published earlier.
 *
 * PUT  updates visibility / role and mints, rotates or revokes the secret.
 *      The secret is NEVER accepted from the client: it is minted here or
 *      recovered from storage, so a forged token cannot be injected through
 *      the owner save path either.
 *
 * Every read and write is scoped by `creator_id = auth.uid()`: an
 * unauthenticated caller gets 401 and a non-owner gets 404 (no existence
 * leak, no IDOR).
 */

interface SharePayload {
  visibility: 'private' | 'link';
  status: 'private' | 'active' | 'revoked';
  linkRole: ShareRole;
  /** Plaintext secret - OWNER ONLY. Never sent to a link holder. */
  token: string | null;
  /** Canonical public URL - OWNER ONLY. */
  url: string | null;
  updatedAt: string;
  revokedAt: string;
}

function payload(args: {
  visibility: 'private' | 'link';
  status: 'private' | 'active' | 'revoked';
  linkRole: ShareRole;
  token: string | null;
  updatedAt: string;
  revokedAt: string;
}): SharePayload {
  return {
    visibility: args.visibility,
    status: args.status,
    linkRole: args.linkRole,
    token: args.token,
    url: args.token ? publicShareUrl(args.token) : null,
    updatedAt: args.updatedAt,
    revokedAt: args.revokedAt,
  };
}

async function ownedDocument(id: string, userId: string) {
  const supabase = createServerSupabaseClient();
  const { data } = await supabase
    .from('presentations')
    .select('id,title,document,version')
    .eq('id', id)
    .eq('creator_id', userId)
    .maybeSingle();
  return data ?? null;
}

export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  if (isDesktopCloudProxyActive()) {
    const proxied = await forwardToTrustedCloud(req, {
      fallbackOnUnreachable: true,
      fallbackOnAuthRejected: true,
      requireAuthToken: true,
    });
    if (proxied) return proxied;
  }
  const row = await ownedDocument(params.id, auth.user.id);
  if (!row) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  let doc: Presentation;
  try {
    doc = migratePresentation(row.document);
  } catch {
    return NextResponse.json({ error: 'Invalid document.' }, { status: 422 });
  }
  const s = getSharing(doc);
  const active = await findActiveShareForPresentation(params.id);
  const token = active ? decryptPublicToken(active.token_cipher) : null;

  if (active && token) {
    return NextResponse.json({
      sharing: payload({
        visibility: 'link',
        status: 'active',
        linkRole: active.link_role,
        token,
        updatedAt: active.updated_at || s.updatedAt || '',
        revokedAt: '',
      }),
    });
  }

  // No live share row: either the deck was never shared (private) or the
  // link was revoked. A legacy deck that still carries its plaintext secret
  // is reported as active so the owner keeps seeing the published link.
  if (s.visibility === 'link' && s.token) {
    return NextResponse.json({
      sharing: payload({
        visibility: 'link',
        status: 'active',
        linkRole: s.linkRole,
        token: s.token,
        updatedAt: s.updatedAt || '',
        revokedAt: '',
      }),
    });
  }

  const last = await findLatestShareForPresentation(params.id);
  return NextResponse.json({
    sharing: payload({
      visibility: 'private',
      status: last && last.status === 'revoked' ? 'revoked' : 'private',
      linkRole: s.linkRole,
      token: null,
      updatedAt: last?.updated_at || s.updatedAt || '',
      revokedAt: last?.revoked_at || s.revokedAt || '',
    }),
  });
}

export async function PUT(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({
    request: req,
    namespace: 'presentations-share',
    limit: 30,
    windowMs: 60_000,
    userId: auth.user.id,
  });
  if (limited.response) return limited.response;
  if (isDesktopCloudProxyActive()) {
    const proxied = await forwardToTrustedCloud(req, {
      fallbackOnUnreachable: true,
      fallbackOnAuthRejected: true,
      requireAuthToken: true,
    });
    if (proxied) return proxied;
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const b = (body ?? {}) as Record<string, unknown>;
  const visibility = b.visibility === 'link' ? 'link' : b.visibility === 'private' ? 'private' : null;
  const linkRole = isShareRole(b.linkRole) ? (b.linkRole as ShareRole) : undefined;
  const regenerate = b.regenerate === true;

  const row = await ownedDocument(params.id, auth.user.id);
  if (!row) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  let doc: Presentation;
  try {
    doc = migratePresentation(row.document);
  } catch {
    return NextResponse.json({ error: 'Invalid document.' }, { status: 422 });
  }
  const current = getSharing(doc);
  const now = new Date().toISOString();

  // ── Disable / revoke ────────────────────────────────────────────────────
  if (visibility === 'private') {
    const revoked = await revokeActiveShares(params.id);
    // The document mirror is the canonical visibility switch: the shared
    // secret is dropped so a legacy lookup can never resurrect the link.
    const { token: _dropped, ...rest } = doc.sharing as Record<string, unknown>;
    void _dropped;
    doc.sharing = {
      ...(rest as typeof doc.sharing),
      visibility: 'private',
      linkRole: linkRole ?? current.linkRole,
      revokedAt: now,
      updatedAt: now,
    };
    const check = validatePresentation(doc);
    if (!check.valid) {
      return NextResponse.json({ error: `Invalid document: ${check.issues[0]?.message ?? 'unknown'}` }, { status: 422 });
    }
    const supabase = createServerSupabaseClient();
    const { error } = await supabase
      .from('presentations')
      .update({ document: doc })
      .eq('id', params.id)
      .eq('creator_id', auth.user.id);
    if (error) return NextResponse.json({ error: 'Could not update sharing.' }, { status: 500 });
    const last = await findLatestShareForPresentation(params.id);
    return NextResponse.json({
      sharing: payload({
        visibility: 'private',
        status: revoked > 0 || last?.status === 'revoked' ? 'revoked' : 'private',
        linkRole: linkRole ?? current.linkRole,
        token: null,
        updatedAt: now,
        revokedAt: now,
      }),
    });
  }

  // ── Enable / regenerate ─────────────────────────────────────────────────
  const role = linkRole ?? current.linkRole;
  const existing = await findActiveShareForPresentation(params.id);

  // A legacy deck (secret still inside the document) is MIGRATED, not
  // rotated: the published link keeps working and the plaintext secret
  // finally leaves the document.
  const legacyToken =
    !existing && !regenerate && current.visibility === 'link' && current.token ? current.token : null;

  let secret = legacyToken ?? newPublicToken();
  let hash = hashPublicToken(secret);
  let share = existing ?? null;

  if (regenerate || !share) {
    // Regeneration: the old row dies first (there can be only one live link
    // per presentation), then the new row is inserted.
    let previous: { id: string; link_role: ShareRole; token_cipher: string } | null = null;
    if (existing) {
      previous = {
        id: existing.id,
        link_role: existing.link_role,
        token_cipher: existing.token_cipher,
      };
      await revokeShare(existing.id);
    }
    share = await insertShare({
      presentationId: params.id,
      tokenHash: hash,
      tokenCipher: encryptPublicToken(secret),
      linkRole: role,
      createdBy: auth.user.id,
    });
    if (!share) {
      // Roll back: put the previous link back so the owner is never left
      // with a half-applied state. The previous secret must be recoverable -
      // if it is not, no rollback is possible and the owner keeps a deck
      // without a live link (which is safe: the share is simply gone).
      const previousToken = previous ? decryptPublicToken(previous.token_cipher) : null;
      if (previous && previousToken) {
        await insertShare({
          presentationId: params.id,
          tokenHash: hashPublicToken(previousToken),
          tokenCipher: previous.token_cipher,
          linkRole: previous.link_role,
          createdBy: auth.user.id,
        });
      }
      return NextResponse.json({ error: 'Could not create the share link.' }, { status: 500 });
    }
  } else {
    // Reusing the live link: only the role can change. The secret NEVER
    // rotates behind the owner's back.
    const supabase = createServerSupabaseClient();
    await supabase.from('presentation_shares').update({ link_role: role }).eq('id', share.id);
    share = { ...share, link_role: role };
  }

  hash = share.token_hash || hash;
  secret = decryptPublicToken(share.token_cipher) ?? secret;

  // The document mirror keeps the canonical visibility + role and points at
  // the share row. The plaintext secret is REMOVED from the document.
  const { token: _dropped, ...rest } = doc.sharing as Record<string, unknown>;
  void _dropped;
  doc.sharing = {
    ...(rest as typeof doc.sharing),
    visibility: 'link',
    linkRole: role,
    tokenHash: hash,
    shareId: share.id,
    revokedAt: '',
    updatedAt: now,
  };
  const check = validatePresentation(doc);
  if (!check.valid) {
    return NextResponse.json({ error: `Invalid document: ${check.issues[0]?.message ?? 'unknown'}` }, { status: 422 });
  }
  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from('presentations')
    .update({ document: doc })
    .eq('id', params.id)
    .eq('creator_id', auth.user.id);
  if (error) return NextResponse.json({ error: 'Could not update sharing.' }, { status: 500 });

  return NextResponse.json({
    sharing: payload({
      visibility: 'link',
      status: 'active',
      linkRole: role,
      token: secret,
      updatedAt: now,
      revokedAt: '',
    }),
  });
}
