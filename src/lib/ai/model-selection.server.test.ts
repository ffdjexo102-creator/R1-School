// Server-side availability + request-model resolution:
//   • only models the caller can actually run are offered;
//   • an explicit model is validated against that set (400, never substituted);
//   • without an explicit model the feature preference applies, degrading
//     silently when it is stale.

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/ai/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ai/store')>();
  return { ...actual, loadMyAiConfig: vi.fn() };
});
vi.mock('@/lib/ai/provider-registry', () => ({
  getActiveProviderConfig: vi.fn(async () => null),
}));

import type { AiCombo, AiConnection, AiModel, MyAiConfig } from '@/lib/ai/store';
import {
  loadAvailableModels,
  loadModelSelection,
  resolveRequestModel,
} from '@/lib/ai/model-selection.server';

function connection(overrides: Partial<AiConnection> = {}): AiConnection {
  return {
    id: 'conn-1',
    provider_id: 'custom',
    label: 'Custom 1',
    base_url: 'https://custom.example/v1',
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
    provider_id: 'custom',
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

const KEY = 'legacy-key-1234567890';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('loadAvailableModels', () => {
  it('only offers connection models whose connection can run (enabled + key)', async () => {
    const cfg = config({
      connections: [
        connection({ id: 'conn-1' }),
        connection({ id: 'conn-2', enabled: false }),
        connection({ id: 'conn-3', has_key: false }),
      ],
      models: [
        modelRow({ id: 'r1', model_id: 'runnable' }),
        modelRow({ id: 'r2', model_id: 'disabled-conn', connection_id: 'conn-2' }),
        modelRow({ id: 'r3', model_id: 'keyless-conn', connection_id: 'conn-3' }),
      ],
    });
    const { options, unavailable } = await loadAvailableModels({ config: cfg, legacyKey: KEY });

    expect(options.map((o) => o.modelId)).toContain('runnable');
    expect(options.map((o) => o.modelId)).not.toContain('disabled-conn');
    expect(options.map((o) => o.modelId)).not.toContain('keyless-conn');
    expect(unavailable).toBeGreaterThanOrEqual(2);
  });

  it('gates the built-in Gemini catalog on a usable legacy key', async () => {
    const cfg = config({});

    const without = await loadAvailableModels({ config: cfg, legacyKey: '' });
    expect(without.options.some((o) => o.providerId === 'gemini')).toBe(false);

    const withKey = await loadAvailableModels({ config: cfg, legacyKey: KEY });
    expect(withKey.options.some((o) => o.providerId === 'gemini' && o.source === 'gemini')).toBe(true);
  });

  it('includes enabled combo items once, deduplicated by key', async () => {
    const combo: AiCombo = {
      id: 'combo-1',
      name: 'Main',
      enabled: true,
      is_default: true,
      items: [
        { connection_id: 'conn-1', provider_id: 'custom', model_id: 'runnable', position: 0 },
        { connection_id: null, provider_id: 'gemini', model_id: 'gemini-3.7-flash', position: 1 },
      ],
    };
    const cfg = config({
      connections: [connection({})],
      models: [modelRow({ id: 'r1', model_id: 'runnable' })],
      combos: [combo],
    });
    const { options } = await loadAvailableModels({ config: cfg, legacyKey: KEY });

    expect(options.filter((o) => o.modelId === 'runnable')).toHaveLength(1);
    expect(options.some((o) => o.modelId === 'gemini-3.7-flash' && o.source === 'combo')).toBe(true);
  });
});

describe('loadModelSelection', () => {
  const base = config({
    connections: [connection({})],
    models: [modelRow({ id: 'r1', model_id: 'alpha' }), modelRow({ id: 'r2', model_id: 'beta', sort_order: 1 })],
  });

  it('applies this feature’s saved preference and marks it as the source', async () => {
    const cfg: MyAiConfig = {
      ...base,
      preferences: {
        active_combo_id: null,
        default_connection_id: null,
        default_model_id: null,
        feature_models: { tutor: { model_id: 'beta', connection_id: 'conn-1' } },
      },
    };
    const state = await loadModelSelection('tutor', { config: cfg, legacyKey: KEY });
    expect(state.feature).toBe('tutor');
    expect(state.selection).toMatchObject({ modelId: 'beta', source: 'feature' });
    expect(state.featureSelected).toBe(true);
  });

  it('falls back to the global default when the feature has no preference', async () => {
    const cfg: MyAiConfig = {
      ...base,
      preferences: {
        active_combo_id: null,
        default_connection_id: 'conn-1',
        default_model_id: 'alpha',
      },
    };
    const state = await loadModelSelection('course', { config: cfg, legacyKey: KEY });
    expect(state.selection).toMatchObject({ modelId: 'alpha', source: 'global' });
    expect(state.featureSelected).toBe(false);
  });
});

describe('resolveRequestModel', () => {
  const base = config({
    connections: [connection({})],
    models: [
      modelRow({ id: 'r1', model_id: 'alpha' }),
      modelRow({ id: 'r2', model_id: 'beta', sort_order: 1 }),
    ],
  });

  it('rejects an unknown feature before touching configuration', async () => {
    const result = await resolveRequestModel({ feature: 'nope', config: base, legacyKey: KEY });
    expect(result.error).toMatchObject({ code: 'invalid_feature', status: 400 });
  });

  it('accepts a valid explicit option key and a bare model id', async () => {
    const byKey = await resolveRequestModel({
      feature: 'tutor',
      requested: 'custom|conn-1|alpha',
      config: base,
      legacyKey: KEY,
    });
    expect(byKey.error).toBeUndefined();
    expect(byKey).toMatchObject({ model: 'alpha', optionKey: 'custom|conn-1|alpha' });

    const byId = await resolveRequestModel({
      feature: 'tutor',
      requested: 'beta',
      config: base,
      legacyKey: KEY,
    });
    expect(byId).toMatchObject({ model: 'beta', optionKey: 'custom|conn-1|beta' });
  });

  it('rejects an unavailable or malformed explicit model with 400 — never substitutes', async () => {
    const unknown = await resolveRequestModel({
      feature: 'tutor',
      requested: 'not-configured-model',
      config: base,
      legacyKey: KEY,
    });
    expect(unknown.error).toMatchObject({ code: 'invalid_model', status: 400 });

    const notAString = await resolveRequestModel({
      feature: 'tutor',
      requested: 42,
      config: base,
      legacyKey: KEY,
    });
    expect(notAString.error).toMatchObject({ code: 'invalid_model', status: 400 });

    const noKey = await resolveRequestModel({
      feature: 'tutor',
      requested: 'gemini-3.7-flash',
      config: config({}),
      legacyKey: '',
    });
    expect(noKey.error).toMatchObject({ code: 'invalid_model', status: 400 });
  });

  it('treats omitted, null and blank strings as “no explicit model”', async () => {
    for (const requested of [undefined, null, '', '   ']) {
      const result = await resolveRequestModel({ feature: 'tutor', requested, config: base, legacyKey: KEY });
      expect(result.error).toBeUndefined();
      expect(result.model).toBeUndefined();
    }
  });

  it('applies the saved feature preference when the request carries no model', async () => {
    const cfg: MyAiConfig = {
      ...base,
      preferences: {
        active_combo_id: null,
        default_connection_id: null,
        default_model_id: null,
        feature_models: { lesson: { model_id: 'beta', connection_id: 'conn-1' } },
      },
    };
    const result = await resolveRequestModel({ feature: 'lesson', config: cfg, legacyKey: KEY });
    expect(result).toMatchObject({ model: 'beta', optionKey: 'custom|conn-1|beta' });
  });

  it('silently ignores a stale feature preference (falls back to the runtime chain)', async () => {
    const cfg: MyAiConfig = {
      ...base,
      preferences: {
        active_combo_id: null,
        default_connection_id: null,
        default_model_id: null,
        feature_models: { lesson: { model_id: 'removed-model', connection_id: null } },
      },
    };
    const result = await resolveRequestModel({ feature: 'lesson', config: cfg, legacyKey: KEY });
    expect(result.error).toBeUndefined();
    expect(result.model).toBeUndefined();
  });

  it('ignores other features’ preferences when resolving this one', async () => {
    const cfg: MyAiConfig = {
      ...base,
      preferences: {
        active_combo_id: null,
        default_connection_id: null,
        default_model_id: null,
        feature_models: { tutor: { model_id: 'beta', connection_id: 'conn-1' } },
      },
    };
    const result = await resolveRequestModel({ feature: 'course', config: cfg, legacyKey: KEY });
    expect(result.model).toBeUndefined();
  });
});
