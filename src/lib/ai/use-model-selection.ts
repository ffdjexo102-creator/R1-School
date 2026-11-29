'use client';

// ─── useModelSelection — one hook for every AI surface ──────────────────────
// Loads GET /api/ai/selection?feature= on mount and persists changes through
// PUT. The server response is always the source of truth: changes are applied
// optimistically, then reconciled with the server's freshly computed state.

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ModelSelectionFeature,
  ModelSelectionState,
} from '@/lib/ai/model-selection';
import {
  ModelSelectionRequestError,
  fetchModelSelection,
  saveModelSelection,
} from '@/lib/ai/model-selection-client';

export interface UseModelSelection {
  /** null while loading or after a load failure. */
  state: ModelSelectionState | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  /** Persist the chosen option (null clears the feature preference). */
  select: (optionKey: string | null) => Promise<void>;
  /** Re-read from the server (e.g. after the user changes Settings). */
  refresh: () => Promise<void>;
}

/** Broadcast so every mounted selector for the same feature stays in sync. */
const SELECTION_CHANGED_EVENT = 'r1:ai-model-selection-changed';

export function notifySelectionChanged(feature: ModelSelectionFeature | '*'): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(SELECTION_CHANGED_EVENT, { detail: { feature } }));
}

export function useModelSelection(
  feature?: ModelSelectionFeature,
): UseModelSelection {
  const [state, setState] = useState<ModelSelectionState | null>(null);
  const [loading, setLoading] = useState(Boolean(feature));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    if (!feature) return;
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const next = await fetchModelSelection(feature);
      if (requestId.current === id) setState(next);
    } catch (err) {
      if (requestId.current === id) {
        setState(null);
        setError(
          err instanceof ModelSelectionRequestError
            ? err.message
            : 'Could not load models.',
        );
      }
    } finally {
      if (requestId.current === id) setLoading(false);
    }
  }, [feature]);

  useEffect(() => {
    setState(null);
    if (!feature) {
      setLoading(false);
      return;
    }
    void load();
  }, [feature, load]);

  // Another selector (same feature) saved → pick up the fresh state.
  useEffect(() => {
    if (!feature || typeof window === 'undefined') return;
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<{ feature?: string }>).detail;
      if (detail?.feature === feature || detail?.feature === '*') void load();
    };
    window.addEventListener(SELECTION_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(SELECTION_CHANGED_EVENT, onChange);
  }, [feature, load]);

  const select = useCallback(
    async (optionKey: string | null) => {
      if (!feature) return;
      const previous = state;
      setSaving(true);
      setError(null);

      // Optimistic: reflect the pick immediately when we can identify it.
      if (previous) {
        if (optionKey === null) {
          setState({
            ...previous,
            selection: previous.options[0]
              ? {
                  modelId: previous.options[0].modelId,
                  optionKey: previous.options[0].key,
                  providerId: previous.options[0].providerId,
                  providerLabel: previous.options[0].providerLabel,
                  source: 'default',
                }
              : null,
            featureSelected: false,
          });
        } else {
          const option = previous.options.find((o) => o.key === optionKey);
          if (option) {
            setState({
              ...previous,
              selection: {
                modelId: option.modelId,
                optionKey: option.key,
                providerId: option.providerId,
                providerLabel: option.providerLabel,
                source: 'feature',
              },
              featureSelected: true,
            });
          }
        }
      }

      try {
        const next = await saveModelSelection(feature, optionKey);
        setState(next);
        notifySelectionChanged(feature);
      } catch (err) {
        setState(previous ?? null);
        setError(
          err instanceof ModelSelectionRequestError
            ? err.message
            : 'Could not save the model selection.',
        );
        throw err;
      } finally {
        setSaving(false);
      }
    },
    [feature, state],
  );

  return { state, loading, saving, error, select, refresh: load };
}
