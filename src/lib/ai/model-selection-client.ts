// ─── Model selection — client API ───────────────────────────────────────────
// Typed browser-side wrapper for GET/PUT /api/ai/selection. Server-side
// validation is the authority: this layer only carries state and surfaces the
// server's error code (never fabricates a selection locally).

import type { ModelSelectionFeature, ModelSelectionState } from '@/lib/ai/model-selection';

export class ModelSelectionRequestError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ModelSelectionRequestError';
    this.status = status;
    this.code = code;
  }
}

async function request(
  path: string,
  init?: RequestInit,
): Promise<ModelSelectionState> {
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const body = data as { error?: string; code?: string } | null;
    throw new ModelSelectionRequestError(
      body?.error || 'The model selection request failed.',
      res.status,
      body?.code,
    );
  }
  const state = data as Partial<ModelSelectionState> | null;
  if (!state || !Array.isArray(state.options) || typeof state.feature !== 'string') {
    throw new ModelSelectionRequestError(
      'Unexpected response from the model selection endpoint.',
      502,
      'invalid_response',
    );
  }
  return state as ModelSelectionState;
}

/** Load the available options + effective selection for one feature. */
export function fetchModelSelection(
  feature: ModelSelectionFeature,
): Promise<ModelSelectionState> {
  return request(`/api/ai/selection?feature=${encodeURIComponent(feature)}`);
}

/**
 * Persist this feature's model choice (optionKey: null clears it → the
 * feature falls back to the global default). Returns the fresh state as
 * computed by the server.
 */
export function saveModelSelection(
  feature: ModelSelectionFeature,
  optionKey: string | null,
): Promise<ModelSelectionState> {
  return request('/api/ai/selection', {
    method: 'PUT',
    body: JSON.stringify({ feature, optionKey }),
  });
}
