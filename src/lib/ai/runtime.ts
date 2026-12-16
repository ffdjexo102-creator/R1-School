// ─── AI runtime — plan resolution + bounded combo execution (server-only) ───
//
// Resolution order (documented, bounded to 5 attempts / 120s):
//   1. Active combo items (ai_combo_items, position order)
//   2. Default model (user_ai_preferences.default_model_id)
//   3. Saved user models (user_ai_models, enabled, sort order)
//   4. Legacy Gemini chain (resolveAiKey + gemini model chain) as safety net
//
// runCompletion() returns null when the user has NO configured providers,
// so every existing caller keeps its legacy Gemini path untouched — the new
// engine only takes over once someone actually configures a provider.
//
// Observability: every attempt is recorded (provider, model, category,
// duration, fallback flag) and logged server-side WITHOUT key material or
// upstream response bodies.

import { executeCombo, planCandidates, type ComboAttempt, type ComboCandidate } from './combo';
import {
  FALLBACK_GEMINI_MODELS,
  GEMINI_INFERENCE_DEFAULTS,
  GEMINI_MODELS,
  getGeminiFallbackModel,
  getGeminiModel,
} from '@/lib/ai/gemini';
import { resolveAiKey } from '@/lib/ai/resolve-key';
import { getActiveProviderConfig, type AdminProviderConfig } from '@/lib/ai/provider-registry';
import { registerBuiltinProviders, BUILTIN_PROVIDER_IDS } from './providers/builtin';
import { createCustomProviderClient } from './providers/custom';
import { ProviderError } from './providers/errors';
import { getProviderClient, getProviderDefinition } from './providers/registry';
import type {
  CompletionMessage,
  CompletionRequest,
  ProviderDefinition,
  ResolvedConnection,
} from './providers/types';
import {
  loadConnectionKeys,
  loadMyAiConfig,
  type AiConnection,
  type MyAiConfig,
} from './store';

const LEGACY_GEMINI_CONNECTION_ID = 'legacy-gemini';

export function registerAiProviders(): void {
  registerBuiltinProviders();
}

/**
 * Reconstruct a provider definition for a stored connection.
 * Built-ins come from the registry; custom connections are rebuilt from their
 * row (protocol / auth / base URL are stored per connection).
 */
export function definitionFromConnection(conn: Pick<AiConnection, 'id' | 'provider_id' | 'label' | 'base_url' | 'protocol' | 'auth_scheme'>): ProviderDefinition | null {
  registerAiProviders();
  const builtin = getProviderDefinition(conn.provider_id);
  if (builtin) return builtin;
  return {
    id: conn.provider_id,
    name: conn.label || conn.provider_id,
    protocol: conn.protocol,
    auth: conn.auth_scheme,
    baseUrl: conn.base_url,
    verified: false,
    builtin: false,
    capabilities: {
      chat: true,
      streaming: true,
      vision: conn.protocol === 'openai-chat',
      pdfInput: false,
      listModels: conn.protocol === 'openai-chat',
      jsonMode: false,
    },
    builtinModels: [],
    notes: 'Custom provider (user-asserted endpoint).',
  };
}

export function clientForDefinition(definition: ProviderDefinition) {
  registerAiProviders();
  return getProviderClient(definition.id) ?? createCustomProviderClient(definition);
}

function geminiDefinition(): ProviderDefinition | null {
  registerAiProviders();
  return getProviderDefinition('gemini') ?? null;
}

function legacyGeminiConnection(apiKey: string, baseUrl?: string): ResolvedConnection | null {
  const definition = geminiDefinition();
  if (!definition || !apiKey) return null;
  return {
    id: LEGACY_GEMINI_CONNECTION_ID,
    providerId: 'gemini',
    label: 'Gemini (default)',
    baseUrl: (baseUrl || definition.baseUrl).replace(/\/+$/, ''),
    protocol: 'gemini',
    apiKey,
  };
}

function legacyGeminiCandidate(
  modelId: string,
  apiKey: string,
  baseUrl?: string,
): ComboCandidate | null {
  const definition = geminiDefinition();
  const connection = legacyGeminiConnection(apiKey, baseUrl);
  if (!definition || !connection) return null;
  return {
    providerId: 'gemini',
    modelId,
    connectionId: LEGACY_GEMINI_CONNECTION_ID,
    label: connection.label,
    connection,
    definition,
  };
}

function connectionCandidate(
  conn: AiConnection,
  modelId: string,
  apiKey: string,
): ComboCandidate | null {
  const definition = definitionFromConnection(conn);
  if (!definition) return null;
  if (!definition.auth.includes('none') && !apiKey.trim()) return null;
  return {
    providerId: conn.provider_id,
    modelId,
    connectionId: conn.id,
    label: conn.label,
    connection: {
      id: conn.id,
      providerId: conn.provider_id,
      label: conn.label,
      baseUrl: conn.base_url,
      protocol: conn.protocol,
      apiKey,
    },
    definition,
  };
}

type OverrideResolution =
  | { kind: 'candidate'; candidate: ComboCandidate }
  | { kind: 'legacy' } // belongs on the legacy Gemini path (catalog/onboarding model)
  | { kind: 'unusable' }; // matched the user's config but has no usable key path

/**
 * Resolve an explicit model override against the caller's OWN configuration.
 * An override naming a saved model must run on THAT model's connection —
 * previously every override was appended to the legacy Gemini chain, so a
 * non-Gemini selection never reached its provider. Gemini-only models (no
 * connection row) still resolve through the legacy chain below.
 */
function resolveOverride(
  modelId: string,
  config: MyAiConfig,
  keys: Map<string, string>,
): OverrideResolution {
  const defaultConnectionId = config.preferences?.default_connection_id ?? null;
  const matches: Array<{ connection_id: string | null; provider_id: string }> = [];
  for (const row of config.models) {
    if (row.enabled && row.model_id === modelId) {
      matches.push({ connection_id: row.connection_id, provider_id: row.provider_id });
    }
  }
  for (const combo of config.combos) {
    if (!combo.enabled) continue;
    for (const item of combo.items) {
      if (item.model_id !== modelId) continue;
      matches.push({ connection_id: item.connection_id, provider_id: item.provider_id });
    }
  }

  const withConnection = (connectionId: string): AiConnection | undefined =>
    config.connections.find((row) => row.id === connectionId && row.enabled);
  const byProvider = (providerId: string): AiConnection | undefined =>
    config.connections.find((row) => row.enabled && row.provider_id === providerId);

  // Prefer the connection the user designated as their default.
  const ordered = [...matches].sort(
    (a, b) =>
      Number(b.connection_id != null && b.connection_id === defaultConnectionId) -
      Number(a.connection_id != null && a.connection_id === defaultConnectionId),
  );

  let matchedNonGemini = false;
  for (const match of ordered) {
    if (match.connection_id || match.provider_id !== 'gemini') matchedNonGemini = true;
    const conn = match.connection_id ? withConnection(match.connection_id) : byProvider(match.provider_id);
    if (!conn) continue;
    const candidate = connectionCandidate(conn, modelId, keys.get(conn.id) ?? '');
    if (candidate) return { kind: 'candidate', candidate };
  }

  if (ordered.length === 0) return { kind: 'legacy' };
  return matchedNonGemini ? { kind: 'unusable' } : { kind: 'legacy' };
}

function hasUserConfiguration(config: MyAiConfig): boolean {
  // A saved active selection IS configuration: the settings UI writes it
  // before any model row exists (the Gemini onboarding key has no connection
  // row), and the runtime must lead with what the user chose.
  return (
    config.connections.length > 0 ||
    config.models.length > 0 ||
    config.combos.length > 0 ||
    Boolean(config.preferences?.default_model_id) ||
    Boolean(config.preferences?.active_combo_id)
  );
}

export interface BuildCandidatesResult {
  candidates: ComboCandidate[];
  configured: boolean;
}

/**
 * Build the ordered candidate list for a request.
 * `configured` is false when nothing user-configured exists — callers should
 * then use their legacy Gemini path unchanged.
 */
export async function buildCandidates(options: {
  modelOverride?: string;
  keys?: Map<string, string>;
  config?: MyAiConfig;
  legacyKey?: string;
  adminProvider?: AdminProviderConfig | null;
} = {}): Promise<BuildCandidatesResult> {
  const config = options.config ?? (await loadMyAiConfig());
  const configured = hasUserConfiguration(config);
  if (!configured) return { candidates: [], configured: false };

  const keys = options.keys ?? (await loadConnectionKeys());
  const candidates: ComboCandidate[] = [];

  // Resolved once, before branch selection: the user's selection may itself be
  // a Gemini model that only the legacy path can call (Gemini keys live in the
  // onboarding store, not in a connection row).
  const legacyKey = options.legacyKey !== undefined ? options.legacyKey : await resolveAiKey();

  // Admin provider registry override (resolved upfront so an explicit Gemini
  // override sits at index 0 with any configured base URL).
  let adminBase: string | null = null;
  let adminModel: string | null = null;
  if (legacyKey) {
    try {
      const admin =
        options.adminProvider !== undefined
          ? options.adminProvider
          : await getActiveProviderConfig().catch(() => null);
      if (admin && admin.provider === 'gemini') {
        if (admin.base_url) adminBase = admin.base_url.replace(/\/+$/, '');
        if (admin.model_id) adminModel = admin.model_id;
      }
    } catch {
      /* admin registry unavailable — use defaults */
    }
  }

  // Models that must run on the legacy Gemini path (Gemini catalog / onboarding
  // models have no connection row). Known built-in Gemini selections lead at
  // index 0 ahead of saved defaults/combos; unknown legacy catalog strings stay
  // on `legacyModels` behind custom provider connections.
  const legacyModels: string[] = [];
  const seenLegacy = new Set<string>();
  if (options.modelOverride) {
    const resolved = resolveOverride(options.modelOverride, config, keys);
    if (resolved.kind === 'candidate') {
      candidates.push(resolved.candidate);
    } else if (resolved.kind === 'legacy') {
      const isKnownGeminiCatalogModel = GEMINI_MODELS.some((m) => m.id === options.modelOverride);
      const explicitCandidate =
        isKnownGeminiCatalogModel && legacyKey
          ? legacyGeminiCandidate(options.modelOverride, legacyKey, adminBase ?? undefined)
          : null;
      if (explicitCandidate) {
        candidates.push(explicitCandidate);
        seenLegacy.add(options.modelOverride);
      } else {
        legacyModels.push(options.modelOverride);
      }
    }
    // 'unusable' → matched the config but has no key path; routes reject such
    // models up-front, so direct callers simply keep the normal chain below.
  }

  const activeCombo = config.combos.find(
    (combo) => combo.id === config.preferences?.active_combo_id && combo.enabled,
  );

  if (activeCombo) {
    for (const item of activeCombo.items) {
      if (!item.model_id) continue;
      if (item.connection_id) {
        const conn = config.connections.find((row) => row.id === item.connection_id && row.enabled);
        if (!conn) continue;
        const candidate = connectionCandidate(conn, item.model_id, keys.get(conn.id) ?? '');
        if (candidate) candidates.push(candidate);
      } else if (item.provider_id === 'gemini') {
        legacyModels.push(item.model_id);
      }
    }
  } else if (config.preferences?.default_model_id) {
    const model = config.preferences.default_model_id;
    const selectedConnectionId = config.preferences?.default_connection_id;
    const conn = config.connections.find(
      (row) => row.id === selectedConnectionId && row.enabled,
    );
    if (conn) {
      const candidate = connectionCandidate(conn, model, keys.get(conn.id) ?? '');
      if (candidate) candidates.push(candidate);
    } else {
      const modelRow = config.models.find((row) => row.model_id === model && row.enabled);
      const byProvider = config.connections.find(
        (row) => row.enabled && row.provider_id === (modelRow?.provider_id ?? 'gemini'),
      );
      if (byProvider) {
        const candidate = connectionCandidate(byProvider, model, keys.get(byProvider.id) ?? '');
        if (candidate) candidates.push(candidate);
      } else if (!modelRow || modelRow.provider_id === 'gemini') {
        // Selection has no connection row behind it (the Gemini onboarding key):
        // run it first so the user's choice is what the runtime leads with.
        const legacyCandidate = legacyGeminiCandidate(model, legacyKey ?? '');
        if (legacyCandidate) candidates.push(legacyCandidate);
        else legacyModels.push(model);
      }
    }

    // Bounded fallback across every other configured provider/model. Three
    // extra candidates keep the overall plan at ≤4 user models, so the legacy
    // Gemini safety net always keeps at least one slot in the plan.
    const seenSelection = new Set(
      candidates.map((candidate) => `${candidate.connectionId}|${candidate.modelId}`),
    );
    let extra = 0;
    for (const row of config.models) {
      if (extra >= 3) break;
      if (!row.enabled) continue;
      if (row.provider_id === 'gemini' && !row.connection_id) {
        if (row.model_id !== model) legacyModels.push(row.model_id);
        continue;
      }
      const rowConnection = row.connection_id
        ? config.connections.find((c) => c.id === row.connection_id && c.enabled)
        : config.connections.find((c) => c.enabled && c.provider_id === row.provider_id);
      if (!rowConnection) continue;
      const key = `${rowConnection.id}|${row.model_id}`;
      if (seenSelection.has(key)) continue;
      seenSelection.add(key);
      const candidate = connectionCandidate(rowConnection, row.model_id, keys.get(rowConnection.id) ?? '');
      if (candidate) {
        candidates.push(candidate);
        extra += 1;
      }
    }
  } else {
    // 3. Saved user models in sort order (bounded by planCandidates)
    const enabled = config.models.filter((row) => row.enabled).sort((a, b) => a.sort_order - b.sort_order);
    for (const row of enabled.slice(0, 4)) {
      const conn = row.connection_id
        ? config.connections.find((c) => c.id === row.connection_id && c.enabled)
        : config.connections.find((c) => c.enabled && c.provider_id === row.provider_id);
      if (conn) {
        const candidate = connectionCandidate(conn, row.model_id, keys.get(conn.id) ?? '');
        if (candidate) candidates.push(candidate);
      } else if (row.provider_id === 'gemini') {
        legacyModels.push(row.model_id);
      }
    }
  }

  // 4. Legacy Gemini chain as the fallback safety net (parity with today)
  if (legacyKey) {
    const chain = [...legacyModels];
    if (adminModel) chain.push(adminModel);
    chain.push(getGeminiModel(), ...FALLBACK_GEMINI_MODELS);
    const fallbackModel = getGeminiFallbackModel();
    if (fallbackModel) chain.push(fallbackModel);

    for (const modelId of chain) {
      if (!modelId || seenLegacy.has(modelId)) continue;
      seenLegacy.add(modelId);
      const candidate = legacyGeminiCandidate(modelId, legacyKey, adminBase ?? undefined);
      if (candidate) candidates.push(candidate);
    }
  }

  return { candidates: planCandidates(candidates, 5), configured: true };
}

export interface RunCompletionOptions {
  systemInstruction?: string;
  messages: CompletionMessage[];
  model?: string;
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  thinkingBudget?: number;
  jsonMode?: boolean;
  timeoutMs?: number;
  deadlineMs?: number;
  retryTimeouts?: boolean;
  signal?: AbortSignal;
  maxAttempts?: number;
  maxRetries?: number;
}

export interface RunCompletionOutcome {
  text: string;
  providerId: string;
  model: string;
  tokensUsed?: number;
  finishReason?: string;
  attempts: ComboAttempt[];
  fellBack: boolean;
  elapsedMs: number;
}

function logAttempt(attempt: ComboAttempt): void {
  if (attempt.status === 'ok') {
    console.warn(
      `[ai:combo] ok provider=${attempt.providerId} model=${attempt.modelId} duration=${attempt.durationMs}ms fallback=${attempt.fallback}`,
    );
    return;
  }
  console.warn(
    `[ai:combo] fail provider=${attempt.providerId} model=${attempt.modelId} category=${attempt.category ?? 'unknown'} duration=${attempt.durationMs}ms`,
  );
}

function buildRequest(
  candidates: ComboCandidate[],
  options: RunCompletionOptions,
): CompletionRequest {
  const messages: CompletionMessage[] = options.systemInstruction
    ? [{ role: 'system', content: options.systemInstruction }, ...options.messages]
    : options.messages;
  return {
    model: candidates[0]?.modelId ?? '',
    messages,
    temperature: options.temperature ?? GEMINI_INFERENCE_DEFAULTS.temperature,
    topP: options.topP ?? GEMINI_INFERENCE_DEFAULTS.top_p,
    maxTokens: options.maxTokens ?? GEMINI_INFERENCE_DEFAULTS.max_tokens,
    ...(typeof options.thinkingBudget === 'number'
      ? { thinkingBudget: options.thinkingBudget }
      : {}),
    ...(options.jsonMode !== undefined ? { jsonMode: options.jsonMode } : {}),
    timeoutMs: options.timeoutMs,
    signal: options.signal,
  };
}

const candidateRunner = async (
  candidate: ComboCandidate,
  req: CompletionRequest,
  onChunk: ((text: string) => void) | undefined,
) => {
  const definition = candidate.definition;
  if (!definition) {
    throw new ProviderError('Candidate has no provider definition.', {
      category: 'unknown',
      providerId: candidate.providerId,
      modelId: candidate.modelId,
    });
  }
  const client = clientForDefinition(definition);
  const scoped: CompletionRequest = { ...req, model: candidate.modelId };
  if (onChunk) return client.stream(candidate.connection, scoped, onChunk);
  return client.generate(candidate.connection, scoped);
};

/**
 * Execute a pre-built candidate list through the bounded combo engine.
 * Used by runCompletion/runCompletionStream and directly by the chat route
 * (which resolves candidates once and reuses them for stream + non-stream).
 * Throws ProviderError when every candidate failed.
 */
export async function executeWithCandidates(
  candidates: ComboCandidate[],
  options: RunCompletionOptions & { onChunk?: (text: string) => void },
): Promise<RunCompletionOutcome> {
  if (candidates.length === 0) {
    throw new ProviderError('No AI candidates were configured for this request.', {
      category: 'invalid_request',
    });
  }

  const outcome = await executeCombo(
    { candidates, request: buildRequest(candidates, options), runner: candidateRunner },
    {
      maxAttempts: options.maxAttempts,
      ...(options.deadlineMs !== undefined ? { deadlineMs: options.deadlineMs } : {}),
      ...(options.retryTimeouts !== undefined ? { retryTimeouts: options.retryTimeouts } : {}),
      ...(options.maxRetries !== undefined ? { maxRetries: options.maxRetries } : {}),
      signal: options.signal,
      onChunk: options.onChunk,
      onAttempt: logAttempt,
    },
  );

  if (!outcome.ok || !outcome.value) {
    throw (
      outcome.error ??
      new ProviderError('All AI candidates failed.', { category: 'unknown' })
    );
  }

  return {
    text: outcome.value.text,
    providerId: outcome.providerId ?? 'unknown',
    model: outcome.value.model || outcome.modelId || 'unknown',
    tokensUsed: outcome.value.tokensUsed,
    finishReason: outcome.value.finishReason,
    attempts: outcome.attempts,
    fellBack: outcome.fellBack,
    elapsedMs: outcome.elapsedMs,
  };
}

/**
 * Execute one completion through the bounded combo engine.
 * Returns null when the user has no configured providers (callers keep their
 * legacy Gemini path). Throws ProviderError when every candidate failed.
 */
export async function runCompletion(
  options: RunCompletionOptions,
): Promise<RunCompletionOutcome | null> {
  const { candidates, configured } = await buildCandidates({ modelOverride: options.model });
  if (!configured || candidates.length === 0) return null;
  return executeWithCandidates(candidates, options);
}

/**
 * Streaming variant: chunks are forwarded to onChunk as they arrive.
 * Returns null when the user has no configured providers.
 */
export async function runCompletionStream(
  options: RunCompletionOptions & { onChunk: (text: string) => void },
): Promise<RunCompletionOutcome | null> {
  const { candidates, configured } = await buildCandidates({ modelOverride: options.model });
  if (!configured || candidates.length === 0) return null;
  return executeWithCandidates(candidates, options);
}

export async function hasConfiguredProviders(): Promise<boolean> {
  const config = await loadMyAiConfig();
  return hasUserConfiguration(config);
}

/** Built-in provider definitions for the providers API (no keys, no user rows). */
export function listBuiltinProviderDefinitions(): ProviderDefinition[] {
  registerAiProviders();
  return BUILTIN_PROVIDER_IDS.map((id) => getProviderDefinition(id)).filter(
    (def): def is ProviderDefinition => Boolean(def),
  );
}
