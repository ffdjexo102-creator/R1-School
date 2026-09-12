import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// Work agent boundaries: Zen gate, free-model validation, engine propagation.
// Supabase + engine are stubbed; no production data or quota is touched.

const PROJ = '11111111-1111-4111-8111-111111111111';

const mocks = vi.hoisted(() => ({
  zenResponse: null as null | Response,
  promptCalls: [] as unknown[],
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
  requireAuth: vi.fn(async () => ({ ok: true as const, user: { id: 'user-1' }, roles: [] })),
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

const FREE_PROVIDERS = [
  {
    id: 'opencode',
    models: {
      'm-free': { id: 'm-free', name: 'M Free', cost: { input: 0, output: 0 } },
      'm-paid': { id: 'm-paid', name: 'M Paid', cost: { input: 1, output: 2 } },
    },
  },
];

vi.mock('@/lib/work/opencode', async (importOriginal) => {
  const real = (await importOriginal()) as Record<string, unknown>;
  return {
    ...real,
    getWorkClient: vi.fn(async () => ({
      tool: { ids: async () => ({ data: ['bash', 'edit', 'read'] }) },
      config: { providers: async () => ({ data: { providers: FREE_PROVIDERS } }) },
      session: {
        create: async () => ({ data: { id: 'sess-1' } }),
        prompt: async (arg: unknown) => {
          (mocks.promptCalls as unknown[]).push(arg);
          const requested = (arg as { body?: { model?: { providerID?: string; modelID?: string } } }).body?.model;
          return {
            data: {
              info: {
                tokens: { input: 12, output: 7, reasoning: 0 },
                cost: 0,
                modelID: requested?.modelID ?? 'muse-spark-1.2',
                providerID: requested?.providerID ?? 'opencode',
              },
              parts: [{ type: 'text', text: 'Done.' }],
            },
          };
        },
      },
    })),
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
    mocks.promptCalls = [];
    mocks.tables = {
      work_projects: [
        {
          id: PROJ,
          owner_id: 'user-1',
          name: 'P',
          description: '',
          visibility: 'private',
          storage_account_id: null,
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

  it('A: no Zen key → 401 zen_key_required, engine never runs', async () => {
    mocks.zenResponse = new Response(
      JSON.stringify({ error: 'Work Mode requires your OpenCode API key.', code: 'zen_key_required' }),
      { status: 401 }
    ) as unknown as Response;
    const { POST } = await import('@/app/api/work/projects/[id]/agent/route');
    const res = await POST(makeRequest({ message: 'hi' }), { params: { id: PROJ } });
    expect(res.status).toBe(401);
    expect(((await res.json()) as { code?: string }).code).toBe('zen_key_required');
    expect(mocks.promptCalls).toHaveLength(0);
  });

  it('B: valid key + task → 200 with reply, session bound, usage echoed', async () => {
    const { POST } = await import('@/app/api/work/projects/[id]/agent/route');
    const res = await POST(makeRequest({ message: 'Say hi' }), { params: { id: PROJ } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      reply?: string;
      sessionId?: string;
      usage?: { input?: number; output?: number };
      model?: string;
    };
    expect(body.reply).toBe('Done.');
    expect(body.sessionId).toBe('sess-1');
    expect(body.usage?.input).toBe(12);
    expect(body.usage?.output).toBe(7);
    // Empty selection pins the first approved model — never a silent default.
    expect(body.model).toBe('opencode/muse-spark-1.2');
  });

  it('F: paid/foreign model id → 400 invalid_model, engine never runs', async () => {
    const { POST } = await import('@/app/api/work/projects/[id]/agent/route');
    for (const bad of ['opencode/gpt-5', 'claude-opus-5', 'muse-spark-1.3-contributor-free']) {
      const res = await POST(makeRequest({ message: 'hi', model: bad }), { params: { id: PROJ } });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { code?: string }).code).toBe('invalid_model');
    }
    expect(mocks.promptCalls).toHaveLength(0);
  });

  it('G: approved model actually reaches OpenCode with exact Zen identifiers', async () => {
    const { POST } = await import('@/app/api/work/projects/[id]/agent/route');
    const res = await POST(makeRequest({ message: 'hi', model: 'big-pickle' }), { params: { id: PROJ } });
    expect(res.status).toBe(200);
    expect(mocks.promptCalls).toHaveLength(1);
    const arg = mocks.promptCalls[0] as { body?: { model?: { providerID?: string; modelID?: string } } };
    expect(arg.body?.model).toEqual({ providerID: 'opencode', modelID: 'big-pickle' });
  });
});
