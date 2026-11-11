// R1 Presentation Studio: persistence for public share links (SERVER ONLY)
// ---------------------------------------------------------------------------
// Thin, explicit data access for the `presentation_shares` table created by
// supabase/migrations/20261110000000_presentation_public_shares.sql.
//
// Everything here runs with the service-role client, so every function is
// called ONLY from a route handler that has already established ownership
// (owner routes) or validated the public secret (public routes). The RLS
// policies on the table stay owner-only - no anonymous policy is created and
// no policy is disabled anywhere in this module.

import { createServiceSupabaseClient } from '@/lib/supabase/server';
import type { ShareRole } from './schema';

export type ShareStatus = 'active' | 'revoked';

export interface ShareRecord {
  id: string;
  presentation_id: string;
  token_hash: string;
  token_cipher: string;
  link_role: ShareRole;
  status: ShareStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  revoked_at: string | null;
}

const COLUMNS =
  'id,presentation_id,token_hash,token_cipher,link_role,status,created_by,created_at,updated_at,revoked_at';

function asRole(value: unknown): ShareRole {
  return value === 'comment' || value === 'edit' ? value : 'view';
}

function toRecord(row: unknown): ShareRecord | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.presentation_id !== 'string') return null;
  return {
    id: r.id,
    presentation_id: r.presentation_id,
    token_hash: String(r.token_hash ?? ''),
    token_cipher: String(r.token_cipher ?? ''),
    link_role: asRole(r.link_role),
    status: r.status === 'revoked' ? 'revoked' : 'active',
    created_by: typeof r.created_by === 'string' ? r.created_by : null,
    created_at: String(r.created_at ?? ''),
    updated_at: String(r.updated_at ?? ''),
    revoked_at: typeof r.revoked_at === 'string' ? r.revoked_at : null,
  };
}

/** The live share row for a secret, or null when it is unknown or revoked. */
export async function findActiveShareByTokenHash(tokenHash: string): Promise<ShareRecord | null> {
  if (!tokenHash) return null;
  const supabase = createServiceSupabaseClient();
  const { data, error } = await supabase
    .from('presentation_shares')
    .select(COLUMNS)
    .eq('token_hash', tokenHash)
    .eq('status', 'active')
    .maybeSingle();
  if (error || !data) return null;
  return toRecord(data);
}

/** The live share row of a presentation (there is at most one). */
export async function findActiveShareForPresentation(presentationId: string): Promise<ShareRecord | null> {
  if (!presentationId) return null;
  const supabase = createServiceSupabaseClient();
  const { data, error } = await supabase
    .from('presentation_shares')
    .select(COLUMNS)
    .eq('presentation_id', presentationId)
    .eq('status', 'active')
    .maybeSingle();
  if (error || !data) return null;
  return toRecord(data);
}

/** The most recent share row of a presentation, live or revoked. */
export async function findLatestShareForPresentation(presentationId: string): Promise<ShareRecord | null> {
  if (!presentationId) return null;
  const supabase = createServiceSupabaseClient();
  const { data, error } = await supabase
    .from('presentation_shares')
    .select(COLUMNS)
    .eq('presentation_id', presentationId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  return toRecord(data);
}

/** Insert a brand new live share row. */
export async function insertShare(input: {
  presentationId: string;
  tokenHash: string;
  tokenCipher: string;
  linkRole: ShareRole;
  createdBy: string | null;
}): Promise<ShareRecord | null> {
  const supabase = createServiceSupabaseClient();
  const { data, error } = await supabase
    .from('presentation_shares')
    .insert({
      presentation_id: input.presentationId,
      token_hash: input.tokenHash,
      token_cipher: input.tokenCipher,
      link_role: input.linkRole,
      status: 'active',
      created_by: input.createdBy,
    })
    .select(COLUMNS)
    .single();
  if (error || !data) return null;
  return toRecord(data);
}

/** Revoke one share row. Idempotent. */
export async function revokeShare(id: string): Promise<boolean> {
  if (!id) return false;
  const supabase = createServiceSupabaseClient();
  const { error } = await supabase
    .from('presentation_shares')
    .update({ status: 'revoked', revoked_at: new Date().toISOString() })
    .eq('id', id)
    .eq('status', 'active');
  return !error;
}

/** Revoke every live share row of a presentation. Returns how many died. */
export async function revokeActiveShares(presentationId: string): Promise<number> {
  if (!presentationId) return 0;
  const supabase = createServiceSupabaseClient();
  const { data, error } = await supabase
    .from('presentation_shares')
    .update({ status: 'revoked', revoked_at: new Date().toISOString() })
    .eq('presentation_id', presentationId)
    .eq('status', 'active')
    .select('id');
  if (error || !data) return 0;
  return Array.isArray(data) ? data.length : 0;
}

/** Delete a share row (used to roll back a failed activation). */
export async function deleteShare(id: string): Promise<boolean> {
  if (!id) return false;
  const supabase = createServiceSupabaseClient();
  const { error } = await supabase.from('presentation_shares').delete().eq('id', id);
  return !error;
}
