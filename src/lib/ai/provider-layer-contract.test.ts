import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..', '..', '..');

function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), 'utf8');
}

const CHAT_ROUTE = 'src/app/api/ai/chat/route.ts';
const LESSONS_LLM = 'src/lib/lessons/llm.ts';
const MIGRATION = 'supabase/migrations/20261004000002_ai_provider_settings.sql';
const STORE = 'src/lib/ai/store.ts';
const RUNTIME = 'src/lib/ai/runtime.ts';

// Banned preset-id literals (e2e-audit rule) — asserted here so the provider
// layer cannot regress it outside the audit script.
const BANNED_PRESET = /'(low|unstable|medium|stable|high|max)'/;
const BANNED_ASSIGN = /(temperature|top_p|max_tokens)\s*=/;

describe('chat route — provider layer integration contract (static)', () => {
  const src = read(CHAT_ROUTE);

  it('keeps the legacy security contract', () => {
    expect(src).toContain("from '@/lib/ai/resolve-key'");
    expect(src).toContain('resolveAiKey');
    expect(src).toContain('GEMINI_INFERENCE_DEFAULTS');
    expect(src).toContain('originGuard(req)');
    expect(src).toContain('requireAuth()');
    expect(src).toContain('rateLimit(');
    expect(src).toContain('requireWelcomeCompleted');
  });

  it('wires the bounded combo engine', () => {
    expect(src).toContain("from '@/lib/ai/runtime'");
    expect(src).toContain('buildCandidates');
    expect(src).toContain('executeWithCandidates');
  });

  it('does not introduce banned inference-preset literals or assignments', () => {
    expect(src).not.toMatch(BANNED_PRESET);
    expect(src).not.toMatch(BANNED_ASSIGN);
  });
});

describe('lessons/llm — provider layer integration contract (static)', () => {
  const src = read(LESSONS_LLM);

  it('keeps the legacy Gemini resolution markers', () => {
    expect(src).toContain('resolveApiKey');
    expect(src).toContain('process.env.GEMINI_API_KEY');
    expect(src).toContain('getMyGeminiKey');
  });

  it('routes configured requests through runCompletion with legacy fallback intact', () => {
    expect(src).toContain("import('@/lib/ai/runtime')");
    expect(src).toContain('runCompletion');
    expect(src).toContain('candidateModels');
    expect(src).toContain('generateContent?key=');
  });
});

describe('provider settings migration — security contract (static)', () => {
  const src = read(MIGRATION);

  it('locks the key table away from client roles', () => {
    expect(src).toContain('user_ai_connection_keys');
    expect(src).toMatch(/REVOKE ALL[^;]+FROM[^;]+anon/);
    expect(src).toMatch(/REVOKE ALL[^;]+FROM[^;]+authenticated/);
  });

  it('exposes keys only through SECURITY DEFINER RPCs', () => {
    expect(src).toContain('set_my_ai_connection_key');
    expect(src).toContain('get_my_ai_connection_keys');
    expect(src).toContain('clear_my_ai_connection_key');
    expect(src).toContain('get_my_ai_config');
    expect(src).toContain('SECURITY DEFINER');
  });

  it('enforces the documented combo bounds in schema and store', () => {
    expect(src).toContain('ai_combo_items_position_unique');
    expect(src).toContain('ON public.ai_combo_items (combo_id, position)');
    const store = read(STORE);
    expect(store).toContain('MAX_COMBO_ITEMS = 5');
    expect(store).toContain('items.length > MAX_COMBO_ITEMS');
  });
});

describe('store/runtime — key material never crosses the wire (static)', () => {
  it('store reads keys only through the key RPCs, never the secret table', () => {
    const store = read(STORE);
    expect(store).toContain('set_my_ai_connection_key');
    expect(store).toContain('get_my_ai_connection_keys');
    expect(store).toContain('clear_my_ai_connection_key');
    expect(store).toContain('has_key');
    expect(store).not.toMatch(/from\(\s*'user_ai_connection_keys'/);
  });

  it('runtime resolves keys server-side and logs without key material', () => {
    const runtime = read(RUNTIME);
    expect(runtime).toContain('loadConnectionKeys');
    expect(runtime).toMatch(/\[ai:combo\]/);
    expect(runtime).not.toMatch(/apiKey=/);
    expect(runtime).not.toMatch(/key=/);
  });
});

describe('settings API routes — static safety', () => {
  const routes = [
    'src/app/api/ai/providers/route.ts',
    'src/app/api/ai/providers/[id]/route.ts',
    'src/app/api/ai/providers/test/route.ts',
    'src/app/api/ai/models/route.ts',
    'src/app/api/ai/models/[id]/route.ts',
    'src/app/api/ai/combos/route.ts',
    'src/app/api/ai/combos/[id]/route.ts',
    'src/app/api/ai/preferences/route.ts',
  ];

  it('contains no banned preset literals (e2e-audit parity)', () => {
    for (const route of routes) {
      expect(read(route), route).not.toMatch(BANNED_PRESET);
    }
  });

  it('authenticates before touching configuration', () => {
    for (const route of routes) {
      const src = read(route);
      expect(src, route).toContain('originGuard(req)');
      expect(src, route).toContain('requireAuth()');
      expect(src, route).toContain('rateLimit(');
    }
  });
});
