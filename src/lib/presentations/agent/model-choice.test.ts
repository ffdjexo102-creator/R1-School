// ─── Presentation Agent: model choice ────────────────────────────────────────
// The picker must not be decorative. These tests prove three things:
//   1. the offered options are real, registered Gemini models (no invented ids);
//   2. only an offered model can be selected, from the client or the server;
//   3. the selection is the model the transport actually runs — including on the
//      correction retry, so a single request is never split across two models.

import { describe, expect, it, vi } from 'vitest';
import { GEMINI_MODELS } from '@/lib/ai/gemini';
import {
  AGENT_MODEL_IDS,
  AGENT_MODEL_OPTIONS,
  DEFAULT_AGENT_MODEL,
  agentModelLabel,
  assertModelOptionsAreRegistered,
  normalizeAgentModel,
} from './model-choice';
import { runAgentTurn, type ModelTransport } from './model';

vi.mock('@/lib/ai/resolve-key', () => ({ resolveAiKey: vi.fn(async () => 'test-key') }));

describe('the offered models are real', () => {
  it('every picker option is a registered Gemini model', () => {
    expect(() => assertModelOptionsAreRegistered()).not.toThrow();
    const known = new Set(GEMINI_MODELS.map((m) => m.id));
    for (const id of AGENT_MODEL_IDS) expect(known.has(id)).toBe(true);
  });

  it('offers exactly the three Presentation Agent models', () => {
    expect(AGENT_MODEL_OPTIONS).toHaveLength(3);
    expect([...AGENT_MODEL_IDS].sort()).toEqual(
      ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-4-hydrogen'].sort(),
    );
  });

  it('each option carries a label and a hint, so the picker is self-explaining', () => {
    for (const o of AGENT_MODEL_OPTIONS) {
      expect(o.label.trim().length).toBeGreaterThan(0);
      expect(o.hint.trim().length).toBeGreaterThan(0);
    }
    expect(agentModelLabel('gemini-4-hydrogen')).toBe('Gemini 4 Hydrogen');
  });
});

describe('only an offered model can be selected', () => {
  it('accepts each offered id unchanged', () => {
    for (const id of AGENT_MODEL_IDS) expect(normalizeAgentModel(id)).toBe(id);
  });

  it('falls back to the default for unknown, empty, or hostile values', () => {
    for (const bad of ['', 'gemini-1.5-flash', 'gpt-4o', '  ', 'gemini-3.8-flash ', null, undefined, 42, {}]) {
      expect(normalizeAgentModel(bad)).toBe(DEFAULT_AGENT_MODEL);
    }
  });

  it('the default itself is one of the offered models', () => {
    expect(AGENT_MODEL_IDS).toContain(DEFAULT_AGENT_MODEL);
  });
});

describe('the selection is the model that actually runs', () => {
  // A trivial parser keeps these tests focused on model threading, not on the
  // operation envelope's own validation rules. It still rejects a non-object so
  // the correction-retry path can be exercised.
  const asIs = (raw: unknown) => {
    if (typeof raw !== 'object' || raw === null) {
      throw new Error('Invalid agent response: expected an object');
    }
    return raw as { reply: string };
  };
  const envelope = JSON.stringify({ reply: 'ok' });

  it('passes the selected model to the transport', async () => {
    const seen: Array<string | undefined> = [];
    const t = (async (opts: { model?: string }) => {
      seen.push(opts.model);
      return JSON.parse(envelope);
    }) as unknown as ModelTransport;
    await runAgentTurn('sys', 'user', t, undefined, 1000, { parse: asIs, model: 'gemini-3.8-flash' });
    expect(seen).toEqual(['gemini-3.8-flash']);
  });

  it('sends no model override when the user has not chosen one', async () => {
    const seen: Array<string | undefined> = [];
    const t = (async (opts: { model?: string }) => {
      seen.push(opts.model);
      return JSON.parse(envelope);
    }) as unknown as ModelTransport;
    await runAgentTurn('sys', 'user', t, undefined, 1000, { parse: asIs });
    expect(seen).toEqual([undefined]);
  });

  it('the correction retry uses the SAME model, never a different one', async () => {
    const seen: Array<string | undefined> = [];
    let call = 0;
    const t = (async (opts: { model?: string }) => {
      seen.push(opts.model);
      call += 1;
      // First reply is malformed, so the agent must correct on the same model.
      return call === 1 ? 'not json at all' : JSON.parse(envelope);
    }) as unknown as ModelTransport;
    const result = await runAgentTurn('sys', 'user', t, undefined, 1000, { parse: asIs, model: 'gemini-4-hydrogen' });
    expect(seen).toHaveLength(2);
    expect(seen.every((m) => m === 'gemini-4-hydrogen')).toBe(true);
    expect(result.model).toBe('gemini-4-hydrogen');
  });

  it('reports the model that served the turn', async () => {
    const t = (async () => JSON.parse(envelope)) as unknown as ModelTransport;
    const result = await runAgentTurn('sys', 'user', t, undefined, 1000, { parse: asIs, model: 'gemini-3.5-flash-lite' });
    expect(result.model).toBe('gemini-3.5-flash-lite');
  });

  it('reports the default when no model was chosen', async () => {
    const t = (async () => JSON.parse(envelope)) as unknown as ModelTransport;
    const result = await runAgentTurn('sys', 'user', t, undefined, 1000, { parse: asIs });
    expect(result.model).toBe(DEFAULT_AGENT_MODEL);
  });
});
