// Provider-resolution behaviour the Settings UI depends on:
//   • a saved active selection leads the plan (it is user configuration, even
//     when no connection row exists — the Gemini onboarding key has none);
//   • every other configured model stays behind it as bounded fallback;
//   • the legacy Gemini safety net keeps its slot;
//   • nothing configured → null, so untouched legacy paths stay untouched.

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

import { loadConnectionKeys, loadMyAiConfig, type AiConnection, type AiModel, type MyAiConfig } from './store';
import { resolveAiKey } from '@/lib/ai/resolve-key';
import { getActiveProviderConfig } from '@/lib/ai/provider-registry';
import { buildCandidates, runCompletion } from './runtime';
import { registerProvider, unregisterProvider } from './providers/registry';
import type { ProviderClient, ProviderDefinition } from './providers/types';

const mockedLoadConfig = loadMyAiConfig as unknown as ReturnType<typeof vi.fn>;
const mockedLoadKeys = loadConnectionKeys as unknown as ReturnType<typeof vi.fn>;
const mockedResolveKey = resolveAiKey as unknown as ReturnType<typeof vi.fn>;

const STUB_PROVIDER_ID = 'custom-stub';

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

function connection(id: string): AiConnection {
  return {
    id,
    provider_id: STUB_PROVIDER_ID,
    label: `Stub ${id}`,
    base_url: 'https://stub.example/v1',
    protocol: 'openai-chat',
    auth_scheme: 'bearer',
    enabled: true,
    has_key: true,
  };
}

function modelRow(overrides: Partial<AiModel> & { id: string; model_id: string }): AiModel {
  return {
    connection_id: 'conn-1',
    provider_id: STUB_PROVIDER_ID,
    label: overrides.model_id,
    context_window: null,
    enabled: true,
    is_default: false,
    sort_order: 0,
    ...overrides,
  } as AiModel;
}

function config(partial: Partial<MyAiConfig>): MyAiConfig {
  return {
    connections: [],
    models: [],
    combos: [],
    preferences: null,
    ...partial,
  };
}

const generate = vi.fn();
const stream = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  mockedLoadConfig.mockResolvedValue(config({}));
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

describe('a saved active selection', () => {
  it('is user configuration before any connection or model row exists', async () => {
    mockedLoadConfig.mockResolvedValue(
      config({
        preferences: {
          active_combo_id: null,
          default_connection_id: null,
          default_model_id: 'gemini-3.7-flash',
        },
      }),
    );
    mockedResolveKey.mockResolvedValue('legacy-key-1234567890');

    const result = await buildCandidates();

    expect(result.configured).toBe(true);
    expect(result.candidates[0]).toMatchObject({
      providerId: 'gemini',
      modelId: 'gemini-3.7-flash',
      connectionId: 'legacy-gemini',
    });
    expect(result.candidates[0].connection.apiKey).toBe('legacy-key-1234567890');
  });

  it('leads the plan and keeps every other configured model behind it', async () => {
    mockedLoadConfig.mockResolvedValue(
      config({
        connections: [connection('conn-1'), connection('conn-2')],
        models: [
          modelRow({ id: 'row-a', model_id: 'selected-model', connection_id: 'conn-1' }),
          modelRow({ id: 'row-b', model_id: 'other-model', connection_id: 'conn-2', sort_order: 1 }),
          modelRow({
            id: 'row-c',
            model_id: 'gemini-3.1-pro',
            connection_id: null,
            provider_id: 'gemini',
            sort_order: 2,
          }),
        ],
        preferences: {
          active_combo_id: null,
          default_connection_id: 'conn-1',
          default_model_id: 'picked-model',
        },
      }),
    );
    mockedLoadKeys.mockResolvedValue(
      new Map([
        ['conn-1', 'conn-key-1234567890'],
        ['conn-2', 'conn-key-87654321'],
      ]),
    );
    mockedResolveKey.mockResolvedValue('legacy-key-1234567890');

    const result = await buildCandidates();

    expect(result.configured).toBe(true);
    expect(result.candidates[0]).toMatchObject({
      connectionId: 'conn-1',
      modelId: 'picked-model',
    });
    // The saved models of other providers stay available as fallback.
    const modelIds = result.candidates.map((candidate) => candidate.modelId);
    expect(modelIds).toContain('other-model');
    // The Gemini safety net still gets a slot.
    expect(modelIds).toContain('gemini-3.1-pro');
    expect(result.candidates.length).toBeLessThanOrEqual(5);
  });

  it('falls back to a same-provider connection when the chosen one is gone', async () => {
    mockedLoadConfig.mockResolvedValue(
      config({
        connections: [connection('conn-1')],
        models: [modelRow({ id: 'row-a', model_id: 'kept-model', connection_id: 'conn-1' })],
        preferences: {
          active_combo_id: null,
          default_connection_id: 'conn-deleted',
          default_model_id: 'kept-model',
        },
      }),
    );
    mockedLoadKeys.mockResolvedValue(new Map([['conn-1', 'conn-key-1234567890']]));

    const result = await buildCandidates();

    expect(result.candidates[0]).toMatchObject({
      connectionId: 'conn-1',
      modelId: 'kept-model',
    });
  });

  it('never offers a disabled model as fallback', async () => {
    mockedLoadConfig.mockResolvedValue(
      config({
        connections: [connection('conn-1')],
        models: [
          modelRow({ id: 'row-off', model_id: 'disabled-model', enabled: false }),
          modelRow({ id: 'row-on', model_id: 'live-model', sort_order: 1 }),
        ],
        preferences: {
          active_combo_id: null,
          default_connection_id: 'conn-1',
          default_model_id: 'picked-model',
        },
      }),
    );
    mockedLoadKeys.mockResolvedValue(new Map([['conn-1', 'conn-key-1234567890']]));

    const result = await buildCandidates();

    expect(result.candidates[0]).toMatchObject({ modelId: 'picked-model' });
    const modelIds = result.candidates.map((candidate) => candidate.modelId);
    expect(modelIds).not.toContain('disabled-model');
    expect(modelIds).toContain('live-model');
  });

  it('still returns null from runCompletion when no key can resolve', async () => {
    mockedLoadConfig.mockResolvedValue(
      config({
        connections: [connection('conn-1')],
        preferences: {
          active_combo_id: null,
          default_connection_id: 'conn-1',
          default_model_id: 'picked-model',
        },
      }),
    );
    mockedLoadKeys.mockResolvedValue(new Map());

    await expect(runCompletion({ messages: [{ role: 'user', content: 'hi' }] })).resolves.toBeNull();
    expect(generate).not.toHaveBeenCalled();
  });
});

describe('an untouched account', () => {
  it('builds no plan at all so legacy paths stay in charge', async () => {
    const result = await buildCandidates();
    expect(result.configured).toBe(false);
    expect(result.candidates).toHaveLength(0);
  });

  it('treats an empty selection as nothing configured', async () => {
    mockedLoadConfig.mockResolvedValue(
      config({
        preferences: {
          active_combo_id: null,
          default_connection_id: null,
          default_model_id: null,
        },
      }),
    );

    const result = await buildCandidates();
    expect(result.configured).toBe(false);
  });
});
