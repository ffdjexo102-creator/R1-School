// ─── M10 agent turn recovery ────────────────────────────────────────────────
// Regression cover for the reported 502: a model reply that could not be turned
// into JSON ("Unbalanced JSON in LLM response") used to escape as a transport
// error. A malformed reply is an ANSWER problem, so it is recovered from with a
// correction turn, and a controlled error is returned only when that also fails.
import { describe, expect, it, vi } from 'vitest';
import { ProviderError } from '@/lib/ai/providers/errors';
import { AgentError, runAgentTurn } from './model';
import type { ModelTransport } from './model';

vi.mock('@/lib/ai/resolve-key', () => ({ resolveAiKey: vi.fn(async () => 'test-key') }));
vi.mock('@/lib/ai/store', () => ({ hasUsableProviderConnection: vi.fn(async () => false) }));

const goodEnvelope = {
  plan: ['do the thing'],
  operations: [{ op: 'update_title', title: 'Photosynthesis' }],
  summary: ['renamed'],
  destructive: false,
};

function transportThat(...behaviours: Array<'ok' | 'malformed' | 'bad' | 'throw'>) {
  let i = 0;
  const fn = async () => {
    const b = behaviours[Math.min(i, behaviours.length - 1)];
    i += 1;
    if (b === 'ok') return goodEnvelope;
    if (b === 'malformed') throw new Error('Unbalanced JSON in LLM response');
    if (b === 'bad') {
      return { plan: [], operations: [{ op: 'stack', elementIds: ['a', 'b'], direction: 'sideways' }], summary: [], destructive: false };
    }
    throw new Error('All Gemini models unavailable');
  };
  return fn as unknown as ModelTransport & { mock?: { calls: unknown[] } };
}

function callCount(t: { mock?: { calls: unknown[] } }): number {
  return t.mock?.calls.length ?? 0;
}

describe('runAgentTurn recovery', () => {  it('returns the first valid answer without a second call', async () => {
    const t = vi.fn(transportThat('ok')) as unknown as ModelTransport & { mock: { calls: unknown[] } };
    const result = await runAgentTurn('sys', 'user', t);
    expect((result.response as { operations: unknown[] }).operations).toHaveLength(1);
    expect(callCount(t)).toBe(1);
  });

  it('recovers from an unparseable reply instead of throwing a 502', async () => {
    const t = vi.fn(transportThat('malformed', 'ok')) as unknown as ModelTransport & { mock: { calls: unknown[] } };
    const result = await runAgentTurn('sys', 'user', t);
    const ops = (result.response as { operations: Array<{ op: string }> }).operations;
    expect(ops[0].op).toBe('update_title');
    expect(callCount(t)).toBe(2);
  });

  it('recovers from a schema violation, and the retry explains the real error', async () => {
    const prompts: string[] = [];
    let n = 0;
    const t = (async (opts: { userPrompt: string }) => {
      prompts.push(opts.userPrompt);
      n += 1;
      if (n === 1) {
        return { plan: [], operations: [{ op: 'stack', elementIds: ['a', 'b'], direction: 'sideways' }], summary: [], destructive: false };
      }
      return goodEnvelope;
    }) as unknown as ModelTransport;
    const result = await runAgentTurn('sys', 'user', t);
    expect((result.response as { operations: unknown[] }).operations).toHaveLength(1);
    const retry = prompts[1];
    expect(retry).toContain('sideways');
    expect(retry).toContain('row | column');
    expect(retry).toMatch(/keep every operation that was already valid/i);
  });

  it('accepts a batch whose only problem was a legacy axis word', async () => {
    // The model stacks elements and says "vertical" for a column. The schema
    // folds it, so the whole batch is accepted on the first pass.
    const legacyBatch = {
      plan: [],
      operations: [
        { op: 'create_slide', name: 'S' },
        { op: 'add_element', kind: 'rect', ref: 'a' },
        { op: 'add_element', kind: 'rect', ref: 'b' },
        { op: 'stack', elementIds: ['a', 'b'], direction: 'vertical' },
      ],
      summary: [],
      destructive: false,
    };
    const t = (async () => legacyBatch) as unknown as ModelTransport;
    const result = await runAgentTurn('sys', 'user', t);
    const ops = (result.response as { operations: Array<{ op: string; direction?: string }> }).operations;
    const stackOp = ops.find((o) => o.op === 'stack');
    expect(stackOp?.direction).toBe('column');
  });

  it('lists the code op in the correction vocabulary and never bans authored HTML', async () => {
    // Regression: the retry prompt once omitted set_custom_code and told the
    // model to "never emit HTML", mis-correcting legal code operations.
    const prompts: string[] = [];
    let n = 0;
    const t = (async (opts: { userPrompt: string }) => {
      prompts.push(opts.userPrompt);
      n += 1;
      if (n === 1) {
        return { plan: [], operations: [{ op: 'frobnicate', elementIds: ['a'] }], summary: [], destructive: false };
      }
      return goodEnvelope;
    }) as unknown as ModelTransport;
    await runAgentTurn('sys', 'user', t);
    const retry = prompts[1];
    expect(retry).toContain('set_custom_code');
    expect(retry).toContain('set_slide_source');
    expect(retry).toContain('code.html');
    expect(retry).not.toMatch(/never emit HTML/i);
  });

  it('still reports a genuine transport outage as a transport error', async () => {
    const t = transportThat('throw');
    await expect(runAgentTurn('sys', 'user', t)).rejects.toMatchObject({ code: 'transport' });
  });

  it('returns a controlled bad_response when the retry is also unparseable', async () => {
    const t = transportThat('malformed', 'malformed');
    const err = await runAgentTurn('sys', 'user', t).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AgentError);
    expect((err as AgentError).code).toBe('bad_response');
    expect((err as AgentError).message).toMatch(/not valid JSON/i);
  });

  it('surfaces a safety block as such, never as a JSON problem', async () => {
    const t = (async () => { throw new Error('Gemini safety block triggered'); }) as unknown as ModelTransport;
    await expect(runAgentTurn('sys', 'user', t)).rejects.toMatchObject({ code: 'safety' });
  });

  it('rejects immediately with a timeout error when the budget already expired', async () => {
    const t = vi.fn(transportThat('ok')) as unknown as ModelTransport & { mock: { calls: unknown[] } };
    const controller = new AbortController();
    controller.abort();
    const err = await runAgentTurn('sys', 'user', t, undefined, 1000, {
      parse: (raw: unknown) => raw as never,
      signal: controller.signal,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AgentError);
    expect((err as AgentError).code).toBe('timeout');
    expect((err as AgentError).message).toMatch(/timed out/i);
    expect((err as AgentError).message).not.toMatch(/succeed/i);
    expect(t).not.toHaveBeenCalled();
  });

  it('maps an aborted in-flight turn to timeout, never to transport', async () => {
    const controller = new AbortController();
    const t = (async () => {
      controller.abort();
      throw new Error('fetch aborted');
    }) as unknown as ModelTransport;
    const err = await runAgentTurn('sys', 'user', t, undefined, 1000, {
      parse: (raw: unknown) => raw as never,
      signal: controller.signal,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AgentError);
    expect((err as AgentError).code).toBe('timeout');
  });

  it('skips the corrective retry when noRetry is true for fast-fail shards', async () => {
    const t = vi.fn(transportThat('malformed')) as unknown as ModelTransport & { mock: { calls: unknown[] } };
    const err = await runAgentTurn('sys', 'user', t, undefined, 1000, { noRetry: true }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AgentError);
    expect((err as AgentError).code).toBe('bad_response');
    expect(callCount(t)).toBe(1);
  });

  it('classifies permanent auth/model errors without running corrective retries', async () => {
    const authTransport = vi.fn(async () => {
      throw new ProviderError('Invalid API key', { category: 'authentication_error', status: 401 });
    }) as unknown as ModelTransport;
    const authErr = await runAgentTurn('sys', 'user', authTransport).catch((e: unknown) => e);
    expect(authErr).toBeInstanceOf(AgentError);
    expect((authErr as AgentError).code).toBe('auth_error');
    expect((authErr as AgentError).retryable).toBe(false);
    expect((authTransport as unknown as { mock: { calls: unknown[] } }).mock.calls).toHaveLength(1);

    const modelTransport = vi.fn(async () => {
      throw new ProviderError('Unknown model', { category: 'invalid_model', status: 404 });
    }) as unknown as ModelTransport;
    const modelErr = await runAgentTurn('sys', 'user', modelTransport).catch((e: unknown) => e);
    expect(modelErr).toBeInstanceOf(AgentError);
    expect((modelErr as AgentError).code).toBe('invalid_model');
    expect((modelErr as AgentError).retryable).toBe(false);
    expect((modelTransport as unknown as { mock: { calls: unknown[] } }).mock.calls).toHaveLength(1);
  });

  it('preserves retryable and retryAfterMs for HTTP 429 rate limits', async () => {
    const t = vi.fn(async () => {
      throw new ProviderError('Rate limited', { category: 'rate_limited', status: 429, retryAfterMs: 4000 });
    }) as unknown as ModelTransport;
    const err = await runAgentTurn('sys', 'user', t).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AgentError);
    expect((err as AgentError).code).toBe('rate_limited');
    expect((err as AgentError).retryable).toBe(true);
    expect((err as AgentError).retryAfterMs).toBe(4000);
  });
});
