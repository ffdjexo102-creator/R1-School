// Pure selection logic — the priority chain every surface and route shares:
//   explicit request > per-feature preference > global default > first available.

import { describe, expect, it } from 'vitest';
import {
  MODEL_SELECTION_FEATURES,
  buildSelectionState,
  isModelSelectionFeature,
  optionKey,
  parseOptionKey,
  type FeatureModelPreference,
  type ModelSelectionOption,
} from './model-selection';

function option(
  modelId: string,
  overrides: Partial<ModelSelectionOption> = {},
): ModelSelectionOption {
  return {
    key: optionKey('gemini', null, modelId),
    modelId,
    providerId: 'gemini',
    providerLabel: 'Gemini',
    connectionId: null,
    source: 'gemini',
    ...overrides,
  };
}

describe('the feature registry', () => {
  it('exposes exactly the five per-feature keys', () => {
    expect([...MODEL_SELECTION_FEATURES]).toEqual([
      'tutor',
      'course',
      'lesson',
      'presentation',
      'welcome',
    ]);
  });

  it('guards values so routes can reject unknown features', () => {
    expect(isModelSelectionFeature('tutor')).toBe(true);
    expect(isModelSelectionFeature('welcome')).toBe(true);
    expect(isModelSelectionFeature('unknown')).toBe(false);
    expect(isModelSelectionFeature(42)).toBe(false);
    expect(isModelSelectionFeature(null)).toBe(false);
  });
});

describe('option keys', () => {
  it('round-trip provider/connection/model with an empty connection slot', () => {
    const key = optionKey('openrouter', null, 'meta/llama');
    expect(key).toBe('openrouter||meta/llama');
    expect(parseOptionKey(key)).toEqual({
      providerId: 'openrouter',
      connectionId: null,
      modelId: 'meta/llama',
    });
  });

  it('keeps a real connection id in the middle slot', () => {
    const key = optionKey('custom', 'conn-7', 'some-model');
    expect(parseOptionKey(key)).toEqual({
      providerId: 'custom',
      connectionId: 'conn-7',
      modelId: 'some-model',
    });
  });

  it('rejects malformed keys instead of guessing', () => {
    expect(parseOptionKey('two|parts')).toBeNull();
    expect(parseOptionKey('||model')).toBeNull();
    expect(parseOptionKey('prov||')).toBeNull();
    expect(parseOptionKey('a|b|c|d')).toBeNull();
  });
});

describe('buildSelectionState priority chain', () => {
  const options = [option('alpha'), option('beta'), option('gamma')];
  const pref = (
    modelId: string,
    connectionId: string | null = null,
  ): FeatureModelPreference => ({ model_id: modelId, connection_id: connectionId });

  it('the per-feature preference wins over combo and global default', () => {
    const state = buildSelectionState({
      feature: 'tutor',
      options,
      featurePreference: pref('beta'),
      comboLead: { modelId: 'alpha', connectionId: null },
      globalDefault: { modelId: 'gamma', connectionId: null },
    });
    expect(state.selection).toMatchObject({ modelId: 'beta', source: 'feature' });
    expect(state.featureSelected).toBe(true);
    expect(state.feature).toBe('tutor');
    expect(state.configured).toBe(true);
  });

  it('a stale feature preference falls through to the combo lead', () => {
    const state = buildSelectionState({
      feature: 'course',
      options,
      featurePreference: pref('removed-model'),
      comboLead: { modelId: 'gamma', connectionId: null },
      globalDefault: { modelId: 'alpha', connectionId: null },
    });
    expect(state.selection).toMatchObject({ modelId: 'gamma', source: 'combo' });
    expect(state.featureSelected).toBe(false);
  });

  it('no combo → the global default; neither → the first available model', () => {
    const withGlobal = buildSelectionState({
      feature: 'lesson',
      options,
      globalDefault: { modelId: 'beta', connectionId: null },
    });
    expect(withGlobal.selection).toMatchObject({ modelId: 'beta', source: 'global' });

    const bare = buildSelectionState({ feature: 'lesson', options });
    expect(bare.selection).toMatchObject({ modelId: 'alpha', source: 'default' });
    expect(bare.featureSelected).toBe(false);
  });

  it('an empty option list configures nothing and selects nothing', () => {
    const state = buildSelectionState({
      feature: 'welcome',
      options: [],
      featurePreference: pref('alpha'),
      globalDefault: { modelId: 'alpha', connectionId: null },
    });
    expect(state.configured).toBe(false);
    expect(state.selection).toBeNull();
    expect(state.featureSelected).toBe(false);
  });

  it('honours the exact connection a preference points at', () => {
    const dual = [
      option('shared', { key: optionKey('prov', 'conn-1', 'shared'), connectionId: 'conn-1' }),
      option('shared', { key: optionKey('prov', 'conn-2', 'shared'), connectionId: 'conn-2' }),
    ];
    const state = buildSelectionState({
      feature: 'presentation',
      options: dual,
      featurePreference: { model_id: 'shared', connection_id: 'conn-2' },
    });
    expect(state.selection?.optionKey).toBe(optionKey('prov', 'conn-2', 'shared'));
  });

  it('keeps one option per feature call — a preference never leaks across features', () => {
    const tutor = buildSelectionState({
      feature: 'tutor',
      options,
      featurePreference: pref('gamma'),
    });
    const course = buildSelectionState({ feature: 'course', options });
    expect(tutor.selection?.modelId).toBe('gamma');
    expect(course.selection?.modelId).toBe('alpha');
    expect(course.feature).toBe('course');
    expect(course.featureSelected).toBe(false);
  });
});
