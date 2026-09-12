// ─── R1 Work controlled model catalog — server + shared ─────────────────────
// R1 Work exposes EXACTLY the approved OpenCode Zen Free models below.
// This catalog is deliberately NOT derived from:
//   * the user's local OpenCode setup (engine provider registry),
//   * the live Zen catalog at large (which contains paid/rotating models),
//   * model-name heuristics ("free" in the name), or
//   * price inference.
//
// The Zen model ids were verified against the live Zen catalog AND a real
// OpenCode server registry (provider "opencode"). To change the approved
// set later, edit WORK_MODEL_CATALOG only — validation, API, and UI all
// read from here.

export interface WorkModel {
  /** Exact user-facing name. */
  label: string;
  /** Selector id == the OpenCode Zen model id. */
  id: string;
  providerID: 'opencode';
  /** Exact Zen model id sent to the engine. */
  modelID: string;
}

export const WORK_MODEL_CATALOG: WorkModel[] = [
  { label: 'Muse Spark 1.2', id: 'muse-spark-1.2', providerID: 'opencode', modelID: 'muse-spark-1.2' },
  { label: 'Muse Spark 1.3', id: 'muse-spark-1.3', providerID: 'opencode', modelID: 'muse-spark-1.3' },
  { label: 'Big Pickle', id: 'big-pickle', providerID: 'opencode', modelID: 'big-pickle' },
  { label: 'Nemotron 3 Ultra', id: 'nemotron-3-ultra-free', providerID: 'opencode', modelID: 'nemotron-3-ultra-free' },
];

const BY_ID = new Map(WORK_MODEL_CATALOG.map((m) => [m.id, m]));

/**
 * Validate a browser-supplied model selection. Accepts the catalog id
 * ("muse-spark-1.3") or the legacy "provider/model" pair form, but ONLY for
 * provider "opencode" with an approved model id. Everything else is
 * rejected — never passed to the engine.
 */
export function resolveAllowedModel(
  requested: unknown
): { ok: true; model: WorkModel } | { ok: false; error: string; code: string } {
  let id = typeof requested === 'string' ? requested.trim() : '';
  if (!id && requested && typeof requested === 'object' && !Array.isArray(requested)) {
    const pair = requested as { providerID?: unknown; modelID?: unknown };
    if (pair.providerID === 'opencode' && typeof pair.modelID === 'string') {
      id = pair.modelID.trim();
    } else if (typeof pair.modelID === 'string') {
      // Explicit non-Zen provider → reject below.
      id = `${String(pair.providerID ?? '')}/${pair.modelID}`.trim();
    }
  }
  if (!id) {
    // No selection: pin the first approved model explicitly so Work never
    // silently runs an unvetted engine default.
    return { ok: true, model: WORK_MODEL_CATALOG[0] };
  }
  // Also accept the "opencode/<id>" compound form.
  const normalized = id.startsWith('opencode/') ? id.slice('opencode/'.length) : id;
  const found = BY_ID.get(id) ?? BY_ID.get(normalized);
  if (!found) {
    return {
      ok: false,
      error: 'The selected model is not available in R1 Work.',
      code: 'invalid_model',
    };
  }
  return { ok: true, model: found };
}

/** Engine identifiers for the validated selection. */
export function engineModel(model: WorkModel): { providerID: string; modelID: string } {
  return { providerID: model.providerID, modelID: model.modelID };
}
