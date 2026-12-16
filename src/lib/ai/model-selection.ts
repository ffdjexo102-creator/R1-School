// ─── Model selection — shared types + pure selection logic ──────────────────
// Client-safe (no server imports): the ModelSelector UI, the client API and
// the server resolver all agree on these shapes.
//
// Selection priority (enforced by buildSelectionState / resolveRequestModel):
//   1. explicit model on the current request (validated server-side)
//   2. saved per-feature preference   (user_ai_preferences.feature_models)
//   3. the user's global default      (active combo lead → default_model_id)
//   4. first available configured model

/** Every AI feature that supports per-feature model preferences. */
export const MODEL_SELECTION_FEATURES = [
  'tutor', // Study Assistance: AI Tutor, quick AI, lab-sim tutor
  'course', // Course Generator (course / dialogue / quiz / script modes)
  'lesson', // Lessons: blueprint, parts, visual refine
  'presentation', // R1 Presentation Studio agent
  'welcome', // R1 welcome placement assessment
] as const;

export type ModelSelectionFeature = (typeof MODEL_SELECTION_FEATURES)[number];

export function isModelSelectionFeature(value: unknown): value is ModelSelectionFeature {
  return typeof value === 'string' && (MODEL_SELECTION_FEATURES as readonly string[]).includes(value);
}

/** Where an option came from — display/debug only, never affects auth. */
export type ModelOptionSource = 'model' | 'combo' | 'gemini' | 'admin';

export interface ModelSelectionOption {
  /** Stable identity: `${providerId}|${connectionId ?? ''}|${modelId}` */
  key: string;
  modelId: string;
  providerId: string;
  /** Human label: connection label, provider name, or "Gemini". */
  providerLabel: string;
  connectionId: string | null;
  source: ModelOptionSource;
}

/** Which layer of the priority chain produced the effective selection. */
export type ModelSelectionSource = 'feature' | 'combo' | 'global' | 'default';

export interface ModelSelection {
  modelId: string;
  optionKey: string;
  providerId: string;
  providerLabel: string;
  source: ModelSelectionSource;
}

export interface ModelSelectionState {
  feature: ModelSelectionFeature;
  /** False → no usable model is configured; the UI shows a configure empty state. */
  configured: boolean;
  /** ONLY models the user can actually run (configured provider + resolved key). */
  options: ModelSelectionOption[];
  /** What a request for this feature will actually use right now. */
  selection: ModelSelection | null;
  /** True while the effective selection comes from this feature's saved preference. */
  featureSelected: boolean;
}

export interface FeatureModelPreference {
  model_id: string;
  connection_id: string | null;
}

export function optionKey(providerId: string, connectionId: string | null, modelId: string): string {
  return `${providerId}|${connectionId ?? ''}|${modelId}`;
}

export function parseOptionKey(key: string): {
  providerId: string;
  connectionId: string | null;
  modelId: string;
} | null {
  const parts = key.split('|');
  if (parts.length !== 3 || !parts[0] || !parts[2]) return null;
  return { providerId: parts[0], connectionId: parts[1] || null, modelId: parts[2] };
}

/**
 * Resolve the effective selection for a feature from a list of AVAILABLE
 * options plus the saved preferences. Pure: every caller (server route, UI
 * optimistic state, tests) resolves the same way.
 *
 * Returns null when nothing is available (the caller shows the empty state).
 */
export function buildSelectionState(input: {
  feature: ModelSelectionFeature;
  options: ModelSelectionOption[];
  /** user_ai_preferences.feature_models[feature] */
  featurePreference?: FeatureModelPreference | null;
  /** First item of the active combo, when a combo leads the runtime chain. */
  comboLead?: { modelId: string; connectionId: string | null } | null;
  /** user_ai_preferences.default_model_id (+ its connection) */
  globalDefault?: { modelId: string; connectionId: string | null } | null;
}): ModelSelectionState {
  const { feature, options } = input;
  const byModel = new Map<string, ModelSelectionOption>();
  for (const option of options) {
    // Same model id on several connections: prefer the first listed (sort order).
    if (!byModel.has(option.modelId)) byModel.set(option.modelId, option);
  }

  const pick = (
    ref: { modelId: string; connectionId: string | null } | null | undefined,
    source: ModelSelectionSource,
  ): ModelSelection | null => {
    if (!ref?.modelId) return null;
    // Prefer the exact connection the preference points at, then any connection.
    const option =
      (ref.connectionId != null
        ? options.find((o) => o.modelId === ref.modelId && o.connectionId === ref.connectionId)
        : undefined) ??
      byModel.get(ref.modelId);
    if (!option) return null; // saved preference is stale/unavailable → next layer
    return {
      modelId: option.modelId,
      optionKey: option.key,
      providerId: option.providerId,
      providerLabel: option.providerLabel,
      source,
    };
  };

  const featureRef = input.featurePreference
    ? {
        modelId: input.featurePreference.model_id,
        connectionId: input.featurePreference.connection_id,
      }
    : null;

  const defaultOption =
    (feature === 'presentation'
      ? byModel.get('gemini-3.8-flash')
      : byModel.get('gemini-3.5-flash-lite')) ?? options[0];

  const selection =
    pick(featureRef, 'feature') ??
    pick(input.comboLead, 'combo') ??
    pick(input.globalDefault, 'global') ??
    (defaultOption
      ? {
          modelId: defaultOption.modelId,
          optionKey: defaultOption.key,
          providerId: defaultOption.providerId,
          providerLabel: defaultOption.providerLabel,
          source: 'default' as const,
        }
      : null);

  return {
    feature,
    configured: options.length > 0,
    options,
    selection,
    featureSelected: selection?.source === 'feature',
  };
}
