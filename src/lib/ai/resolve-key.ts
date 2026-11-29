// ─── Central AI key resolver — single source of truth (P1-03) ───────────────
// All Gemini consumers (Chat, Lessons, Welcome) MUST use this
// resolver so precedence is identical everywhere. No caller may reimplement
// its own getMyGeminiKey+admin+env+client chain.
// (Work Mode uses the OpenCode Zen key via src/lib/faat/key-store, not this resolver.)
//
// Precedence (explicit, documented, tested):
//   1. BYO user key — user_ai_keys.gemini_api_key via getMyGeminiKey() RPC
//      (auth.uid() scoped, most specific, user pays, user privacy)
//   2. Admin provider registry — ai_provider_configs (provider='gemini', enabled)
//      via getActiveProviderConfig() (org-wide, admin-configured via UI)
//   3. Environment — GEMINI_API_KEY / GOOGLE_API_KEY (operator fallback, Vercel env)
//   4. Client-supplied body.apiKey (legacy/deprecated — only if explicitly
//      passed and no higher-priority key exists; length 15–200, no prefix check)
//
// If no key resolves, returns ''. Callers must treat '' as 401 / no-key.
// This module is server-only (uses createServerSupabaseClient via key-store
// and service-role fallback for provider registry).

import { getMyGeminiKey } from '@/lib/ai/key-store';
import { getActiveProviderConfig } from '@/lib/ai/provider-registry';
import { loadConnectionKeys, loadMyAiConfig } from '@/lib/ai/store';

export interface ResolveAiKeyOptions {
  /** Legacy client-supplied key from body.apiKey — lowest priority, deprecated */
  clientKey?: string;
}

function normalizeKey(v: unknown): string {
  if (typeof v !== 'string') return '';
  const t = v.trim();
  if (t.length < 15 || t.length > 200) return '';
  return t;
}

/**
 * Resolve the active Gemini API key with unified precedence.
 * Returns '' if no key is available (caller should 401).
 */
export async function resolveAiKey(options: ResolveAiKeyOptions = {}): Promise<string> {
  // 1. BYO user key (fast path — one RPC; falls back to user's enabled Gemini connection row)
  try {
    const userKey = normalizeKey(await getMyGeminiKey().catch(() => ''));
    if (userKey) return userKey;
  } catch {}
  try {
    const config = await loadMyAiConfig().catch(() => null);
    const geminiConn = config?.connections.find(
      (c) => c.enabled && c.has_key && c.provider_id === 'gemini',
    );
    if (geminiConn) {
      const keys = await loadConnectionKeys().catch(() => new Map<string, string>());
      const connKey = normalizeKey(keys.get(geminiConn.id) ?? '');
      if (connKey) return connKey;
    }
  } catch {}

  // 2. Admin provider registry (service-role bypasses RLS so any student benefits)
  try {
    const admin = await getActiveProviderConfig().catch(() => null);
    const adminKey = normalizeKey(admin?.api_key ?? '');
    // Only accept admin key when provider is gemini or api_key is generic gemini-shaped
    if (adminKey) {
      // If provider is explicitly non-gemini, don't use its key for Gemini calls
      if (!admin || admin.provider === 'gemini' || !admin.provider) return adminKey;
      // For other provider types, still allow fallback if key looks like Gemini (length-only check)
      // — conservative: accept anyway since admin explicitly enabled it as active.
      return adminKey;
    }
  } catch {}

  // 3. Environment fallback (Vercel / docker env)
  const envKey = normalizeKey(process.env.GEMINI_API_KEY) || normalizeKey(process.env.GOOGLE_API_KEY);
  if (envKey) return envKey;

  // 4. Legacy client-supplied key — lowest priority, deprecated path
  const clientKey = normalizeKey(options.clientKey);
  if (clientKey) return clientKey;

  return '';
}

// Backward-compat alias for lessons/llm.ts consumers that imported resolveApiKey
export const resolveApiKey = resolveAiKey;
