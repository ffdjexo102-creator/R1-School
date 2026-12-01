import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

const mocks = vi.hoisted(() => ({
  originGuard: vi.fn<() => NextResponse | null>(() => null),
  requireAuth: vi.fn(),
  rateLimit: vi.fn(),
  requireWelcomeCompleted: vi.fn(),
  resolveAiKey: vi.fn(),
  getActiveProviderConfig: vi.fn(),
  loadMyAiConfig: vi.fn(),
  loadConnectionKeys: vi.fn(),
  buildCandidates: vi.fn(),
  executeWithCandidates: vi.fn(),
  resolveRequestModel: vi.fn(),
  buildR1Me: vi.fn(),
  buildAiContext: vi.fn(),
  buildLessonPolicyContext: vi.fn(),
}));

vi.mock('@/lib/auth/origin', () => ({ originGuard: mocks.originGuard }));
vi.mock('@/lib/auth/rbac', () => ({ requireAuth: mocks.requireAuth }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: mocks.rateLimit }));
vi.mock('@/lib/r1/guard-server', () => ({
  requireWelcomeCompleted: mocks.requireWelcomeCompleted,
}));
vi.mock('@/lib/ai/resolve-key', () => ({ resolveAiKey: mocks.resolveAiKey }));
vi.mock('@/lib/ai/provider-registry', () => ({
  getActiveProviderConfig: mocks.getActiveProviderConfig,
}));
vi.mock('@/lib/ai/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ai/store')>();
  return {
    ...actual,
    loadMyAiConfig: mocks.loadMyAiConfig,
    loadConnectionKeys: mocks.loadConnectionKeys,
  };
});
vi.mock('@/lib/ai/runtime', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ai/runtime')>();
  return {
    ...actual,
    buildCandidates: mocks.buildCandidates,
    executeWithCandidates: mocks.executeWithCandidates,
  };
});
vi.mock('@/lib/ai/model-selection.server', () => ({
  resolveRequestModel: mocks.resolveRequestModel,
}));
vi.mock('@/lib/r1/engine', () => ({ buildR1Me: mocks.buildR1Me }));
vi.mock('@/lib/r1/context', () => ({ buildAiContext: mocks.buildAiContext }));
vi.mock('@/lib/r1/learning-policy/db', () => ({
  buildLessonPolicyContext: mocks.buildLessonPolicyContext,
}));

import { ProviderError } from '@/lib/ai/providers/errors';
import { clearTutorContextCache } from '@/lib/ai/tutor-context';
import { POST } from './route';

function makeRequest(body: Record<string, unknown>): NextRequest {
  return new NextRequest('http://localhost:3000/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/ai/chat auth vs 403 vs AI provider key error separation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearTutorContextCache();
    mocks.originGuard.mockReturnValue(null);
    mocks.requireAuth.mockResolvedValue({
      ok: true,
      user: { id: 'student-1' },
      roles: ['student'],
    });
    mocks.rateLimit.mockResolvedValue({ response: null });
    mocks.requireWelcomeCompleted.mockResolvedValue({ ok: true });
    mocks.resolveAiKey.mockResolvedValue('AIzaSyValidTestKey1234567890');
    mocks.getActiveProviderConfig.mockResolvedValue(null);
    mocks.loadMyAiConfig.mockResolvedValue({
      connections: [],
      models: [],
      combos: [],
      preferences: null,
    });
    mocks.loadConnectionKeys.mockResolvedValue(new Map());
    mocks.buildCandidates.mockResolvedValue({ configured: false, candidates: [] });
    mocks.resolveRequestModel.mockResolvedValue({ model: 'gemini-3.5-flash-lite' });
    mocks.buildR1Me.mockResolvedValue({
      domain: null,
      placement: null,
      profile: {},
      strategy: [],
      profile_detail: null,
    });
    mocks.buildAiContext.mockReturnValue('R1_CONTEXT');
    mocks.buildLessonPolicyContext.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns HTTP 401 strictly when R1 session authentication fails', async () => {
    mocks.requireAuth.mockResolvedValueOnce({
      ok: false,
      response: NextResponse.json({ error: 'Authentication required.' }, { status: 401 }),
    });

    const res = await POST(makeRequest({ messages: [{ role: 'user', content: 'Hi' }] }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Authentication required.' });
  });

  it('returns HTTP 403 with welcome_required code when onboarding is incomplete', async () => {
    mocks.requireWelcomeCompleted.mockResolvedValueOnce({
      ok: false,
      response: NextResponse.json(
        {
          error: 'You need to complete your R1 Welcome Experience before you can use R1 University.',
          code: 'welcome_required',
        },
        { status: 403 },
      ),
    });

    const res = await POST(makeRequest({ messages: [{ role: 'user', content: 'Hi' }] }));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe('welcome_required');
  });

  it('returns HTTP 400 ai_key_missing (NEVER 401) when user/admin/env has no AI key', async () => {
    mocks.resolveAiKey.mockResolvedValueOnce('');

    const res = await POST(makeRequest({ messages: [{ role: 'user', content: 'Hi' }] }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('ai_key_missing');
  });

  it('returns HTTP 400 invalid_ai_key (NEVER 401) when legacy Gemini rejects the API key with 401 or 403', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('API_KEY_INVALID', { status: 400 })),
    );

    const res1 = await POST(makeRequest({ messages: [{ role: 'user', content: 'Hi' }] }));
    expect(res1.status).toBe(400);
    expect((await res1.json()).code).toBe('invalid_ai_key');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('Permission denied', { status: 403 })),
    );

    const res2 = await POST(makeRequest({ messages: [{ role: 'user', content: 'Hi' }] }));
    expect(res2.status).toBe(400);
    expect((await res2.json()).code).toBe('invalid_ai_key');
  });

  it('returns HTTP 400 invalid_ai_key (non-stream) and error+code SSE frame (stream) on provider auth errors', async () => {
    mocks.buildCandidates.mockResolvedValue({
      configured: true,
      candidates: [{ providerId: 'openrouter', modelId: 'gpt-4o-mini', connectionId: 'c1', label: 'OR' }],
    });
    mocks.executeWithCandidates.mockRejectedValue(
      new ProviderError('Invalid API key', {
        category: 'authentication_error',
        status: 401,
        providerId: 'openrouter',
      }),
    );

    const nonStreamRes = await POST(
      makeRequest({ stream: false, messages: [{ role: 'user', content: 'Hi' }] }),
    );
    expect(nonStreamRes.status).toBe(400);
    expect((await nonStreamRes.json()).code).toBe('invalid_ai_key');

    const streamRes = await POST(
      makeRequest({ stream: true, messages: [{ role: 'user', content: 'Hi' }] }),
    );
    expect(streamRes.status).toBe(200);
    const text = await streamRes.text();
    expect(text).toContain('"code":"invalid_ai_key"');
  });

  it('serves a real authenticated 200 completion when session + key are valid', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: '2 + 2 = 4' }] }, finishReason: 'STOP' }],
            usageMetadata: { totalTokenCount: 15 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const res = await POST(
      makeRequest({ stream: false, messages: [{ role: 'user', content: 'What is 2+2?' }] }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ message: '2 + 2 = 4' });
  });
});
