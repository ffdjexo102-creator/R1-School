import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// Work agent boundaries: Zen gate, user-key loading, free-model validation,
// DIRECT Zen HTTPS (no local daemon/SDK), tool execution.
// Supabase + Zen are stubbed; no production data, quota, or network is touched.

const PROJ = '11111111-1111-4111-8111-111111111111';

const mocks = vi.hoisted(() => ({
  zenResponse: null as null | Response,
  userZenKey: 'zen-test-key',
  zenCalls: [] as unknown[],
  zenError: null as null | Error,
  tables: {} as Record<string, Record<string, unknown>[]>,
}));

function makeDb() {
  const table = (name: string) => {
    const rows = (mocks.tables[name] ?? []) as Record<string, unknown>[];
    const builder: Record<string, unknown> = {};
    builder.select = vi.fn(() => builder);
    builder.eq = vi.fn((k: string, v: unknown) => {
      (builder as { _rows?: Record<string, unknown>[] })._rows = (
        (builder as { _rows?: Record<string, unknown>[] })._rows ?? rows
      ).filter((r) => r[k] === v);
      return builder;
    });
    builder.neq = vi.fn((k: string, v: unknown) => {
      (builder as { _rows?: Record<string, unknown>[] })._rows = (
        (builder as { _rows?: Record<string, unknown>[] })._rows ?? rows
      ).filter((r) => r[k] !== v);
      return builder;
    });
    builder.order = vi.fn(() => builder);
    builder.limit = vi.fn(() => builder);
    const current = () => (builder as { _rows?: Record<string, unknown>[] })._rows ?? rows;
    builder.maybeSingle = vi.fn(async () => ({ data: current()[0] ?? null, error: null }));
    builder.single = vi.fn(async () => ({ data: current()[0] ?? null, error: null }));
    builder.insert = vi.fn(async (row: unknown) => {
      const arr = Array.isArray(row) ? row : [row];
      for (const r of arr as Record<string, unknown>[]) {
        rows.push({ ...(r as object), id: (r as { id?: string }).id ?? `row-${rows.length}` });
      }
      mocks.tables[name] = rows;
      return { data: null, error: null };
    });
    return builder;
  };
  return { from: vi.fn((name: string) => table(name)) };
}

vi.mock('@/lib/auth/rbac', () => ({
  // Work Mode is admin-only beta: tests authenticate as an admin so the
  // beta gate passes and the Zen/model contracts under test are exercised.
  requireAuth: vi.fn(async () => ({ ok: true as const, user: { id: 'user-1' }, roles: ['admin'] })),
}));

vi.mock('@/lib/auth/origin', () => ({
  originGuard: vi.fn(() => null),
}));

vi.mock('@/lib/rate-limit', () => ({
  rateLimit: vi.fn(async () => ({})),
}));

vi.mock('@/lib/work/zen', () => ({
  requireZen: vi.fn(async () => mocks.zenResponse),
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => makeDb()),
  createServiceSupabaseClient: vi.fn(() => makeDb()),
}));

vi.mock('@/lib/work/zen-client', async (importOriginal) => {
  const real = (await importOriginal()) as Record<string, unknown>;
  return {
    ...real,
    loadUserZenKey: vi.fn(async () => mocks.userZenKey),
    runZenTurn: vi.fn(async (arg: { model?: { providerID?: string; modelID?: string } }) => {
      if (mocks.zenError) throw mocks.zenError;
      (mocks.zenCalls as unknown[]).push(arg);
      const modelID = arg?.model?.modelID ?? 'muse-spark-1.2';
      const providerID = arg?.model?.providerID ?? 'opencode';
      return {
        text: 'Done.',
        usage: { input: 12, output: 7, reasoning: 0, cost: 0, model: `${providerID}/${modelID}` },
      };
    }),
  };
});

function makeRequest(body: unknown): NextRequest {
  return new NextRequest(`http://localhost/api/work/projects/${PROJ}/agent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/work/projects/[id]/agent', () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.zenResponse = null;
    mocks.userZenKey = 'zen-test-key';
    mocks.zenCalls = [];
    mocks.zenError = null;
    mocks.tables = {
      work_projects: [
        {
          id: PROJ,
          owner_id: 'user-1',
          name: 'P',
          description: '',
          visibility: 'private',
          storage_provider: 'db',
        },
      ],
      work_agent_sessions: [],
      work_files: [],
    };
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('A: no Zen gate → 401 zen_key_required, Zen never runs', async () => {
    mocks.zenResponse = new Response(
      JSON.stringify({ error: 'Work Mode requires your OpenCode API key.', code: 'zen_key_required' }),
      { status: 401 }
    ) as unknown as Response;
    const { POST } = await import('@/app/api/work/projects/[id]/agent/route');
    const res = await POST(makeRequest({ message: 'hi' }), { params: Promise.resolve({ id: PROJ }) });
    expect(res.status).toBe(401);
    expect(((await res.json()) as { code?: string }).code).toBe('zen_key_required');
    expect(mocks.zenCalls).toHaveLength(0);
  });

  it('A2: keyless (empty user key) → 401 zen_key_required, ZERO Zen requests', async () => {
    mocks.userZenKey = '';
    const { POST } = await import('@/app/api/work/projects/[id]/agent/route');
    // Task keyless test: typing "a" + Enter with no key sends nothing.
    const res = await POST(makeRequest({ message: 'a' }), { params: Promise.resolve({ id: PROJ }) });
    expect(res.status).toBe(401);
    expect(((await res.json()) as { code?: string }).code).toBe('zen_key_required');
    expect(mocks.zenCalls).toHaveLength(0);
  });

  it('B: valid key + task → 200 with reply, session bound, usage echoed', async () => {
    const { POST } = await import('@/app/api/work/projects/[id]/agent/route');
    const res = await POST(makeRequest({ message: 'Say hi' }), { params: Promise.resolve({ id: PROJ }) });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      reply?: string;
      sessionId?: string;
      usage?: { input?: number; output?: number };
      model?: string;
    };
    expect(body.reply).toBe('Done.');
    expect(typeof body.sessionId).toBe('string');
    expect(body.sessionId?.length).toBeGreaterThan(0);
    expect(body.usage?.input).toBe(12);
    expect(body.usage?.output).toBe(7);
    // Empty selection pins the first approved model — never a silent default.
    expect(body.model).toBe('opencode/muse-spark-1.2');
  });

  it('G2: revoked/expired key at Zen → 401 zen_key_required (re-lock)', async () => {
    const { ZenAuthError } = await import('@/lib/work/zen-client');
    mocks.zenError = new ZenAuthError();
    const { POST } = await import('@/app/api/work/projects/[id]/agent/route');
    const res = await POST(makeRequest({ message: 'hi' }), { params: Promise.resolve({ id: PROJ }) });
    expect(res.status).toBe(401);
    expect(((await res.json()) as { code?: string }).code).toBe('zen_key_required');
  });

  it('F: paid/foreign model id → 400 invalid_model, Zen never runs', async () => {
    const { POST } = await import('@/app/api/work/projects/[id]/agent/route');
    for (const bad of ['opencode/gpt-5', 'claude-opus-5', 'muse-spark-1.3-contributor-free']) {
      const res = await POST(makeRequest({ message: 'hi', model: bad }), { params: Promise.resolve({ id: PROJ }) });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { code?: string }).code).toBe('invalid_model');
    }
    expect(mocks.zenCalls).toHaveLength(0);
  });

  it('G: approved model reaches Zen DIRECTLY with exact model id (no local daemon)', async () => {
    const { POST } = await import('@/app/api/work/projects/[id]/agent/route');
    const res = await POST(makeRequest({ message: 'hi', model: 'big-pickle' }), { params: Promise.resolve({ id: PROJ }) });
    expect(res.status).toBe(200);
    expect(mocks.zenCalls).toHaveLength(1);
    const arg = mocks.zenCalls[0] as { model?: { providerID?: string; modelID?: string } };
    expect(arg.model?.providerID).toBe('opencode');
    expect(arg.model?.modelID).toBe('big-pickle');
  });

  it('H: route never touches a local OpenCode daemon or SDK', async () => {
    const { readFileSync } = await import('node:fs');
    const { default: path } = await import('node:path');
    const src = readFileSync(
      path.resolve(process.cwd(), 'src/app/api/work/projects/[id]/agent/route.ts'),
      'utf8'
    );
    expect(src).not.toContain('getWorkClient');
    expect(src).not.toContain('@opencode-ai/sdk');
    expect(src).not.toContain('127.0.0.1');
    expect(src).not.toContain('localhost:4096');
    expect(src).toContain('runZenTurn');
    expect(src).toContain('loadUserZenKey');
  });
});
