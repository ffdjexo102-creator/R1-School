import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// POST /api/courses/dialogue — provider-failure sanitization regression.
// A raw Gemini 400/API_KEY_INVALID upstream body must never reach the
// client: the Course Generator UI renders the route's `error` verbatim.
// The real llm transport runs here (only the network + auth edges mocked),
// so this test replays the exact production failure end to end.

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: vi.fn(() => ({
    auth: {
      getUser: vi.fn(async () => ({ data: { user: { id: 'qa-user' } }, error: null })),
    },
  })),
}));

vi.mock('@/lib/auth/origin', () => ({
  originGuard: vi.fn(() => null),
}));

vi.mock('@/lib/r1/guard', () => ({
  resolveWelcomeCompleted: vi.fn(async () => true),
}));

vi.mock('@/lib/rate-limit', () => ({
  rateLimit: vi.fn(async () => ({})),
}));

vi.mock('@/lib/ai/resolve-key', () => ({
  resolveAiKey: vi.fn(async () => 'invalid-key-for-qa'),
}));

vi.mock('@/lib/ai/provider-registry', () => ({
  getActiveProviderConfig: vi.fn(async () => null),
}));

vi.mock('@/lib/ai/runtime', () => ({
  runCompletion: vi.fn(async () => null),
}));

const RAW_UPSTREAM_400 =
  '{ "error": { "code": 400, "message": "API key not valid. Please pass a valid API key.", ' +
  '"status": "INVALID_ARGUMENT", "details": [ { "@type": "type.googleapis.com/google.rpc.ErrorInfo", ' +
  '"reason": "API_KEY_INVALID", "domain": "googleapis.com", ' +
  '"metadata": { "service": "generativelanguage.googleapis.com" } } ] } }';

function geminiResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    json: async () => body,
  } as unknown as Response;
}

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/courses/dialogue', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const VALID_BODY = {
  topic: 'Photosynthesis',
  language: 'en',
  level: 'Secondary',
  purpose: 'Teach a new idea',
  participants: [
    { name: 'Tutor', role: 'Teacher' },
    { name: 'Learner', role: 'Student' },
  ],
};

const DIALOGUE_JSON = {
  title: 'Photosynthesis',
  participants: [
    { name: 'Tutor', role: 'Teacher' },
    { name: 'Learner', role: 'Student' },
  ],
  html: '<p>Tutor: Plants turn light into food.</p>',
};

describe('POST /api/courses/dialogue — provider error sanitization', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('returns the fixed sanitized message on Gemini 400/API_KEY_INVALID (no raw body)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => geminiResponse(400, RAW_UPSTREAM_400)));
    const { POST } = await import('@/app/api/courses/dialogue/route');
    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(502);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.error).toBe(
      'Unable to generate the dialogue. Please check your AI provider configuration and try again.',
    );
    expect(String(body.error)).not.toContain('API_KEY_INVALID');
    expect(String(body.error)).not.toContain('googleapis');
    expect(String(body.error)).not.toContain('type.googleapis');
    expect(String(body.error)).not.toContain('{ "error"');
  });

  it('still generates a dialogue document on the success path', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        geminiResponse(200, {
          candidates: [{ content: { parts: [{ text: JSON.stringify(DIALOGUE_JSON) }] } }],
        }),
      ),
    );
    const { POST } = await import('@/app/api/courses/dialogue/route');
    const res = await POST(makeRequest(VALID_BODY));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { document?: { title?: string; html?: string } };
    expect(body.document?.title).toBe('Photosynthesis');
    expect(body.document?.html).toContain('Plants turn light into food.');
  });

  it('keeps request validation intact (missing topic stays 400)', async () => {
    const { POST } = await import('@/app/api/courses/dialogue/route');
    const res = await POST(makeRequest({ ...VALID_BODY, topic: '' }));
    expect(res.status).toBe(400);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.error).toBe('Please enter a topic.');
  });
});
