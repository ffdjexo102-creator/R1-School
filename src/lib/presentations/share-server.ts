// ─── R1 Presentation Studio: server-side link-sharing access ────────────────
// Shared exclusively by the /api/shared/* routes. Token lookup uses the
// service client (bypasses RLS) and then validates the secret + visibility in
// JS — the token is a capability, so the check must never depend on RLS
// alone. Returned rows deliberately exclude creator_id and any owner
// identity: link holders learn the content, never who owns it.

import { createServiceSupabaseClient } from '@/lib/supabase/server';
import { migratePresentation } from './schema';
import type { Presentation, ShareRole } from './schema';
import { getSharing, isValidShareToken } from './sharing';

export interface SharedRow {
  id: string;
  title: string;
  document: Presentation;
  theme: unknown;
  version: number;
  updated_at: string;
}

/** Load a link-shared presentation by token. Null when missing/disabled. */
export async function findSharedPresentation(token: string): Promise<SharedRow | null> {
  if (typeof token !== 'string' || token.length < 16 || token.length > 128) return null;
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
  return {
    id: data.id as string,
    title: data.title as string,
    document,
    theme: data.theme,
    version: data.version as number,
    updated_at: data.updated_at as string,
  };
}

/** The role attached to a validated shared row. */
export function sharedRole(row: SharedRow): ShareRole {
  return getSharing(row.document).linkRole;
}

/** Persist a link-holder document write (sharing + comments always preserved). */
export async function saveSharedDocument(row: SharedRow, doc: Presentation, title?: string): Promise<{ version: number } | null> {
  const supabase = createServiceSupabaseClient();
  const { data, error } = await supabase
    .from('presentations')
    .update({ document: doc, theme: doc.theme, ...(title ? { title } : {}) })
    .eq('id', row.id)
    .select('id,version')
    .single();
  if (error || !data) return null;
  const version = (data.version ?? row.version ?? 1) + 1;
  await supabase.from('presentations').update({ version }).eq('id', row.id);
  return { version };
}
