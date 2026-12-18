// R1 Presentation Studio: PUBLIC presentation viewer �������������������
// The dedicated, distraction-free surface a link holder lands on.
//
// It is NOT a preview, NOT a screenshot and NOT a second renderer: it draws
// the deck through the very same `SlideStage` (elements, authored slide
// source, animations, transitions) and navigates through the very same
// `useDeckPlayback` lifecycle as the Studio's Present Mode.
//
// What it deliberately does NOT show: the editor chrome, the AI agent, the
// account menus, the owner identity, or anything else that belongs to the
// workspace. A link holder sees a presentation and nothing else.

'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PresentationStoreProvider, usePresentationStore } from './store';
import { SlideStage } from './PresentationStage';
import { useDeckPlayback, usePrefersReducedMotion } from './useDeckPlayback';
import { exitFullscreenBestEffort, requestFullscreenBestEffort } from './fullscreen';
import { CommentsPanel } from './SharePanels';
import { canComment } from '@/lib/presentations/sharing';
import type { SharedRole } from '@/lib/presentations/client';
import type { Presentation } from '@/lib/presentations/schema';
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, MessageSquare } from 'lucide-react';

export interface PublicPresentationViewerProps {
  /** The shared document, already stripped of the secret and the owner id. */
  doc: Presentation;
  /** Deck title (shown in the header and used for the document title). */
  title: string;
  /** What the link holder may do (view / comment / edit). */
  role?: SharedRole;
  /** Id of the shared presentation (comments + "open in studio"). */
  presentationId?: string;
  /** The public secret, needed by the comment endpoints. */
  token?: string;
}

function Viewer({ title, role, presentationId, token }: Omit<PublicPresentationViewerProps, 'doc'>) {
  const { doc } = usePresentationStore();
  const reduced = usePrefersReducedMotion();
  const { model, plan, advance, retreat, goTo, leaving, slides } = useDeckPlayback(doc, reduced);
  const [fullscreen, setFullscreen] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // Mirror the browser's fullscreen state (the user can also leave it with
  // the browser's own Escape / F11).
  useEffect(() => {
    const onChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    onChange();
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) exitFullscreenBestEffort();
    else requestFullscreenBestEffort(rootRef.current ?? document.documentElement);
  }, []);

  // Keyboard navigation. Escape leaves fullscreen (it never navigates away
  // from the deck: a shared link has nowhere to go back to).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      switch (e.key) {
        case 'Escape':
          if (document.fullscreenElement) {
            e.preventDefault();
            exitFullscreenBestEffort();
          }
          return;
        case 'ArrowRight':
        case 'PageDown':
        case ' ':
        case 'Spacebar':
        case 'Enter':
          e.preventDefault();
          advance();
          return;
        case 'ArrowLeft':
        case 'PageUp':
          e.preventDefault();
          retreat();
          return;
        case 'Home':
          e.preventDefault();
          goTo(0, 0);
          return;
        case 'End':
          e.preventDefault();
          goTo(slides.length - 1, plan.total);
          return;
        case 'f':
        case 'F':
          e.preventDefault();
          toggleFullscreen();
          return;
        default:
          return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [advance, retreat, goTo, slides.length, plan.total, toggleFullscreen]);

  const total = model.total;
  const position = model.position;
  const progress = total > 0 ? (position / total) * 100 : 0;
  const discussable = !!role && !!token && !!presentationId && canComment(role);

  return (
    <div
      ref={rootRef}
      className="flex h-dvh w-full flex-col bg-[var(--color-background-body)] text-[var(--color-text-primary)]"
      data-testid="public-presentation-viewer"
      data-slide={position}
    >
      <p className="sr-only" role="status" aria-live="polite" data-testid="public-announcement">
        {`Slide ${position} of ${total}`}
      </p>

      {/* Stage: the deck itself, scaled to the viewport (1280x720 preserved). */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center p-3 sm:p-6">
        <button
          type="button"
          className="flex h-full w-full cursor-default items-center justify-center overflow-hidden rounded-lg bg-white/0 text-start"
          onClick={advance}
          aria-label="Presentation stage - activate for the next slide"
          data-testid="public-stage"
        >
          {model.slide ? (
            <SlideStage slideId={model.slide.id} reduced={reduced} step={model.buildStep} leaving={leaving} />
          ) : (
            <p className="text-sm text-[var(--color-text-secondary)]">This presentation has no visible slides.</p>
          )}
        </button>

        {/* Navigation arrows (hidden until hover on pointer devices). */}
        <button
          type="button"
          onClick={retreat}
          disabled={position <= 1 && model.buildStep <= 0}
          aria-label="Previous slide"
          data-testid="public-prev"
          className="absolute start-2 top-1/2 -translate-y-1/2 rounded-full border border-[var(--color-border)] bg-[var(--color-background-card)] p-2 text-[var(--color-text-primary)] opacity-0 shadow-[var(--shadow-low)] transition-opacity hover:bg-[var(--color-background-hover)] focus-visible:opacity-100 disabled:pointer-events-none disabled:opacity-0 sm:opacity-75 sm:hover:opacity-100"
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={advance}
          disabled={position >= total && model.buildStep >= plan.total}
          aria-label="Next slide"
          data-testid="public-next"
          className="absolute end-2 top-1/2 -translate-y-1/2 rounded-full border border-[var(--color-border)] bg-[var(--color-background-card)] p-2 text-[var(--color-text-primary)] opacity-0 shadow-[var(--shadow-low)] transition-opacity hover:bg-[var(--color-background-hover)] focus-visible:opacity-100 disabled:pointer-events-none disabled:opacity-0 sm:opacity-75 sm:hover:opacity-100"
        >
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      </div>

      {/* Controls */}
      <div className="shrink-0 border-t border-[var(--color-border)] bg-[var(--color-background-card)] px-3 py-2">
        <div className="mx-auto flex max-w-5xl items-center gap-3">
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-[var(--color-text-primary)]" data-testid="public-title">
            {title}
          </span>
          {discussable && (
            <button
              type="button"
              onClick={() => setShowComments((v) => !v)}
              aria-expanded={showComments}
              aria-label="Comments"
              data-testid="public-comments-toggle"
              className="rounded-[var(--radius-element,6px)] p-1.5 text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)]"
            >
              <MessageSquare size={16} aria-hidden="true" />
            </button>
          )}
          <span
            className="shrink-0 tabular-nums text-xs text-[var(--color-text-secondary)]"
            data-testid="public-counter"
            aria-label={`Slide ${position} of ${total}`}
          >
            {position} / {total}
          </span>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={fullscreen ? 'Leave fullscreen' : 'Enter fullscreen'}
            data-testid="public-fullscreen"
            className="rounded-[var(--radius-element,6px)] p-1.5 text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)]"
          >
            {fullscreen ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
          </button>
        </div>
        <div className="mx-auto mt-1.5 h-0.5 max-w-5xl overflow-hidden rounded-full bg-[var(--color-border)]">
          <div
            className="h-full bg-[var(--color-accent)] transition-[width] duration-300"
            style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
            data-testid="public-progress"
          />
        </div>
      </div>

      {discussable && showComments && (
        <section
          className="max-h-[40dvh] shrink-0 overflow-y-auto border-t border-[var(--color-border)] bg-[var(--color-background-surface)]"
          aria-label="Comments"
          data-testid="public-comments"
        >
          <CommentsPanel
            presentationId={presentationId as string}
            token={token}
            mode="shared"
            role={role as SharedRole}
          />
        </section>
      )}
    </div>
  );
}

/**
 * The public viewer. Wrapped in the read-only store provider so the stage
 * renders through the exact same document pipeline as Present Mode.
 */
export function PublicPresentationViewer({ doc, title, role, presentationId, token }: PublicPresentationViewerProps) {
  return (
    <PresentationStoreProvider initial={doc} readOnly>
      <Viewer title={title} role={role} presentationId={presentationId} token={token} />
    </PresentationStoreProvider>
  );
}
