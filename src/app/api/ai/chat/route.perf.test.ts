import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const {
  mockOriginGuard,
  mockRequireAuth,
  mockRateLimit,
  mockRequireWelcomeCompleted,
  mockResolveAiKey,
  mockGetActiveProviderConfig,
  mockLoadMyAiConfig,
  mockLoadConnectionKeys,
  mockBuildR1Me,
  mockBuildAiContext,
  mockBuildLessonPolicyContext,
} = vi.hoisted(() => ({
  mockOriginGuard: vi.fn(() => null),
  mockRequireAuth: vi.fn(),
  mockRateLimit: vi.fn(),
  mockRequireWelcomeCompleted: vi.fn(),
  mockResolveAiKey: vi.fn(),
  mockGetActiveProviderConfig: vi.fn(),
  mockLoadMyAiConfig: vi.fn(),
  mockLoadConnectionKeys: vi.fn(),
  mockBuildR1Me: vi.fn(),
  mockBuildAiContext: vi.fn(),
  mockBuildLessonPolicyContext: vi.fn(),
}));

vi.mock('@/lib/auth/origin', () => ({ originGuard: mockOriginGuard }));
vi.mock('@/lib/auth/rbac', () => ({ requireAuth: mockRequireAuth }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: mockRateLimit }));
vi.mock('@/lib/r1/guard-server', () => ({
  requireWelcomeCompleted: mockRequireWelcomeCompleted,
}));
vi.mock('@/lib/ai/resolve-key', () => ({ resolveAiKey: mockResolveAiKey }));
vi.mock('@/lib/ai/provider-registry', () => ({
  getActiveProviderConfig: mockGetActiveProviderConfig,
}));
vi.mock('@/lib/ai/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ai/store')>();
  return {
    ...actual,
    loadMyAiConfig: mockLoadMyAiConfig,
    loadConnectionKeys: mockLoadConnectionKeys,
  };
});
vi.mock('@/lib/r1/engine', () => ({ buildR1Me: mockBuildR1Me }));
vi.mock('@/lib/r1/context', () => ({ buildAiContext: mockBuildAiContext }));
vi.mock('@/lib/r1/learning-policy/db', () => ({
  buildLessonPolicyContext: mockBuildLessonPolicyContext,
}));

import {
  GEMINI_INFERENCE_DEFAULTS,
  resolveGeminiThinkingConfig,
  sendGeminiStreamingMessage,
  trimChatHistoryForInference,
  type ChatMessage,
  type StreamDoneMeta,
} from '@/lib/ai/gemini';
import {
  createGeminiClient,
  getProviderDefinition,
  registerBuiltinProviders,
} from '@/lib/ai/providers';
import {
  clearTutorContextCache,
  resolveTutorSystemContext,
} from '@/lib/ai/tutor-context';
import { POST } from './route';

function makeSseStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

function makeChatRequest(body: Record<string, unknown>): NextRequest {
  return new NextRequest('http://localhost:3000/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const sampleR1State = {
  onboarded: true,
  domain: { id: 'dom-1', slug: 'physics', name: 'Physics', config: { category: 'sciences' } },
  stage: { stage_number: 1, title: 'Foundations' },
  level: { stage_number: 1, level_number: 2, title: 'Vectors' },
  profile: { conceptual: 72 },
  placement: { stage_number: 1, level_number: 2, mastery_pct: 64 },
  strategy: [],
  path: [],
  context: 'R1_BLOCK',
  profile_detail: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  clearTutorContextCache();
  mockOriginGuard.mockReturnValue(null);
  mockRequireAuth.mockResolvedValue({
    ok: true,
    user: { id: 'user-perf-1', roles: ['student'] },
  });
  mockRateLimit.mockResolvedValue({ response: null, remaining: 11 });
  mockRequireWelcomeCompleted.mockResolvedValue({ ok: true });
  mockResolveAiKey.mockResolvedValue('AIzaSyTestKeyForPerformanceCheck12345');
  mockGetActiveProviderConfig.mockResolvedValue(null);
  mockLoadMyAiConfig.mockResolvedValue({
    connections: [],
    models: [],
    combos: [],
    preferences: null,
  });
  mockLoadConnectionKeys.mockResolvedValue(new Map());
  mockBuildR1Me.mockResolvedValue(sampleR1State);
  mockBuildAiContext.mockReturnValue('R1 LEARNING ENGINE CONTEXT: Physics Stage 1 Level 2');
  mockBuildLessonPolicyContext.mockResolvedValue('POLICY: scaffold gently');
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearTutorContextCache();
});

describe('trimChatHistoryForInference', () => {
  it('strips leading synthetic welcome messages and deduplicates system blocks', () => {
    const messages: ChatMessage[] = [
      { role: 'system', content: 'Lesson: Kinematics' },
      { role: 'system', content: 'Lesson: Kinematics' },
      { role: 'assistant', content: 'Hello! I am your R1 University Study Assistant.' },
      { role: 'user', content: 'Explain velocity vs speed.' },
      { role: 'assistant', content: 'Speed is scalar; velocity includes direction.' },
      { role: 'user', content: 'Give one worked example.' },
    ];

    const trimmed = trimChatHistoryForInference(messages);
    expect(trimmed).toEqual([
      { role: 'system', content: 'Lesson: Kinematics' },
      { role: 'user', content: 'Explain velocity vs speed.' },
      { role: 'assistant', content: 'Speed is scalar; velocity includes direction.' },
      { role: 'user', content: 'Give one worked example.' },
    ]);
  });

  it('caps history by message count and character budget and starts on a user turn', () => {
    const messages: ChatMessage[] = [
      { role: 'user', content: 'u1 '.repeat(20) },
      { role: 'assistant', content: 'a1 '.repeat(20) },
      { role: 'user', content: 'u2 '.repeat(20) },
      { role: 'assistant', content: 'a2 '.repeat(20) },
      { role: 'user', content: 'final question' },
    ];

    // maxMessages=4 would include a1, u2, a2, final -> must drop leading a1 so conversation starts at u2
    const byCount = trimChatHistoryForInference(messages, { maxMessages: 4, maxTotalChars: 10000 });
    expect(byCount.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(byCount[0].content).toBe('u2 '.repeat(20));
    expect(byCount[2].content).toBe('final question');

    // tight character budget always preserves the latest turn
    const byChars = trimChatHistoryForInference(messages, { maxMessages: 20, maxTotalChars: 20 });
    expect(byChars).toEqual([{ role: 'user', content: 'final question' }]);
  });
});

describe('sendGeminiStreamingMessage SSE coalescing', () => {
  it('coalesces multiple SSE delta lines arriving in a single network packet', async () => {
    const singlePacket =
      `data: ${JSON.stringify({ choices: [{ delta: { content: 'Hello ' } }] })}\n\n` +
      `data: ${JSON.stringify({ choices: [{ delta: { content: 'world' } }] })}\n\n` +
      `data: ${JSON.stringify({ choices: [{ delta: { content: '!' } }] })}\n\n` +
      `data: ${JSON.stringify({ done: true, model: 'gemini-3.5-flash-lite' })}\n\n`;

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(makeSseStream([singlePacket]), { status: 200 })),
    );

    const chunks: string[] = [];
    const doneModels: string[] = [];
    const errors: string[] = [];

    await sendGeminiStreamingMessage(
      { messages: [{ role: 'user', content: 'hi' }] },
      (delta) => chunks.push(delta),
      (model) => doneModels.push(model),
      (err) => errors.push(err),
    );

    expect(errors).toEqual([]);
    expect(chunks).toEqual(['Hello world!']);
    expect(doneModels).toEqual(['gemini-3.5-flash-lite']);
  });
});

describe('POST /api/ai/chat waterfall elimination & context caching', () => {
  it('resolves AI config, admin provider, key, and R1 context without duplicate queries', async () => {
    const geminiPacket =
      `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'First ' }] } }] })}\n\n` +
      `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'answer.' }] } }] })}\n\n`;

    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      new Response(makeSseStream([geminiPacket]), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await POST(
      makeChatRequest({
        stream: true,
        messages: [
          { role: 'system', content: 'R1 LEARNING ENGINE CONTEXT: Physics Stage 1 Level 2' },
          { role: 'system', content: 'Student is studying Lesson 3: Energy.' },
          { role: 'user', content: 'What is kinetic energy?' },
        ],
      }),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('X-Accel-Buffering')).toBe('no');

    // 1x per turn instead of 2-4x
    expect(mockLoadMyAiConfig).toHaveBeenCalledTimes(1);
    expect(mockGetActiveProviderConfig).toHaveBeenCalledTimes(1);
    expect(mockResolveAiKey).toHaveBeenCalledTimes(1);
    expect(mockBuildR1Me).toHaveBeenCalledTimes(1);
    expect(mockBuildLessonPolicyContext).toHaveBeenCalledWith('user-perf-1', sampleR1State);

    // Inspect upstream payload forwarded to Gemini
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const bodySent = JSON.parse(String(fetchMock.mock.calls[0][1]?.body ?? '{}'));
    const sysText = String(bodySent.systemInstruction?.parts?.[0]?.text ?? '');
    expect(sysText).toContain('Student is studying Lesson 3: Energy.');
    // Server R1 context should not be duplicated by client system echo
    expect(sysText.match(/R1 LEARNING ENGINE CONTEXT/g)?.length ?? 0).toBe(1);
    expect(bodySent.contents).toHaveLength(1);

    // Multi-line upstream Gemini packet is coalesced into one SSE data frame + final done frame
    const streamedBody = await res.text();
    const contentFrames = streamedBody
      .split('\n\n')
      .map((f) => f.trim())
      .filter((f) => f.startsWith('data: ') && f.includes('"delta"'));
    expect(contentFrames).toHaveLength(1);
    expect(JSON.parse(contentFrames[0].slice(6)).choices[0].delta.content).toBe('First answer.');
  });

  it('caches tutor system context across consecutive turns for the same user', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }], usageMetadata: { totalTokenCount: 10 } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await POST(makeChatRequest({ messages: [{ role: 'user', content: 'turn 1' }] }));
    await POST(makeChatRequest({ messages: [{ role: 'user', content: 'turn 2' }] }));

    expect(mockBuildR1Me).toHaveBeenCalledTimes(1);
    expect(mockBuildLessonPolicyContext).toHaveBeenCalledTimes(1);

    clearTutorContextCache();
    await resolveTutorSystemContext('user-perf-1');
    expect(mockBuildR1Me).toHaveBeenCalledTimes(2);
  });
});

describe('chat truncation & stream completion handling', () => {
  it('uses a balanced 4096 maxOutputTokens ceiling on Gemini chat requests', async () => {
    expect(GEMINI_INFERENCE_DEFAULTS.max_tokens).toBe(4096);

    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'Detailed explanation' }] }, finishReason: 'STOP' }],
          usageMetadata: { totalTokenCount: 42 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await POST(
      makeChatRequest({
        stream: false,
        messages: [{ role: 'user', content: 'Explain Maxwell equations in full detail.' }],
      }),
    );

    expect(res.status).toBe(200);
    const sentBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body ?? '{}'));
    expect(sentBody.generationConfig?.maxOutputTokens).toBe(4096);
    expect(sentBody.generationConfig?.thinkingConfig).toEqual({ thinkingLevel: 'minimal' });
    const sysText = String(sentBody.systemInstruction?.parts?.[0]?.text ?? '');
    expect(sysText).toContain(
      'Be direct and concise for simple questions; provide thorough, structured explanations for complex study topics without filler.',
    );
  });

  it('resolves safe low-latency thinkingConfig across Gemini 2.5 Flash, Gemini 3.x Flash, and Pro models', async () => {
    expect(resolveGeminiThinkingConfig('gemini-2.5-flash', 0)).toEqual({ thinkingBudget: 0 });
    expect(resolveGeminiThinkingConfig('models/gemini-2.5-flash-lite', 0)).toEqual({ thinkingBudget: 0 });
    expect(resolveGeminiThinkingConfig('gemini-3.5-flash-lite', 0)).toEqual({ thinkingLevel: 'minimal' });
    expect(resolveGeminiThinkingConfig('gemini-2.5-pro', 0)).toBeUndefined();
    expect(resolveGeminiThinkingConfig('gemini-3.1-pro', 0)).toBeUndefined();

    // Verify POST /api/ai/chat passes thinkingBudget: 0 on Gemini 2.5 Flash
    mockGetActiveProviderConfig.mockResolvedValue({
      id: 'admin-gem-1',
      provider: 'gemini',
      name: 'Admin Gemini',
      model_id: 'gemini-2.5-flash',
      base_url: 'https://generativelanguage.googleapis.com/v1beta',
      api_key: null,
      enabled: true,
    });

    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'Fast answer' }] }, finishReason: 'STOP' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await POST(
      makeChatRequest({
        stream: false,
        messages: [{ role: 'user', content: 'What is Newton second law?' }],
      }),
    );

    expect(res.status).toBe(200);
    const sentBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body ?? '{}'));
    expect(sentBody.generationConfig?.thinkingConfig).toEqual({ thinkingBudget: 0 });

    // Verify protocol-gemini provider client forwards thinkingConfig for thinkingBudget: 0
    registerBuiltinProviders();
    const def = getProviderDefinition('gemini')!;
    const client = createGeminiClient(def);
    await client.generate(
      {
        id: 'conn-1',
        providerId: 'gemini',
        label: 'Gemini',
        baseUrl: def.baseUrl,
        protocol: 'gemini',
        apiKey: 'AIzaSyTestKeyForProtocolCheck12345',
      },
      {
        model: 'gemini-2.5-flash',
        messages: [{ role: 'user', content: 'Quick check' }],
        maxTokens: 4096,
        thinkingBudget: 0,
      },
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const providerBody = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body ?? '{}'));
    expect(providerBody.generationConfig?.maxOutputTokens).toBe(4096);
    expect(providerBody.generationConfig?.thinkingConfig).toEqual({ thinkingBudget: 0 });
  });

  it('flushes trailing Gemini SSE data without a final newline and forwards MAX_TOKENS truncation metadata', async () => {
    const trailingLineWithoutNewline =
      `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Part 1 ' }] } }] })}\n\n` +
      `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Part 2' }] }, finishReason: 'MAX_TOKENS' }] })}`;

    const fetchMock = vi.fn(async () =>
      new Response(makeSseStream([trailingLineWithoutNewline]), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await POST(
      makeChatRequest({
        stream: true,
        messages: [{ role: 'user', content: 'Write a very long derivation.' }],
      }),
    );

    expect(res.status).toBe(200);
    const body = await res.text();
    const frames = body
      .split('\n\n')
      .map((f) => f.trim())
      .filter((f) => f.startsWith('data: '))
      .map((f) => JSON.parse(f.slice(6)));

    const streamedText = frames
      .map((f) => f.choices?.[0]?.delta?.content ?? '')
      .join('');
    expect(streamedText).toBe('Part 1 Part 2');

    const doneFrame = frames.find((f) => f.done === true);
    expect(doneFrame).toMatchObject({
      done: true,
      finishReason: 'MAX_TOKENS',
      truncated: true,
    });
  });

  it('reports max_tokens and stream_interrupted truncation metadata to sendGeminiStreamingMessage callers', async () => {
    // 1. MAX_TOKENS done frame
    const maxTokensStream =
      `data: ${JSON.stringify({ choices: [{ delta: { content: 'Halfway answer...' } }] })}\n\n` +
      `data: ${JSON.stringify({ done: true, model: 'gemini-3.5-flash-lite', finishReason: 'MAX_TOKENS', truncated: true })}\n\n`;

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(makeSseStream([maxTokensStream]), { status: 200 })),
    );

    let capturedMeta: StreamDoneMeta | undefined;
    await sendGeminiStreamingMessage(
      { messages: [{ role: 'user', content: 'Explain everything' }] },
      () => {},
      (_model, meta) => {
        capturedMeta = meta;
      },
      () => {},
    );
    expect(capturedMeta).toEqual({
      finishReason: 'MAX_TOKENS',
      truncated: true,
      truncationReason: 'max_tokens',
    });

    // 2. Explicit server STREAM_INTERRUPTED done frame
    const serverInterruptedStream =
      `data: ${JSON.stringify({ choices: [{ delta: { content: 'Partial output' } }] })}\n\n` +
      `data: ${JSON.stringify({ done: true, model: 'gemini-3.5-flash-lite', finishReason: 'STREAM_INTERRUPTED', truncated: true })}\n\n`;

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(makeSseStream([serverInterruptedStream]), { status: 200 })),
    );

    let interruptedMeta: StreamDoneMeta | undefined;
    await sendGeminiStreamingMessage(
      { messages: [{ role: 'user', content: 'Explain everything' }] },
      () => {},
      (_model, meta) => {
        interruptedMeta = meta;
      },
      () => {},
    );
    expect(interruptedMeta).toEqual({
      finishReason: 'STREAM_INTERRUPTED',
      truncated: true,
      truncationReason: 'stream_interrupted',
    });

    // 3. Abrupt EOF without any done / [DONE] frame
    const eofWithoutDoneStream = `data: ${JSON.stringify({ choices: [{ delta: { content: 'Cut off abruptly' } }] })}\n\n`;

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(makeSseStream([eofWithoutDoneStream]), { status: 200 })),
    );

    let eofMeta: StreamDoneMeta | undefined;
    const chunks: string[] = [];
    await sendGeminiStreamingMessage(
      { messages: [{ role: 'user', content: 'Explain everything' }] },
      (chunk) => chunks.push(chunk),
      (_model, meta) => {
        eofMeta = meta;
      },
      () => {},
    );
    expect(chunks).toEqual(['Cut off abruptly']);
    expect(eofMeta).toEqual({
      finishReason: 'STREAM_INTERRUPTED',
      truncated: true,
      truncationReason: 'stream_interrupted',
    });
  });

  it('fails over fast on primary timeout without 2-minute stall and emits Server-Timing', async () => {
    mockLoadMyAiConfig.mockResolvedValue({
      connections: [
        {
          id: 'conn-1',
          provider_id: 'openrouter',
          label: 'OR',
          base_url: 'https://openrouter.ai/api/v1',
          protocol: 'openai-chat',
          auth_scheme: 'bearer',
          enabled: true,
        },
        {
          id: 'conn-2',
          provider_id: 'openai',
          label: 'OAI',
          base_url: 'https://api.openai.com/v1',
          protocol: 'openai-chat',
          auth_scheme: 'bearer',
          enabled: true,
        },
      ],
      models: [
        { id: 'm1', provider_id: 'openrouter', model_id: 'slow-model', connection_id: 'conn-1', enabled: true, sort_order: 1 },
        { id: 'm2', provider_id: 'openai', model_id: 'fast-model', connection_id: 'conn-2', enabled: true, sort_order: 2 },
      ],
      combos: [],
      preferences: null,
    });
    mockLoadConnectionKeys.mockResolvedValue(
      new Map([
        ['conn-1', 'sk-or-test'],
        ['conn-2', 'sk-oai-test'],
      ]),
    );

    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('timeout'), { name: 'AbortError' }))
      .mockResolvedValueOnce(
        new Response(
          makeSseStream([
            `data: ${JSON.stringify({ choices: [{ delta: { content: 'Hey! ' } }] })}\n\n`,
            `data: ${JSON.stringify({ choices: [{ delta: { content: 'Ready.' }, finish_reason: 'stop' }] })}\n\n`,
            'data: [DONE]\n\n',
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const started = Date.now();
    const res = await POST(
      makeChatRequest({
        stream: true,
        messages: [{ role: 'user', content: 'Hey' }],
      }),
    );
    const body = await res.text();
    const elapsed = Date.now() - started;

    expect(res.status).toBe(200);
    expect(res.headers.get('Server-Timing')).toMatch(/prep;dur=\d+/);
    // Primary aborted once and immediately fell back (never retried twice)
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(elapsed).toBeLessThan(2000);
    expect(body).toContain('Hey! ');
    expect(body).toContain('Ready.');
  });
});
