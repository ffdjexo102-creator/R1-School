// ─── AI provider settings store (server-only) ───────────────────────────────
// Reads/writes the per-user provider configuration introduced by migration
// 20261004000002_ai_provider_settings.sql.
//
// Security notes:
//   - Non-secret config is loaded via the get_my_ai_config() SECURITY DEFINER
//     RPC (auth.uid() scoped) and never contains api_key values.
//   - API keys are written/read only through set/get/clear_my_ai_connection_key
//     RPCs. This module never returns key material in config objects; callers
//     receive `has_key` flags only, except at request time where the runtime
//     resolves keys through loadConnectionKeys() for outbound calls.
//   - Every call degrades gracefully while the migration is pending: failures
//     resolve to empty config instead of throwing, so existing AI flows keep
//     working on the legacy Gemini path.

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { ProviderError } from '@/lib/ai/providers/errors';
import { getProviderDefinition } from '@/lib/ai/providers/registry';
import { registerBuiltinProviders } from '@/lib/ai/providers/builtin';
import { validateCustomProviderInput } from '@/lib/ai/providers/custom';
import type { ProviderProtocol } from '@/lib/ai/providers/types';
import type { FeatureModelPreference } from '@/lib/ai/model-selection';

export const MAX_COMBO_ITEMS = 5;
export const MAX_COMBOS = 10;
export const MAX_USER_MODELS = 100;
export const MAX_CONNECTIONS = 30;

export interface AiConnection {
  id: string;
  provider_id: string;
  label: string;
  base_url: string;
  protocol: ProviderProtocol;
  auth_scheme: 'bearer' | 'x-goog-api-key' | 'none';
  enabled: boolean;
  has_key: boolean;
  created_at?: string;
  updated_at?: string;
  /** Present only on freshly-created rows where the caller supplied a key. */
  virtual?: boolean;
  source?: 'connection' | 'onboarding-key';
}

export interface AiModel {
  id: string;
  connection_id: string | null;
  provider_id: string;
  model_id: string;
  label: string;
  context_window: number | null;
  enabled: boolean;
  is_default: boolean;
  sort_order: number;
  created_at?: string;
}

export interface AiComboItem {
  id?: string;
  connection_id: string | null;
  provider_id: string;
  model_id: string;
  position: number;
}

export interface AiCombo {
  id: string;
  name: string;
  enabled: boolean;
  is_default: boolean;
  created_at?: string;
  items: AiComboItem[];
}

export interface AiPreferences {
  active_combo_id: string | null;
  default_connection_id: string | null;
  default_model_id: string | null;
  /** Per-feature model overrides (user_ai_preferences.feature_models column). */
  feature_models?: Record<string, FeatureModelPreference>;
  updated_at?: string;
}

export interface MyAiConfig {
  connections: AiConnection[];
  models: AiModel[];
  combos: AiCombo[];
  preferences: AiPreferences | null;
}

const EMPTY_CONFIG: MyAiConfig = {
  connections: [],
  models: [],
  combos: [],
  preferences: null,
};

function invalid(message: string): ProviderError {
  return new ProviderError(message, { category: 'invalid_request' });
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asBool(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function normalizeConnection(row: any): AiConnection | null {
  if (!row || typeof row.id !== 'string') return null;
  const protocol = asString(row.protocol);
  if (protocol !== 'openai-chat' && protocol !== 'gemini') return null;
  const authScheme = asString(row.auth_scheme);
  if (authScheme !== 'bearer' && authScheme !== 'x-goog-api-key' && authScheme !== 'none') return null;
  return {
    id: row.id,
    provider_id: asString(row.provider_id),
    label: asString(row.label),
    base_url: asString(row.base_url),
    protocol,
    auth_scheme: authScheme,
    enabled: asBool(row.enabled, true),
    has_key: asBool(row.has_key, false),
    created_at: typeof row.created_at === 'string' ? row.created_at : undefined,
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : undefined,
  };
}

function normalizeModel(row: any): AiModel | null {
  if (!row || typeof row.model_id !== 'string' || !row.model_id) return null;
  return {
    id: asString(row.id),
    connection_id: typeof row.connection_id === 'string' ? row.connection_id : null,
    provider_id: asString(row.provider_id),
    model_id: row.model_id,
    label: asString(row.label),
    context_window: typeof row.context_window === 'number' ? row.context_window : null,
    enabled: asBool(row.enabled, true),
    is_default: asBool(row.is_default, false),
    sort_order: typeof row.sort_order === 'number' ? row.sort_order : 0,
    created_at: typeof row.created_at === 'string' ? row.created_at : undefined,
  };
}

function normalizeCombo(row: any): AiCombo | null {
  if (!row || typeof row.id !== 'string') return null;
  const items: AiComboItem[] = Array.isArray(row.items)
    ? row.items
        .filter((item: any) => item && typeof item.model_id === 'string' && item.model_id)
        .map((item: any, index: number) => ({
          id: typeof item.id === 'string' ? item.id : undefined,
          connection_id: typeof item.connection_id === 'string' ? item.connection_id : null,
          provider_id: asString(item.provider_id),
          model_id: item.model_id,
          position: typeof item.position === 'number' ? item.position : index,
        }))
    : [];
  return {
    id: row.id,
    name: asString(row.name),
    enabled: asBool(row.enabled, true),
    is_default: asBool(row.is_default, false),
    created_at: typeof row.created_at === 'string' ? row.created_at : undefined,
    items,
  };
}

function normalizeFeatureModels(raw: unknown): Record<string, FeatureModelPreference> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, FeatureModelPreference> = {};
  for (const [feature, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue;
    const modelId = (value as any).model_id;
    if (typeof modelId !== 'string' || !modelId.trim()) continue;
    const connectionId = (value as any).connection_id;
    out[feature] = {
      model_id: modelId,
      connection_id: typeof connectionId === 'string' && connectionId ? connectionId : null,
    };
  }
  return out;
}

function normalizePreferences(row: any): AiPreferences | null {
  if (!row || typeof row !== 'object') return null;
  return {
    active_combo_id: typeof row.active_combo_id === 'string' ? row.active_combo_id : null,
    default_connection_id:
      typeof row.default_connection_id === 'string' ? row.default_connection_id : null,
    default_model_id: typeof row.default_model_id === 'string' ? row.default_model_id : null,
    feature_models: normalizeFeatureModels(row.feature_models),
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : undefined,
  };
}

export function normalizeConfig(raw: unknown): MyAiConfig {
  if (!raw || typeof raw !== 'object') return EMPTY_CONFIG;
  const data = raw as Record<string, any>;
  return {
    connections: (Array.isArray(data.connections) ? data.connections : [])
      .map(normalizeConnection)
      .filter((row): row is AiConnection => row !== null),
    models: (Array.isArray(data.models) ? data.models : [])
      .map(normalizeModel)
      .filter((row): row is AiModel => row !== null),
    combos: (Array.isArray(data.combos) ? data.combos : [])
      .map(normalizeCombo)
      .filter((row): row is AiCombo => row !== null),
    preferences: normalizePreferences(data.preferences),
  };
}

/** Load the caller's full non-secret AI config. Never throws. */
export async function loadMyAiConfig(): Promise<MyAiConfig> {
  try {
    const client = createServerSupabaseClient();
    const { data, error } = await client.rpc('get_my_ai_config' as any);
    if (error || !data) return EMPTY_CONFIG;
    return normalizeConfig(data);
  } catch {
    return EMPTY_CONFIG;
  }
}

/**
 * Resolve API keys for the caller's connections at request time.
 * Server-side only — the map must never be returned to a client.
 */
export async function loadConnectionKeys(): Promise<Map<string, string>> {
  const keys = new Map<string, string>();
  try {
    const client = createServerSupabaseClient();
    const { data, error } = await client.rpc('get_my_ai_connection_keys' as any);
    if (error || !Array.isArray(data)) return keys;
    for (const row of data as any[]) {
      if (row && typeof row.connection_id === 'string' && typeof row.api_key === 'string') {
        keys.set(row.connection_id, row.api_key);
      }
    }
  } catch {
    /* migration pending or RPC unavailable — treat as no keys */
  }
  return keys;
}

export async function setConnectionKey(connectionId: string, apiKey: string): Promise<boolean> {
  try {
    const client = createServerSupabaseClient();
    const { data, error } = await client.rpc('set_my_ai_connection_key' as any, {
      p_connection_id: connectionId,
      p_api_key: apiKey,
    } as any);
    return !error && data === true;
  } catch {
    return false;
  }
}

export async function clearConnectionKey(connectionId: string): Promise<boolean> {
  try {
    const client = createServerSupabaseClient();
    const { data, error } = await client.rpc('clear_my_ai_connection_key' as any, {
      p_connection_id: connectionId,
    } as any);
    return !error && data === true;
  } catch {
    return false;
  }
}

// ── Connections ─────────────────────────────────────────────────────────────

export interface CreateConnectionInput {
  providerId: string;
  label?: string;
  baseUrl?: string;
  protocol?: string;
  auth?: string;
  apiKey?: string;
}

function validateLabel(label: string): string {
  const value = (label || '').trim();
  if (value.length < 2 || value.length > 60) {
    throw invalid('Label must be 2-60 characters.');
  }
  return value;
}

function validateBaseUrl(raw: string): string {
  const value = (raw || '').trim();
  if (!value) throw invalid('Base URL is required.');
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw invalid('Base URL must be a valid URL.');
  }
  if (url.protocol !== 'https:') throw invalid('Base URL must use https.');
  if (url.search || url.hash) throw invalid('Base URL must not include query parameters.');
  return value.replace(/\/+$/, '');
}

export async function createConnection(input: CreateConnectionInput): Promise<AiConnection> {
  registerBuiltinProviders();
  const providerId = asString(input.providerId).trim();
  if (!providerId) throw invalid('Provider is required.');

  let label: string;
  let baseUrl: string;
  let protocol: ProviderProtocol;
  let authScheme: 'bearer' | 'x-goog-api-key' | 'none';
  let apiKey: string | null = null;

  const builtin = getProviderDefinition(providerId);
  if (builtin && builtin.builtin) {
    label = validateLabel(input.label?.trim() || builtin.name);
    baseUrl = validateBaseUrl(input.baseUrl?.trim() || builtin.baseUrl);
    protocol = builtin.protocol;
    authScheme = builtin.auth;
    apiKey = (input.apiKey || '').trim() || null;
  } else {
    const { definition, apiKey: key } = validateCustomProviderInput({
      label: input.label || providerId,
      baseUrl: input.baseUrl || '',
      protocol: input.protocol,
      auth: input.auth,
      apiKey: input.apiKey,
    });
    label = validateLabel(definition.name);
    baseUrl = definition.baseUrl;
    protocol = definition.protocol;
    authScheme = definition.auth;
    apiKey = key;
  }

  const config = await loadMyAiConfig();
  if (config.connections.length >= MAX_CONNECTIONS) {
    throw invalid(`Connection limit reached (${MAX_CONNECTIONS}).`);
  }

  const client = createServerSupabaseClient();
  const { data, error } = await client
    .from('user_ai_connections')
    .insert({
      provider_id: providerId,
      label,
      base_url: baseUrl,
      protocol,
      auth_scheme: authScheme,
    })
    .select('id, provider_id, label, base_url, protocol, auth_scheme, enabled, created_at, updated_at')
    .single();
  if (error || !data) {
    throw invalid(
      error?.code === '23505'
        ? 'A connection with this label or provider already exists.'
        : 'Could not save the connection.',
    );
  }

  let hasKey = false;
  if (apiKey) hasKey = await setConnectionKey(data.id, apiKey);
  return {
    ...(normalizeConnection({ ...data, has_key: hasKey }) as AiConnection),
    virtual: true,
    source: 'connection',
  };
}

export interface UpdateConnectionInput {
  label?: string;
  baseUrl?: string;
  enabled?: boolean;
}

export async function updateConnection(
  connectionId: string,
  patch: UpdateConnectionInput,
): Promise<AiConnection | null> {
  const update: Record<string, unknown> = {};
  if (patch.label !== undefined) update.label = validateLabel(patch.label);
  if (patch.baseUrl !== undefined) update.base_url = validateBaseUrl(patch.baseUrl);
  if (patch.enabled !== undefined) update.enabled = patch.enabled === true;
  if (Object.keys(update).length === 0) return null;

  const client = createServerSupabaseClient();
  const { data, error } = await client
    .from('user_ai_connections')
    .update(update)
    .eq('id', connectionId)
    .select('id, provider_id, label, base_url, protocol, auth_scheme, enabled, created_at, updated_at')
    .maybeSingle();
  if (error || !data) {
    if (error?.code === '23505') throw invalid('A connection with this label already exists.');
    return null;
  }
  return normalizeConnection({ ...data, has_key: false });
}

export async function deleteConnection(connectionId: string): Promise<boolean> {
  try {
    const client = createServerSupabaseClient();
    const { error } = await client.from('user_ai_connections').delete().eq('id', connectionId);
    return !error;
  } catch {
    return false;
  }
}

// ── Models ──────────────────────────────────────────────────────────────────

export interface CreateModelInput {
  connectionId?: string | null;
  providerId: string;
  modelId: string;
  label?: string;
  contextWindow?: number | null;
  isDefault?: boolean;
  sortOrder?: number;
}

function validateModelId(raw: unknown): string {
  const value = asString(raw).trim();
  if (!value || value.length > 200) throw invalid('Model ID must be 1-200 characters.');
  return value;
}

function validateSortOrder(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.trunc(value));
}

export async function createModel(input: CreateModelInput): Promise<AiModel> {
  const modelId = validateModelId(input.modelId);
  const providerId = asString(input.providerId).trim();
  if (!providerId) throw invalid('Provider is required.');

  const config = await loadMyAiConfig();
  if (config.models.length >= MAX_USER_MODELS) {
    throw invalid(`Model limit reached (${MAX_USER_MODELS}).`);
  }

  const client = createServerSupabaseClient();
  const { data, error } = await client
    .from('user_ai_models')
    .insert({
      connection_id: input.connectionId ?? null,
      provider_id: providerId,
      model_id: modelId,
      label: asString(input.label).slice(0, 80),
      context_window: typeof input.contextWindow === 'number' ? input.contextWindow : null,
      is_default: input.isDefault === true,
      sort_order: validateSortOrder(input.sortOrder, config.models.length),
    })
    .select('id, connection_id, provider_id, model_id, label, context_window, enabled, is_default, sort_order, created_at')
    .single();
  if (error || !data) {
    throw invalid(
      error?.code === '23505' ? 'This model is already saved.' : 'Could not save the model.',
    );
  }
  return normalizeModel(data) as AiModel;
}

export async function updateModel(
  modelRowId: string,
  patch: {
    label?: string;
    enabled?: boolean;
    isDefault?: boolean;
    sortOrder?: number;
    modelId?: string;
  },
): Promise<AiModel | null> {
  const update: Record<string, unknown> = {};
  if (patch.label !== undefined) update.label = asString(patch.label).slice(0, 80);
  if (patch.enabled !== undefined) update.enabled = patch.enabled === true;
  if (patch.sortOrder !== undefined) update.sort_order = validateSortOrder(patch.sortOrder, 0);
  if (patch.modelId !== undefined) update.model_id = validateModelId(patch.modelId);
  if (patch.isDefault === true) {
    const client0 = createServerSupabaseClient();
    await client0
      .from('user_ai_models')
      .update({ is_default: false })
      .eq('is_default', true)
      .neq('id', modelRowId);
    update.is_default = true;
  }
  if (Object.keys(update).length === 0) return null;

  const client = createServerSupabaseClient();
  const { data, error } = await client
    .from('user_ai_models')
    .update(update)
    .eq('id', modelRowId)
    .select('id, connection_id, provider_id, model_id, label, context_window, enabled, is_default, sort_order, created_at')
    .maybeSingle();
  if (error) {
    if (error.code === '23505') throw invalid('This model is already saved for this provider.');
    return null;
  }
  if (!data) return null;
  return normalizeModel(data);
}

export async function deleteModel(modelRowId: string): Promise<boolean> {
  try {
    const client = createServerSupabaseClient();
    const { error } = await client.from('user_ai_models').delete().eq('id', modelRowId);
    return !error;
  } catch {
    return false;
  }
}

// ── Combos ──────────────────────────────────────────────────────────────────

export interface ComboInput {
  name: string;
  items: Array<{ connectionId?: string | null; providerId: string; modelId: string }>;
  enabled?: boolean;
  isDefault?: boolean;
}

function validateCombo(name: string, items: ComboInput['items']): {
  name: string;
  items: Array<{ connectionId: string | null; providerId: string; modelId: string }>;
} {
  const cleanName = (name || '').trim();
  if (cleanName.length < 2 || cleanName.length > 80) {
    throw invalid('Combo name must be 2-80 characters.');
  }
  if (!Array.isArray(items) || items.length === 0) throw invalid('A combo needs at least one model.');
  if (items.length > MAX_COMBO_ITEMS) {
    throw invalid(`A combo can contain at most ${MAX_COMBO_ITEMS} models.`);
  }
  const seen = new Set<string>();
  const clean = items.map((item) => {
    const providerId = asString(item.providerId).trim();
    const modelId = asString(item.modelId).trim();
    const connectionId = typeof item.connectionId === 'string' ? item.connectionId : null;
    if (!providerId || !modelId) throw invalid('Each combo item needs a provider and model.');
    const key = `${connectionId ?? ''}|${providerId}|${modelId}`;
    if (seen.has(key)) throw invalid('Duplicate model in combo.');
    seen.add(key);
    return { connectionId, providerId, modelId };
  });
  return { name: cleanName, items: clean };
}

export async function createCombo(input: ComboInput): Promise<AiCombo> {
  const { name, items } = validateCombo(input.name, input.items);
  const config = await loadMyAiConfig();
  if (config.combos.length >= MAX_COMBOS) throw invalid(`Combo limit reached (${MAX_COMBOS}).`);

  const client = createServerSupabaseClient();
  const { data, error } = await client
    .from('ai_combos')
    .insert({ name, enabled: input.enabled !== false, is_default: input.isDefault === true })
    .select('id, name, enabled, is_default, created_at')
    .single();
  if (error || !data) {
    throw invalid(error?.code === '23505' ? 'A combo with this name already exists.' : 'Could not save the combo.');
  }

  const rows = items.map((item, index) => ({
    combo_id: data.id,
    connection_id: item.connectionId,
    provider_id: item.providerId,
    model_id: item.modelId,
    position: index,
  }));
  const { error: itemsError } = await client.from('ai_combo_items').insert(rows);
  if (itemsError) {
    await client.from('ai_combos').delete().eq('id', data.id);
    throw invalid('Could not save combo items.');
  }
  return normalizeCombo({ ...data, items: rows.map((row, index) => ({ ...row, id: undefined, position: index })) }) as AiCombo;
}

export async function updateCombo(
  comboId: string,
  patch: { name?: string; enabled?: boolean; isDefault?: boolean; items?: ComboInput['items'] },
): Promise<AiCombo | null> {
  const client = createServerSupabaseClient();
  const update: Record<string, unknown> = {};
  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (name.length < 2 || name.length > 80) throw invalid('Combo name must be 2-80 characters.');
    update.name = name;
  }
  if (patch.enabled !== undefined) update.enabled = patch.enabled === true;
  if (patch.isDefault === true) {
    await client.from('ai_combos').update({ is_default: false }).eq('is_default', true).neq('id', comboId);
    update.is_default = true;
  }

  if (Object.keys(update).length > 0) {
    const { error } = await client.from('ai_combos').update(update).eq('id', comboId);
    if (error && error.code === '23505') throw invalid('A combo with this name already exists.');
  }

  if (patch.items !== undefined) {
    const { items } = validateCombo('placeholder', patch.items);
    const { error } = await client.from('ai_combo_items').delete().eq('combo_id', comboId);
    if (error) throw invalid('Could not update combo items.');
    if (items.length > 0) {
      const { error: insertError } = await client.from('ai_combo_items').insert(
        items.map((item, index) => ({
          combo_id: comboId,
          connection_id: item.connectionId,
          provider_id: item.providerId,
          model_id: item.modelId,
          position: index,
        })),
      );
      if (insertError) throw invalid('Could not update combo items.');
    }
  }

  const config = await loadMyAiConfig();
  return config.combos.find((combo) => combo.id === comboId) ?? null;
}

export async function deleteCombo(comboId: string): Promise<boolean> {
  try {
    const client = createServerSupabaseClient();
    const { error } = await client.from('ai_combos').delete().eq('id', comboId);
    return !error;
  } catch {
    return false;
  }
}

// ── Preferences ─────────────────────────────────────────────────────────────

export async function savePreferences(
  patch: { activeComboId?: string | null; defaultConnectionId?: string | null; defaultModelId?: string | null },
): Promise<AiPreferences | null> {
  const config = await loadMyAiConfig();
  const activeComboId =
    patch.activeComboId === undefined ? (config.preferences?.active_combo_id ?? null) : patch.activeComboId;
  const defaultConnectionId =
    patch.defaultConnectionId === undefined
      ? (config.preferences?.default_connection_id ?? null)
      : patch.defaultConnectionId;
  const defaultModelId =
    patch.defaultModelId === undefined ? (config.preferences?.default_model_id ?? null) : patch.defaultModelId;
  try {
    const client = createServerSupabaseClient();
    const { data, error } = await client.rpc('save_my_ai_preferences' as any, {
      p_active_combo_id: activeComboId,
      p_default_connection_id: defaultConnectionId,
      p_default_model_id: defaultModelId,
    } as any);
    if (error || !data) return null;
    return normalizePreferences(data);
  } catch {
    return null;
  }
}

/**
 * Persist (or clear, with modelId = null) one feature's model override.
 * Returns the caller's full updated feature_models map, or null on failure.
 * Ownership is enforced inside the SECURITY DEFINER RPC via auth.uid().
 */
export async function saveFeatureModelSelection(
  feature: string,
  modelId: string | null,
  connectionId: string | null = null,
): Promise<Record<string, FeatureModelPreference> | null> {
  try {
    const client = createServerSupabaseClient();
    const { data, error } = await client.rpc('save_my_ai_feature_model' as any, {
      p_feature: feature,
      p_model_id: modelId,
      p_connection_id: connectionId,
    } as any);
    if (error || !data) return null;
    return normalizeFeatureModels(data);
  } catch {
    return null;
  }
}

/** True when the authenticated user has at least one enabled provider connection with credentials. */
export async function hasUsableProviderConnection(): Promise<boolean> {
  const config = await loadMyAiConfig();
  return config.connections.some(
    (conn) => conn.enabled && (conn.has_key === true || conn.auth_scheme === 'none'),
  );
}

/**
 * Store or update the API key on a user_ai_connections row for `providerId`,
 * optionally creating the connection, registering a runnable model row, and
 * promoting it to the account default. Never returns key material.
 */
export async function syncProviderConnectionKey(
  providerId: string,
  apiKey: string,
  options: {
    createIfMissing?: boolean;
    modelId?: string;
    baseUrl?: string;
    setAsDefault?: boolean;
  } = {},
): Promise<{ connectionId: string; modelId?: string } | null> {
  const cleanProvider = providerId.trim().toLowerCase();
  const cleanKey = apiKey.trim();
  if (!cleanProvider || !cleanKey) return null;

  const config = await loadMyAiConfig();
  const existing = config.connections.find((c) => c.provider_id === cleanProvider);
  let connectionId: string | null = null;

  if (existing) {
    if (!existing.enabled) {
      await updateConnection(existing.id, { enabled: true }).catch(() => null);
    }
    const ok = await setConnectionKey(existing.id, cleanKey);
    if (!ok) return null;
    connectionId = existing.id;
  } else if (options.createIfMissing) {
    const created = await createConnection({
      providerId: cleanProvider,
      ...(options.baseUrl ? { baseUrl: options.baseUrl } : {}),
      apiKey: cleanKey,
    });
    if (!created.has_key) return null;
    connectionId = created.id;
  } else {
    return null;
  }

  let resolvedModelId = options.modelId?.trim() || undefined;
  if (resolvedModelId && connectionId) {
    const alreadySaved = config.models.some(
      (m) =>
        m.enabled &&
        m.model_id === resolvedModelId &&
        (m.connection_id === connectionId || m.provider_id === cleanProvider),
    );
    if (!alreadySaved) {
      await createModel({
        connectionId,
        providerId: cleanProvider,
        modelId: resolvedModelId,
        isDefault: options.setAsDefault === true,
      }).catch(() => null);
    }
  } else if (!resolvedModelId && connectionId) {
    resolvedModelId = config.models.find(
      (m) => m.enabled && (m.connection_id === connectionId || m.provider_id === cleanProvider),
    )?.model_id;
  }

  if (options.setAsDefault && connectionId && resolvedModelId) {
    await savePreferences({
      activeComboId: null,
      defaultConnectionId: connectionId,
      defaultModelId: resolvedModelId,
    }).catch(() => null);
  }

  return { connectionId, ...(resolvedModelId ? { modelId: resolvedModelId } : {}) };
}
