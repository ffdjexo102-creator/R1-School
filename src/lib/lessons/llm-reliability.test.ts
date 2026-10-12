import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Reliability of the legacy Gemini path in src/lib/lessons/llm.ts:
// terminal credential rejections must not be retried blindly, transient
// outages must fall through to the next model, and malformed replies stay
// bounded.

vi.mock('@/lib/ai/provider-registry', () => ({
  getActiveProviderConfig: vi.fn(async () => null),
}));

vi.mock('@/lib/ai/runtime', () => ({
  runCompletion: vi.fn(async () => null),
}));

import { LlmProviderError, generateJson } from './llm';

function geminiResponse(status: number, body: string, json?: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => body,
    json: async () => json ?? {},
  } as unknown as Response;
}

/** A 200 response whose generated text content is `text`. */
function geminiContent(text: string) {
  return geminiResponse(200, JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), {
    candidates: [{ content: { parts: [{ text }] } }],
  });
}

const VALID_JSON = '{"title":"T","subject":"S","parts":[{"title":"A","summary":"B"},{"title":"C","summary":"D"}]}';

describe('generateJson — reliability', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('does not retry a definitive credential rejection (one fetch, then throw)', async () => {
    const fetchMock = vi.fn(async () =>
      geminiResponse(401, '{"error":{"code":401,"message":"API key not valid"}}'),
    );
    vi.stubGlobal('fetch', fetchMock);
    const err = await generateJson({ systemPrompt: 's', userPrompt: 'u', apiKey: 'bad-key-1234567890' }).then(
      () => null as unknown as Error,
      (thrown: unknown) => thrown as Error,
    );
    expect(err).toBeInstanceOf(LlmProviderError);
    expect((err as LlmProviderError).status).toBe(401);
    // The old code issued the same rejected request twice ("two attempts
    // failed because the provider rejected its credentials").
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falls through to the fallback model after a transient 503', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(geminiResponse(503, '{"error":{"code":503}}'))
      .mockResolvedValueOnce(geminiContent(VALID_JSON));
    vi.stubGlobal('fetch', fetchMock);
    const out = await generateJson<{ title: string }>({
      systemPrompt: 's',
      userPrompt: 'u',
      apiKey: 'good-key-1234567890',
    });
    expect(out.title).toBe('T');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('falls through to the fallback model after a network failure', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(geminiContent(VALID_JSON));
    vi.stubGlobal('fetch', fetchMock);
    const out = await generateJson<{ title: string }>({
      systemPrompt: 's',
      userPrompt: 'u',
      apiKey: 'good-key-1234567890',
    });
    expect(out.title).toBe('T');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('stays bounded on malformed model responses', async () => {
    const fetchMock = vi.fn(async () => geminiContent('not json at all'));
    vi.stubGlobal('fetch', fetchMock);
    const err = await generateJson({ systemPrompt: 's', userPrompt: 'u', apiKey: 'good-key-1234567890' }).then(
      () => null as unknown as Error,
      (thrown: unknown) => thrown as Error,
    );
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toMatch(/JSON|json/i);
    // One fetch per bounded generateJson attempt (the model loop returns the
    // first 200-with-text) — never an unbounded retry storm.
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
