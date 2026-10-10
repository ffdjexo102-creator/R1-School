// GET/PUT /api/ai/selection — the shared selector's endpoint:
//   GET returns only runnable options; PUT validates the option against that
//   set before persisting, and accepts null to clear back to the global default.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

const mocks = vi.hoisted(() => ({
  originResponse: null as Response | null,
  authResponse: null as Response | null,
  rateResponse: null as Response | null,
  loadModelSelection: vi.fn(),
  saveFeatureModelSelection: vi.fn(),
}));

vi.mock('@/lib/auth/origin', () => ({
  originGuard: vi.fn(() => mocks.originResponse),
}));

vi.mock('@/lib/auth/rbac', () => ({
  requireAuth: vi.fn(async () =>
    mocks.authResponse
      ? { ok: false as const, response: mocks.authResponse }
      : { ok: true as const, user: { id: 'user-1' }, roles: [] as string[] },
  ),
}));

vi.mock('@/lib/rate-limit', () => ({
  rateLimit: vi.fn(async () => (mocks.rateResponse ? { response: mocks.rateResponse } : {})),
}));

vi.mock('@/lib/ai/model-selection.server', () => ({
  loadModelSelection: vi.fn((...args: unknown[]) => mocks.loadModelSelection(...args)),
}));

vi.mock('@/lib/ai/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ai/store')>();
  return {
    ...actual,
    saveFeatureModelSelection: vi.fn((...args: unknown[]) => mocks.saveFeatureModelSelection(...args)),
  };
});

import { GET, PUT } from './route';

function state() {
  return {
    feature: 'tutor',
    configured: true,
    options: [
      {
        key: 'gemini||gemini-3.5-flash-lite',
        modelId: 'gemini-3.5-flash-lite',
        providerId: 'gemini',
        providerLabel: 'Gemini',
        connectionId: null,
        source: 'gemini',
      },
      {
        key: 'custom|conn-1|alpha',
        modelId: 'alpha',
        providerId: 'custom',
        providerLabel: 'Custom',
        connectionId: 'conn-1',
        source: 'model',
      },
    ],
    selection: {
      modelId: 'gemini-3.5-flash-lite',
      optionKey: 'gemini||gemini-3.5-flash-lite',
      providerId: 'gemini',
      providerLabel: 'Gemini',
      source: 'default',
    },
    featureSelected: false,
  };
}

function getRequest(url: string): NextRequest {
  return new NextRequest(url);
}

function putRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/ai/selection', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.originResponse = null;
  mocks.authResponse = null;
  mocks.rateResponse = null;
  mocks.loadModelSelection.mockResolvedValue(state());
  mocks.saveFeatureModelSelection.mockResolvedValue({ tutor: { model_id: 'alpha', connection_id: 'conn-1' } });
});

describe('GET /api/ai/selection', () => {
  it('returns the state for a known feature', async () => {
    const res = await GET(getRequest('http://localhost/api/ai/selection?feature=tutor'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { feature: string; options: unknown[] };
    expect(body.feature).toBe('tutor');
    expect(body.options).toHaveLength(2);
    expect(mocks.loadModelSelection).toHaveBeenCalledWith('tutor');
  });

  it('rejects an unknown feature with 400 before loading anything', async () => {
    const res = await GET(getRequest('http://localhost/api/ai/selection?feature=unknown'));
    expect(res.status).toBe(400);
    const body = (await res.json()) as { code?: string };
    expect(body.code).toBe('invalid_feature');
    expect(mocks.loadModelSelection).not.toHaveBeenCalled();
  });

  it('passes origin-guard, auth and rate-limit responses straight through', async () => {
    mocks.originResponse = NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const guarded = await GET(getRequest('http://localhost/api/ai/selection?feature=tutor'));
    expect(guarded.status).toBe(403);

    mocks.originResponse = null;
    mocks.authResponse = NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const unauthed = await GET(getRequest('http://localhost/api/ai/selection?feature=tutor'));
    expect(unauthed.status).toBe(401);

    mocks.authResponse = null;
    mocks.rateResponse = NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    const limited = await GET(getRequest('http://localhost/api/ai/selection?feature=tutor'));
    expect(limited.status).toBe(429);
    expect(mocks.loadModelSelection).not.toHaveBeenCalled();
  });
});

describe('PUT /api/ai/selection', () => {
  it('persists a valid option and returns the fresh state', async () => {
    const res = await PUT(putRequest({ feature: 'tutor', optionKey: 'custom|conn-1|alpha' }));
    expect(res.status).toBe(200);
    expect(mocks.saveFeatureModelSelection).toHaveBeenCalledWith('tutor', 'alpha', 'conn-1');
    expect(mocks.loadModelSelection).toHaveBeenCalledWith('tutor');
  });

  it('clears the feature preference when optionKey is null', async () => {
    const res = await PUT(putRequest({ feature: 'tutor', optionKey: null }));
    expect(res.status).toBe(200);
    expect(mocks.saveFeatureModelSelection).toHaveBeenCalledWith('tutor', null, null);
  });

  it('rejects an option that is not in the caller’s available set', async () => {
    const res = await PUT(putRequest({ feature: 'tutor', optionKey: 'gemini||not-your-model' }));
    expect(res.status).toBe(400);
    const body = (await res.json()) as { code?: string };
    expect(body.code).toBe('invalid_model');
    expect(mocks.saveFeatureModelSelection).not.toHaveBeenCalled();
  });

  it('rejects a non-string optionKey', async () => {
    const res = await PUT(putRequest({ feature: 'tutor', optionKey: 42 }));
    expect(res.status).toBe(400);
    expect(mocks.saveFeatureModelSelection).not.toHaveBeenCalled();
  });

  it('rejects an unknown feature and an invalid JSON body', async () => {
    const unknown = await PUT(putRequest({ feature: 'nope', optionKey: null }));
    expect(unknown.status).toBe(400);
    expect(mocks.saveFeatureModelSelection).not.toHaveBeenCalled();

    const broken = await PUT(putRequest('{not json'));
    expect(broken.status).toBe(400);
    expect(mocks.saveFeatureModelSelection).not.toHaveBeenCalled();
  });

  it('returns 500 when the persistence layer fails', async () => {
    mocks.saveFeatureModelSelection.mockResolvedValue(null);
    const res = await PUT(putRequest({ feature: 'tutor', optionKey: 'custom|conn-1|alpha' }));
    expect(res.status).toBe(500);
  });
});
