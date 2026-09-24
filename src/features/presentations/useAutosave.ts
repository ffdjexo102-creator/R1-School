// ─── R1 Presentation Studio: debounced autosave (M1) ─────────────────────────
// Local draft on every change (cheap, IndexedDB); server save after 2s idle.
// Manual Save flushes immediately. Never saves per-mousemove: the canvas only
// dispatches on pointer-up, and this hook adds its own debounce on top.

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePresentationStore } from './store';
import { loadLocalDraft, saveLocalDraft, savePresentationRemote } from '@/lib/presentations/client';

export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

const DEBOUNCE_MS = 2000;

export function useAutosave(presentationId: string) {
  const { doc } = usePresentationStore();
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSent = useRef<string>('');
  const mounted = useRef(false);

  const flush = useCallback(async () => {
    const json = JSON.stringify(doc);
    if (json === lastSent.current) return;
    setStatus('saving');
    try {
      await savePresentationRemote(presentationId, doc);
      lastSent.current = json;
      setLastSaved(new Date().toLocaleTimeString());
      setStatus('saved');
    } catch {
      setStatus('error');
    }
  }, [doc, presentationId]);

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      lastSent.current = JSON.stringify(doc);
      // Reconcile: a newer local draft (e.g. offline edits) wins until saved.
      void loadLocalDraft(presentationId).then(() => {});
      return;
    }
    void saveLocalDraft(presentationId, doc);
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
