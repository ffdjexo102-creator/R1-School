// ─── Model selection — server-side availability + resolution ────────────────
// Server-only: reads the caller's provider configuration and resolves which
// model a request should actually run on.
//
//   available options = the caller's configured provider models that have a
//   usable API key path (connection key / Gemini onboarding+admin+env key).
//   Nothing else is ever offered or accepted — a client-supplied model id that
//   is not in this set is rejected (400 invalid_model), never silently swapped.

import { GEMINI_MODELS } from '@/lib/ai/gemini';
import { getProviderDefinition } from '@/lib/ai/providers/registry';
import { registerBuiltinProviders } from '@/lib/ai/providers/builtin';
import { getActiveProviderConfig, type AdminProviderConfig } from '@/lib/ai/provider-registry';
import { resolveAiKey } from '@/lib/ai/resolve-key';
import { loadMyAiConfig, type AiConnection, type MyAiConfig } from '@/lib/ai/store';
import {
  buildSelectionState,
  isModelSelectionFeature,
  optionKey,
  type FeatureModelPreference,
  type ModelOptionSource,
  type ModelSelectionFeature,
  type ModelSelectionOption,
  type ModelSelectionState,
} from './model-selection';

export interface AvailableModelsResult {
  options: ModelSelectionOption[];
  /** Options that exist in config but cannot run (missing/disabled key path). */
  unavailable: number;
}

export interface ModelSelectionDeps {
  config?: MyAiConfig;
  /** Resolved Gemini key ('' when none). Supplied by tests or routes to skip the RPC. */
  legacyKey?: string;
  /** Pre-loaded admin provider config (skips duplicate provider-registry query). */
  adminProvider?: AdminProviderConfig | null;
}

function providerName(providerId: string): string {
  registerBuiltinProviders();
  return getProviderDefinition(providerId)?.name ?? providerId;
}

function connectionRuns(conn: AiConnection | undefined): boolean {
  if (!conn || !conn.enabled) return false;
  if (conn.auth_scheme === 'none') return true;
  return conn.has_key === true;
}

/**
 * Build the list of models the caller can actually run, plus a count of the
 * configured-but-unusable ones (kept out of the list).
 */
export async function loadAvailableModels(deps: ModelSelectionDeps = {}): Promise<AvailableModelsResult> {
  const config = deps.config ?? (await loadMyAiConfig());
  const legacyKey = deps.legacyKey ?? (await resolveAiKey());

  const byId = new Map(config.connections.map((conn) => [conn.id, conn]));
  const byProvider = new Map<string, AiConnection>();
  for (const conn of config.connections) {
    if (connectionRuns(conn) && !byProvider.has(conn.provider_id)) byProvider.set(conn.provider_id, conn);
  }

  const options: ModelSelectionOption[] = [];
  const seen = new Set<string>();
  let unavailable = 0;

  const push = (
    providerId: string,
    connectionId: string | null,
    modelId: string,
    source: ModelOptionSource,
    available: boolean,
    label?: string,
  ): void => {
    const trimmed = modelId.trim();
    if (!trimmed) return;
    const key = optionKey(providerId, connectionId, trimmed);
    if (seen.has(key)) return;
    seen.add(key);
    if (!available) {
      unavailable += 1;
      return;
    }
    const conn = connectionId ? byId.get(connectionId) : undefined;
    options.push({
      key,
      modelId: trimmed,
      providerId,
      providerLabel: (label ?? conn?.label ?? providerName(providerId)).trim() || providerId,
      connectionId,
      source,
    });
  };

  // 1. Saved user models (the Settings "three model IDs per provider" rows).
  for (const row of config.models) {
    if (!row.enabled) continue;
    if (row.connection_id) {
      const conn = byId.get(row.connection_id);
      push(row.provider_id, row.connection_id, row.model_id, 'model', connectionRuns(conn));
    } else if (row.provider_id === 'gemini') {
      push('gemini', null, row.model_id, 'model', Boolean(legacyKey));
    } else {
      const conn = byProvider.get(row.provider_id);
      push(row.provider_id, conn?.id ?? null, row.model_id, 'model', Boolean(conn));
    }
  }

  // 2. Combo items (a combo may reference a model id beyond the saved rows).
  for (const combo of config.combos) {
    if (!combo.enabled) continue;
    for (const item of combo.items) {
      if (!item.model_id) continue;
      if (item.connection_id) {
        const conn = byId.get(item.connection_id);
        push(item.provider_id, item.connection_id, item.model_id, 'combo', connectionRuns(conn));
      } else if (item.provider_id === 'gemini') {
        push('gemini', null, item.model_id, 'combo', Boolean(legacyKey));
      } else {
        const conn = byProvider.get(item.provider_id);
        push(item.provider_id, conn?.id ?? null, item.model_id, 'combo', Boolean(conn));
      }
    }
  }

  // 3. The built-in Gemini catalog — the default path (onboarding/admin/env key).
  for (const model of GEMINI_MODELS) push('gemini', null, model.id, 'gemini', Boolean(legacyKey));

  // 4. Admin provider registry (org-wide Gemini model), when configured.
  try {
    const admin =
      deps.adminProvider !== undefined
        ? deps.adminProvider
        : await getActiveProviderConfig().catch(() => null);
    if (admin && admin.enabled !== false && admin.model_id && admin.provider === 'gemini') {
      push('gemini', null, admin.model_id, 'admin', Boolean(legacyKey), admin.name || undefined);
    }
  } catch {
    /* registry unavailable — skip */
  }

  return { options, unavailable };
}

/** Full selection state for one feature (what GET /api/ai/selection returns). */
export async function loadModelSelection(
  feature: ModelSelectionFeature,
  deps: ModelSelectionDeps = {},
): Promise<ModelSelectionState> {
  const config = deps.config ?? (await loadMyAiConfig());
  const { options } = await loadAvailableModels({ ...deps, config });

  const prefs = config.preferences;
  const featurePreference: FeatureModelPreference | null =
    (prefs?.feature_models?.[feature] as FeatureModelPreference | undefined) ?? null;

  const activeCombo = prefs?.active_combo_id
    ? config.combos.find((combo) => combo.id === prefs.active_combo_id && combo.enabled)
    : undefined;
  const comboItem = activeCombo?.items.find((item) => item.model_id);
  const comboLead = comboItem ? { modelId: comboItem.model_id, connectionId: comboItem.connection_id } : null;

  const globalDefault = prefs?.default_model_id
    ? { modelId: prefs.default_model_id, connectionId: prefs.default_connection_id }
    : null;

  return buildSelectionState({
    feature,
    options,
    featurePreference,
    comboLead,
    globalDefault,
  });
}

export interface ResolveRequestModelResult {
  /** Explicit model to run — undefined keeps the runtime's global default chain. */
  model?: string;
  optionKey?: string;
  error?: { code: 'invalid_model' | 'invalid_feature'; message: string; status: number };
}

/**
 * Resolve the model for an incoming AI request:
 *   1. explicit `requested` (validated against the caller's available models —
 *      rejected with 400 when unknown/unavailable, never substituted)
 *   2. the feature's saved preference (silently dropped when stale, so a
 *      removed provider degrades to the global default instead of erroring)
 *   3. nothing → the runtime's existing global default chain
 */
export async function resolveRequestModel(input: {
  feature: unknown;
  requested?: unknown;
  config?: MyAiConfig;
  legacyKey?: string;
  adminProvider?: AdminProviderConfig | null;
}): Promise<ResolveRequestModelResult> {
  if (!isModelSelectionFeature(input.feature)) {
    return { error: { code: 'invalid_feature', message: 'Unknown AI feature.', status: 400 } };
  }
  const feature = input.feature;

  const requested = input.requested;
  const rawRequested = typeof requested === 'string' ? requested.trim() : '';
  // Absent = omitted, null, empty or whitespace-only. Any other non-string
  // (number/object/boolean) is a malformed selection → 400.
  const absent =
    requested === undefined || requested === null || (typeof requested === 'string' && !rawRequested);

  const config = input.config ?? (await loadMyAiConfig());
  const { options } = await loadAvailableModels({
    config,
    legacyKey: input.legacyKey,
    adminProvider: input.adminProvider,
  });

  if (!absent && !rawRequested) {
    return { error: { code: 'invalid_model', message: 'Invalid model selection.', status: 400 } };
  }

  if (rawRequested) {
    const match =
      options.find((option) => option.key === rawRequested) ??
      options.find((option) => option.modelId === rawRequested);
    if (!match) {
      return {
        error: {
          code: 'invalid_model',
          message: 'The selected model is not available for your account.',
          status: 400,
        },
      };
    }
    return { model: match.modelId, optionKey: match.key };
  }

  // No explicit model on the request → saved per-feature preference.
  const pref = (config.preferences?.feature_models?.[feature] as FeatureModelPreference | undefined) ?? null;
  if (pref?.model_id) {
    const match =
      options.find(
        (option) =>
          option.modelId === pref.model_id &&
          (pref.connection_id == null || option.connectionId === pref.connection_id),
      ) ?? options.find((option) => option.modelId === pref.model_id);
    if (match) return { model: match.modelId, optionKey: match.key };
    // Stale preference (model/provider removed): fall through to the global default.
  }

  return {};
}
