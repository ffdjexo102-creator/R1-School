import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const state = vi.hoisted(() => ({
  authOk: true,
  probeGemini: { ok: true, status: 200 as number, reason: undefined as undefined | 'invalid_key' | 'rate_limited' | 'not_found' | 'transient' | 'unknown' },
  hasGeminiKey: false,
  saveGeminiOk: true,
  hasProviderConn: false,
  syncResult: { connectionId: 'conn-1', modelId: 'openai/gpt-4o-mini' } as { connectionId: string; modelId?: string } | null,
  testConnResult: { ok: true, providerId: 'openrouter', latencyMs: 12, message: 'Connection verified.', modelsAvailable: 1 } as any,
}));

vi.mock('@/lib/auth/origin', () => ({ originGuard: vi.fn(() => null) }));
vi.mock('@/lib/auth/rbac', () => ({
  requireAuth: vi.fn(async () =>
    state.authOk
      ? { ok: true as const, user: { id: 'student-1' } }
      : { ok: false as const, response: new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 }) },
  ),
}));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ response: null })) }));
vi.mock('@/lib/r1/guard', () => ({ resolveWelcomeCompleted: vi.fn(async () => false) }));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: vi.fn(() => ({})) }));
vi.mock('@/lib/ai/gemini', () => ({
  probeGeminiKey: vi.fn(async () => state.probeGemini),
}));
vi.mock('@/lib/ai/key-store', () => ({
  hasMyGeminiKey: vi.fn(async () => state.hasGeminiKey),
  saveMyGeminiKey: vi.fn(async () => state.saveGeminiOk),
  clearMyGeminiKey: vi.fn(async () => true),
}));
vi.mock('@/lib/ai/store', () => ({
  hasUsableProviderConnection: vi.fn(async () => state.hasProviderConn),
  loadMyAiConfig: vi.fn(async () => ({ connections: [], models: [], combos: [], preferences: null })),
  syncProviderConnectionKey: vi.fn(async () => state.syncResult),
}));
vi.mock('@/lib/ai/runtime', () => ({
  registerAiProviders: vi.fn(),
  clientForDefinition: vi.fn(() => ({
    testConnection: vi.fn(async () => state.testConnResult),
    listModels: vi.fn(async () => [{ id: 'openai/gpt-4o-mini', providerId: 'openrouter', displayName: 'GPT-4o mini', source: 'remote' }]),
  })),
}));
vi.mock('@/lib/ai/providers/registry', () => ({
  getProviderDefinition: vi.fn((id: string) =>
    id === 'openrouter'
      ? {
          id: 'openrouter',
          name: 'OpenRouter',
          protocol: 'openai-chat',
          auth: 'bearer',
          baseUrl: 'https://openrouter.ai/api/v1',
          verified: true,
          builtin: true,
          capabilities: { chat: true, streaming: true, vision: true, pdfInput: true, listModels: true, jsonMode: false },
          builtinModels: [],
        }
      : undefined,
  ),
}));

import { POST } from './route';
import { saveMyGeminiKey } from '@/lib/ai/key-store';
import { syncProviderConnectionKey } from '@/lib/ai/store';

function req(body: unknown) {
  return new NextRequest('http://localhost/api/ai/connect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

afterEach(() => {
  state.authOk = true;
  state.probeGemini = { ok: true, status: 200, reason: undefined };
  state.hasGeminiKey = false;
  state.saveGeminiOk = true;
  state.hasProviderConn = false;
  state.syncResult = { connectionId: 'conn-1', modelId: 'openai/gpt-4o-mini' };
  state.testConnResult = { ok: true, providerId: 'openrouter', latencyMs: 12, message: 'Connection verified.', modelsAvailable: 1 };
  vi.clearAllMocks();
});

describe('/api/ai/connect — Welcome API key onboarding', () => {
  it('validates, stores, and syncs a Gemini Welcome key without returning key material', async () => {
    const secret = 'AIzaSyFakeTestKey123456789';
    const res = await POST(req({ apiKey: `  ${secret}  `, providerId: 'gemini' }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ connected: true, providerId: 'gemini', onboarded: false });
    expect(JSON.stringify(body)).not.toContain(secret);
    expect(saveMyGeminiKey).toHaveBeenCalledWith(secret);
    expect(syncProviderConnectionKey).toHaveBeenCalledWith('gemini', secret, {
      createIfMissing: false,
      setAsDefault: false,
    });
  });

  it('returns 500 DATABASE_RPC_ERROR when key persistence fails', async () => {
    state.saveGeminiOk = false;
    const res = await POST(req({ apiKey: 'AIzaSyFakeTestKey123456789' }));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.code).toBe('DATABASE_RPC_ERROR');
  });

  it('returns 400 invalid_key (not 401 session expired) on invalid Gemini key', async () => {
    state.probeGemini = { ok: false, status: 400, reason: 'invalid_key' };
    const res = await POST(req({ apiKey: 'AIzaSyInvalidKey123456789' }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.code).toBe('invalid_key');
  });

  it('supports connecting a non-Gemini provider (OpenRouter) with model + default preference sync', async () => {
    const secret = 'sk-or-v1-test-1234567890abcdef';
    const res = await POST(req({ apiKey: secret, providerId: 'openrouter' }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      connected: true,
      providerId: 'openrouter',
      modelId: 'openai/gpt-4o-mini',
      onboarded: false,
    });
    expect(JSON.stringify(body)).not.toContain(secret);
    expect(syncProviderConnectionKey).toHaveBeenCalledWith('openrouter', secret, {
      createIfMissing: true,
      modelId: 'openai/gpt-4o-mini',
      setAsDefault: true,
    });
  });

  it('reports connected: true on check when either Gemini key or provider connection exists', async () => {
    state.hasProviderConn = true;
    const res1 = await POST(req({ check: true }));
    expect(await res1.json()).toEqual({ connected: true });

    state.hasProviderConn = false;
    state.hasGeminiKey = true;
    const res2 = await POST(req({ check: true }));
    expect(await res2.json()).toEqual({ connected: true });
  });
});
