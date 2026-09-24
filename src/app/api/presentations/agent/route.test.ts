import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// Presentation agent boundaries: auth, ownership, op re-validation, preview
// decision, single-commit persistence. Model + Supabase are stubbed; no
// production data, quota, or network is touched.

const PID = '11111111-1111-4111-8111-111111111111';

function emptyDoc() {
  return {
    schemaVersion: 1, id: 'pres-1', title: 'T', ownerId: 'user-1',
    metadata: {}, theme: {}, settings: {},
    slides: [{
      id: 'slide-1', name: 'One', background: { fill: '#fff' }, transition: 'fade',
      notes: '', hidden: false, elements: [{
        id: 'el-1', kind: 'heading', x: 96, y: 80, w: 640, h: 96, rotation: 0,
        layerIndex: 0, locked: false, hidden: false, constraints: {}, appearance: {},
        text: { paragraphs: [{ id: '', runs: [{ text: 'Title' }] }], alignment: 'start', lineHeight: 1.2, letterSpacing: 0, overflow: 'visible', autoFit: false },
        metadata: {},
      }], groups: [],
    }],
  };
}

const mocks = vi.hoisted(() => ({
  authOk: true,
  userId: 'user-1',
  doc: null as null | Record<string, unknown>,
  modelResponse: null as null | Record<string, unknown>,
  modelError: null as null | Error,
  saved: [] as Record<string, unknown>[],
  versions: [] as Record<string, unknown>[],
  tables: { versions: [] as Record<string, unknown>[] },
}));

function builder(rows: Record<string, unknown>[]) {
  let current = rows;
  let eqCount = 0;
  let updating = false;
  const b: Record<string, unknown> = {};
  b.select = vi.fn(() => b);
  b.eq = vi.fn((k: string, v: unknown) => {
    current = current.filter((r) => r[k] === v);
    eqCount += 1;
    // update().eq().eq() terminal: resolve like PostgREST.
    if (updating && eqCount >= 2) return Promise.resolve({ data: null, error: null });
    return b;
  });
  b.maybeSingle = vi.fn(async () => ({ data: current[0] ?? null, error: null }));
  b.single = vi.fn(async () => ({ data: current[0] ?? null, error: null }));
  b.update = vi.fn((patch: Record<string, unknown>) => {
    for (const r of current) Object.assign(r, patch);
    mocks.saved.push(patch);
    updating = true;
    return b;
  });
  b.insert = vi.fn(async (row: unknown) => {
    for (const r of (Array.isArray(row) ? row : [row]) as Record<string, unknown>[]) {
      mocks.versions.push(r);
      mocks.tables.versions.push(r);
    }
    return { data: null, error: null };
  });
  return b;
}

vi.mock('@/lib/auth/rbac', () => ({
  requireAuth: vi.fn(async () =>
    mocks.authOk
      ? { ok: true as const, user: { id: mocks.userId } }
      : { ok: false as const, response: new Response('unauth', { status: 401 }) },
  ),
}));
vi.mock('@/lib/auth/origin', () => ({ originGuard: vi.fn(() => null) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ response: null, retryAfter: 0 })) }));
vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({
    from: (name: string) => builder(
      name === 'presentations'
        ? (mocks.doc ? [mocks.doc] : [])
        : name === 'presentation_versions'
          ? (mocks.tables.versions as Record<string, unknown>[])
          : [],
    ),
  })),
  createServiceSupabaseClient: vi.fn(() => ({ from: () => builder([]) })),
}));
vi.mock('@/lib/presentations/agent/model', async (importOriginal) => {
  const real = (await importOriginal()) as Record<string, unknown>;
  return {
    ...real,
    runAgentTurn: vi.fn(async () => {
      if (mocks.modelError) throw mocks.modelError;
      return { response: mocks.modelResponse, model: 'stub' };
    }),
  };
});

mocks.tables.versions = [];

import { POST } from './route';

function req(body: unknown) {
  return new NextRequest('http://localhost/api/presentations/agent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function ownDoc() {
  mocks.doc = { id: PID, title: 'T', document: emptyDoc(), theme: {}, version: 3, creator_id: 'user-1' };
}

afterEach(() => {
  mocks.authOk = true;
  mocks.userId = 'user-1';
  mocks.doc = null;
  mocks.modelResponse = null;
  mocks.modelError = null;
  mocks.saved = [];
  mocks.versions = [];
  mocks.tables.versions.length = 0;
});

describe('POST /api/presentations/agent', () => {
  it('rejects unauthenticated requests', async () => {
    mocks.authOk = false;
    const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'hi' }));
    expect(res.status).toBe(401);
  });

  it('rejects wrong-owner presentations', async () => {
    ownDoc();
    mocks.userId = 'user-2';
    const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'hi' }));
    expect(res.status).toBe(404);
  });

  it('applies small edits directly and saves once', async () => {
    ownDoc();
    mocks.modelResponse = {
      plan: ['Retitle'], summary: ['Edit text'],
      destructive: false,
      operations: [{ op: 'update_text', slideId: 'slide-1', elementId: 'el-1', text: { paragraphs: [{ runs: [{ text: 'New' }] }] } }],
    };
    const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'retitle', slideId: 'slide-1', selection: { elementIds: ['el-1'] } }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe('applied');
    expect(data.document.slides[0].elements[0].text.paragraphs[0].runs[0].text).toBe('New');
    expect(mocks.saved).toHaveLength(1);
    expect(mocks.versions).toHaveLength(1);
  });

  it('returns preview for broad changes without saving', async () => {
    ownDoc();
    mocks.modelResponse = {
      plan: ['Redesign'], summary: ['Many changes'], destructive: true,
      operations: [
        { op: 'add_element', slideId: 'slide-1', kind: 'paragraph' },
        { op: 'add_element', slideId: 'slide-1', kind: 'paragraph' },
        { op: 'add_element', slideId: 'slide-1', kind: 'paragraph' },
        { op: 'add_element', slideId: 'slide-1', kind: 'paragraph' },
      ],
    };
    const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'redesign everything' }));
    const data = await res.json();
    expect(data.status).toBe('preview');
    expect(data.summary.lines.length).toBeGreaterThan(0);
    expect(mocks.saved).toHaveLength(0);
  });

  it('rejects invalid model ops with structured errors', async () => {
    ownDoc();
    mocks.modelResponse = {
      plan: ['Bad'], summary: [], destructive: false,
      operations: [{ op: 'resize_element', slideId: 'slide-1', elementId: 'el-ghost', w: 10, h: 10 }],
    };
    const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'break things' }));
    expect(res.status).toBe(422);
    const data = await res.json();
    expect(data.status).toBe('error');
    expect(data.errors[0].index).toBe(0);
    expect(mocks.saved).toHaveLength(0);
  });

  it('re-validates client-sent preview ops (forgery rejected)', async () => {
    ownDoc();
    const res = await POST(req({
      presentationId: PID, action: 'apply', slideId: 'slide-1',
      operations: [{ op: 'add_element', slideId: 'slide-1', kind: 'image', props: { imageUrl: 'https://evil/x.png' } }],
    }));
    expect(res.status).toBe(422);
    expect(mocks.saved).toHaveLength(0);
  });

  it('applies validated preview ops and persists', async () => {
    ownDoc();
    const res = await POST(req({
      presentationId: PID, action: 'apply', slideId: 'slide-1',
      operations: [{ op: 'update_text', slideId: 'slide-1', elementId: 'el-1', text: { paragraphs: [{ runs: [{ text: 'Approved' }] }] } }],
    }));
    const data = await res.json();
    expect(data.status).toBe('applied');
    expect(data.document.slides[0].elements[0].text.paragraphs[0].runs[0].text).toBe('Approved');
  });

  it('surfaces model transport failures cleanly', async () => {
    ownDoc();
    const { AgentError } = await import('@/lib/presentations/agent/model');
    mocks.modelError = new AgentError('transport', 'AI request failed: boom');
    const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'hi' }));
    expect(res.status).toBe(502);
    const data = await res.json();
    expect(data.errors[0].message).toMatch(/boom/);
  });
});
