import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Upstream-failure sanitization for the legacy Gemini path in
// src/lib/lessons/llm.ts: a raw Gemini 400/API_KEY_INVALID body must never
// survive inside a thrown error message, because several API routes forward
// error messages to the client verbatim.

vi.mock('@/lib/ai/provider-registry', () => ({
  getActiveProviderConfig: vi.fn(async () => null),
}));

vi.mock('@/lib/ai/runtime', () => ({
  runCompletion: vi.fn(async () => null),
}));

import { LlmProviderError, generateJson } from './llm';

const RAW_UPSTREAM_400 =
  '{ "error": { "code": 400, "message": "API key not valid. Please pass a valid API key.", ' +
  '"status": "INVALID_ARGUMENT", "details": [ { "@type": "type.googleapis.com/google.rpc.ErrorInfo", ' +
  '"reason": "API_KEY_INVALID", "domain": "googleapis.com", ' +
  '"metadata": { "service": "generativelanguage.googleapis.com" } } ] } }';

function geminiResponse(status: number, body: string) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => body,
    json: async () => ({}),
  } as unknown as Response;
}

describe('generateJson — upstream bodies never reach thrown errors', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => geminiResponse(400, RAW_UPSTREAM_400)),
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('throws LlmProviderError with a sanitized message on Gemini 400/API_KEY_INVALID', async () => {
    const outcome = await generateJson({
      systemPrompt: 's',
      userPrompt: 'u',
      apiKey: 'invalid-key-for-qa',
    }).then(
      () => ({ thrown: null as unknown }),
      (err: unknown) => ({ thrown: err }),
    );
    expect(outcome.thrown).toBeInstanceOf(LlmProviderError);
    const err = outcome.thrown as LlmProviderError;
    expect(err.status).toBe(400);
    expect(err.message).toContain('Invalid request to AI provider.');
    expect(err.message).not.toContain('API_KEY_INVALID');
    expect(err.message).not.toContain('googleapis');
    expect(err.message).not.toContain('type.googleapis');
    expect(err.message).not.toContain('{ "error"');
  });

  it('keeps the raw upstream body in the server log for debugging', async () => {
    await generateJson({ systemPrompt: 's', userPrompt: 'u', apiKey: 'invalid-key-for-qa' }).catch(
      () => {},
    );
    const logged = (console.error as unknown as { mock: { calls: unknown[][] } }).mock.calls
      .flat()
      .map((part) => String(part))
      .join('\n');
    expect(logged).toContain('API_KEY_INVALID');
  });

  it('sanitizes the exhausted-chain error too (no last-error body)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => geminiResponse(503, '{"error":{"code":503,"message":"overloaded"}}}')),
    );
    const err = await generateJson({
      systemPrompt: 's',
      userPrompt: 'u',
      apiKey: 'invalid-key-for-qa',
    }).then(
      () => null as unknown as Error,
      (thrown: unknown) => thrown as Error,
    );
    expect(err).toBeInstanceOf(LlmProviderError);
    expect(err.message).not.toContain('overloaded');
    expect(err.message).not.toContain('{');
  });
});
