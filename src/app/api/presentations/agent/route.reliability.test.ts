import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { AgentError } from '@/lib/presentations/agent/model';

const PID = '22222222-2222-4222-8222-222222222222';

function makeDoc() {
  return {
    schemaVersion: 3,
    id: PID,
    title: 'Rel Deck',
    ownerId: 'user-1',
    metadata: {},
    theme: { name: 'R1 Editorial', variant: 'editorial', tokens: {} },
    settings: { size: { w: 1280, h: 720 } },
    slides: [
      {
        id: 's1',
        name: 'One',
        background: { fill: '#FFFFFF' },
        transition: 'fade',
        notes: '',
        hidden: false,
        elements: [],
        groups: [],
      },
    ],
  };
}

const mocks = vi.hoisted(() => ({
  saveError: null as null | { code: string; message: string; status?: number },
  modelError: null as null | Error,
  modelResponse: null as null | Record<string, unknown>,
  doc: null as null | Record<string, unknown>,
}));

vi.mock('@/lib/auth/rbac', () => ({
  requireAuth: vi.fn(async () => ({ ok: true as const, user: { id: 'user-1' } })),
}));
vi.mock('@/lib/auth/origin', () => ({ originGuard: vi.fn(() => null) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ response: null })) }));
vi.mock('@/lib/ai/model-selection.server', () => ({
  resolveRequestModel: vi.fn(async () => ({ model: 'gemini-3.5-flash-lite', optionKey: 'gemini||gemini-3.5-flash-lite' })),
}));
vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({
    from: (name: string) => {
      let rows = name === 'presentations' && mocks.doc ? [mocks.doc] : [];
      let updating = false;
      let patch: Record<string, unknown> | null = null;
      const b: any = {
        select: () => {
          if (updating) {
            if (mocks.saveError) return Promise.resolve({ data: null, error: mocks.saveError });
            if (rows.length > 0 && patch) Object.assign(rows[0], patch);
            return Promise.resolve({ data: rows, error: null });
          }
          return b;
        },
        eq: (k: string, v: unknown) => {
          rows = rows.filter((r) => r[k] === v);
          return b;
        },
        update: (p: Record<string, unknown>) => {
          updating = true;
          patch = p;
          return b;
        },
        insert: async () => ({ data: null, error: null }),
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      };
      return b;
    },
  })),
  createServiceSupabaseClient: vi.fn(() => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) })),
}));
vi.mock('@/lib/presentations/agent/model', async (importOriginal) => {
  const real = (await importOriginal()) as Record<string, unknown>;
  return {
    ...real,
    runAgentTurn: vi.fn(async () => {
      if (mocks.modelError) throw mocks.modelError;
      return { response: mocks.modelResponse, model: 'gemini-3.5-flash-lite' };
    }),
  };
});

import { POST } from './route';

function req(body: unknown) {
  return new NextRequest('http://localhost/api/presentations/agent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

afterEach(() => {
  mocks.saveError = null;
  mocks.modelError = null;
  mocks.modelResponse = null;
  mocks.doc = null;
  vi.clearAllMocks();
});

describe('/api/presentations/agent reliability & error classification', () => {
  it('maps HTTP 429 rate limits with Retry-After and retryable: true', async () => {
    mocks.doc = { id: PID, title: 'T', document: makeDoc(), theme: {}, version: 1, creator_id: 'user-1' };
    mocks.modelError = new AgentError('rate_limited', 'Rate limit exceeded.', {
      retryable: true,
      retryAfterMs: 3200,
    });

    const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'Build a 2-slide overview' }));
    const body = await res.json();

    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('4');
    expect(body.code).toBe('agent_rate_limited');
    expect(body.retryable).toBe(true);
  });

  it('maps permanent invalid API key and invalid model errors with retryable: false', async () => {
    mocks.doc = { id: PID, title: 'T', document: makeDoc(), theme: {}, version: 1, creator_id: 'user-1' };
    mocks.modelError = new AgentError('auth_error', 'Invalid credentials.', { retryable: false });

    const authRes = await POST(req({ presentationId: PID, action: 'plan', intent: 'Build a 2-slide overview' }));
    const authBody = await authRes.json();
    expect(authRes.status).toBe(401);
    expect(authBody.code).toBe('agent_auth');
    expect(authBody.retryable).toBe(false);

    mocks.modelError = new AgentError('invalid_model', 'Model unavailable.', { retryable: false });
    const modelRes = await POST(req({ presentationId: PID, action: 'plan', intent: 'Build a 2-slide overview' }));
    const modelBody = await modelRes.json();
    expect(modelRes.status).toBe(400);
    expect(modelBody.code).toBe('agent_invalid_model');
    expect(modelBody.retryable).toBe(false);
  });

  it('distinguishes database persistence outage from generation failure', async () => {
    mocks.doc = { id: PID, title: 'T', document: makeDoc(), theme: {}, version: 1, creator_id: 'user-1' };
    mocks.modelResponse = {
      plan: ['rename title'],
      operations: [{ op: 'update_title', title: 'Updated Rel Deck' }],
      summary: ['Updated title'],
      destructive: false,
    };
    mocks.saveError = { code: '57014', message: 'statement timeout', status: 503 };

    const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'Update title cleanly' }));
    const body = await res.json();

    expect(res.status).toBe(503);
    expect(body.code).toBe('database_unavailable');
    expect(body.retryable).toBe(true);
  });

  it('routes uncounted deck requests on empty decks into a multi-slide populated deck without empty slides', async () => {
    const emptyDoc = { ...makeDoc(), slides: [] };
    mocks.doc = { id: PID, title: 'T', document: emptyDoc, theme: {}, version: 1, creator_id: 'user-1' };
    mocks.modelResponse = {
      plan: ['Build 6-slide presentation on Geothermal Energy'],
      operations: [
        { op: 'create_slide', ref: 's1', name: 'Cover' },
        { op: 'set_slide_source', slideRef: 's1', source: { html: '<section class="r1-stage r1-scene"><h1 class="r1-title">Geothermal Energy</h1><p class="r1-subtitle">Baseload power overview.</p></section>', css: '.r1-title{font-size:56px;}', js: '' } },
        { op: 'create_slide', ref: 's2', name: 'Reservoirs' },
        { op: 'set_slide_source', slideRef: 's2', source: { html: '<section class="r1-stage r1-scene"><h1 class="r1-title">Subsurface Reservoirs</h1><p class="r1-body">Closed-loop exchange metrics.</p></section>', css: '.r1-title{font-size:56px;}', js: '' } },
      ],
      summary: ['Created initial slides'],
      destructive: false,
    };

    const planRes = await POST(req({ presentationId: PID, action: 'plan', intent: 'Create a presentation about geothermal energy' }));
    const planBody = await planRes.json();

    expect(planRes.status).toBe(200);
    expect(planBody.status).toBe('preview');
    expect(planBody.quality.integrity.complete).toBe(true);
    expect(planBody.quality.integrity.emptySlides).toBe(0);
    expect(planBody.quality.integrity.actualSlides).toBeGreaterThanOrEqual(6);

    const applyRes = await POST(req({ presentationId: PID, action: 'apply', operations: planBody.operations }));
    const applyBody = await applyRes.json();
    expect(applyRes.status).toBe(200);
    expect(applyBody.status).toBe('applied');
    expect(applyBody.document.slides.length).toBeGreaterThanOrEqual(6);
  });

  it('repairs empty middle slides returned by the model so no blank slide reaches the user', async () => {
    const emptyDoc = { ...makeDoc(), slides: [] };
    mocks.doc = { id: PID, title: 'Grid', document: emptyDoc, theme: {}, version: 1, creator_id: 'user-1' };
    mocks.modelResponse = {
      plan: ['3 slides'],
      operations: [
        { op: 'create_slide', ref: 's1', name: 'Intro' },
        { op: 'set_slide_source', slideRef: 's1', source: { html: '<section class="r1-stage r1-scene"><h1 class="r1-title">Microgrids Overview</h1><p class="r1-subtitle">Resilient storage framing.</p></section>', css: '.r1-title{font-size:56px;}', js: '' } },
        { op: 'create_slide', ref: 's2', name: 'Forgotten Middle' },
        { op: 'create_slide', ref: 's3', name: 'Close' },
        { op: 'set_slide_source', slideRef: 's3', source: { html: '<section class="r1-stage r1-scene"><h1 class="r1-title">Key Takeaways</h1><p class="r1-body">Closing operational recommendations.</p></section>', css: '.r1-title{font-size:56px;}', js: '' } },
      ],
      summary: ['Generated 3 slides'],
      destructive: false,
    };

    const planRes = await POST(req({ presentationId: PID, action: 'plan', intent: 'Create a 3-slide presentation on microgrids' }));
    const planBody = await planRes.json();

    expect(planRes.status).toBe(200);
    expect(planBody.status).toBe('preview');
    expect(planBody.quality.integrity.emptySlides).toBe(0);
    expect(planBody.quality.integrity.repairedSlides).toBeGreaterThanOrEqual(1);

    const applyRes = await POST(req({ presentationId: PID, action: 'apply', operations: planBody.operations }));
    const applyBody = await applyRes.json();
    expect(applyRes.status).toBe(200);
    expect(applyBody.document.slides).toHaveLength(3);
    expect(applyBody.document.slides[1].source?.html).toContain('Forgotten Middle');
  });

  it('rejects unowned assetId references and blocks overflowing slides with 422 incomplete_generation', async () => {
    mocks.doc = { id: PID, title: 'T', document: makeDoc(), theme: {}, version: 1, creator_id: 'user-1' };

    const badAssetRes = await POST(req({
      presentationId: PID,
      action: 'apply',
      operations: [
        { op: 'add_element', slideId: 's1', kind: 'image', x: 80, y: 120, w: 400, h: 260, props: { assetId: 'spoofed-asset' } },
      ],
    }));
    expect(badAssetRes.status).toBe(422);

    const emptyDoc = { ...makeDoc(), slides: [] };
    mocks.doc = { id: PID, title: 'Optics', document: emptyDoc, theme: {}, version: 1, creator_id: 'user-1' };
    mocks.modelResponse = {
      plan: ['oversized container'],
      operations: [
        { op: 'create_slide', ref: 'n1', name: 'Cover' },
        {
          op: 'set_slide_source',
          slideRef: 'n1',
          source: {
            html: '<section class="r1-stage r1-scene"><h1 class="r1-title">Too Wide</h1><p class="r1-body">Exceeds stage boundary.</p></section>',
            css: '.r1-scene { width: 1900px; } .r1-title { font-size: 56px; }',
            js: '',
          },
        },
        { op: 'create_slide', ref: 'n2', name: 'Summary' },
        {
          op: 'set_slide_source',
          slideRef: 'n2',
          source: {
            html: '<section class="r1-stage r1-scene"><h1 class="r1-title">Summary</h1><p class="r1-body">Clean slide.</p></section>',
            css: '.r1-title { font-size: 56px; }',
            js: '',
          },
        },
      ],
      summary: ['Added oversized slide'],
      destructive: false,
    };
    const overflowRes = await POST(req({
      presentationId: PID,
      action: 'plan',
      intent: 'Create a 2-slide presentation on optics',
    }));
    const overflowBody = await overflowRes.json();
    expect(overflowRes.status).toBe(422);
    expect(overflowBody.code).toBe('incomplete_generation');
  });
});
