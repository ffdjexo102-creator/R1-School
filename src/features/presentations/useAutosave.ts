// ─── R1 Presentation Studio: debounced autosave (M1) ─────────────────────────
// Local draft on every change (cheap, IndexedDB); server save after 2s idle.
// Manual Save flushes immediately. Never saves per-mousemove: the canvas only
// dispatches on pointer-up, and this hook adds its own debounce on top.
//
// Concurrency (M12): every save carries the canonical version this copy
// descends from (see canonical-version.ts), so the server can refuse a stale
// write instead of overwriting newer work. A refused save is reconciled here:
// the two revisions are merged three-way, independent changes are written
// back, and a genuinely overlapping slide stops the write (status 'error')
// with both sides intact until the user resolves it. Flushes are serialised —
// one request in flight, later flushes queued — so two autosaves can never
// race each other on the same row.

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePresentationStore } from './store';
import {
  PresentationSaveConflictError,
  loadLocalDraft,
  saveLocalDraft,
  savePresentationRemote,
  saveSharedPresentation,
} from '@/lib/presentations/client';
import { adoptCanonicalVersion, getCanonicalVersion } from '@/lib/presentations/canonical-version';
import { mergePresentationDocuments } from '@/lib/presentations/merge';
import { fingerprint } from '@/lib/presentations/fingerprint';
import type { Presentation } from '@/lib/presentations/schema';

export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

const DEBOUNCE_MS = 2000;
/** Bounded reconciliations per flush — never an open-ended retry loop. */
const MAX_MERGE_ATTEMPTS = 3;

/**
 * Autosave with link-shared support. Shared edit-role decks save through the
 * token-validated endpoint; local drafts are namespaced per share token so
 * two different links never exchange drafts.
 */
export function useAutosave(presentationId: string, opts?: { shareToken?: string }) {
  const { doc, commitExternal } = usePresentationStore();
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSent = useRef<string>('');
  const mounted = useRef(false);
  /** One flush at a time: a flush that arrives mid-save queues instead of racing. */
  const inFlight = useRef(false);
  const queued = useRef(false);
  const shareToken = opts?.shareToken;
  const draftKey = shareToken ? `shared:${shareToken}` : presentationId;

  // Keep these refs on the latest render. They are only ever read from a
  // debounce timer or an event callback — both of which can only fire after
  // effects have run — so an effect is both correct and race-free here.
  const docRef = useRef(doc);
  const commitExternalRef = useRef(commitExternal);
  /** Latest flush, so queued/saveNow calls always run the freshest closure. */
  const flushRef = useRef<() => Promise<void>>(async () => {});
  /**
   * JSON of a document THIS hook injected into the store (a reconciliation
   * commit after a 409). The doc-change effect must not read that as a user
   * edit: it would mark the deck 'dirty' and schedule a second write for work
   * the in-flight flush is already committing — so the status flipped from
   * 'saved' straight back to 'dirty' after every successful merge. The value
   * is consumed by the next matching effect and cleared at flush start, so it
   * can never swallow a genuine later edit.
   */
  const selfSynced = useRef<string | null>(null);

  const flush = useCallback(async () => {
    if (inFlight.current) {
      queued.current = true;
      return;
    }
    inFlight.current = true;
    try {
      selfSynced.current = null;
      let outgoing: Presentation = docRef.current;
      let json = JSON.stringify(outgoing);
      // A change reverted inside the debounce window (hide then unhide, type
      // then undo) leaves nothing to send: the server already holds this exact
      // document. Report that instead of sitting in 'dirty' until the next edit.
      if (json === lastSent.current) {
        setStatus('saved');
        return;
      }
      setStatus('saving');

      if (shareToken) {
        await saveSharedPresentation(shareToken, outgoing);
        lastSent.current = json;
        setLastSaved(new Date().toLocaleTimeString());
        setStatus('saved');
        return;
      }

      const canonical = getCanonicalVersion(presentationId);
      let expectedVersion = canonical?.version;
      let base = canonical?.base ?? null;

      for (let attempt = 0; attempt < MAX_MERGE_ATTEMPTS; attempt += 1) {
        try {
          const saved = await savePresentationRemote(presentationId, outgoing, {
            ...(expectedVersion ? { expectedVersion } : {}),
          });
          const version = Number((saved as { version?: unknown } | undefined)?.version ?? 0);
          if (version >= 1) adoptCanonicalVersion(presentationId, version, outgoing);
          lastSent.current = JSON.stringify(outgoing);
          setLastSaved(new Date().toLocaleTimeString());
          setStatus('saved');
          return;
        } catch (e) {
          if (!(e instanceof PresentationSaveConflictError) || !base) {
            // Transport/validation failure (or a conflict with no merge base
            // yet): report it; the next change retries from scratch.
            throw e;
          }
          // The row moved. Merge the two revisions against the common
          // ancestor: independent changes combine, overlapping slides stop
          // the write with BOTH sides preserved.
          const merged = mergePresentationDocuments(base, outgoing, e.currentDocument);
          if (merged.conflicts.length > 0) {
            // Overlapping edits on the same slide: nothing is written and
            // nothing is adopted — the server keeps its copy, the editor
            // keeps the local one, and every subsequent flush retries the
            // merge until the user reconciles the slide.
            setStatus('error');
            return;
          }

          // Fold remote changes into the editor — synchronously guarded, so a
          // user edit landing during the round-trip is never clobbered.
          let toWrite: Presentation = merged.document;
          // Mark the incoming document as this hook's own commit BEFORE the
          // store update, so the doc-change effect that follows does not read
          // it as a user edit.
          const sync = (next: Presentation) => {
            selfSynced.current = JSON.stringify(next);
            commitExternalRef.current(next, 'Sync: merged remote changes');
          };
          if (merged.incorporatedRemote) {
            if (fingerprint(docRef.current) === fingerprint(outgoing)) {
              sync(merged.document);
            } else {
              // The user typed while the request was in flight: merge their
              // new edits on top of the reconciled document in one step.
              const reconciled = mergePresentationDocuments(outgoing, docRef.current, merged.document);
              if (reconciled.conflicts.length > 0) {
                setStatus('error');
                return;
              }
              toWrite = reconciled.document;
              if (fingerprint(reconciled.document) !== fingerprint(docRef.current)) {
                sync(reconciled.document);
              }
            }
          }

          // The local copy now descends from the server's state: adopt it as
          // the new merge base and retry the write with its version.
          adoptCanonicalVersion(presentationId, e.currentVersion, e.currentDocument);
          expectedVersion = e.currentVersion;
          base = e.currentDocument;
          outgoing = toWrite;
        }
      }
      // Still conflicting after bounded attempts (the row keeps moving):
      // report rather than loop.
      setStatus('error');
    } catch {
      setStatus('error');
    } finally {
      inFlight.current = false;
      if (queued.current) {
        queued.current = false;
        void flushRef.current();
      }
    }
  }, [presentationId, shareToken]);

  // Always act on the newest state: a queued flush must not replay the
  // closure of the render it was created in.
  useEffect(() => {
    docRef.current = doc;
    commitExternalRef.current = commitExternal;
    flushRef.current = flush;
  });

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      lastSent.current = JSON.stringify(doc);
      // Reconcile: a newer local draft (e.g. offline edits) wins until saved.
      void loadLocalDraft(presentationId).then(() => {});
      return;
    }
    void saveLocalDraft(draftKey, doc);
    const json = JSON.stringify(doc);
    if (selfSynced.current !== null && json === selfSynced.current) {
      // Our own reconciliation commit, not a user edit: the flush that created
      // it is already writing it. Keep the draft fresh, but do not flip the
      // status back to 'dirty' or schedule a duplicate save.
      selfSynced.current = null;
      return;
    }
    setStatus('dirty');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void flushRef.current(); }, DEBOUNCE_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);

  const saveNow = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    void flushRef.current();
  }, []);

  return { status, saveNow, lastSaved };
}
