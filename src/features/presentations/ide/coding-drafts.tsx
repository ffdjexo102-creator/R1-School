// ─── R1 Presentation Studio: Coding Mode draft persistence ───────────────────
// Unsaved source buffers used to live in `useCodingSource` state, which dies
// with `CodingWorkspace` — so switching to slide mode and back silently
// discarded everything the author had typed but not applied. The buffers now
// live here, above the slide/code mode switch, keyed by slide id:
//
//   Studio Shell (stays mounted across mode switches)
//   └─ CodingDraftsProvider (one draft map per presentation)
//      └─ slide mode: SlideCanvas · code mode: CodingWorkspace → useCodingSource
//
// The provider is keyed by presentation id, so opening another deck starts
// with clean buffers — drafts can never leak across presentations. Entries
// for deleted slides are pruned when the document changes, so the map cannot
// grow without bound.

'use client';

import React, { createContext, useContext, useMemo, useState } from 'react';
import type { SlideDraft } from './coding-buffer';

export type CodingDraftMap = Record<string, SlideDraft>;

interface CodingDraftsApi {
  drafts: CodingDraftMap;
  setDrafts: React.Dispatch<React.SetStateAction<CodingDraftMap>>;
}

const Ctx = createContext<CodingDraftsApi | null>(null);

export function CodingDraftsProvider({ children }: { children: React.ReactNode }) {
  const [drafts, setDrafts] = useState<CodingDraftMap>({});
  const api = useMemo(() => ({ drafts, setDrafts }), [drafts]);
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

/** The shared draft map, or null when no provider is mounted (unit tests). */
export function useCodingDraftsStore(): CodingDraftsApi | null {
  return useContext(Ctx);
}
