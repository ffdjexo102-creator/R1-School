// R1 Presentation Studio: server-side link-sharing access ����������������
// Shared exclusively by the /api/shared/* routes and the public viewer.
//
// Two resolution paths, in order:
//
//   1. Hashed (current): the secret is hashed with the server key and looked
//      up in `presentation_shares` (status = 'active'). The plaintext secret
//      is never stored, and a revoked row simply stops matching.
//
//   2. Legacy (pre-migration decks): the secret is still inside the
//      document JSONB, so it is looked up there and re-validated in JS.
//
// In BOTH cases the check happens server-side with the service client: the
// token is a capability, so it must never depend on RLS alone. Returned rows
// deliberately exclude creator_id and any owner identity: link holders learn
// the content, never who owns it.

import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { migratePresentation } from './schema';
import type { Presentation, ShareRole } from './schema';
import { getSharing, isValidShareToken } from './sharing';
import { findActiveShareByTokenHash } from './share-repo-server';
import { hashPublicToken, isPublicTokenShape } from './share-token-server';

export interface SharedRow {
  id: string;
  title: string;
  document: Presentation;
  theme: unknown;
  version: number;
  updated_at: string;
  /** Role granted by the share row (hashed links) or the document (legacy). */
  role?: ShareRole;
}

interface PresentationRow {
  id: string;
  title: string;
  document: Presentation;
  theme: unknown;
  version: number;
  updated_at: string;
}

function shape(row: PresentationRow): SharedRow {
  return {
    id: row.id,
    title: row.title,
    document: row.document,
    theme: row.theme,
    version: row.version,
    updated_at: row.updated_at,
  };
}

/** Load one presentation by id with the service client. */
async function loadPresentation(id: string): Promise<PresentationRow | null> {
  const supabase = createServiceSupabaseClient();
  const { data, error } = await supabase
    .from('presentations')
    .select('id,title,document,theme,version,updated_at')
    .eq('id', id)
    .maybeSingle();
  if (error || !data) return null;
  let document: Presentation;
  try {
    document = migratePresentation(data.document);
  } catch {
    return null;
  }
  return {
    id: data.id as string,
    title: data.title as string,
    document,
    theme: data.theme,
    version: data.version as number,
    updated_at: data.updated_at as string,
  };
}

/**
 * Load a link-shared presentation by token. Null when the token is unknown,
 * malformed, revoked or points at a deck that is no longer shared.
 */
export async function findSharedPresentation(token: string): Promise<SharedRow | null> {
  if (typeof token !== 'string' || token.length < 16 || token.length > 128) return null;

  // ── 1. Current (hashed) shares ────────────────────────────────────────
  if (isPublicTokenShape(token)) {
    const share = await findActiveShareByTokenHash(hashPublicToken(token));
    if (share) {
      const row = await loadPresentation(share.presentation_id);
      if (!row) return null;
      const s = getSharing(row.document);
      // Defense in depth: the row says "active", but the document is the
      // canonical visibility switch. A deck turned private out of band must
      // stop being served even if a share row survived.
      if (s.visibility !== 'link') return null;
      // If the document pins a hash, it must be this one.
      if (s.tokenHash && s.tokenHash !== share.token_hash) return null;
      return { ...shape(row), role: share.link_role };
    }
  }

  // ── 2. Legacy shares (secret still inside the document) ───────────────
  const supabase = createServiceSupabaseClient();
  const { data, error } = await supabase
    .from('presentations')
    .select('id,title,document,theme,version,updated_at')
    .filter('document->sharing->>token', 'eq', token)
    .maybeSingle();
  if (error || !data) return null;
  let document: Presentation;
  try {
    document = migratePresentation(data.document);
  } catch {
    return null;
  }
  // Defense in depth: the filter matched the secret, but visibility is
  // re-checked here so a stale index/row can never serve a private deck.
  if (!isValidShareToken(document, token)) return null;
  return shape({
    id: data.id as string,
    title: data.title as string,
    document,
    theme: data.theme,
    version: data.version as number,
    updated_at: data.updated_at as string,
  });
}

/** The role attached to a validated shared row. */
export function sharedRole(row: SharedRow): ShareRole {
  if (row.role) return row.role;
  return getSharing(row.document).linkRole;
}

/** Persist a link-holder document write (sharing + comments always preserved). */
export async function saveSharedDocument(row: SharedRow, doc: Presentation, title?: string): Promise<{ version: number } | null> {
  const supabase = createServiceSupabaseClient();
  // One atomic UPDATE: document, theme and the version bump land together.
  // The previous version bump was a second, separate UPDATE — a failure or
  // interleaving between the two left the row saved but un-versioned, which
  // desynchronised every optimistic writer of that deck. Last-write-wins is
  // unchanged for shared editing; only the write is made atomic.
  const { data: fresh } = await supabase
    .from('presentations')
    .select('version')
    .eq('id', row.id)
    .maybeSingle();
  const nextVersion = Number(fresh?.version ?? row.version ?? 1) + 1;
  const { data, error } = await supabase
    .from('presentations')
    .update({ document: doc, theme: doc.theme, ...(title ? { title } : {}), version: nextVersion })
    .eq('id', row.id)
    .select('id,version')
    .maybeSingle();
  if (error || !data) return null;
  return { version: Number(data.version ?? nextVersion) };
}
