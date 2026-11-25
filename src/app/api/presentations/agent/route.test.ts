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
  /** When set, the compare-and-swap UPDATE answers with this PostgREST error. */
  saveError: null as null | { code: string; message: string; status?: number },
  /** When set, the version-history checkpoint INSERT answers with this error. */
  versionError: null as null | { code: string; message: string },
  /** How many compare-and-swap attempts to refuse before letting one land
   *  (0 = none). Simulates a row that keeps moving under a rebasing commit. */
  casMissesRemaining: 0,
}));

function builder(rows: Record<string, unknown>[], name = '') {
  let current = rows;
  let updating = false;
  let pendingPatch: Record<string, unknown> | null = null;
  const b: Record<string, unknown> = {};
  b.select = vi.fn((..._args: unknown[]) => {
    // Update terminal (compare-and-swap): the fence filters first, then the
    // patch lands atomically — exactly like PostgREST. Zero matched rows
    // means a newer version moved underneath the worker: nothing persists.
    if (updating) {
      if (mocks.saveError) {
        pendingPatch = null;
        return Promise.resolve({ data: null, error: mocks.saveError });
      }
      if (mocks.casMissesRemaining > 0) {
        // Another writer won the race: the fence filters, nothing lands.
        mocks.casMissesRemaining -= 1;
        pendingPatch = null;
        return Promise.resolve({ data: [], error: null });
      }
      if (current.length > 0 && pendingPatch) {
        for (const r of current) Object.assign(r, pendingPatch);
        mocks.saved.push(pendingPatch);
      }
      pendingPatch = null;
      return Promise.resolve({ data: current, error: null });
    }
    return b;
  });
  b.eq = vi.fn((k: string, v: unknown) => {
    current = current.filter((r) => r[k] === v);
    return b;
  });
  b.maybeSingle = vi.fn(async () => ({ data: current[0] ?? null, error: null }));
  b.single = vi.fn(async () => ({ data: current[0] ?? null, error: null }));
  b.update = vi.fn((patch: Record<string, unknown>) => {
    pendingPatch = patch;
    updating = true;
    return b;
  });
  b.insert = vi.fn(async (row: unknown) => {
    if (mocks.versionError) return { data: null, error: mocks.versionError };
    for (const r of (Array.isArray(row) ? row : [row]) as Record<string, unknown>[]) {
      mocks.versions.push(r);
      mocks.tables.versions.push(r);
    }
    return { data: null, error: null };
  });
  void name;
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

function req(body: unknown, init?: { signal?: AbortSignal }) {
  return new NextRequest('http://localhost/api/presentations/agent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    ...(init?.signal ? { signal: init.signal } : {}),
  });
}

function ownDoc() {
  mocks.doc = { id: PID, title: 'T', document: emptyDoc(), theme: {}, version: 3, creator_id: 'user-1' };
}

/** A complete design-mode reply: brief + artifact, as the prompt contracts it. */
function designReply(overrides?: { html?: string; css?: string }) {
  return {
    plan: {
      purpose: 'open the deck', slidePurpose: 'hero',
      contentShape: 'statement', composition: 'section-break',
      visualEvidence: 'oversized headline on a dark field',
      visualDirection: 'cinematic',
      palette: ['#0b1020', '#f8fafc'], typeScale: '88/30/16', layoutStructure: ['kicker', 'headline'],
      hierarchy: 'headline first', spacingSystem: '96px margin', backgroundTreatment: 'dark gradient',
      alignmentSystem: 'left axis', dominantVisual: 'headline', informationDensity: 'low',
      compositionStrategy: 'left-weighted stack', notThis: 'a heading with stacked paragraphs',
      motion: 'static, no animation',
    },
    design: {
      html: overrides?.html ?? '<section class="slide"><header class="kicker">LAUNCH</header><h1 class="hero">Quantum</h1></section>',
      css: overrides?.css ?? '.slide{display:flex;flex-direction:column;padding:96px}.hero{font-size:88px}',
      js: '',
    },
    summary: ['dark hero'],
  };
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
  mocks.saveError = null;
  mocks.versionError = null;
  mocks.casMissesRemaining = 0;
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
    // A structured, broad edit — design mode has its own routing tests; this one
    // covers the preview path for a batch of validated operations.
    const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'add four paragraphs to this slide' }));
    const data = await res.json();
    expect(data.status).toBe('preview');
    expect(data.summary.lines.length).toBeGreaterThan(0);
    expect(mocks.saved).toHaveLength(0);
  });

  it('routes a design request to design generation mode', async () => {
    ownDoc();
    mocks.modelResponse = designReply();
    const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'Design a cinematic title slide about quantum computing' }));
    const data = await res.json();
    // A design is always reviewed before it lands, exactly like other broad work.
    expect(['preview', 'applied']).toContain(data.status);
    if (data.status === 'applied') {
      // The design lands as the slide's canonical source, not as an element.
      const source = data.document.slides[0].source;
      expect(source).toBeTruthy();
      expect(source.html).toContain('Quantum');
      expect(data.document.slides[0].elements.some((e: { kind: string }) => e.kind === 'html')).toBe(false);
      // The client needs to know a design ran so it can measure the render.
      expect(data.mode).toBe('design');
    }
  });

  it('redraws a design from problems measured on the rendered slide', async () => {
    ownDoc();
    mocks.modelResponse = designReply();
    const res = await POST(req({
      presentationId: PID,
      action: 'design',
      intent: 'Redraw the title slide',
      renderProblems: ['2 text elements extend past the slide edge', 'the largest text is only 32px'],
    }));
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.status).toBe('applied');
    expect(data.mode).toBe('design');
    // One commit from the redraw — the review never mutates anything itself.
    expect(mocks.saved).toHaveLength(1);
    expect(data.document.slides[0].source.html).toContain('Quantum');
  });

  it('leaves the slide untouched when a design cannot be produced', async () => {
    ownDoc();
    mocks.modelResponse = { design: { html: '<section class="slide"><img src="https://cdn.test/x.png"/></section>' } };
    const res = await POST(req({ presentationId: PID, action: 'design', intent: 'Build a sophisticated timeline' }));
    const data = await res.json();
    expect(data.status).toBe('error');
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

  it('rejects a text-only reply with no operations instead of committing nothing', async () => {
    ownDoc();
    mocks.modelResponse = { plan: ['Talk'], summary: ['No ops'], destructive: false, operations: [] };
    const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'retitle the heading', slideId: 'slide-1' }));
    expect(res.status).toBe(422);
    const data = await res.json();
    expect(data.status).toBe('error');
    expect(data.errors[0].message).toMatch(/no usable operations/i);
    expect(mocks.saved).toHaveLength(0);
    expect(mocks.versions).toHaveLength(0);
  });

  it('commits real slides for a successful generation request', async () => {
    ownDoc();
    mocks.modelResponse = {
      plan: ['Build'], summary: ['Create 2 slides'], destructive: false,
      operations: [
        { op: 'create_slide', ref: 's1', name: 'Intro' },
        { op: 'create_slide', ref: 's2', name: 'Body', after: '$s1' },
      ],
    };
    const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'add two slides named Intro and Body' }));
    const data = await res.json();
    // Two plain slides need no preview: the generation commits real slides.
    expect(data.status).toBe('applied');
    expect(data.document.slides).toHaveLength(3);
    expect(data.document.slides.map((s: { name: string }) => s.name)).toContain('Intro');
    expect(mocks.saved).toHaveLength(1);
  });

  it('builds a four-slide deck as four separate slides, not one overwritten slide', async () => {
    // Bug B regression: "Create a 4-slide presentation …" used to be routed to
    // the design path, which writes ONE slide's scene and never creates slides,
    // so the deck grew nothing and slide 1 was rewritten on every attempt.
    ownDoc();
    mocks.modelResponse = {
      plan: ['Rise', 'Culture', 'Decline', 'Legacy'],
      summary: ['Four slides, one idea each'],
      destructive: false,
      operations: [
        { op: 'set_slide_source', slideId: 'slide-1', source: { html: '<section class="scene"><h1>Ottoman rise</h1></section>', css: '.scene{color:#111}' } },
        ...[2, 3, 4].flatMap((n) => [
          { op: 'create_slide', ref: `s${n}`, name: `Slide ${n}` },
          { op: 'set_slide_source', slideRef: `s${n}`, source: { html: `<section class="scene"><h1>Ottoman ${['culture', 'decline', 'legacy'][n - 2]}</h1></section>`, css: '.scene{color:#222}' } },
        ]),
      ],
    };
    const intent = 'Create a 4-slide presentation about the Ottoman Empire in Arabic, with slides 1–2 covering the historical rise and cultural achievements, and slides 3–4 covering the empire’s decline and lasting global impact.';
    const res = await POST(req({ presentationId: PID, action: 'plan', intent, slideId: 'slide-1' }));
    expect(res.status).toBe(200);
    let data = await res.json();
    // A deck-wide batch may be previewed first; either way the same document
    // has to come out of it, so approve the preview the way the panel does.
    if (data.status === 'preview') {
      const applied = await POST(req({
        presentationId: PID, action: 'apply', slideId: 'slide-1',
        operations: data.operations, label: intent.slice(0, 120),
      }));
      expect(applied.status).toBe(200);
      data = await applied.json();
    }
    expect(data.status).toBe('applied');
    // Exactly the four slides that were asked for.
    expect(data.document.slides).toHaveLength(4);
    // Each slide kept its OWN scene — nothing was written over another slide.
    const scenes = data.document.slides.map((s: { source?: { html?: string } }) => s.source?.html ?? '');
    expect(new Set(scenes).size).toBe(4);
    expect(scenes[0]).toContain('Ottoman rise');
    expect(scenes[1]).toContain('Ottoman culture');
    expect(scenes[2]).toContain('Ottoman decline');
    expect(scenes[3]).toContain('Ottoman legacy');
    // The starter slide was reused as the deck's first slide, not duplicated.
    expect(data.document.slides[0].id).toBe('slide-1');
    // It was the structured path that ran — design mode writes one slide.
    expect(data.mode).toBeUndefined();
    expect(mocks.saved).toHaveLength(1);
  });

  it('builds four slides from a spelled-out count ("four slides")', async () => {
    // Root-cause regression: the count was read from digits only, so
    // "four slides" never flagged multi-slide creation and the request was
    // routed to design mode — which creates no slides and overwrites the one
    // it designs on every attempt.
    ownDoc();
    mocks.modelResponse = {
      plan: ['Setup', 'Forces', 'Energy', 'Wrap'],
      summary: ['Four slides, one idea each'],
      destructive: false,
      operations: [
        { op: 'set_slide_source', slideId: 'slide-1', source: { html: '<section class="scene"><h1>Physics setup</h1></section>', css: '' } },
        ...[2, 3, 4].flatMap((n) => [
          { op: 'create_slide', ref: `s${n}`, name: `Slide ${n}` },
          { op: 'set_slide_source', slideRef: `s${n}`, source: { html: `<section class="scene"><h1>Topic ${n}</h1></section>`, css: '' } },
        ]),
      ],
    };
    const intent = 'Create a presentation with four slides about physics';
    const res = await POST(req({ presentationId: PID, action: 'plan', intent, slideId: 'slide-1' }));
    expect(res.status).toBe(200);
    let data = await res.json();
    if (data.status === 'preview') {
      const applied = await POST(req({
        presentationId: PID, action: 'apply', slideId: 'slide-1',
        operations: data.operations, label: intent,
      }));
      expect(applied.status).toBe(200);
      data = await applied.json();
    }
    expect(data.status).toBe('applied');
    // Four independent slides — not one slide rewritten four times.
    expect(data.document.slides).toHaveLength(4);
    const scenes = data.document.slides.map((s: { source?: { html?: string } }) => s.source?.html ?? '');
    expect(new Set(scenes).size).toBe(4);
    // Structured path (design mode would set data.mode = 'design').
    expect(data.mode).toBeUndefined();
    // The commit reports the resulting slide count for client verification.
    expect(data.slideCount).toBe(4);
    expect(mocks.saved).toHaveLength(1);
  });

  it('streams instant draft and progressive NDJSON events when stream: true on a multi-slide request', async () => {
    ownDoc();
    mocks.modelResponse = {
      plan: ['Intro', 'Engine', 'Data'],
      summary: ['Three slides'],
      destructive: false,
      operations: [
        { op: 'rename_slide', slideId: 'slide-1', name: 'Intro' },
        { op: 'set_slide_source', slideId: 'slide-1', source: { html: '<section class="r1-scene"><h1>Streaming Intro</h1></section>', css: '.r1-scene h1{font-size:64px}', js: '' } },
        { op: 'create_slide', ref: 's2', name: 'Engine' },
        { op: 'set_slide_source', slideRef: 's2', source: { html: '<section class="r1-scene"><ol class="r1-process-flow"><li class="r1-process-node"><h1>Flow</h1></li></ol></section>', css: '.r1-scene h1{font-size:56px}', js: '' } },
        { op: 'create_slide', ref: 's3', name: 'Closing' },
        { op: 'set_slide_source', slideRef: 's3', source: { html: '<section class="r1-scene"><blockquote class="closing-quote"><h1>Done</h1></blockquote></section>', css: '.r1-scene h1{font-size:64px}', js: '' } },
      ],
    };

    const res = await POST(req({
      presentationId: PID,
      action: 'plan',
      intent: 'Create a 3-slide presentation about Photon Engines',
      slideId: 'slide-1',
      stream: true,
    }));

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/x-ndjson');

    const raw = await res.text();
    const events = raw.trim().split('\n').map((line) => JSON.parse(line) as { type: string; document?: { slides: unknown[] }; status?: number; payload?: { status: string } });
    expect(events.map((e) => e.type)).toEqual(['draft', 'done']);
    expect(events[0].document?.slides).toHaveLength(1);
    expect(['applied', 'preview']).toContain(events[1].payload?.status);

    // Lock was released cleanly once the stream completed.
    const { acquireLock, releaseLock } = await import('@/lib/presentations/agent/execution-budget');
    const owner = acquireLock(PID);
    expect(owner).toBeTruthy();
    if (owner) releaseLock(PID, owner);
  });
});

describe('POST /api/presentations/agent · discuss', () => {
  it('answers without touching the document', async () => {
    ownDoc();
    mocks.modelResponse = { reply: 'Slide 1 has one heading. I suggest raising it to 64px.', proposal: null, needsInput: null };
    const res = await POST(req({ presentationId: PID, action: 'discuss', intent: 'what is on this slide?' }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe('discuss');
    expect(data.reply).toMatch(/64px/);
    expect(data.proposal).toBeNull();
    // A discussion is a read: nothing is written, no version is created.
    expect(mocks.saved).toHaveLength(0);
    expect(mocks.versions).toHaveLength(0);
  });

  it('returns an executable proposal for an agreed task', async () => {
    ownDoc();
    mocks.modelResponse = {
      reply: 'I will enlarge the title and darken it.',
      proposal: { intent: 'On slide-1 set the heading run to 64px and colour #111111', steps: ['Set title size', 'Set title colour'], destructive: false },
      needsInput: null,
    };
    const res = await POST(req({ presentationId: PID, action: 'discuss', intent: 'let us make the title bigger' }));
    const data = await res.json();
    expect(data.proposal.steps).toHaveLength(2);
    expect(mocks.saved).toHaveLength(0);
  });

  it('passes the conversation history so follow-ups build on it', async () => {
    ownDoc();
    mocks.modelResponse = { reply: 'Understood.', proposal: null, needsInput: null };
    const res = await POST(req({
      presentationId: PID,
      action: 'discuss',
      intent: 'do it',
      history: [{ role: 'user', text: 'make it minimal' }, { role: 'agent', text: 'remove the secondary card' }],
    }));
    expect(res.status).toBe(200);
  });

  it('rejects a discussion envelope that smuggles operations', async () => {
    ownDoc();
    mocks.modelResponse = {
      reply: 'done',
      proposal: null,
      needsInput: null,
      operations: [{ op: 'delete_slide', slideId: 'slide-1' }],
    };
    const res = await POST(req({ presentationId: PID, action: 'discuss', intent: 'clean this up' }));
    expect(res.status).toBe(502);
    const data = await res.json();
    expect(data.status).toBe('error');
    expect(mocks.saved).toHaveLength(0);
  });

  it('rejects an empty discussion request', async () => {
    ownDoc();
    const res = await POST(req({ presentationId: PID, action: 'discuss' }));
    expect(res.status).toBe(400);
  });
});

describe('POST /api/presentations/agent · execution budget and fencing', () => {
  function retitleResponse() {
    return {
      plan: ['Retitle'], summary: ['Edit text'],
      destructive: false,
      operations: [{ op: 'update_text', slideId: 'slide-1', elementId: 'el-1', text: { paragraphs: [{ runs: [{ text: 'Budgeted' }] }] } }],
    };
  }

  it('lets a slow-but-within-budget generation call commit', async () => {
    ownDoc();
    mocks.modelResponse = retitleResponse();
    const { runAgentTurn } = await import('@/lib/presentations/agent/model');
    (runAgentTurn as unknown as { mockImplementationOnce: (fn: () => Promise<unknown>) => void }).mockImplementationOnce(
      async () => {
        await new Promise((resolve) => setTimeout(resolve, 120));
        return { response: mocks.modelResponse, model: 'stub' };
      },
    );
    const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'retitle', slideId: 'slide-1' }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe('applied');
    expect(data.document.slides[0].elements[0].text.paragraphs[0].runs[0].text).toBe('Budgeted');
    expect(mocks.saved).toHaveLength(1);
  });

  it('cancels before commit when the client disconnects mid-request', async () => {
    ownDoc();
    mocks.modelResponse = retitleResponse();
    const { runAgentTurn } = await import('@/lib/presentations/agent/model');
    let releaseTurn!: (value: unknown) => void;
    const gate = new Promise((resolve) => { releaseTurn = resolve; });
    (runAgentTurn as unknown as { mockImplementationOnce: (fn: () => Promise<unknown>) => void }).mockImplementationOnce(
      () => gate,
    );
    const controller = new AbortController();
    const pending = POST(req({ presentationId: PID, action: 'plan', intent: 'retitle', slideId: 'slide-1' }, { signal: controller.signal }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    controller.abort();
    releaseTurn({ response: mocks.modelResponse, model: 'stub' });
    const res = await pending;
    // Cancelled, never success — and nothing was persisted.
    expect(res.status).toBe(499);
    const data = await res.json();
    expect(data.status).toBe('error');
    expect(data.errors[0].message).toMatch(/cancelled|nothing was saved/i);
    expect(mocks.saved).toHaveLength(0);
    expect(mocks.versions).toHaveLength(0);
    // The lock was released despite the abort: the deck accepts new work.
    const { acquireLock, releaseLock } = await import('@/lib/presentations/agent/execution-budget');
    const owner = acquireLock(PID);
    expect(owner).toBeTruthy();
    if (owner) releaseLock(PID, owner);
  });

  it('refuses a stale worker commit after a newer transaction (409, no overwrite)', async () => {
    ownDoc();
    mocks.modelResponse = retitleResponse();
    const { runAgentTurn } = await import('@/lib/presentations/agent/model');
    (runAgentTurn as unknown as { mockImplementationOnce: (fn: () => Promise<unknown>) => void }).mockImplementationOnce(
      async () => {
        // A newer transaction lands while this worker awaits the model: it
        // edits the SAME slide this batch is about to rewrite.
        mocks.doc!.version = 4;
        const slides = (mocks.doc!.document as { slides: Record<string, unknown>[] }).slides;
        slides[0].name = 'Newer name by another writer';
        return { response: mocks.modelResponse, model: 'stub' };
      },
    );
    const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'retitle', slideId: 'slide-1' }));
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.status).toBe('error');
    expect(data.errors[0].message).toMatch(/changed while the AI was working/i);
    expect(mocks.saved).toHaveLength(0);
    expect(mocks.versions).toHaveLength(0);
    // The newer version is untouched by the stale worker.
    const slides = (mocks.doc!.document as { slides: Record<string, unknown>[] }).slides;
    expect(slides[0].name).toBe('Newer name by another writer');
    expect(mocks.doc!.version).toBe(4);
  });

  it('commits a version-only move by re-fencing (autosave echo, no 409)', async () => {
    // Deterministic trigger for the original bug: an autosave bumps the version
    // while the AI request is in flight, but writes byte-identical content.
    ownDoc();
    mocks.modelResponse = retitleResponse();
    const { runAgentTurn } = await import('@/lib/presentations/agent/model');
    (runAgentTurn as unknown as { mockImplementationOnce: (fn: () => Promise<unknown>) => void }).mockImplementationOnce(
      async () => {
        mocks.doc!.version = 7; // echo autosave: version moved, document did not
        return { response: mocks.modelResponse, model: 'stub' };
      },
    );
    const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'retitle', slideId: 'slide-1' }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe('applied');
    // Re-fenced onto the moved row, so the commit landed on top of v7.
    expect(data.version).toBe(8);
    expect(data.document.slides[0].elements[0].text.paragraphs[0].runs[0].text).toBe('Budgeted');
    expect(mocks.saved).toHaveLength(1);
    expect((mocks.doc!.document as { title: string }).title).toBe('T');
  });

  it('rebases over an independent change so both writers keep their work', async () => {
    // Another writer changed a deck field this batch never touches; the AI
    // result must be re-applied on top of it instead of being rejected or
    // clobbering it.
    ownDoc();
    mocks.modelResponse = retitleResponse();
    const { runAgentTurn } = await import('@/lib/presentations/agent/model');
    (runAgentTurn as unknown as { mockImplementationOnce: (fn: () => Promise<unknown>) => void }).mockImplementationOnce(
      async () => {
        mocks.doc!.version = 5;
        (mocks.doc!.document as { title: string }).title = 'Renamed by a collaborator';
        return { response: mocks.modelResponse, model: 'stub' };
      },
    );
    const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'retitle', slideId: 'slide-1' }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe('applied');
    // The AI edit survived…
    expect(data.document.slides[0].elements[0].text.paragraphs[0].runs[0].text).toBe('Budgeted');
    // …and so did the collaborator's change.
    expect(data.document.title).toBe('Renamed by a collaborator');
    expect(data.version).toBe(6);
    expect(mocks.saved).toHaveLength(1);
    expect(mocks.doc!.version).toBe(6);
  });

  it('stops after the bounded rebase budget instead of looping', async () => {
    // The row keeps moving under every attempt: exactly MAX_COMMIT_REBASES
    // reconciliations are tried, then the commit reports 409.
    ownDoc();
    mocks.modelResponse = retitleResponse();
    mocks.casMissesRemaining = 3;
    const { runAgentTurn } = await import('@/lib/presentations/agent/model');
    (runAgentTurn as unknown as { mockImplementationOnce: (fn: () => Promise<unknown>) => void }).mockImplementationOnce(
      async () => {
        return { response: mocks.modelResponse, model: 'stub' };
      },
    );
    const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'retitle', slideId: 'slide-1' }));
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.errors[0].message).toMatch(/changed while the AI was working/i);
    expect(mocks.saved).toHaveLength(0);
    // Bounded: initial attempt + MAX_COMMIT_REBASES retries.
    expect(mocks.casMissesRemaining).toBe(0);
  });

  it('rejects a second concurrent transaction while one holds the lock', async () => {
    ownDoc();
    const { acquireLock, releaseLock } = await import('@/lib/presentations/agent/execution-budget');
    const holder = acquireLock(PID);
    expect(holder).toBeTruthy();
    try {
      const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'retitle' }));
      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.errors[0].message).toMatch(/already running/);
      expect(mocks.saved).toHaveLength(0);
    } finally {
      if (holder) releaseLock(PID, holder);
    }
    // After release the same request proceeds normally.
    mocks.modelResponse = retitleResponse();
    const res2 = await POST(req({ presentationId: PID, action: 'plan', intent: 'retitle', slideId: 'slide-1' }));
    expect(res2.status).toBe(200);
    expect((await res2.json()).status).toBe('applied');
  });
});

describe('POST /api/presentations/agent · failure boundary', () => {
  function retitleResponse() {
    return {
      plan: ['Retitle'], summary: ['Edit text'],
      destructive: false,
      operations: [{ op: 'update_text', slideId: 'slide-1', elementId: 'el-1', text: { paragraphs: [{ runs: [{ text: 'Boundary' }] }] } }],
    };
  }

  it('maps a transient database save failure to a structured retryable 503', async () => {
    ownDoc();
    mocks.modelResponse = retitleResponse();
    mocks.saveError = {
      code: '57014',
      message: 'canceling statement due to statement timeout',
      status: 500,
    };
    const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'retitle', slideId: 'slide-1' }));
    expect(res.status).toBe(503);
    expect(res.headers.get('X-Request-Id')).toBeTruthy();
    const data = await res.json();
    expect(data.status).toBe('error');
    expect(data.code).toBe('database_unavailable');
    expect(data.retryable).toBe(true);
    expect(typeof data.requestId).toBe('string');
    expect(data.errors[0].message).toMatch(/temporarily unavailable|nothing was saved/i);
    // Provider/SQL internals never cross the boundary.
    const body = JSON.stringify(data);
    expect(body).not.toContain('statement timeout');
    expect(body).not.toContain('57014');
    expect(mocks.saved).toHaveLength(0);
  });

  it('maps a check-constraint rejection to 422 without leaking SQL text', async () => {
    ownDoc();
    mocks.modelResponse = retitleResponse();
    mocks.saveError = {
      code: '23514',
      message: 'new row for relation "presentations" violates check constraint "presentations_title_check"',
      status: 400,
    };
    const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'retitle', slideId: 'slide-1' }));
    expect(res.status).toBe(422);
    const data = await res.json();
    expect(data.code).toBe('save_rejected');
    const body = JSON.stringify(data);
    expect(body).not.toContain('presentations_title_check');
    expect(body).not.toContain('new row for relation');
  });

  it('turns an unexpected internal exception into a correlated 500 with no stack leak', async () => {
    ownDoc();
    mocks.modelError = new Error('SECRET_INTERNAL_TOKEN: invariant exploded at /srv/app/route.ts');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'retitle', slideId: 'slide-1' }));
      expect(res.status).toBe(500);
      const data = await res.json();
      expect(data.status).toBe('error');
      expect(data.code).toBe('internal_error');
      expect(typeof data.requestId).toBe('string');
      expect(data.errors[0].message).toContain(data.requestId);
      const body = JSON.stringify(data);
      expect(body).not.toContain('SECRET_INTERNAL_TOKEN');
      expect(body).not.toContain('/srv/app/route.ts');
      expect(body).not.toContain('at ');
      // Full diagnostics still reach the server log, correlated by request id.
      expect(logged).toHaveBeenCalled();
      expect(String(logged.mock.calls[0]?.join(' '))).toContain(data.requestId);
    } finally {
      logged.mockRestore();
    }
  });

  it('reports an unreadable stored document as 422, not a 500', async () => {
    ownDoc();
    mocks.doc!.document = { schemaVersion: 999999, slides: [] };
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'retitle' }));
      expect(res.status).toBe(422);
      const data = await res.json();
      expect(data.code).toBe('invalid_stored_document');
      expect(data.errors[0].message).toMatch(/could not be read|nothing was changed/i);
    } finally {
      logged.mockRestore();
    }
  });

  it('keeps a successful save successful when only the version checkpoint fails', async () => {
    ownDoc();
    mocks.modelResponse = retitleResponse();
    mocks.versionError = { code: '42501', message: 'permission denied for table presentation_versions' };
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const res = await POST(req({ presentationId: PID, action: 'plan', intent: 'retitle', slideId: 'slide-1' }));
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.status).toBe('applied');
      expect(data.version).toBe(4);
      // The deck itself was persisted exactly once; the checkpoint failure is
      // logged and never turns the commit into a retryable error.
      expect(mocks.saved).toHaveLength(1);
      expect(warned).toHaveBeenCalled();
    } finally {
      warned.mockRestore();
    }
  });

  it('honors explicit R1 Editorial theme and repairs low-contrast white text before commit', async () => {
    ownDoc();
    mocks.modelResponse = {
      ...designReply({
        html: '<section class="slide"><header class="kicker">R1</header><h1 class="hero" style="color:#ffffff">Editorial Briefing</h1></section>',
        css: '.slide{background:#FAF7F1;padding:72px}.kicker{color:rgba(255,255,255,0.85);font-size:14px}.hero{font-size:72px;color:#ffffff}',
      }),
      plan: {
        ...designReply().plan,
        palette: ['#FAF7F1', '#1C1917'],
      },
    };
    const res = await POST(
      req({
        presentationId: PID,
        action: 'design',
        intent: 'Build an editorial briefing slide',
        theme: 'R1 Editorial',
      }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe('applied');
    expect(data.document.theme.name).toBe('R1 Editorial');
    const slideSource = data.document.slides[0].source;
    expect(slideSource.html).not.toContain('color:#ffffff');
    expect(slideSource.css).not.toMatch(/color:\s*#ffffff/i);
  });
});
