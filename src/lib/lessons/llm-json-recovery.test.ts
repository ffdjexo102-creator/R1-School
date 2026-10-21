import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// End-to-end recovery of the generateJson transport (legacy Gemini call with
// provider-native JSON mode) — deterministic, fully mocked provider responses,
// no real API keys and no paid calls.

vi.mock('@/lib/ai/provider-registry', () => ({
  getActiveProviderConfig: vi.fn(async () => null),
}));

vi.mock('@/lib/ai/runtime', () => ({
  runCompletion: vi.fn(async () => null),
}));

import { LlmProviderError, generateJson, extractJson } from './llm';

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

/** The RAW model text for a lesson part whose formula content is `content`,
 *  with the content backslashes emitted RAW exactly like Gemini does. */
function malformedMathJson(content: string): string {
  return (
    '{"partNumber":3,"partTitle":"Limits","summary":"s","sections":'
    + '[{"type":"formula","title":"Difference quotient","content":"' + content + '"}]}'
  );
}

const VALID_LESSON_JSON =
  '{"partNumber":1,"partTitle":"Intro","summary":"s","sections":[{"type":"explanation","title":"T","content":"C"}]}';

const CALL = { systemPrompt: 's', userPrompt: 'u', apiKey: 'good-key-1234567890' } as const;

/** Body of the nth fetch call (as a parsed request payload). */
function requestPayload(fetchMock: unknown, index: number): { systemInstruction?: { parts?: { text?: string }[] }; generationConfig?: Record<string, unknown>; contents?: { parts?: { text?: string }[] }[] } {
  const calls = (fetchMock as { mock: { calls: unknown[][] } }).mock.calls;
  const init = calls[index]?.[1] as { body?: string } | undefined;
  return JSON.parse(init?.body ?? '{}');
}

describe('generateJson — provider-native JSON mode', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends responseMimeType application/json on the direct Gemini path', async () => {
    const fetchMock = vi.fn(async () => geminiContent(VALID_LESSON_JSON));
    vi.stubGlobal('fetch', fetchMock);
    await generateJson(CALL);
    const body = requestPayload(fetchMock, 0);
    expect(body.generationConfig?.responseMimeType).toBe('application/json');
  });

  it('degrades gracefully when the endpoint rejects responseMimeType (one extra chain, no field)', async () => {
    const unsupported = geminiResponse(
      400,
      '{"error":{"code":400,"message":"Invalid JSON payload received. Unknown name \\"response_mime_type\\" at \'generation_config\'"}}',
    );
    // Both chain models reject the field, then the single plain retry succeeds.
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(unsupported)
      .mockResolvedValueOnce(unsupported)
      .mockResolvedValueOnce(geminiContent(VALID_LESSON_JSON));
    vi.stubGlobal('fetch', fetchMock);
    const out = await generateJson<{ partNumber: number }>(CALL);
    expect(out.partNumber).toBe(1);
    expect((fetchMock as { mock: { calls: unknown[][] } }).mock.calls).toHaveLength(3);
    expect(requestPayload(fetchMock, 0).generationConfig?.responseMimeType).toBe('application/json');
    expect(requestPayload(fetchMock, 2).generationConfig?.responseMimeType).toBeUndefined();
  });
});

describe('generateJson — deterministic recovery scenarios', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('1. parses a valid JSON part on the first call', async () => {
    const fetchMock = vi.fn(async () => geminiContent(VALID_LESSON_JSON));
    vi.stubGlobal('fetch', fetchMock);
    const out = await generateJson<{ partTitle: string }>(CALL);
    expect(out.partTitle).toBe('Intro');
    expect((fetchMock as { mock: { calls: unknown[][] } }).mock.calls).toHaveLength(1);
  });

  it('2. parses JSON wrapped in a markdown fence', async () => {
    const fetchMock = vi.fn(async () => geminiContent('```json\n' + VALID_LESSON_JSON + '\n```'));
    vi.stubGlobal('fetch', fetchMock);
    const out = await generateJson<{ partTitle: string }>(CALL);
    expect(out.partTitle).toBe('Intro');
  });

  it('3. recovers LaTeX math with RAW backslashes (\\frac, \\sqrt, \\alpha)', async () => {
    const fetchMock = vi.fn(async () =>
      geminiContent(malformedMathJson('$\\frac{dy}{dx}$ and $\\sqrt{x}+\\alpha$')),
    );
    vi.stubGlobal('fetch', fetchMock);
    const out = await generateJson<{ sections: { content: string }[] }>(CALL);
    expect(out.sections[0].content).toBe('$\\frac{dy}{dx}$ and $\\sqrt{x}+\\alpha$');
  });

  it('4. keeps quotes, Unicode, Arabic, French and English content intact', async () => {
    const fetchMock = vi.fn(async () =>
      geminiContent(
        '{"partNumber":2,"partTitle":"Les fonctions","summary":"s","sections":['
        + '{"type":"note","title":"ملاحظة","content":"En français: « correct ». بالعربية: جيد. The value is 2, '
        + 'and the derivative of f(x)=x² is 2x. "}]}',
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const out = await generateJson<{ sections: { content: string }[] }>(CALL);
    expect(out.sections[0].content).toContain('En français: « correct ».');
    expect(out.sections[0].content).toContain('بالعربية: جيد.');
    expect(out.sections[0].content).toContain('is 2x.');
  });

  it('5. keeps code snippets and multiline markdown (literal newlines inside strings)', async () => {
    const rawWithLiteralNewlines =
      '{"partNumber":4,"partTitle":"Code","summary":"s","sections":[\n'
      + '{"type":"explanation","title":"Recursive sum","content":"Use this Python helper:\n```python\n'
      + 'def total(xs):\n    return sum(xs)\n```\nConcretely: total([1,2]) == 3."}]\n}';
    const fetchMock = vi.fn(async () => geminiContent(rawWithLiteralNewlines));
    vi.stubGlobal('fetch', fetchMock);
    const out = await generateJson<{ sections: { content: string }[] }>(CALL);
    expect(out.sections[0].content).toContain('def total(xs):\n    return sum(xs)');
    expect(out.sections[0].content).toContain('total([1,2]) == 3.');
  });

  it('6. repairs Windows paths (C:\\Users\\...) without corrupting them', async () => {
    const fetchMock = vi.fn(async () =>
      geminiContent(malformedMathJson('Config lives at C:\\Users\\student\\r1\\config.json')),
    );
    vi.stubGlobal('fetch', fetchMock);
    const out = await generateJson<{ sections: { content: string }[] }>(CALL);
    expect(out.sections[0].content).toBe('Config lives at C:\\Users\\student\\r1\\config.json');
  });

  it('7. salvages a truncated response instead of discarding the work', async () => {
    const truncated =
      '{"partNumber":7,"partTitle":"Conclusion","summary":"Wrap up the unit","sections":[{"type":"formula","title":"F","content":"$\\frac{a}{b} + \\alp';
    const fetchMock = vi.fn(async () => geminiContent(truncated));
    vi.stubGlobal('fetch', fetchMock);
    const out = await generateJson<{ partNumber: number; sections: { content: string }[] }>(CALL);
    expect(out.partNumber).toBe(7);
    expect(out.sections[0].content).toBe('$\\frac{a}{b} + \\alp');
  });

  it('8. reports a controlled provider error on empty completions (both models)', async () => {
    const fetchMock = vi.fn(async () => geminiContent('   '));
    vi.stubGlobal('fetch', fetchMock);
    const err = await generateJson(CALL).then(
      () => null as unknown as Error,
      (thrown: unknown) => thrown as Error,
    );
    expect(err).toBeInstanceOf(LlmProviderError);
    expect(err.message).not.toMatch(/key|token|authorization/i);
    // Bounded: 2 generateJson attempts x (primary + fallback) model chain.
    expect((fetchMock as { mock: { calls: unknown[][] } }).mock.calls).toHaveLength(4);
  });

  it('9. recovers from a refusal via one bounded corrective regeneration', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(geminiContent('I am sorry, but I cannot help with that request.'))
      .mockResolvedValueOnce(geminiContent(VALID_LESSON_JSON));
    vi.stubGlobal('fetch', fetchMock);
    const out = await generateJson<{ partTitle: string }>(CALL);
    expect(out.partTitle).toBe('Intro');
    expect((fetchMock as { mock: { calls: unknown[][] } }).mock.calls).toHaveLength(2);
    // The second attempt carries the corrective JSON instruction…
    const secondBody = requestPayload(fetchMock, 1);
    expect(secondBody.contents?.[0]?.parts?.[0]?.text).toContain('your previous reply was not valid JSON');
    // …and the SAME system prompt is still in force.
    expect(secondBody.systemInstruction?.parts?.[0]?.text).toBe('s');
  });

  it('10. stays bounded with a controlled error when the model never returns JSON', async () => {
    const fetchMock = vi.fn(async () => geminiContent('no json in here at all'));
    vi.stubGlobal('fetch', fetchMock);
    const err = await generateJson(CALL).then(
      () => null as unknown as Error,
      (thrown: unknown) => thrown as Error,
    );
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toMatch(/JSON/i);
    expect((fetchMock as { mock: { calls: unknown[][] } }).mock.calls).toHaveLength(2);
  });

  it('extractJson degrades to a precise error on refusal-only output', () => {
    expect(() => extractJson('I cannot produce that content.')).toThrow(/No JSON found/);
  });
});
