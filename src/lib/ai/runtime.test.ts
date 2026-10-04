import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./store', () => ({
  loadMyAiConfig: vi.fn(),
  loadConnectionKeys: vi.fn(),
}));
vi.mock('@/lib/ai/resolve-key', () => ({
  resolveAiKey: vi.fn(),
}));
vi.mock('@/lib/ai/provider-registry', () => ({
  getActiveProviderConfig: vi.fn(),
}));

import { loadConnectionKeys, loadMyAiConfig, type AiConnection, type MyAiConfig } from './store';
import { resolveAiKey } from '@/lib/ai/resolve-key';
import { getActiveProviderConfig } from '@/lib/ai/provider-registry';
import { buildCandidates, executeWithCandidates, runCompletion } from './runtime';
import { registerProvider, unregisterProvider } from './providers/registry';
import { ProviderError } from './providers/errors';
import type { ProviderClient, ProviderDefinition } from './providers/types';

const mockedLoadConfig = loadMyAiConfig as unknown as ReturnType<typeof vi.fn>;
const mockedLoadKeys = loadConnectionKeys as unknown as ReturnType<typeof vi.fn>;
const mockedResolveKey = resolveAiKey as unknown as ReturnType<typeof vi.fn>;

const STUB_PROVIDER_ID = 'custom-stub';

const stubConnection: AiConnection = {
  id: 'conn-1',
  provider_id: STUB_PROVIDER_ID,
  label: 'Stub provider',
  base_url: 'https://stub.example/v1',
  protocol: 'openai-chat',
  auth_scheme: 'bearer',
  enabled: true,
  has_key: true,
};

function configWith(connections: AiConnection[], extra: Partial<MyAiConfig> = {}): MyAiConfig {
  return {
    connections,
    models: [],
    combos: [],
    preferences: null,
    ...extra,
  };
}

const stubDefinition: ProviderDefinition = {
  id: STUB_PROVIDER_ID,
  name: 'Stub',
  protocol: 'openai-chat',
  auth: 'bearer',
  baseUrl: 'https://stub.example/v1',
  verified: false,
  builtin: false,
  capabilities: {
    chat: true,
    streaming: true,
    vision: false,
    pdfInput: false,
    listModels: false,
    jsonMode: false,
  },
  builtinModels: [],
};

const generate = vi.fn();
const stream = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  mockedLoadConfig.mockResolvedValue(configWith([]));
  mockedLoadKeys.mockResolvedValue(new Map());
  mockedResolveKey.mockResolvedValue(null);
  (getActiveProviderConfig as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(null);
  generate.mockReset();
  stream.mockReset();
  registerProvider(stubDefinition, (definition) =>
    ({
      definition,
      testConnection: vi.fn(),
      listModels: vi.fn(),
      generate,
      stream,
    }) as unknown as ProviderClient,
  );
});

afterEach(() => {
  unregisterProvider(STUB_PROVIDER_ID);
  vi.restoreAllMocks();
});

describe('runCompletion — opt-in gate', () => {
  it('returns null when nothing is configured so legacy Gemini paths stay untouched', async () => {
    const outcome = await runCompletion({ messages: [{ role: 'user', content: 'hi' }] });
    expect(outcome).toBeNull();
    expect(mockedResolveKey).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
  });

  it('returns null when configured but no usable candidate exists (no keys)', async () => {
    mockedLoadConfig.mockResolvedValue(configWith([stubConnection]));
    const outcome = await runCompletion({ messages: [{ role: 'user', content: 'hi' }] });
    expect(outcome).toBeNull();
    expect(generate).not.toHaveBeenCalled();
  });
});

describe('buildCandidates', () => {
  it('marks unconfigured users and builds no candidates', async () => {
    const result = await buildCandidates();
    expect(result.configured).toBe(false);
    expect(result.candidates).toHaveLength(0);
  });

  it('resolves connection keys from the key store into candidates', async () => {
    mockedLoadConfig.mockResolvedValue(
      configWith([stubConnection], {
        models: [
          {
            id: 'model-1',
            connection_id: 'conn-1',
            provider_id: STUB_PROVIDER_ID,
            model_id: 'stub-model',
            label: 'Stub model',
            context_window: null,
            enabled: true,
            is_default: true,
            sort_order: 0,
          },
        ],
      }),
    );
    mockedLoadKeys.mockResolvedValue(new Map([['conn-1', 'conn-key-1234567890']]));

    const result = await buildCandidates();
    expect(result.configured).toBe(true);
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]).toMatchObject({
      providerId: STUB_PROVIDER_ID,
      modelId: 'stub-model',
      connectionId: 'conn-1',
    });
    expect(result.candidates[0].connection.apiKey).toBe('conn-key-1234567890');
    expect(result.candidates[0].definition?.capabilities.jsonMode).toBe(false);
  });

  it('orders active combo items first and appends the legacy Gemini chain last', async () => {
    mockedLoadConfig.mockResolvedValue(
      configWith([stubConnection], {
        combos: [
          {
            id: 'combo-1',
            name: 'Primary',
            enabled: true,
            is_default: true,
            items: [
              {
                connection_id: 'conn-1',
                provider_id: STUB_PROVIDER_ID,
                model_id: 'combo-model',
                position: 0,
              },
              {
                connection_id: null,
                provider_id: 'gemini',
                model_id: 'gemini-3.1-pro',
                position: 1,
              },
            ],
          },
        ],
        preferences: {
          active_combo_id: 'combo-1',
          default_connection_id: null,
          default_model_id: null,
        },
      }),
    );
    mockedLoadKeys.mockResolvedValue(new Map([['conn-1', 'conn-key-1234567890']]));
    mockedResolveKey.mockResolvedValue('legacy-key-1234567890');

    const result = await buildCandidates();
    expect(result.configured).toBe(true);
    expect(result.candidates.length).toBeLessThanOrEqual(5);
    expect(result.candidates[0]).toMatchObject({
      providerId: STUB_PROVIDER_ID,
      modelId: 'combo-model',
    });
    const geminiCandidates = result.candidates.filter((c) => c.providerId === 'gemini');
    expect(geminiCandidates.length).toBeGreaterThan(0);
    expect(geminiCandidates[0].connection.apiKey).toBe('legacy-key-1234567890');
    expect(geminiCandidates.map((c) => c.modelId)).toContain('gemini-3.1-pro');
  });

  it('caps the plan at five candidates', async () => {
    const connections: AiConnection[] = Array.from({ length: 7 }, (_, i) => ({
      ...stubConnection,
      id: `conn-${i}`,
    }));
    mockedLoadConfig.mockResolvedValue(
      configWith(connections, {
        models: Array.from({ length: 7 }, (_, i) => ({
          id: `model-${i}`,
          connection_id: `conn-${i}`,
          provider_id: STUB_PROVIDER_ID,
          model_id: `stub-model-${i}`,
          label: `Stub model ${i}`,
          context_window: null,
          enabled: true,
          is_default: false,
          sort_order: i,
        })),
      }),
    );
    mockedLoadKeys.mockResolvedValue(new Map(connections.map((c) => [c.id, 'key-value-12345'])));

    const result = await buildCandidates();
    // Saved user models are capped at 4 in buildCandidates; the overall plan
    // (including the legacy Gemini safety net) is capped at 5 by planCandidates.
    expect(result.candidates).toHaveLength(4);
    expect(result.candidates.every((c) => c.providerId === STUB_PROVIDER_ID)).toBe(true);
  });
});

describe('executeWithCandidates', () => {
  it('runs the first candidate and reports provider/model/attempts', async () => {
    generate.mockResolvedValue({ text: 'hello', model: 'stub-model', providerId: STUB_PROVIDER_ID });
    const { candidates } = await buildCandidatesForExecution();

    const outcome = await executeWithCandidates(candidates, {
      messages: [{ role: 'user', content: 'hi' }],
    });

    expect(outcome.text).toBe('hello');
    expect(outcome.providerId).toBe(STUB_PROVIDER_ID);
    expect(outcome.model).toBe('stub-model');
    expect(outcome.attempts).toHaveLength(1);
    expect(outcome.attempts[0].status).toBe('ok');
    expect(outcome.fellBack).toBe(false);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate.mock.calls[0][1]).toMatchObject({ model: 'stub-model' });
  });

  it('forwards stream chunks to onChunk', async () => {
    stream.mockImplementation(
      async (_connection: unknown, _request: unknown, onChunk: (text: string) => void) => {
        onChunk('He');
        onChunk('llo');
        return { text: 'Hello', model: 'stub-model', providerId: STUB_PROVIDER_ID };
      },
    );
    const { candidates } = await buildCandidatesForExecution();
    const chunks: string[] = [];

    const outcome = await executeWithCandidates(candidates, {
      messages: [{ role: 'user', content: 'hi' }],
      onChunk: (text) => chunks.push(text),
    });

    expect(chunks).toEqual(['He', 'llo']);
    expect(outcome.text).toBe('Hello');
    expect(stream).toHaveBeenCalledTimes(1);
    expect(generate).not.toHaveBeenCalled();
  });

  it('throws the terminal ProviderError when every candidate fails', async () => {
    generate.mockRejectedValue(new ProviderError('bad key', { category: 'authentication_error' }));
    const { candidates } = await buildCandidatesForExecution();

    await expect(
      executeWithCandidates(candidates, { messages: [{ role: 'user', content: 'hi' }] }),
    ).rejects.toMatchObject({ name: 'ProviderError', category: 'authentication_error' });
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it('throws invalid_request when called with no candidates', async () => {
    await expect(
      executeWithCandidates([], { messages: [{ role: 'user', content: 'hi' }] }),
    ).rejects.toMatchObject({ category: 'invalid_request' });
  });
});

async function buildCandidatesForExecution() {
  mockedLoadConfig.mockResolvedValue(
    configWith([stubConnection], {
      models: [
        {
          id: 'model-1',
          connection_id: 'conn-1',
          provider_id: STUB_PROVIDER_ID,
          model_id: 'stub-model',
          label: 'Stub model',
          context_window: null,
          enabled: true,
          is_default: true,
          sort_order: 0,
        },
      ],
    }),
  );
  mockedLoadKeys.mockResolvedValue(new Map([['conn-1', 'conn-key-1234567890']]));
  return buildCandidates();
}
