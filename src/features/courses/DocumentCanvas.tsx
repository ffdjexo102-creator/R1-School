// ─── R1 Course Generator: direct visual editing ─────────────────────────────
// The shared editing model behind all four modes:
//
//   HTML source → rendered content → double-click text → inline edit →
//   update canonical HTML → rerender
//
// What this deliberately does NOT do: keep a second copy of the text. There is
// no shadow model, no "pending edits" buffer, no localStorage copy. When the
// learner commits, the edit is written back into the canonical HTML through
// the store's single write path, and the component re-renders from that same
// string. A reload therefore shows exactly what was on screen.
//
// While an edit is open the block is a real `contentEditable` element seeded
// from the canonical text. That is a transient editing surface, not a
// persistent representation: on commit or cancel the element is replaced by
// the rendered canonical markup again.
//
// ── Direction ───────────────────────────────────────────────────────────────
// The rendered document gets its OWN direction, derived from the language the
// document was generated in, and it is applied structurally:
//   • `dir` + `lang` on the <article>, so every descendant inherits the
//     paragraph direction, list markers, table alignment and punctuation order.
//   • The editor surface and the page controls keep the *interface* direction,
//     so a learner reading an English UI can still edit an Arabic document.
// Detection prefers the declared output language and falls back to sniffing
// Arabic script in the HTML, because a document can arrive from a restored
// session whose meta is missing.

'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { blockIndexAt, editableBlocksIn, pageBreaksIn } from '@/lib/courses/source-edit';
import { useCourse } from './store';
import { useI18n } from '@/lib/i18n/provider';
import { detectContentDir } from '@/lib/i18n/direction';
import { dirForOutputLanguage } from '@/lib/courses/options';
import { cn } from '@/lib/utils';

export interface DocumentCanvasProps {
  /** Overridable so a caller can save somewhere other than the store. */
  onEdit?: (index: number, text: string) => void;
  className?: string;
  /** Exam page navigation is shown only for documents that declare pages. */
  showPageNav?: boolean;
}

/** `lang` attribute for the rendered article, or undefined when unknown. */
function langOf(meta: { language?: unknown } | undefined): string | undefined {
  const l = meta?.language;
  return typeof l === 'string' && l.length > 0 ? l : undefined;
}

export function DocumentCanvas({ onEdit, className, showPageNav = true }: DocumentCanvasProps) {
  const { doc, editBlock, lastEdit, undo, redo, canUndo, canRedo, mode, state } = useCourse();
  const { t, isRtl: uiIsRtl, formatNumber } = useI18n();
  const generating = state.generating[mode];
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [editing, setEditing] = useState<{ index: number; text: string } | null>(null);
  const [page, setPage] = useState(1);

  const html = doc?.html ?? '';
  const pageCount = pageBreaksIn(html) + 1;

  /**
   * Document direction. The declared output language is authoritative; the
   * HTML scan is the fallback for documents restored without meta. `useMemo`
   * because this runs a regex over the whole document, and it must only re-run
   * when the document actually changes — not on every render of an open edit.
   */
  const docDir = useMemo(
    () => detectContentDir(html, doc ? (langOf(doc.meta as never) ?? null) : null),
    [html, doc],
  );
  const docLang = doc ? langOf(doc.meta as never) : undefined;

  // A new document (or a mode switch) must not leave a stale editor open.
  useEffect(() => {
    setEditing(null);
    setPage(1);
  }, [doc?.id]);

  // Page navigation has to re-clamp when a multi-page document arrives or the
  // learner switches modes, or the indicator can point past the end.
  useEffect(() => {
    setPage((p) => Math.min(Math.max(1, p), pageCount));
  }, [pageCount]);

  const startEdit = useCallback(
    (index: number) => {
      const host = hostRef.current;
      if (!host) return;
      const blocks = editableBlocksIn(host);
      const block = blocks[index];
      if (!block) return;
      setEditing({ index, text: block.textContent ?? '' });
      // Put the caret in the element once it has become editable.
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>('[data-editing-block="true"]');
        el?.focus();
      });
    },
    [],
  );

  const onDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const host = hostRef.current;
      if (!host) return;
      const index = blockIndexAt(host, e.target as Node);
      if (index >= 0) startEdit(index);
    },
    [startEdit],
  );

  const commit = useCallback(() => {
    if (!editing) return;
    const text = editing.text;
    setEditing(null);
    if (onEdit) onEdit(editing.index, text);
    else editBlock(editing.index, text);
  }, [editBlock, editing, onEdit]);

  const cancel = useCallback(() => setEditing(null), []);

  const onEditingKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancel();
        return;
      }
      // Ctrl/Cmd+Enter commits, matching the Studio's Run/Apply habit.
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        e.stopPropagation();
        commit();
      }
    },
    [cancel, commit],
  );

  if (!doc) {
    // Quiet empty / loading states in the R1 ledger language: a hairline
    // entry, never a dashed card. While the active mode is generating, a
    // skeleton holds the canvas so the layout does not jump when the
    // document lands.
    return (
      <div className={cn('flex h-full min-h-0 flex-col', className)}>
        <div className="flex h-8 shrink-0 items-center gap-2 border-b border-[var(--color-border)] px-3">
          <span className="min-w-0 truncate text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]">
            {t('courses.title')}
          </span>
          {generating && (
            <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-[var(--color-text-secondary)]" role="status">
              <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--color-warning)] motion-reduce:animate-none" />
              {t('courses.working')}
            </span>
          )}
        </div>
        {generating ? (
          <div className="min-h-0 flex-1 overflow-hidden p-4" data-testid="course-canvas-loading" aria-live="polite" aria-label={t('courses.working')}>
            <div className="mx-auto max-w-[74ch] space-y-3 border-t border-[var(--color-border)] pt-6" aria-hidden="true">
              <div className="h-5 w-1/2 rounded bg-[var(--color-background-surface)] animate-pulse" />
              <div className="h-3 w-full rounded bg-[var(--color-background-surface)] animate-pulse" />
              <div className="h-3 w-11/12 rounded bg-[var(--color-background-surface)] animate-pulse" />
              <div className="h-3 w-4/5 rounded bg-[var(--color-background-surface)] animate-pulse" />
              <div className="h-3 w-2/3 rounded bg-[var(--color-background-surface)] animate-pulse" />
            </div>
          </div>
        ) : (
          <div
            className="flex min-h-0 flex-1 items-center justify-center p-8"
            data-testid="course-canvas-empty"
          >
            <div className="w-full max-w-md border-t border-[var(--color-border)] py-6 text-center">
              <p className="r1-display text-[17px] text-[var(--color-text-primary)]">{t('courses.nothingYet')}</p>
              <p className="mx-auto mt-1 max-w-[46ch] text-xs leading-relaxed text-[var(--color-text-secondary)]">
                {t('courses.emptyHint', { mode: t(`courses.mode.${mode}` as const) })}
              </p>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={cn('flex h-full min-h-0 flex-col', className)} data-testid="course-canvas">
      {/* Document toolbar — chrome, so it follows the INTERFACE direction even
          when the document below it is right-to-left. On a phone the title
          takes its own line and the actions wrap beneath it, so a 44px-tall
          undo button is not squeezed against a truncated title. */}
      <div className="flex h-auto shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-[var(--color-border)] px-3 py-1.5 md:h-8 md:flex-nowrap md:py-0">
        <span className="min-w-0 w-full truncate text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--color-text-secondary)] md:w-auto">
          {doc.title}
        </span>
        <span className="shrink-0 font-mono text-[10px] text-[var(--color-text-secondary)]">
          {t('courses.revision', { version: formatNumber(doc.documentVersion) })}
        </span>
        <span className="ms-auto flex items-center gap-1">
          <button
            type="button"
            onClick={undo}
            disabled={!canUndo}
            className="rounded px-2 py-1 text-[12px] text-[var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)] hover:text-[var(--color-text-primary)] disabled:opacity-40 md:px-1.5 md:py-0.5 md:text-[11px]"
          >
            {t('courses.undo')}
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!canRedo}
            className="rounded px-2 py-1 text-[12px] text-[var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)] hover:text-[var(--color-text-primary)] disabled:opacity-40 md:px-1.5 md:py-0.5 md:text-[11px]"
          >
            {t('courses.redo')}
          </button>
          {showPageNav && pageCount > 1 && (
            <span className="ms-1.5 flex items-center gap-1 text-[12px] text-[var(--color-text-secondary)] md:ms-2 md:text-[11px]">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                aria-label={t('courses.previousPage')}
                className="rounded px-1.5 py-1 hover:bg-[var(--color-overlay-hover)] disabled:opacity-40 md:px-1 md:py-0.5"
              >
                <span aria-hidden>{uiIsRtl ? '→' : '←'}</span>
              </button>
              <span className="font-mono" data-testid="course-page-indicator">
                {t('courses.pageOf', {
                  current: formatNumber(page),
                  total: formatNumber(pageCount),
                })}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                disabled={page >= pageCount}
                aria-label={t('courses.nextPage')}
                className="rounded px-1.5 py-1 hover:bg-[var(--color-overlay-hover)] disabled:opacity-40 md:px-1 md:py-0.5"
              >
                <span aria-hidden>{uiIsRtl ? '←' : '→'}</span>
              </button>
            </span>
          )}
        </span>
      </div>

      {lastEdit && (
        <p
          className={cn(
            'shrink-0 border-b px-3 py-1 text-[11px]',
            lastEdit.ok
              ? 'border-[var(--color-border-success)] bg-[var(--color-success-muted)] text-[var(--color-on-success-muted)]'
              : 'border-[var(--color-border-error)] bg-[var(--color-error-muted)] text-[var(--color-on-error-muted)]',
          )}
          data-testid="course-edit-status"
          role="status"
        >
          {t(lastEdit.key, lastEdit.values)}
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--color-background-surface)] p-4 sm:p-5">
        {/* The document itself carries its own direction and language. */}
        <article
          ref={hostRef}
          onDoubleClick={onDoubleClick}
          data-testid="course-document"
          data-mode={doc.mode}
          data-dir={docDir}
          dir={docDir}
          lang={docLang}
          // The canonical HTML, sanitized on every write. This is the same
          // string the store holds and the exporter reads.
          dangerouslySetInnerHTML={{ __html: html }}
          className="course-document mx-auto max-w-[74ch] rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-card)] px-5 py-6 sm:px-8 sm:py-8"
        />
        {editing && (
          <InlineEditor
            value={editing.text}
            dir={docDir}
            onChange={(t) => setEditing({ ...editing, text: t })}
            onCommit={commit}
            onCancel={cancel}
            onKeyDown={onEditingKeyDown}
          />
        )}
      </div>
    </div>
  );
}

/**
 * The transient editing surface. It holds the in-progress text only, and only
 * for as long as one block is open. It inherits the document's direction so an
 * Arabic block is edited right-to-left rather than jumping to the left edge.
 */
function InlineEditor({
  value,
  dir,
  onChange,
  onCommit,
  onCancel,
  onKeyDown,
}: {
  value: string;
  dir: 'rtl' | 'ltr';
  onChange: (text: string) => void;
  onCommit: () => void;
  onCancel: () => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    // Select the whole block so typing replaces it, which is what a
    // double-click implies.
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }, []);

  return (
    <div
      className="mx-auto mt-3 max-w-[74ch] rounded-[var(--radius-element,8px)] border-2 border-[var(--color-accent)] bg-[var(--color-background-card)] p-3"
      data-testid="course-inline-editor"
    >
      <label
        className="mb-1 block text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]"
        htmlFor="course-inline-text"
      >
        {t('courses.editing')}
      </label>
      <div
        id="course-inline-text"
        ref={ref}
        data-editing-block="true"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={t('courses.editBlock')}
        dir={dir}
        onInput={(e) => onChange(e.currentTarget.textContent ?? '')}
        onKeyDown={onKeyDown}
        onBlur={onCommit}
        className="min-h-[3rem] whitespace-pre-wrap rounded-[var(--radius-element,8px)] border border-[var(--color-border-control)] bg-[var(--color-background-surface)] px-2 py-1.5 text-sm text-[var(--color-text-primary)] outline-none focus:border-[var(--color-accent)]"
      >
        {value}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onCommit}
          data-testid="course-inline-save"
          className="rounded-[var(--radius-element,8px)] bg-[var(--color-accent)] px-2.5 py-1 text-[12px] font-semibold text-[var(--color-on-accent)] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
        >
          {t('courses.saveToDocument')}
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onCancel}
          data-testid="course-inline-cancel"
          className="rounded-[var(--radius-element,8px)] border border-[var(--color-border)] px-2.5 py-1 text-[12px] font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
        >
          {t('common.cancel')}
        </button>
        <span className="text-[11px] text-[var(--color-text-secondary)]">{t('courses.editCancelHint')}</span>
      </div>
    </div>
  );
}

export { dirForOutputLanguage };