import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { PRESENTATION_SCHEMA_VERSION } from '@/lib/presentations/schema';

// Save-path boundaries for document format versioning (M7): a document authored
// by a newer R1 must be refused (422) without touching stored state, while
// current-format and pre-versioning documents still save unchanged.

const PID = '11111111-1111-4111-8111-111111111111';

function doc(schemaVersion?: unknown) {
  const base: Record<string, unknown> = {
    id: 'pres-1', title: 'Versioned', ownerId: 'user-1',
    metadata: {}, theme: {}, settings: {},
    slides: [{
      id: 'slide-1', name: 'One', background: { fill: '#fff' }, transition: 'fade',
      notes: '', hidden: false, groups: [],
      elements: [{
        id: 'el-1', kind: 'heading', x: 96, y: 80, w: 640, h: 96, rotation: 0,
        layerIndex: 0, locked: false, hidden: false, constraints: {}, appearance: {},
        text: { paragraphs: [{ id: '', runs: [{ text: 'Title' }] }], alignment: 'start', lineHeight: 1.2, letterSpacing: 0, overflow: 'visible', autoFit: false },
        metadata: {},
      }],
    }],
  };
  if (schemaVersion !== undefined) base.schemaVersion = schemaVersion;
  return base;
}

const mocks = vi.hoisted(() => ({
  authOk: true,
  pres: null as null | Record<string, unknown>,
  updates: [] as Record<string, unknown>[],
  /** Concurrent writers that land BETWEEN the route's read and its write:
   *  each one bumps the stored version before the CAS filter runs. */
  moveBeforeWrite: 0,
}));

function builder() {
  let current: Record<string, unknown>[] = mocks.pres ? [mocks.pres] : [];
  let pending: Record<string, unknown> | null = null;
  // PostgREST ordering: WHERE clauses filter the pre-image rows first, the
  // patch lands only at the query terminal. A compare-and-swap update must
  // therefore see the ORIGINAL version in .eq('version', n) — exactly like
  // UPDATE ... WHERE version = n against the live row.
  const apply = () => {
    if (!pending) return;
    if (current.length > 0) {
      for (const r of current) Object.assign(r, pending);
      // Only writes that actually matched a row count as a write.
      mocks.updates.push(pending);
    }
    pending = null;
  };
  const b: Record<string, unknown> = {};
  b.select = vi.fn(() => { apply(); return b; });
  b.eq = vi.fn((k: string, v: unknown) => { current = current.filter((r) => r[k] === v); return b; });
  b.maybeSingle = vi.fn(async () => ({ data: current[0] ?? null, error: null }));
  b.single = vi.fn(async () => ({ data: current[0] ?? null, error: null }));
  b.update = vi.fn((patch: Record<string, unknown>) => {
    // A competing writer commits after this request read the row but before
    // it wrote — the exact window the version fence exists to close.
    if (mocks.moveBeforeWrite > 0 && mocks.pres) {
      mocks.moveBeforeWrite -= 1;
      mocks.pres.version = Number(mocks.pres.version ?? 0) + 1;
      mocks.pres.title = 'Moved by another writer';
    }
    pending = patch;
    return b;
  });
  b.insert = vi.fn(async () => ({ data: null, error: null }));
  return b;
}

vi.mock('@/lib/auth/rbac', () => ({
  requireAuth: vi.fn(async () =>
    mocks.authOk
      ? { ok: true as const, user: { id: 'user-1' } }
      : { ok: false as const, response: new Response('unauth', { status: 401 }) },
  ),
}));
vi.mock('@/lib/auth/origin', () => ({ originGuard: vi.fn(() => null) }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: vi.fn(async () => ({ response: null, retryAfter: 0 })) }));
vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({ from: () => builder() })),
}));

import { PATCH } from './route';

function patch(document: unknown) {
  return new NextRequest(`http://localhost/api/presentations/${PID}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost' },
    body: JSON.stringify({ document, title: 'Versioned' }),
  });
}

/** PATCH with an arbitrary body — used to exercise expectedVersion fencing. */
function rawPatch(body: Record<string, unknown>) {
  return new NextRequest(`http://localhost/api/presentations/${PID}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost' },
    body: JSON.stringify(body),
  });
}

/** The stored document, as the server holds it (current schema). */
function storedDocument() {
  return (mocks.pres as { document: unknown }).document;
}

const params = Promise.resolve({ id: PID });

beforeEach(() => {
  mocks.authOk = true;
  mocks.pres = { id: PID, creator_id: 'user-1', title: 'Stored', document: doc(1), version: 2 };
  mocks.updates = [];
  mocks.moveBeforeWrite = 0;
});

afterEach(() => vi.clearAllMocks());

describe('PATCH /api/presentations/[id] — format versioning', () => {
  it('stores a current-format document unchanged', async () => {
    const res = await PATCH(patch(doc(1)), { params });
    expect(res.status).toBe(200);
    expect((mocks.updates[0].document as Record<string, unknown>).schemaVersion).toBe(PRESENTATION_SCHEMA_VERSION);
  });

  it('accepts pre-versioning documents and stamps the current format', async () => {
    const res = await PATCH(patch(doc()), { params });
    expect(res.status).toBe(200);
    expect((mocks.updates[0].document as Record<string, unknown>).schemaVersion).toBe(PRESENTATION_SCHEMA_VERSION);
  });

  it('refuses a document from a newer R1 without writing anything', async () => {
    const res = await PATCH(patch(doc(PRESENTATION_SCHEMA_VERSION + 1)), { params });
    expect(res.status).toBe(422);
    expect((await res.json()).error).toMatch(/newer than this R1 build/);
    expect(mocks.updates).toHaveLength(0);
  });

  it('refuses a malformed version claim', async () => {
    const res = await PATCH(patch(doc('1')), { params });
    expect(res.status).toBe(422);
    expect(mocks.updates).toHaveLength(0);
  });

  it('still refuses documents that fail presentation validation', async () => {
    const broken = doc(1) as { slides: Array<{ elements: unknown[] }> };
    broken.slides[0].elements = [{ id: 'el-1', kind: 'not-a-kind', x: 0, y: 0, w: 10, h: 10, layerIndex: 0 }];
    const res = await PATCH(patch(broken), { params });
    expect(res.status).toBe(422);
    expect(mocks.updates).toHaveLength(0);
  });

  it('requires authentication before touching the document', async () => {
    mocks.authOk = false;
    expect((await PATCH(patch(doc(1)), { params })).status).toBe(401);
    expect(mocks.updates).toHaveLength(0);
  });
});

describe('PATCH /api/presentations/[id] — optimistic concurrency', () => {
  /** A document the stored copy does NOT hold (a real edit). */
  function editedDoc() {
    const d = doc(1) as unknown as { slides: Array<{ elements: Array<Record<string, unknown>> }> };
    const text = d.slides[0].elements[0].text as { paragraphs: Array<{ runs: Array<{ text: string }> }> };
    text.paragraphs[0].runs[0].text = 'Edited';
    return d;
  }

  it('reports an identical autosave echo as unchanged without bumping the version', async () => {
    // The exact collision behind the original 409 storm: an AI result lands
    // and autosave re-posts the byte-identical document. Re-writing it would
    // move the version and invalidate every in-flight fence for no reason.
    const res = await PATCH(rawPatch({ document: storedDocument() }), { params });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.unchanged).toBe(true);
    expect(body.presentation.version).toBe(2);
    // No UPDATE was issued at all.
    expect(mocks.updates).toHaveLength(0);
    expect(mocks.pres!.version).toBe(2);
  });

  it('treats a same-document save with the same title as unchanged', async () => {
    const res = await PATCH(rawPatch({ document: storedDocument(), title: 'Stored' }), { params });
    expect(res.status).toBe(200);
    expect((await res.json()).unchanged).toBe(true);
    expect(mocks.updates).toHaveLength(0);
  });

  it('still writes when only the title changed', async () => {
    const res = await PATCH(rawPatch({ document: storedDocument(), title: 'Renamed' }), { params });
    expect(res.status).toBe(200);
    expect((await res.json()).unchanged).toBe(false);
    expect(mocks.updates).toHaveLength(1);
    expect(mocks.updates[0].title).toBe('Renamed');
    expect(mocks.updates[0].version).toBe(3);
  });

  it('writes document and version in ONE atomic update', async () => {
    const res = await PATCH(rawPatch({ document: editedDoc() }), { params });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.unchanged).toBe(false);
    expect(body.presentation.version).toBe(3);
    // A single UPDATE carrying both the payload and the new version — the bump
    // is no longer a second, unguarded statement.
    expect(mocks.updates).toHaveLength(1);
    expect(mocks.updates[0].version).toBe(3);
    expect(mocks.updates[0].document).toBeTruthy();
    expect(mocks.pres!.version).toBe(3);
  });

  it('refuses a stale expectedVersion with 409 and the current state, writing nothing', async () => {
    const res = await PATCH(rawPatch({ document: editedDoc(), expectedVersion: 1 }), { params });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('stale_version');
    expect(body.currentVersion).toBe(2);
    expect(body.current.version).toBe(2);
    // The client gets the document it must merge against, not a bare error.
    expect((body.current.document as { slides: unknown[] }).slides).toHaveLength(1);
    // The stale writer never touched the row.
    expect(mocks.updates).toHaveLength(0);
    expect(mocks.pres!.version).toBe(2);
  });

  it('keeps last-write-wins for a caller that sends no version', async () => {
    // Legacy writer: no expectedVersion. It must still land — but only after
    // the check-and-write itself is re-read and retried atomically.
    mocks.moveBeforeWrite = 1;
    const res = await PATCH(rawPatch({ document: editedDoc() }), { params });
    expect(res.status).toBe(200);
    const body = await res.json();
    // Landed on top of the competing write rather than overwriting it.
    expect(body.presentation.version).toBe(4);
    expect(mocks.updates).toHaveLength(1);
    expect(mocks.updates[0].version).toBe(4);
  });

  it('bounds the legacy retry to one pass, then reports 409', async () => {
    // The row keeps moving: the legacy path retries exactly once and then
    // reports the conflict instead of looping or overwriting.
    mocks.moveBeforeWrite = 2;
    const res = await PATCH(rawPatch({ document: editedDoc() }), { params });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('stale_version');
    expect(body.currentVersion).toBe(4);
    expect(mocks.updates).toHaveLength(0);
    expect(mocks.pres!.title).toBe('Moved by another writer');
  });
});
