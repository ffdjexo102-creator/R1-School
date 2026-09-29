// ─── R1 Presentation Agent: selected model (persisted) ────────────────────────
// The model the user picked in the Agent panel. Kept in localStorage alongside
// the other persisted studio preferences (assistant mode, collapsed panels), so
// the choice survives a reload and a new session without any account plumbing.
//
// The stored value is never trusted as-is: it is normalized through the shared
// model-choice module, so a stale or hand-edited entry falls back to the default
// instead of sending an unknown model id to the API. The same module the API
// route validates against is the one the picker reads from, so the offered
// options and the accepted options can never drift apart.

'use client';

import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_AGENT_MODEL, normalizeAgentModel } from '@/lib/presentations/agent/model-choice';

const STORAGE_KEY = 'r1-presentation-agent-model';

function readStoredModel(): string {
  if (typeof window === 'undefined') return DEFAULT_AGENT_MODEL;
  try {
    return normalizeAgentModel(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    // Private mode / blocked storage: fall back rather than break the panel.
    return DEFAULT_AGENT_MODEL;
  }
}

export function useAgentModel(): [string, (next: string) => void] {
  const [model, setModel] = useState<string>(DEFAULT_AGENT_MODEL);

  // Read after mount so the server-rendered panel and the first client render
  // agree, then adopt whatever was stored.
  useEffect(() => {
    setModel(readStoredModel());
  }, []);

  const select = useCallback((next: string) => {
    const normalized = normalizeAgentModel(next);
    setModel(normalized);
    try {
      window.localStorage.setItem(STORAGE_KEY, normalized);
    } catch {
      // A selection that cannot be persisted still applies to this session.
    }
  }, []);

  return [model, select];
}
