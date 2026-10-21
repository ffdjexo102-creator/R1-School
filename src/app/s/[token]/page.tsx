'use client';

// ─── Public link page (/s/[token]) ──────────────────────────────────────────
// No login required: the token is validated server-side on every request and
// the response carries content only (never owner identity). View links
// present; comment links also discuss; edit links can open the full Studio
// after signing in.

import React, { useEffect, useState, use } from 'react';
import Link from 'next/link';
import { PresentationStoreProvider } from '@/features/presentations/store';
import { PresentationMode, requestFullscreenBestEffort } from '@/features/presentations/PresentationMode';
import { CommentsPanel } from '@/features/presentations/SharePanels';
import {
  loadSharedPresentation,
  type SharedPresentation,
} from '@/lib/presentations/client';
import { canComment } from '@/lib/presentations/sharing';
import { migratePresentation } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';

export default function SharedLinkPage(props: { params: Promise<{ token: string }> }) {
  const params = use(props.params);
  const [shared, setShared] = useState<SharedPresentation | null>(null);
  const [doc, setDoc] = useState<Presentation | null>(null);
  const [error, setError] = useState('');
  const [presenting, setPresenting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const remote = await loadSharedPresentation(params.token);
        if (cancelled) return;
        setShared(remote);
        setDoc(migratePresentation({ ...remote.document, title: remote.title }));
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'This link is invalid or no longer shared.');
      }
    })();
    return () => { cancelled = true; };
  }, [params.token]);

  if (error) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <p className="text-sm text-red-600" role="alert">{error}</p>
        <Link href="/" className="mt-4 inline-block text-sm underline underline-offset-4">Back to R1 University</Link>
      </div>
    );
  }
  if (!shared || !doc) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16" aria-live="polite">
        <div className="h-8 w-64 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
        <div className="mt-4 h-64 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />
      </div>
    );
  }

  const slideCount = doc.slides.length;
  const elementCount = doc.slides.reduce((n, s) => n + s.elements.length, 0);

  return (
    <PresentationStoreProvider initial={doc} readOnly>
      <div className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-4 px-4 py-8">
        <header className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-bold tracking-tight">{shared.title}</h1>
            <p className="text-xs text-slate-500">
              Shared presentation · {slideCount} slide{slideCount === 1 ? '' : 's'} · {elementCount} elements
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              requestFullscreenBestEffort();
              setPresenting(true);
            }}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
          >
            Present
          </button>
          {shared.role === 'edit' && (
            <Link
              href={`/presentations/${shared.id}?token=${encodeURIComponent(params.token)}`}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold transition-colors hover:bg-slate-100 dark:border-slate-800 dark:hover:bg-slate-800"
            >
              Open in Studio
            </Link>
          )}
        </header>
        {canComment(shared.role) && (
          <section aria-label="Comments" className="rounded-xl border border-slate-200 dark:border-slate-800">
            <CommentsPanel presentationId={shared.id} token={params.token} mode="shared" role={shared.role} />
          </section>
        )}
        {presenting && <PresentationMode onExit={() => setPresenting(false)} />}
      </div>
    </PresentationStoreProvider>
  );
}
