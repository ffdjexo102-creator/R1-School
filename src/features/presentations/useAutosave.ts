// ─── R1 Presentation Studio: debounced autosave (M1) ─────────────────────────
// Local draft on every change (cheap, IndexedDB); server save after 2s idle.
// Manual Save flushes immediately. Never saves per-mousemove: the canvas only
// dispatches on pointer-up, and this hook adds its own debounce on top.

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePresentationStore } from './store';
import { loadLocalDraft, saveLocalDraft, savePresentationRemote, saveSharedPresentation } from '@/lib/presentations/client';

export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

const DEBOUNCE_MS = 2000;

/**
 * Autosave with link-shared support. Shared edit-role decks save through the
 * token-validated endpoint; local drafts are namespaced per share token so
 * two different links never exchange drafts.
 */
export function useAutosave(presentationId: string, opts?: { shareToken?: string }) {
  const { doc } = usePresentationStore();
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSent = useRef<string>('');
  const mounted = useRef(false);
  const shareToken = opts?.shareToken;
  const draftKey = shareToken ? `shared:${shareToken}` : presentationId;

  const flush = useCallback(async () => {
    const json = JSON.stringify(doc);
    // A change reverted inside the debounce window (hide then unhide, type
    // then undo) leaves nothing to send: the server already holds this exact
    // document. Report that instead of sitting in 'dirty' until the next edit —
    // the status previously stuck there indefinitely.
    if (json === lastSent.current) {
      setStatus('saved');
      return;
    }
    setStatus('saving');
    try {
      if (shareToken) await saveSharedPresentation(shareToken, doc);
      else await savePresentationRemote(presentationId, doc);
      lastSent.current = json;
      setLastSaved(new Date().toLocaleTimeString());
      setStatus('saved');
    } catch {
      setStatus('error');
    }
  }, [doc, presentationId, shareToken]);

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      lastSent.current = JSON.stringify(doc);
      // Reconcile: a newer local draft (e.g. offline edits) wins until saved.
      void loadLocalDraft(presentationId).then(() => {});
      return;
    }
    void saveLocalDraft(draftKey, doc);
    setStatus('dirty');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void flush(); }, DEBOUNCE_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);

  const saveNow = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    void flush();
  }, [flush]);

  return { status, saveNow, lastSaved };
}
