// ─── Settings → AI & providers: typed client for the provider API ──────────
//
// Contract with the server (src/app/api/ai/*):
//   • API keys are write-only. Every read returns `hasKey: boolean`; no
//     response carries key material and nothing here persists a key anywhere
//     on the client (no storage, no URL, no log).
//   • Built-in providers never send a base URL — the registry preset supplies
//     the endpoint server-side.
//   • The active provider/model is stored as preferences and resolved
//     server-side by the runtime; the client only records the choice.

import {
  MODEL_SLOT_COUNT,
  normalizeModelSlot,
  orderModelSlotRows,
  planModelSlotSync,
  type ModelSlotRow,
} from '@/lib/ai/model-slots';

export interface ProviderDefinitionView {
  id: string;
  name: string;
  protocol: string;
  baseUrl: string;
  verified: boolean;
  builtin: boolean;
  capabilities: {
    chat: boolean;
    streaming: boolean;
    vision: boolean;
    pdfInput: boolean;
    listModels: boolean;
    jsonMode: boolean;
  };
  docs?: string;
  notes?: string;
  models: { id: string; label: string; contextWindow: number | null }[];
}

export interface ProviderConnectionView {
  id: string;
  providerId: string;
  label: string;
  baseUrl: string;
  protocol: string;
  auth: string;
  enabled: boolean;
  hasKey: boolean;
}

export interface ProviderModelView {
  id: string;
  connectionId: string | null;
  providerId: string;
  modelId: string;
  enabled: boolean;
  isDefault: boolean;
  sortOrder: number;
}

export interface ProviderPreferencesView {
  activeComboId: string | null;
  defaultConnectionId: string | null;
  defaultModelId: string | null;
}

export interface ProviderState {
  definitions: ProviderDefinitionView[];
  connections: ProviderConnectionView[];
  models: ProviderModelView[];
  preferences: ProviderPreferencesView;
}

const EMPTY_STATE: ProviderState = {
  definitions: [],
  connections: [],
  models: [],
  preferences: { activeComboId: null, defaultConnectionId: null, defaultModelId: null },
};

async function readJson(res: Response, fallback: string): Promise<any> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof body?.error === 'string' && body.error ? body.error : fallback);
  }
  return body;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function asBool(value: unknown): boolean {
  return value === true;
}

function asNullableString(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

function normalizeDefinition(raw: any): ProviderDefinitionView | null {
  if (!raw || typeof raw.id !== 'string') return null;
  return {
    id: raw.id,
    name: asString(raw.name) || raw.id,
    protocol: asString(raw.protocol),
    baseUrl: asString(raw.baseUrl),
    verified: asBool(raw.verified),
    builtin: asBool(raw.builtin),
    capabilities: {
      chat: raw?.capabilities?.chat === true,
      streaming: raw?.capabilities?.streaming === true,
      vision: raw?.capabilities?.vision === true,
      pdfInput: raw?.capabilities?.pdfInput === true,
      listModels: raw?.capabilities?.listModels === true,
      jsonMode: raw?.capabilities?.jsonMode === true,
    },
    docs: asNullableString(raw.docs) ?? undefined,
    notes: asNullableString(raw.notes) ?? undefined,
    models: Array.isArray(raw.models)
      ? raw.models.map((model: any) => ({
          id: asString(model?.id),
          label: asString(model?.label),
          contextWindow: typeof model?.contextWindow === 'number' ? model.contextWindow : null,
        }))
      : [],
  };
}

function normalizeConnection(raw: any): ProviderConnectionView | null {
  if (!raw || typeof raw.id !== 'string') return null;
  return {
    id: raw.id,
    providerId: asString(raw.providerId),
    label: asString(raw.label),
    baseUrl: asString(raw.baseUrl),
    protocol: asString(raw.protocol),
    auth: asString(raw.auth),
    enabled: raw.enabled !== false,
    hasKey: asBool(raw.hasKey),
  };
}

function normalizeModel(raw: any): ProviderModelView | null {
  if (!raw || typeof raw.id !== 'string' || typeof raw.modelId !== 'string') return null;
  return {
    id: raw.id,
    connectionId: asNullableString(raw.connectionId),
    providerId: asString(raw.providerId),
    modelId: raw.modelId,
    enabled: raw.enabled !== false,
    isDefault: asBool(raw.isDefault),
    sortOrder: typeof raw.sortOrder === 'number' ? raw.sortOrder : 0,
  };
}

function normalizePreferences(raw: any): ProviderPreferencesView {
  if (!raw || typeof raw !== 'object') return EMPTY_STATE.preferences;
  return {
    activeComboId: asNullableString(raw.active_combo_id),
    defaultConnectionId: asNullableString(raw.default_connection_id),
    defaultModelId: asNullableString(raw.default_model_id),
  };
}

export async function fetchProviderState(): Promise<ProviderState> {
  const [providersRes, modelsRes, preferencesRes] = await Promise.all([
    fetch('/api/ai/providers'),
    fetch('/api/ai/models'),
    fetch('/api/ai/preferences'),
  ]);

  const providers = await readJson(providersRes, 'Could not load your providers.');
  const models = await readJson(modelsRes, 'Could not load your models.');
  const preferences = await readJson(preferencesRes, 'Could not load your AI selection.');

  return {
    definitions: Array.isArray(providers?.providers)
      ? providers.providers.map(normalizeDefinition).filter(Boolean)
      : [],
    connections: Array.isArray(providers?.connections)
      ? providers.connections.map(normalizeConnection).filter(Boolean)
      : [],
    models: Array.isArray(models?.models) ? models.models.map(normalizeModel).filter(Boolean) : [],
    preferences: normalizePreferences(preferences?.preferences),
  };
}

export interface AddProviderInput {
  providerId: string;
  apiKey: string;
  label?: string;
}

export async function addProvider(input: AddProviderInput): Promise<ProviderConnectionView> {
  const body = await fetch('/api/ai/providers', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      providerId: input.providerId,
      apiKey: input.apiKey,
      ...(input.label ? { label: input.label } : {}),
    }),
  });
  const data = await readJson(body, 'Could not add the provider.');
  const connection = normalizeConnection(data?.connection);
  if (!connection) throw new Error('Could not add the provider.');
  return connection;
}

export interface EditProviderInput {
  apiKey?: string;
  label?: string;
  enabled?: boolean;
}

export async function editProvider(
  connectionId: string,
  input: EditProviderInput,
): Promise<ProviderConnectionView> {
  const patch: Record<string, unknown> = {};
  if (input.apiKey !== undefined) patch.apiKey = input.apiKey;
  if (input.label !== undefined) patch.label = input.label;
  if (input.enabled !== undefined) patch.enabled = input.enabled;

  const res = await fetch(`/api/ai/providers/${encodeURIComponent(connectionId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const data = await readJson(res, 'Could not update the provider.');
  const connection = normalizeConnection(data?.connection);
  if (!connection) throw new Error('Could not update the provider.');
  return connection;
}

export async function removeProvider(connectionId: string): Promise<void> {
  const res = await fetch(`/api/ai/providers/${encodeURIComponent(connectionId)}`, {
    method: 'DELETE',
  });
  await readJson(res, 'Could not remove the provider.');
}

export interface SyncModelSlotsInput {
  connectionId: string | null;
  providerId: string;
  rows: ModelSlotRow[];
  slots: string[];
}

/**
 * Apply the three model-ID inputs to the stored model rows: untouched rows
 * keep their identity, removed IDs are deleted first, changed IDs are created,
 * and positions are patched — so a swap or rewrite never trips a unique index.
 */
export async function syncModelSlots(input: SyncModelSlotsInput): Promise<void> {
  const plan = planModelSlotSync(input.rows, input.slots);

  for (const id of plan.deleteIds) {
    const res = await fetch(`/api/ai/models/${encodeURIComponent(id)}`, { method: 'DELETE' });
    await readJson(res, 'Could not remove a model ID.');
  }

  for (const create of plan.creates) {
    const res = await fetch('/api/ai/models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        connectionId: input.connectionId,
        providerId: input.providerId,
        modelId: create.modelId,
        sortOrder: create.sortOrder,
      }),
    });
    await readJson(res, 'Could not save the model ID.');
  }

  for (const patch of plan.patches) {
    const res = await fetch(`/api/ai/models/${encodeURIComponent(patch.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sortOrder: patch.sortOrder }),
    });
    await readJson(res, 'Could not save the model order.');
  }
}

export async function saveProviderSelection(input: {
  connectionId: string | null;
  modelId: string | null;
}): Promise<void> {
  const res = await fetch('/api/ai/preferences', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      activeComboId: null,
      defaultConnectionId: input.connectionId,
      defaultModelId: input.modelId,
    }),
  });
  await readJson(res, 'Could not save your AI selection.');
}

/** The stored rows that make up one provider's slots, in slot order. */
export function modelRowsForProvider(
  models: ProviderModelView[],
  providerId: string,
  connectionId: string | null,
): ModelSlotRow[] {
  const rows = models
    .filter(
      (model) =>
        model.providerId === providerId &&
        (model.connectionId === null || model.connectionId === connectionId),
    )
    .map((model) => ({ id: model.id, modelId: model.modelId, sortOrder: model.sortOrder }));
  return orderModelSlotRows(rows).slice(0, MODEL_SLOT_COUNT);
}

export function normalizeSlots(values: string[]): string[] {
  return values.slice(0, MODEL_SLOT_COUNT).map(normalizeModelSlot);
}
