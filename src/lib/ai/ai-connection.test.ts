import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..', '..', '..');

function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), 'utf8');
}

const CONNECT_ROUTE = 'src/app/api/ai/connect/route.ts';
const MIDDLEWARE = 'src/middleware.ts';
const MIGRATION = 'supabase/migrations/20260816000001_ai_key_connection.sql';
const MIGRATION_GEMINI = 'supabase/migrations/20260822000000_gemini_key_connection.sql';
const KEY_STORE = 'src/lib/ai/key-store.ts';
const PROBE = 'src/lib/ai/gemini.ts';

describe('/api/ai/connect — route security contract (static)', () => {
  const src = read(CONNECT_ROUTE);

  it('runs originGuard before anything else', () => {
    expect(src).toContain('originGuard(req)');
  });

  it('requires authentication (server-side identity)', () => {
    expect(src).toContain('requireAuth()');
    expect(src).not.toMatch(/body\s*\.\s*user_?id/i);
    expect(src).not.toMatch(/p_user_id/);
  });

  it('is rate limited per user with a bounded window (raised from 5 to 12 to prevent 429 storm during connect)', () => {
    expect(src).toContain("namespace: 'ai-connect'");
    expect(src).toContain('limit: 12');
    expect(src).toContain('userId: auth.user.id');
  });

  it('never echoes raw upstream provider errors', () => {
    expect(src).not.toMatch(/parsedErr|errorText|geminiRes\.text/);
    expect(src).toContain("Unable to connect. Please check your API key and try again.");
    expect(src).toContain('apiError(err');
  });

  it('never returns key material in a response', () => {
    expect(src).not.toMatch(/NextResponse\.json\(\{[^}]*apiKey/);
    expect(src).toContain('connected: await hasMyGeminiKey()');
  });

  it('derives ownership from the authenticated session (RPCs, no table access)', () => {
    expect(src).toContain("from '@/lib/ai/key-store'");
    expect(src).toMatch(/hasMyGeminiKey|hasMyAiKey/);
  });
});

describe('key-store — server-only, silent degradation, no logging of keys', () => {
  const src = read(KEY_STORE);

  it('talks only to SECURITY DEFINER RPCs, never to the table', () => {
    expect(src).toContain("has_my_gemini_key");
    expect(src).toContain("save_my_gemini_key");
    expect(src).toContain("get_my_gemini_key");
    expect(src).toContain("clear_my_gemini_key");
    expect(src).not.toMatch(/from\('user_ai_keys'\)/);
  });

  it('never logs key material, never persists client-side, never returns on error', () => {
    expect(src).not.toMatch(/localStorage\s*[.\[]|sessionStorage\s*[.\[]/);
    expect(src).toContain('catch (err: unknown)');
    expect(src).toMatch(/console\.error\(\s*`\[key-store\] save_my_gemini_key RPC failed/);
    const logLines = src.match(/console\.(log|error)\([^)]*\)/g) ?? [];
    for (const line of logLines) {
      expect(line).not.toMatch(/apiKey|p_api_key/);
      // Ensure no key interpolation — we log error.code/message only
      expect(line).not.toMatch(/p_gemini_api_key/);
    }
  });
});

describe('gemini-probe — shared, sanitized', () => {
  const src = read(PROBE);

  it('is used by BOTH the staff test-key route and the student connect route', () => {
    expect(read('src/app/api/ai/test-key/route.ts')).toContain(
      "probeGeminiKey",
    );
    expect(read(CONNECT_ROUTE)).toContain("probeGeminiKey");
  });

  it('returns only {ok,status} and never the upstream body', () => {
    expect(src).toContain('return { ok: true');
    expect(src).not.toMatch(/return.*parsedErr/);
    expect(src).toMatch(/console\.error\(/);
  });
});

describe('middleware + guard — Connect-AI gate before Welcome gate', () => {
  it('imports and applies resolveAiConnected before resolveWelcomeCompleted', () => {
    const src = read(MIDDLEWARE);
    expect(src).toContain('resolveAiConnected');
    const aiGate = src.indexOf('resolveAiConnected(user.id, supabase)');
    const welcomeGate = src.indexOf('resolveWelcomeCompleted(user.id, supabase)');
    expect(aiGate).toBeGreaterThan(-1);
    expect(welcomeGate).toBeGreaterThan(aiGate);
    expect(src).toContain("new URL('/connect-ai', request.url)");
  });

  it('guard exposes isConnectAiPath and /connect-ai is NOT welcome-gated', () => {
    const guard = read('src/lib/r1/guard.ts');
    expect(guard).toContain("export const CONNECT_AI_PATH = '/connect-ai'");
    const prefixList = guard.slice(
      guard.indexOf('WELCOME_GATED_PREFIXES = ['),
      guard.indexOf('] as const'),
    );
    expect(prefixList).not.toContain('/connect-ai');
  });

  it('AppShell renders /connect-ai as a bare page (pre-welcome, no sidebar)', () => {
    const app = read('src/components/layout/AppShell.tsx');
    expect(app).toContain("pathname === '/welcome' || pathname === '/connect-ai'");
  });
});

describe('migration 20260816000001 — server-only key storage', () => {
  const src = read(MIGRATION);

  it('creates user_ai_keys with RLS and NO direct grants', () => {
    expect(src).toContain('CREATE TABLE IF NOT EXISTS public.user_ai_keys');
    expect(src).toContain('ENABLE ROW LEVEL SECURITY');
    expect(src).toContain('REVOKE ALL ON public.user_ai_keys FROM PUBLIC, anon, authenticated');
  });

  it('exposes access only via SECURITY DEFINER RPCs keyed to auth.uid()', () => {
    expect(src).toContain('public.has_my_ai_key()');
    expect(src).toContain('public.save_my_ai_key(p_api_key TEXT)');
    expect(src).toContain('public.get_my_ai_key()');
    expect(src).toContain('public.clear_my_ai_key()');
    expect(src).toContain('SECURITY DEFINER');
    expect(src).toContain('SET search_path = public, pg_temp');
    expect(src).toContain('auth.uid()');
    expect(src).not.toContain('p_user_id');
  });

  it('grants EXECUTE to authenticated only — never anon/PUBLIC', () => {
    expect(src).toContain('REVOKE ALL ON FUNCTION public.has_my_ai_key() FROM PUBLIC');
    expect(src).toContain('GRANT EXECUTE ON FUNCTION public.has_my_ai_key() TO authenticated');
    expect(src).toContain('GRANT EXECUTE ON FUNCTION public.save_my_ai_key(TEXT) TO authenticated');
    expect(src).toContain('GRANT EXECUTE ON FUNCTION public.get_my_ai_key() TO authenticated');
    expect(src).toContain('GRANT EXECUTE ON FUNCTION public.clear_my_ai_key() TO authenticated');
  });

  it('validates key format server-side before storing', () => {
    expect(src).toContain("p_api_key NOT LIKE 'nvapi-%'");
    expect(src).toContain('char_length(p_api_key) < 15');
    expect(src).toContain('char_length(p_api_key) > 200');
  });
});

describe('migration 20260822000000 — Gemini key format', () => {
  const src = read(MIGRATION_GEMINI);

  it('renames api_key to gemini_api_key and creates Gemini RPCs', () => {
    expect(src).toContain('gemini_api_key');
    expect(src).toContain('has_my_gemini_key');
    expect(src).toContain('save_my_gemini_key');
    expect(src).toContain('get_my_gemini_key');
    expect(src).toContain('SECURITY DEFINER');
    expect(src).toContain('auth.uid()');
  });

  it('hardens grants: no anonymous EXECUTE on any Gemini RPC', () => {
    expect(src).toContain('REVOKE ALL ON FUNCTION public.save_my_gemini_key(TEXT) FROM PUBLIC, anon');
    expect(src).toContain('GRANT EXECUTE ON FUNCTION public.save_my_gemini_key(TEXT) TO authenticated');
    expect(src).toContain('REVOKE ALL ON FUNCTION public.has_my_gemini_key() FROM PUBLIC, anon');
    expect(src).toContain('GRANT EXECUTE ON FUNCTION public.has_my_gemini_key() TO authenticated');
    expect(src).toContain('REVOKE ALL ON FUNCTION public.get_my_gemini_key() FROM PUBLIC, anon');
    expect(src).toContain('REVOKE ALL ON FUNCTION public.clear_my_gemini_key() FROM PUBLIC, anon');
  });

  it('validates gemini key length 15-200 without hard-coded prefix', () => {
    expect(src).toContain('char_length(v_key) < 15');
    expect(src).toContain('char_length(v_key) > 200');
    expect(src).not.toContain("LIKE 'sk-or-v1-%'");
  });
});

describe('chat + lessons routes resolve the key server-side via Gemini (P1-03 centralized)', () => {
  it('central resolver exists with documented BYO → Admin → ENV → client precedence', () => {
    const src = read('src/lib/ai/resolve-key.ts');
    expect(src).toContain('export async function resolveAiKey');
    expect(src).toContain('BYO user key');
    expect(src).toContain('Admin provider registry');
    expect(src).toContain('Environment');
    // Must contain all three sources in correct order
    const byoIdx = src.indexOf('getMyGeminiKey');
    const adminIdx = src.indexOf('getActiveProviderConfig');
    const envIdx = src.indexOf('process.env.GEMINI_API_KEY');
    expect(byoIdx).toBeGreaterThan(-1);
    expect(adminIdx).toBeGreaterThan(byoIdx);
    expect(envIdx).toBeGreaterThan(adminIdx);
    expect(src).toContain('process.env.GEMINI_API_KEY');
    expect(src).toContain('(await getMyGeminiKey');
  });

  it('chat route delegates to centralized resolveAiKey (no duplicate chain)', () => {
    const src = read('src/app/api/ai/chat/route.ts');
    expect(src).toContain('resolveAiKey');
    expect(src).toContain("from '@/lib/ai/resolve-key'");
    // Must NOT contain its own duplicate key chain (direct env+B Y O inline)
    const hasInlineChain = src.includes("process.env.GEMINI_API_KEY") && src.includes("getMyGeminiKey");
    expect(hasInlineChain).toBe(false);
  });

  it('lessons llm.ts resolveApiKey delegates to centralized resolver (keeps wrapper)', () => {
    const src = read('src/lib/lessons/llm.ts');
    expect(src).toContain('export async function resolveApiKey');
    expect(src).toContain('resolveAiKey');
    expect(src).toContain("from '@/lib/ai/resolve-key'");
    // Legacy markers kept for backward compat (see comments)
    expect(src).toContain('process.env.GEMINI_API_KEY');
  });

  it('no client module imports the server-side key store', () => {
    const clientFiles = [
      'src/lib/supabase/lessons.ts',
      'src/lib/supabase/social.ts',
      'src/lib/ai/gemini.ts',
    ];
    for (const rel of clientFiles) {
      expect(read(rel)).not.toMatch(/key-store/);
    }
  });
});
