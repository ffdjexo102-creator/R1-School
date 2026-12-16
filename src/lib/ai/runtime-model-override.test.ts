// Explicit model override resolution — the selection system's runtime half:
//   • a resolvable override leads the plan on ITS connection;
//   • the user's default connection wins when the model exists on several;
//   • Gemini-catalog overrides (no connection row) stay on the legacy chain,
//     behind the normal plan;
//   • a matched connection with no usable key path is dropped, never faked.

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
import { buildCandidates } from './runtime';
import { registerProvider, unregisterProvider } from './providers/registry';
import type { ProviderClient, ProviderDefinition } from './providers/types';

const mockedLoadConfig = loadMyAiConfig as unknown as ReturnType<typeof vi.fn>;
const mockedLoadKeys = loadConnectionKeys as unknown as ReturnType<typeof vi.fn>;
const mockedResolveKey = resolveAiKey as unknown as ReturnType<typeof vi.fn>;

const STUB_ID = 'custom-stub';
const STUB_NONE_ID = 'custom-stub-none';

function stubDefinition(id: string, auth: ProviderDefinition['auth']): ProviderDefinition {
  return {
    id,
    name: id,
    protocol: 'openai-chat',
    auth,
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
}

function connection(id: string, overrides: Partial<AiConnection> = {}): AiConnection {
  return {
    id,
    provider_id: STUB_ID,
    label: `Stub ${id}`,
    base_url: 'https://stub.example/v1',
    protocol: 'openai-chat',
    auth_scheme: 'bearer',
    enabled: true,
    has_key: true,
    ...overrides,
  };
}

function modelRow(overrides: Partial<AiModel> & { id: string; model_id: string }): AiModel {
  return {
    connection_id: 'conn-1',
    provider_id: STUB_ID,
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

function registerStub(definition: ProviderDefinition): void {
  registerProvider(definition, (def) =>
    ({
      definition: def,
      testConnection: vi.fn(),
      listModels: vi.fn(),
      generate: vi.fn(),
      stream: vi.fn(),
    }) as unknown as ProviderClient,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  mockedLoadConfig.mockResolvedValue(config({}));
  mockedLoadKeys.mockResolvedValue(new Map());
  mockedResolveKey.mockResolvedValue(null);
  (getActiveProviderConfig as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(null);
  registerStub(stubDefinition(STUB_ID, 'bearer'));
  registerStub(stubDefinition(STUB_NONE_ID, 'none'));
});

afterEach(() => {
  unregisterProvider(STUB_ID);
  unregisterProvider(STUB_NONE_ID);
  vi.restoreAllMocks();
});

describe('buildCandidates with a model override', () => {
  it('leads the plan on the override’s own connection, default behind it', async () => {
    const cfg = config({
      connections: [connection('conn-1'), connection('conn-2')],
      models: [
        modelRow({ id: 'r-a', model_id: 'alpha', connection_id: 'conn-1' }),
        modelRow({ id: 'r-b', model_id: 'beta', connection_id: 'conn-2', sort_order: 1 }),
      ],
      preferences: {
        active_combo_id: null,
        default_connection_id: 'conn-2',
        default_model_id: 'beta',
      },
    });
    const keys = new Map([
      ['conn-1', 'conn-key-1234567890'],
      ['conn-2', 'conn-key-87654321'],
    ]);

    const withOverride = await buildCandidates({ modelOverride: 'alpha', config: cfg, keys });
    expect(withOverride.configured).toBe(true);
    expect(withOverride.candidates[0]).toMatchObject({ modelId: 'alpha', connectionId: 'conn-1' });
    // The account default still travels as bounded fallback.
    expect(withOverride.candidates.some((c) => c.modelId === 'beta' && c.connectionId === 'conn-2')).toBe(true);

    // Sanity: without the override the default leads — the override is what moves it.
    const without = await buildCandidates({ config: cfg, keys });
    expect(without.candidates[0]).toMatchObject({ modelId: 'beta', connectionId: 'conn-2' });
  });

  it('prefers the user’s default connection when the model exists on several', async () => {
    const cfg = config({
      connections: [connection('conn-1'), connection('conn-2')],
      models: [
        modelRow({ id: 'r-1', model_id: 'shared', connection_id: 'conn-1' }),
        modelRow({ id: 'r-2', model_id: 'shared', connection_id: 'conn-2', sort_order: 1 }),
      ],
      preferences: {
        active_combo_id: null,
        default_connection_id: 'conn-2',
        default_model_id: null,
      },
    });
    const keys = new Map([
      ['conn-1', 'conn-key-1234567890'],
      ['conn-2', 'conn-key-87654321'],
    ]);

    const result = await buildCandidates({ modelOverride: 'shared', config: cfg, keys });
    expect(result.candidates[0]).toMatchObject({ modelId: 'shared', connectionId: 'conn-2' });
  });

  it('keeps an unknown (Gemini-catalog) override on the legacy chain, behind the plan', async () => {
    mockedResolveKey.mockResolvedValue('legacy-key-1234567890');
    const cfg = config({
      connections: [connection('conn-1')],
      models: [modelRow({ id: 'r-a', model_id: 'alpha', connection_id: 'conn-1' })],
    });
    const keys = new Map([['conn-1', 'conn-key-1234567890']]);

    const result = await buildCandidates({
      modelOverride: 'gemini-catalog-model-x',
      config: cfg,
      keys,
    });

    const idx = result.candidates.findIndex((c) => c.modelId === 'gemini-catalog-model-x');
    expect(idx).toBeGreaterThan(0);
    expect(result.candidates[idx]).toMatchObject({ providerId: 'gemini', connectionId: 'legacy-gemini' });
    // The override did NOT hijack the first slot.
    expect(result.candidates[0].modelId).toBe('alpha');
  });

  it('drops a matched override whose connection has no usable key path', async () => {
    const cfg = config({
      connections: [connection('conn-1', { has_key: false })],
      models: [modelRow({ id: 'r-a', model_id: 'alpha', connection_id: 'conn-1' })],
    });

    const result = await buildCandidates({
      modelOverride: 'alpha',
      config: cfg,
      keys: new Map(),
    });

    // No key → no candidate anywhere in the plan (routes reject it up-front).
    expect(result.candidates).toHaveLength(0);
  });

  it('runs a keyless auth:none provider connection as the override candidate', async () => {
    const cfg = config({
      connections: [
        connection('conn-none', {
          provider_id: STUB_NONE_ID,
          auth_scheme: 'none',
          has_key: false,
        }),
      ],
      models: [
        modelRow({
          id: 'r-n',
          model_id: 'open-model',
          connection_id: 'conn-none',
          provider_id: STUB_NONE_ID,
        }),
      ],
    });

    const result = await buildCandidates({
      modelOverride: 'open-model',
      config: cfg,
      keys: new Map(),
    });

    expect(result.candidates[0]).toMatchObject({
      modelId: 'open-model',
      connectionId: 'conn-none',
      providerId: STUB_NONE_ID,
    });
    expect(result.candidates[0].connection.apiKey).toBe('');
  });

  it('places a built-in Gemini catalog model override first ahead of a saved Gemini default', async () => {
    mockedResolveKey.mockResolvedValue('legacy-key-1234567890');
    const cfg = config({
      preferences: {
        active_combo_id: null,
        default_connection_id: null,
        default_model_id: 'gemini-3.5-flash-lite',
      },
    });

    const result = await buildCandidates({
      modelOverride: 'gemini-4-hydrogen',
      config: cfg,
      keys: new Map(),
    });

    expect(result.candidates[0]).toMatchObject({
      providerId: 'gemini',
      modelId: 'gemini-4-hydrogen',
      connectionId: 'legacy-gemini',
    });
    expect(result.candidates.some((c) => c.modelId === 'gemini-3.5-flash-lite')).toBe(true);
  });
});
