import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  ZEN_CHAT_COMPLETIONS_URL,
  ZEN_RESPONSES_URL,
  ZenAuthError,
  runZenTurn,
  verifyZenKey,
  zenEndpointFor,
} from '@/lib/work/zen-client';
import { WORK_MODEL_CATALOG } from '@/lib/work/catalog';

const ROOT = path.resolve(__dirname, '..', '..', '..');

describe('zen-client endpoint routing', () => {
  it('uses the official per-model Zen endpoints', () => {
    expect(zenEndpointFor('muse-spark-1.2')).toBe(ZEN_RESPONSES_URL);
    expect(zenEndpointFor('muse-spark-1.3')).toBe(ZEN_CHAT_COMPLETIONS_URL);
    expect(zenEndpointFor('big-pickle')).toBe(ZEN_CHAT_COMPLETIONS_URL);
    expect(zenEndpointFor('nemotron-3-ultra-free')).toBe(ZEN_CHAT_COMPLETIONS_URL);
  });

  it('every approved catalog model has a Zen endpoint', () => {
    for (const m of WORK_MODEL_CATALOG) {
      expect([ZEN_CHAT_COMPLETIONS_URL, ZEN_RESPONSES_URL]).toContain(zenEndpointFor(m.modelID));
    }
  });

  it('source never touches a local provider', () => {
    const src = readFileSync(path.join(ROOT, 'src/lib/work/zen-client.ts'), 'utf8');
    expect(src).not.toContain('127.0.0.1');
    expect(src).not.toContain('localhost');
    expect(src).not.toContain('@opencode-ai/sdk');
    expect(src).not.toContain('createOpencode');
    expect(src).not.toContain('GEMINI');
    expect(src).not.toContain('openrouter');
    expect(src).not.toContain('process.env');
    expect(src).toContain('https://opencode.ai/zen/v1');
  });
});

describe('verifyZenKey', () => {
  beforeEach(() => {
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects short keys without any network request', async () => {
    const spy = vi.fn(() => Promise.reject(new Error('must not fetch')));
    vi.stubGlobal('fetch', spy);
    const res = await verifyZenKey('short');
    expect(res.ok).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });

  it('401 from Zen means invalid key', async () => {
    vi.stubGlobal('fetch', async () => new Response('unauthorized', { status: 401 }));
    const res = await verifyZenKey('zen-test-key-123456');
    expect(res).toEqual({ ok: false, code: 'invalid_key', error: 'Invalid OpenCode Zen API key.' });
  });

  it('200 from Zen means valid', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ models: [] }), { status: 200 }));
    const res = await verifyZenKey('zen-test-key-123456');
    expect(res).toEqual({ ok: true });
  });

  it('network failure never validates (fail-closed, nothing stored)', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
    const res = await verifyZenKey('zen-test-key-123456');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe('upstream_error');
  });
});

describe('runZenTurn', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('empty key throws ZenAuthError with zero fetch', async () => {
    const spy = vi.fn(() => Promise.reject(new Error('must not fetch')));
    vi.stubGlobal('fetch', spy);
    await expect(
      runZenTurn({ apiKey: '', model: WORK_MODEL_CATALOG[0], system: 's', user: 'hi' })
    ).rejects.toBeInstanceOf(ZenAuthError);
    expect(spy).not.toHaveBeenCalled();
  });

  it('chat/completions model sends Bearer key + model id, parses reply + usage', async () => {
    let seenUrl = '';
    let seenAuth = '';
    let seenBody: Record<string, unknown> = {};
    vi.stubGlobal('fetch', async (url: unknown, init: { headers?: Record<string, string>; body?: string }) => {
      seenUrl = String(url);
      seenAuth = init?.headers?.['Authorization'] ?? '';
      seenBody = JSON.parse(init?.body ?? '{}') as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Hello from Zen' } }],
          usage: { prompt_tokens: 10, completion_tokens: 5 },
        }),
        { status: 200 }
      );
    });
    const res = await runZenTurn({
      apiKey: 'zen-user-key',
      model: WORK_MODEL_CATALOG[2], // big-pickle → chat/completions
      system: 'sys',
      user: 'hi',
    });
    expect(seenUrl).toBe(ZEN_CHAT_COMPLETIONS_URL);
    expect(seenAuth).toBe('Bearer zen-user-key');
    expect(seenBody['model']).toBe('big-pickle');
    expect(res.text).toBe('Hello from Zen');
    expect(res.usage.input).toBe(10);
    expect(res.usage.output).toBe(5);
    expect(res.usage.model).toBe('opencode/big-pickle');
  });

  it('responses model uses the Responses endpoint with instructions', async () => {
    let seenUrl = '';
    let seenBody: Record<string, unknown> = {};
    vi.stubGlobal('fetch', async (url: unknown, init: { body?: string }) => {
      seenUrl = String(url);
      seenBody = JSON.parse(init?.body ?? '{}') as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          output: [{ content: [{ text: 'Spark says hi' }] }],
          usage: { input_tokens: 7, output_tokens: 3 },
        }),
        { status: 200 }
      );
    });
    const res = await runZenTurn({
      apiKey: 'zen-user-key',
      model: WORK_MODEL_CATALOG[0], // muse-spark-1.2 → responses
      system: 'sys',
      user: 'hi',
    });
    expect(seenUrl).toBe(ZEN_RESPONSES_URL);
    expect(seenBody['model']).toBe('muse-spark-1.2');
    expect(res.text).toBe('Spark says hi');
    expect(res.usage.input).toBe(7);
  });

  it('401 from Zen throws ZenAuthError (caller re-locks)', async () => {
    vi.stubGlobal('fetch', async () => new Response('unauthorized', { status: 401 }));
    await expect(
      runZenTurn({ apiKey: 'zen-revoked', model: WORK_MODEL_CATALOG[2], system: 's', user: 'hi' })
    ).rejects.toBeInstanceOf(ZenAuthError);
  });
});
