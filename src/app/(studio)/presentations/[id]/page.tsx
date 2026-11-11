'use client';

import React, { useEffect, useState, use } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Studio, type SharedStudioAccess } from '@/features/presentations/Studio';
import { loadLocalDraft, loadPresentationRemote, loadSharedPresentation } from '@/lib/presentations/client';
import { adoptCanonicalVersion } from '@/lib/presentations/canonical-version';
import { migratePresentation } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';

export default function PresentationEditorPage(props: { params: Promise<{ id: string }> }) {
  const params = use(props.params);
  const [doc, setDoc] = useState<Presentation | null>(null);
  const [error, setError] = useState('');
  const [shared, setShared] = useState<SharedStudioAccess | null>(null);
  const searchParams = useSearchParams();
  const shareToken = searchParams.get('token');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Link-shared access (?token=…): the token endpoint validates the
        // secret and reports the role; the Studio then runs in shared mode
        // (mutations gated by role, saves through the shared endpoint).
        if (shareToken) {
          const remote = await loadSharedPresentation(shareToken);
          if (cancelled) return;
          if (remote.id !== params.id) {
            if (!cancelled) setError('This link does not match this presentation.');
            return;
          }
          setShared({ token: shareToken, role: remote.role });
          if (!cancelled) setDoc(migratePresentation({ ...remote.document, title: remote.title }));
          return;
        }
        const remote = await loadPresentationRemote(params.id);
        if (cancelled) return;
        let initial = migratePresentation({ ...remote.document, title: remote.title });
        // The loaded copy IS what the server holds: adopt its version as the
        // canonical merge base so the first autosave can CAS against it.
        // (A local draft that wins below does NOT descend from this copy, so
        // it deliberately skips adoption — its first save runs versionless.)
        let adoptLoaded = true;
        // A newer local draft (offline edits) takes precedence until saved.
        const draft = await loadLocalDraft(params.id);
        if (draft && !cancelled) {
          try {
            initial = migratePresentation(draft);
            adoptLoaded = false;
          } catch { /* keep remote */ }
        }
        if (!cancelled) {
          if (adoptLoaded) adoptCanonicalVersion(params.id, remote.version, initial);
          setDoc(initial);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load presentation.');
      }
    })();
    return () => { cancelled = true; };
  }, [params.id, shareToken]);

  if (error) {
    return (
      <div className="mx-auto max-w-3xl py-16 text-center">
        <p className="text-sm text-red-600" role="alert">{error}</p>
        <Link href="/presentations" className="mt-4 inline-block text-sm underline underline-offset-4">Back to presentations</Link>
      </div>
    );
  }
  if (!doc) {
    return (
      <div className="mx-auto max-w-6xl py-16" aria-live="polite">
        <div className="h-8 w-64 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
        <div className="mt-4 h-[480px] animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
      </div>
    );
  }
  // Seed one starter slide for brand-new presentations.
  const seeded: Presentation =
    doc.slides.length === 0
      ? {
          ...doc,
          slides: [
            {
              id: 'slide-starter',
              name: 'Title slide',
              background: { fill: '#ffffff' },
              transition: 'fade',
              buildMode: 'auto',
              notes: '',
              hidden: false,
              elements: [
                {
                  id: 'el-starter-kicker', kind: 'label', x: 96, y: 120, w: 400, h: 28, rotation: 0, layerIndex: 0,
                  locked: false, hidden: false, constraints: { anchor: 'top-left' }, appearance: {},
                  text: { paragraphs: [{ id: '', runs: [{ text: 'R1 UNIVERSITY', fontSize: 14, weight: 'bold', italic: false, underline: false, color: '#1d4ed8' }] }], alignment: 'start', lineHeight: 1.2, letterSpacing: 2, overflow: 'visible', autoFit: false },
                  metadata: {},
                },
                {
                  id: 'el-starter-title', kind: 'heading', x: 96, y: 160, w: 900, h: 180, rotation: 0, layerIndex: 1,
                  locked: false, hidden: false, constraints: { anchor: 'top-left' }, appearance: {},
                  text: { paragraphs: [{ id: '', runs: [{ text: doc.title, fontSize: 72, weight: 'bold', italic: false, underline: false, color: '#111111' }] }], alignment: 'start', lineHeight: 1.1, letterSpacing: 0, overflow: 'visible', autoFit: false },
                  metadata: {},
                },
                {
                  id: 'el-starter-sub', kind: 'subheading', x: 96, y: 360, w: 700, h: 56, rotation: 0, layerIndex: 2,
                  locked: false, hidden: false, constraints: { anchor: 'top-left' }, appearance: {},
                  text: { paragraphs: [{ id: '', runs: [{ text: 'Double-click any text to edit. Drag to move, use handles to resize.', fontSize: 24, weight: 'normal', italic: false, underline: false, color: '#4b5563' }] }], alignment: 'start', lineHeight: 1.3, letterSpacing: 0, overflow: 'visible', autoFit: false },
                  metadata: {},
                },
              ],
              groups: [],
            },
          ],
        }
      : doc;

  return (
    // No centered card, no page padding, no page scroll: the editor owns the
    // whole workspace area and only a slim back link sits above it.
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 px-3 py-1">
        <Link href="/presentations" className="text-xs text-slate-500 underline underline-offset-4">← All presentations</Link>
      </div>
      <div className="min-h-0 flex-1">
        <Studio presentationId={params.id} initial={seeded} shared={shared ?? undefined} />
      </div>
    </div>
  );
}
