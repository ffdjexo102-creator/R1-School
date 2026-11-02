/**
 * Server-side probe for the optional AI Tutor metadata columns
 * (migration 20260811000002: ai_conversations.model_name / persona /
 * power_mode / metadata, ai_messages.metadata).
 *
 * The browser never sends these queries directly: a missing column makes
 * PostgREST answer 400 (42703), which would surface as a failed request in
 * DevTools on every page load. Instead the client asks /api/ai-tutor/capabilities
 * once and the data layer falls back to the base schema. When the migration is
 * applied the probe flips to true automatically (short TTL re-check).
 */

import { getSupabasePublicConfig } from '@/lib/supabase/public-config';

const CONVERSATION_META_COLUMNS = 'model_name,persona,power_mode,metadata';
const MESSAGE_META_COLUMNS = 'metadata';
const CACHE_TTL_MS = 5 * 60 * 1000;

interface CacheEntry {
  value: boolean;
  at: number;
}

let cache: CacheEntry | null = null;

/** True when the columns resolve (any HTTP 2xx), false on 4xx/5xx (42703 → 400). */
async function probeTable(table: string, columns: string): Promise<boolean> {
  const { url, anonKey } = getSupabasePublicConfig();
  if (!url || !anonKey) return false;
  const res = await fetch(
    `${url}/rest/v1/${table}?select=${encodeURIComponent(columns)}&limit=1`,
    {
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      cache: 'no-store',
    }
  );
  return res.ok;
}

export async function probeTutorMetadataSupport(): Promise<boolean> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.value;
  let value = false;
  try {
    const [conversations, messages] = await Promise.all([
      probeTable('ai_conversations', CONVERSATION_META_COLUMNS),
      probeTable('ai_messages', MESSAGE_META_COLUMNS),
    ]);
    value = conversations && messages;
  } catch {
    value = false;
  }
  cache = { value, at: Date.now() };
  return value;
}

/** Test hook only — clears the in-process cache. */
export function resetTutorCapabilitiesCache(): void {
  cache = null;
}
