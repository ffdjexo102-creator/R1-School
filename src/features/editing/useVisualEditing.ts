'use client';

// ─── Visual Editing: hook ────────────────────────────────────────────────────
// Discovers the registry from the rendered slide root and keeps it fresh as
// the document changes. Selection lives in the shared store — the hook only
// reads it and exposes select + patch helpers. No DOM state is committed.

import { useCallback, useMemo, useState } from 'react';
import type { Command } from '@/lib/presentations/commands';
import type { Slide } from '@/lib/presentations/schema';
import { discoverElements, type RegistryEntry } from '@/lib/editing/element-registry';

export function useVisualEditing(args: {
  root: HTMLElement | null;
  slide: Slide | null;
  scale?: number;
  /** Force refresh after dispatches (registry re-discovers on doc change). */
  docVersion?: number;
}) {
  const { root, slide, scale = 1, docVersion = 0 } = args;
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const registry: RegistryEntry[] = useMemo(() => {
    if (!root || !slide) return [];
    try {
      return discoverElements(root, slide.elements, { scale });
    } catch {
      return [];
    }
    // docVersion forces re-discovery after any committed change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, slide, scale, docVersion]);

  const select = useCallback((id: string | null) => setSelectedId(id), []);

  const patch = useCallback(
    (commands: Command[], dispatch: (c: Command) => void) => {
      commands.forEach(dispatch);
    },
    []
  );

  return { registry, selectedId, select, patch };
}
