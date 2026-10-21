import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ─── POST /api/lessons/part — route-level recovery tests ────────────────────
//
// Production regression (2026-10): Gemini returned lesson JSON whose LaTeX
// content carried RAW backslashes ("\sqrt", "\alpha") and every request died
// in JSON.parse with "Bad escaped character in JSON", surfacing to the student
// as a generic 500 / "Could not prepare this part.".
//
// These tests exercise the REAL route and the REAL generateJson/extractJson
// pipeline; only true system boundaries are mocked — the Supabase client
// (in-memory store), request origin, rate limit, and the admin-registry /
// welcome / policy readers. No paid API calls, no real Gemini key: the Gemini
// transport is stubbed at its exact production boundary (HTTP fetch).
//
// String-escape note: '\\' in this file's TS source is ONE backslash, which is
// how the LaTeX a lesson value must contain is written here.

/** Shared with the mock factories (hoisted). */
const state = vi.hoisted(() => ({
  client: undefined as unknown,
  stores: undefined as unknown,
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => state.client),
  createServiceSupabaseClient: vi.fn(() => state.client),
}));

vi.mock('@/lib/auth/origin', () => ({
  originGuard: vi.fn(() => null),
}));

vi.mock('@/lib/rate-limit', () => ({
  rateLimit: vi.fn(async () => ({})),
}));

vi.mock('@/lib/r1/guard', () => ({
  resolveWelcomeCompleted: vi.fn(async () => true),
  WELCOME_REQUIRED_MESSAGE:
    'You need to complete your R1 Welcome Experience before you can use R1 University.',
}));

vi.mock('@/lib/r1/learning-policy/db', () => ({
  buildLessonPolicyContext: vi.fn(async () => null),
}));

vi.mock('@/lib/ai/provider-registry', () => ({
  getActiveProviderConfig: vi.fn(async () => null),
}));

// ─── In-memory Supabase store ────────────────────────────────────────────────

const LESSON_ID = 'lesson-1';
const USER_ID = 'user-1';
const TEST_API_KEY = 'test-gemini-key-0000000';

interface FakePartRow {
  id: string;
  lesson_id: string;
  part_number: number;
  title: string;
  summary: string;
  content: unknown;
  status: string;
  created_at: string;
  updated_at: string;
}

interface DbOptions {
  user?: { id: string } | null;
  geminiKey?: string;
  lesson?: Record<string, any>;
  /** Sent for the profiles.welcome_assessment lookup (null → no focus block). */
  welcomeAssessment?: Record<string, unknown> | null;
}

/**
 * Build one request-scoped fake Supabase client: registers it in the hoisted
 * state (the mock factory hands it to every importer) and returns the stores
 * so a test can assert observable side effects (persisted rows, status).
 */
function freshDb(options: DbOptions = {}): Map<string, FakePartRow> {
  const user = options.user === null ? null : (options.user ?? { id: USER_ID });
  const geminiKey = options.geminiKey ?? TEST_API_KEY;
  const lessonRow: Record<string, any> = {
    id: LESSON_ID,
    title: 'Quadratic equations',
    subject: 'Mathematics',
    stage: 'high',
    level: 10,
    language: 'en',
    status: 'generating',
    creator_id: USER_ID,
    blueprint: [
      { title: 'Introducing quadratics', summary: 'definition and recognition' },
      { title: 'Completing the square', summary: 'the stored method' },
      { title: 'Applications', summary: 'word problems' },
    ],
    education_level: null,
    specialization: null,
    academic_year: null,
    ...(options.lesson ?? {}),
  };
  const lessons = new Map([[LESSON_ID, lessonRow]]);
  const parts = new Map<string, FakePartRow>();

  /** PostgREST-flavoured query builder over the in-memory store. */
  const fromTable = (table: string): any => {
    const eqs: [string, unknown][] = [];
    let lt: [string, number] | null = null;
    const matching = (rows: Array<Record<string, any>>): Array<Record<string, any>> =>
      rows.filter(
        (row) =>
          eqs.every(([col, value]) => row[col] === value) &&
          (!lt || Number(row[lt[0]]) < lt[1]),
      );

    if (table === 'ai_lessons') {
      const api: any = {
        select: () => api,
        eq: (col: string, v: unknown) => {
          eqs.push([col, v]);
          return api;
        },
        maybeSingle: async () => ({
          data: matching([...lessons.values()])[0] ?? null,
          error: null,
        }),
        update: (patch: Record<string, any>) => ({
          eq: async (col: string, v: unknown) => {
            for (const row of lessons.values()) {
              if (row[col] !== v) continue;
              for (const [k, val] of Object.entries(patch)) row[k] = val;
            }
            return { data: null, error: null };
          },
        }),
      };
      return api;
    }

    if (table === 'ai_lesson_parts') {
      const api: any = {
        select: () => api,
        eq: (col: string, v: unknown) => {
          eqs.push([col, v]);
          return api;
        },
        lt: (col: string, v: number) => {
          lt = [col, v];
          return api;
        },
        order: async () => ({
          data: matching([...parts.values()]).sort((a, b) => a.part_number - b.part_number),
          error: null,
        }),
        maybeSingle: async () => ({
          data: matching([...parts.values()])[0] ?? null,
          error: null,
        }),
        insert: (row: Omit<FakePartRow, 'id' | 'created_at' | 'updated_at'>) => ({
          select: () => ({
            single: async () => {
              const key = `${row.lesson_id}:${row.part_number}`;
              // Real DB semantics: UNIQUE (lesson_id, part_number) rejects a
              // second insert of the same part — the race the route recovers
              // from with code 23505.
              if (parts.has(key)) {
                return {
                  data: null,
                  error: {
                    code: '23505',
                    message:
                      'duplicate key value violates unique constraint "ai_lesson_parts_lesson_id_part_number_key"',
                  },
                };
              }
              const stored: FakePartRow = {
                id: `part-${parts.size + 1}`,
                lesson_id: row.lesson_id,
                part_number: row.part_number,
                title: row.title,
                summary: row.summary,
                content: row.content,
                status: row.status,
                created_at: '2026-10-21T00:00:00.000Z',
                updated_at: '2026-10-21T00:00:00.000Z',
              };
              parts.set(key, stored);
              return { data: stored, error: null };
            },
          }),
        }),
      };
      return api;
    }

    if (table === 'profiles') {
      const api: any = {
        select: () => api,
        eq: (col: string, v: unknown) => {
          eqs.push([col, v]);
          return api;
        },
        maybeSingle: async () => ({
          data:
            options.welcomeAssessment === undefined
              ? null
              : { welcome_assessment: options.welcomeAssessment ?? null },
          error: null,
        }),
      };
      return api;
    }

    // Unknown tables back the ai-store RPC lookups (never rows in these
    // tests) — mirrors Supabase returning no data for absent RPCs, which the
    // callers treat as "no user configuration" by contract.
    const api: any = {
      select: () => api,
      eq: () => api,
      limit: () => api,
      order: () => api,
      maybeSingle: async () => ({ data: null, error: null }),
    };
    return api;
  };

  state.client = {
    auth: { getUser: async () => ({ data: { user } }) },
    rpc: async (name: string) =>
      name === 'get_my_gemini_key' || name === 'get_my_ai_key'
        ? { data: geminiKey, error: null }
        : { data: null, error: null },
    from: fromTable,
  };
  state.stores = { lessons, parts };
  return parts;
}

// ─── Gemini HTTP boundary helpers (same shape as llm-json-recovery tests) ───

function geminiResponse(status: number, body: string, json?: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => body,
    json: async () => json ?? {},
  } as unknown as Response;
}

/** A 200 Gemini response whose generated content is `text`. */
function geminiContent(text: string) {
  return geminiResponse(
    200,
    JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }),
    { candidates: [{ content: { parts: [{ text }] } }] },
  );
}

/** Parsed request payload of the nth fetch call. */
function requestPayload(
  fetchMock: unknown,
  index: number,
): {
  generationConfig?: Record<string, unknown>;
  contents?: { parts?: { text?: string }[] }[];
} {
  const init = (fetchMock as { mock: { calls: unknown[][] } }).mock.calls[index]?.[1] as
    | { body?: string }
    | undefined;
  return JSON.parse(init?.body ?? '{}');
}

function fetchUrl(fetchMock: unknown, index: number): string {
  return String((fetchMock as { mock: { calls: unknown[][] } }).mock.calls[index]?.[0]);
}

/**
 * The lesson part JSON as the model wrote it in production: a string value
 * whose backslashes are RAW single characters. Concatenation keeps them
 * single so JSON.parse sees exactly the bytes production did.
 */
function rawBackslashReply(content: string): string {
  return (
    '{"partNumber":2,' +
    '"partTitle":"Completing the square",' +
    '"summary":"The stored method after factoring.",' +
    '"sections":[{"type":"formula","title":"Quadratic formula","content":"' +
    content +
    '"}]}'
  );
}

// '\\f' in TS source is backslash + f (the raw LaTeX bytes), while '\f' would
// already be a form feed in the test's own string — the exact distinction the
// recovery logic must draw.
const RAW_FRACTION_CONTENT = 'Write \\frac{1}{2} for one half.'; // \f is a VALID escape → JSON.parse silently corrupts
const RAW_ROOT_CONTENT = 'The root is \\sqrt{2} and the angle is \\alpha.'; // \s/\a are INVALID escapes → production's "Bad escaped character"
/** A reply damaged beyond local repair: the model dropped the escapes around
 *  inner quotes, so the JSON string terminates mid-value and JSON.parse bails. */
const QUOTE_SLIP_REPLY =
  '{"partNumber":2,"partTitle":"Quoting","summary":"word sample.",'
  + '"sections":[{"type":"formula","title":"Quotes",'
  + '"content":"He said "keep " going and left"}]}';

/** The properly escaped reply: a plain object JSON.stringify produces the
 *  exact bytes a compliant provider sends under responseMimeType JSON mode. */
function escapedReply(partTitle: string, summary: string, content: string): string {
  return JSON.stringify({
    partNumber: 2,
    partTitle,
    summary,
    sections: [{ type: 'formula', title: 'Quadratic formula', content }],
  });
}

function postRequest(
  body: { lessonId?: string; partNumber?: number; model?: string; apiKey?: string } = {},
): NextRequest {
  return new NextRequest('http://localhost:3000/api/lessons/part', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lessonId: LESSON_ID, partNumber: 2, ...body }),
  });
}

async function postLessonPart(body?: Parameters<typeof postRequest>[0]) {
  const { POST } = await import('@/app/api/lessons/part/route');
  const res = await POST(postRequest(body));
  const json = (await res.json()) as Record<string, any>;
  return { res, json };
}

// ─── env isolation (deterministic model chain + key resolution) ─────────────

const ENV_KEYS = [
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'GEMINI_MODEL',
  'GEMINI_FALLBACK_MODEL',
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_SERVICE_KEY',
] as const;
let savedEnv: Record<string, string | undefined> = {};

describe('POST /api/lessons/part — generation, recovery and failure classes', () => {
  beforeEach(() => {
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    vi.resetModules();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
  });

  // Regression: silent corruption. "\frac" IS valid JSON but decodes to
  // form feed + "rac" — lessons used to store the mangled math.
  it('stores the real LaTeX when the model emits raw valid escapes, with no second model call', async () => {
    const parts = freshDb();
    const fetchMock = vi.fn(async () => geminiContent(rawBackslashReply(RAW_FRACTION_CONTENT)));
    vi.stubGlobal('fetch', fetchMock);

    const { res, json } = await postLessonPart();

    expect(res.status).toBe(200);
    expect(json.cached).toBe(false);
    // One model call: the reply parsed (plain path) and the escape-corrected
    // parse was preferred — regeneration never needed for this failure class.
    expect(fetchMock.mock.calls).toHaveLength(1);
    expect(requestPayload(fetchMock, 0).generationConfig?.responseMimeType).toBe(
      'application/json',
    );
    const saved = json.part?.content;
    expect(saved.sections).toHaveLength(1);
    expect(saved.sections[0].content).toContain('\\frac{1}{2}');
    expect(saved.sections[0].content).not.toContain('\u000C'); // no silent corruption
    expect(parts.size).toBe(1);
    // The lesson becomes ready once its first part exists.
    const stores = state.stores as { lessons: Map<string, Record<string, any>> };
    expect(stores.lessons.get(LESSON_ID)?.status).toBe('ready');
  });

  // Regression: the production failure itself. "\sqrt"/"\alpha" bytes made
  // JSON.parse throw "Bad escaped character in JSON" and the whole endpoint
  // return 500; today the same bytes parse and store the real LaTeX.
  it('parses the reply production crashed on ("Bad escaped character") with no extra model call', async () => {
    const parts = freshDb();
    const fetchMock = vi.fn(async () => geminiContent(rawBackslashReply(RAW_ROOT_CONTENT)));
    vi.stubGlobal('fetch', fetchMock);

    const { res, json } = await postLessonPart();

    expect(res.status).toBe(200);
    expect(json.cached).toBe(false);
    // Repaired locally by the bounded escape fix — no corrective regeneration.
    expect(fetchMock.mock.calls).toHaveLength(1);
    const saved = json.part?.content;
    expect(saved.sections[0].content).toContain('\\sqrt{2}');
    expect(saved.sections[0].content).toContain('\\alpha');
    expect(parts.size).toBe(1);
  });

  it('uses exactly one corrective retry with escaping instructions when no local repair can fix the reply', async () => {
    const parts = freshDb();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(geminiContent(QUOTE_SLIP_REPLY))
      .mockResolvedValueOnce(
        geminiContent(
          escapedReply('Completing the square', 'Sums up the stored method.', 'He said "keep going" and left.'),
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const { res, json } = await postLessonPart();

    expect(res.status).toBe(200);
    expect(json.cached).toBe(false);
    expect(fetchMock.mock.calls).toHaveLength(2);
    // The corrective attempt says what was wrong and how to escape — the fix
    // for "attempt 2 reused an identical prompt and failed identically".
    const retryPrompt = requestPayload(fetchMock, 1).contents?.[0]?.parts?.[0]?.text ?? '';
    expect(retryPrompt).toContain('your previous reply was not valid JSON');
    expect(retryPrompt).toContain('write every backslash as two backslashes');
    // The retried attempt persists; only one part row exists.
    const saved = json.part?.content;
    expect(saved.sections[0].content).toContain('keep going');
    expect(parts.size).toBe(1);
  });

  it('answers 502 malformed_output and stores nothing when the model never produces JSON', async () => {
    const parts = freshDb();
    const fetchMock = vi.fn(async () => geminiContent('Here is your lesson, enjoy!'));
    vi.stubGlobal('fetch', fetchMock);

    const { res, json } = await postLessonPart();

    expect(res.status).toBe(502);
    expect(json.code).toBe('malformed_output');
    expect(json.error).toBe('The AI model returned malformed data for this part. Please try again.');
    // One bounded corrective retry, then a classified failure — and never an
    // empty/placeholder part row left behind.
    expect(fetchMock.mock.calls).toHaveLength(2);
    expect(parts.size).toBe(0);
  });

  it('maps a provider 401 to provider_auth without leaking the upstream error body', async () => {
    const parts = freshDb();
    const fetchMock = vi.fn(async () =>
      geminiResponse(
        401,
        '{"error":{"code":401,"message":"API key not valid. Please pass a valid API key.","status":"UNAUTHENTICATED"}}',
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { res, json } = await postLessonPart();

    // Distinct status + code so the reader can say "fix your key", unlike the
    // 502 malformed-output class — and terminal: no second, doomed call.
    expect(res.status).toBe(401);
    expect(json.code).toBe('provider_auth');
    expect(json.error).toContain('Gemini API key is invalid');
    // The raw upstream body must not reach the client (a historic leak vector
    // for provider internals); it stays in server-side logs only.
    expect(JSON.stringify(json)).not.toContain('API key not valid');
    expect(fetchMock.mock.calls).toHaveLength(1);
    expect(parts.size).toBe(0);
  });

  it('serves an already-persisted part from the database cache without contacting the model', async () => {
    const parts = freshDb();
    parts.set(`${LESSON_ID}:2`, {
      id: 'part-9',
      lesson_id: LESSON_ID,
      part_number: 2,
      title: 'Completing the square',
      summary: 'Earlier scope.',
      content: {
        partNumber: 2,
        partTitle: 'Completing the square',
        summary: '',
        sections: [{ type: 'formula', title: 'Quadratic formula', content: 'x = \\frac{-b}{2a}' }],
      },
      status: 'ready',
      created_at: '2026-10-20T00:00:00.000Z',
      updated_at: '2026-10-20T00:00:00.000Z',
    });
    const fetchMock = vi.fn(async () => {
      throw new Error('the model must not be called for a cached part');
    });
    vi.stubGlobal('fetch', fetchMock);

    const { res, json } = await postLessonPart();

    expect(res.status).toBe(200);
    expect(json.cached).toBe(true);
    expect(json.part?.title).toBe('Completing the square');
    expect(json.part?.content?.sections?.[0]?.content).toContain('\\frac{-b}{2a}');
    expect(fetchMock.mock.calls).toHaveLength(0);
    expect(parts.size).toBe(1); // no duplicate insert
  });

  it('serves the concurrent winner when its own insert loses the unique-constraint race (23505)', async () => {
    const parts = freshDb();
    const WINNER: FakePartRow = {
      id: 'part-race',
      lesson_id: LESSON_ID,
      part_number: 2,
      title: 'From the other tab',
      summary: 'Inserted by the concurrent request.',
      content: {
        partNumber: 2,
        partTitle: 'From the other tab',
        summary: '',
        sections: [{ type: 'explanation', title: 'T', content: 'C' }],
      },
      status: 'ready',
      created_at: '2026-10-21T00:00:00.000Z',
      updated_at: '2026-10-21T00:00:00.000Z',
    };
    // Simulate the race: while this request waits for the model, the winning
    // tab's insert lands in the database first.
    const fetchMock = vi.fn(async () => {
      if (!parts.has(`${LESSON_ID}:2`)) parts.set(`${LESSON_ID}:2`, WINNER);
      return geminiContent(escapedReply('Completing the square', 'Sums up.', 'content'));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { res, json } = await postLessonPart();

    expect(res.status).toBe(200);
    expect(json.cached).toBe(true);
    expect(json.part?.title).toBe('From the other tab');
    // The unique constraint means our row never landed — exactly one part row
    // exists, the winner's, and the loser reported success as a cache hit.
    expect(parts.size).toBe(1);
    expect(parts.get(`${LESSON_ID}:2`)?.title).toBe('From the other tab');
  });

  it('asks the student for a Gemini key and sends no request when no key resolves', async () => {
    freshDb({ geminiKey: '' });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const { res, json } = await postLessonPart();

    expect(res.status).toBe(401);
    expect(json.error).toContain('Please enter your Gemini API key');
    // Fail-closed: without a key nothing is ever sent anywhere.
    expect(fetchMock.mock.calls).toHaveLength(0);
  });

  it("rejects a requested model outside the caller's available set with 400 invalid_model", async () => {
    freshDb();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const { res, json } = await postLessonPart({ model: 'definitely-not-a-model' });

    expect(res.status).toBe(400);
    expect(json.code).toBe('invalid_model');
    expect(json.error).toContain('not available');
    expect(fetchMock.mock.calls).toHaveLength(0);
  });

  it('routes an available explicit model selection to that model endpoint', async () => {
    freshDb();
    const fetchMock = vi.fn(async () =>
      geminiContent(
        escapedReply('Completing the square', 'Sums up.', 'The quadratic formula \\frac{-b}{2a}.'),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { res, json } = await postLessonPart({ model: 'gemini-3.1-pro' });

    expect(res.status).toBe(200);
    expect(json.cached).toBe(false);
    // The user's pick leads the chain; the configured fallbacks trail it.
    expect(fetchUrl(fetchMock, 0)).toContain('/models/gemini-3.1-pro:generateContent');
  });
});
