// ─── R1 Presentation Studio: presentation source explorer ─────────────────────
// An Explorer for the actual data model, not a simulated filesystem.
//
// The tree is derived from the canonical document on every render — there is no
// second index, no file registry, and nothing to sync. A slide folder lists the
// three fields of `slide.source` as virtual files; the same object the editor
// writes. Deck-level `story` fields and element-level custom-code blocks are
// exposed because they are real stored state, and nothing else is invented: no
// sizes, no modified dates, no "unsaved" claim beyond the editor's own buffer.

'use client';

import React, { useState } from 'react';
import { ChevronRight, FileCode2, Files, Palette, Layers, TriangleAlert } from 'lucide-react';
import { usePresentationStore } from '../store';
import { cn } from '@/lib/utils';
import { SOURCE_FILES, type SourceFile } from '@/lib/presentations/diagnostics';
import { SOURCE_FILE_ORDER } from './coding-buffer';

export interface ExplorerProps {
  activeSlideId: string | null;
  activeFile: SourceFile;
  onOpenFile: (slideId: string, file: SourceFile) => void;
  isDirty: (slideId: string) => boolean;
}

function TreeRow({
  depth,
  label,
  icon,
  active,
  dirty,
  expanded,
  onClick,
  onToggle,
  testId,
  muted,
  title,
  value,
}: {
  depth: number;
  label: string;
  icon?: React.ReactNode;
  active?: boolean;
  dirty?: boolean;
  expanded?: boolean;
  onClick?: () => void;
  onToggle?: () => void;
  testId?: string;
  muted?: boolean;
  title?: string;
  /** Shown beside a read-only label. Real stored text, or omitted. */
  value?: string;
}) {
  const pad = 6 + depth * 12;
  return (
    <div
      className="flex h-[22px] items-center gap-1 pe-1 text-[12px] leading-none"
      style={{ paddingLeft: pad }}
      title={title}
      data-testid={testId}
      data-active={active ? 'true' : undefined}
    >
      {onToggle ? (
        <button
          type="button"
          onClick={onToggle}
          aria-label={`${expanded ? 'Collapse' : 'Expand'} ${label}`}
          className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] text-[var(--color-text-secondary)] hover:bg-[var(--color-background-hover)]"
        >
          <ChevronRight
            className={cn('h-3 w-3 transition-transform', expanded && 'rotate-90')}
            strokeWidth={2}
            aria-hidden
          />
        </button>
      ) : (
        <span className="h-4 w-4 shrink-0" aria-hidden />
      )}
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          aria-current={active ? 'true' : undefined}
          className={cn(
            'flex min-w-0 flex-1 items-center gap-1.5 rounded-[4px] py-0.5 pe-1.5 text-start transition-colors',
            active
              ? 'bg-[var(--color-accent-muted)] text-[var(--color-accent)]'
              : 'text-[var(--color-text-primary)] hover:bg-[var(--color-background-hover)]',
            muted && 'text-[var(--color-text-disabled)]',
          )}
        >
          {icon}
          <span className="truncate">{label}</span>
          {dirty && (
            <span
              aria-label="unsaved changes"
              data-testid="explorer-dirty"
              className="ms-auto h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-warning)]"
            />
          )}
        </button>
      ) : (
        <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
          {icon}
          <span className="shrink-0 font-medium uppercase tracking-[0.08em] text-[var(--color-text-secondary)]">
            {label}
          </span>
          {value !== undefined && (
            <span className="min-w-0 flex-1 truncate text-[11px] text-[var(--color-text-secondary)]">
              {value}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export function Explorer({ activeSlideId, activeFile, onOpenFile, isDirty }: ExplorerProps) {
  const { doc, select } = usePresentationStore();
  const [openSlides, setOpenSlides] = useState<Record<string, boolean>>({});
  const [openDeck, setOpenDeck] = useState(true);

  const toggle = (id: string) =>
    setOpenSlides((prev) => ({ ...prev, [id]: prev[id] === undefined ? true : !prev[id] }));

  const storyFields = Object.entries(doc.story ?? {});
  const blocks = doc.slides.flatMap((s) =>
    s.elements
      .filter((e) => e.kind === 'html' && e.code)
      .map((e) => ({ slideId: s.id, slideName: s.name || 'Untitled', elementId: e.id })),
  );

  return (
    <div
      className="flex h-full min-h-0 flex-col bg-[var(--color-background-card)]"
      data-testid="ide-explorer"
      aria-label="Presentation source"
    >
      <div className="flex h-8 shrink-0 items-center gap-1.5 border-b border-[var(--color-border)] px-2.5">
        <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-secondary)]">
          Presentation
        </span>
      </div>
      <div
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1"
        role="tree"
        aria-label="Presentation source tree"
      >
        <TreeRow
          depth={0}
          label="Slides"
          icon={
            <Files className="h-3.5 w-3.5 shrink-0 text-[var(--color-text-disabled)]" strokeWidth={1.75} aria-hidden />
          }
          expanded
          testId="explorer-slides"
        />
        {doc.slides.map((slide, i) => {
          const open =
            openSlides[slide.id] === undefined
              ? slide.id === activeSlideId
              : openSlides[slide.id];
          const isActive = slide.id === activeSlideId;
          return (
            <div key={slide.id}>
              <TreeRow
                depth={1}
                label={`${String(i + 1).padStart(2, '0')} ${slide.name || 'Untitled'}`}
                expanded={open}
                onToggle={() => toggle(slide.id)}
                onClick={() => select({ slideId: slide.id, elementIds: [] })}
                active={isActive}
                dirty={isDirty(slide.id)}
                testId={`explorer-slide-${i + 1}`}
                title={slide.name || 'Untitled slide'}
              />
              {open && (
                <div role="group">
                  {SOURCE_FILE_ORDER.map((f) => (
                    <TreeRow
                      key={f}
                      depth={2}
                      label={SOURCE_FILES[f]}
                      icon={
                        <FileCode2
                          className={cn(
                            'h-3.5 w-3.5 shrink-0',
                            isActive && activeFile === f
                              ? 'text-[var(--color-accent)]'
                              : 'text-[var(--color-text-disabled)]',
                          )}
                          strokeWidth={1.75}
                          aria-hidden
                        />
                      }
                      onClick={() => onOpenFile(slide.id, f)}
                      active={isActive && activeFile === f}
                      testId={`explorer-file-${i + 1}-${f}`}
                    />
                  ))}
                  {slide.source === undefined && (
                    <div
                      className="flex items-center gap-1 py-0.5 text-[11px] text-[var(--color-warning)]"
                      style={{ paddingLeft: 30 }}
                      data-testid="explorer-native-only"
                    >
                      <TriangleAlert className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden />
                      native elements only
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {storyFields.length > 0 && (
          <>
            <div className="mt-1 border-t border-[var(--color-border)] pt-1" />
            <TreeRow
              depth={0}
              label="Story"
              icon={
                <Palette className="h-3.5 w-3.5 shrink-0 text-[var(--color-text-disabled)]" strokeWidth={1.75} aria-hidden />
              }
              expanded={openDeck}
              onToggle={() => setOpenDeck((v) => !v)}
              testId="explorer-story"
            />
            {openDeck &&
              storyFields.map(([key, value]) => (
                <TreeRow
                  key={key}
                  depth={1}
                  label={key}
                  muted={!String(value ?? '').trim()}
                  title={String(value ?? '') || 'empty'}
                  value={String(value ?? '').trim() || '—'}
                  testId={`explorer-story-${key}`}
                />
              ))}
          </>
        )}

        {blocks.length > 0 && (
          <>
            <div className="mt-1 border-t border-[var(--color-border)] pt-1" />
            <TreeRow
              depth={0}
              label="Element blocks"
              icon={
                <Layers className="h-3.5 w-3.5 shrink-0 text-[var(--color-text-disabled)]" strokeWidth={1.75} aria-hidden />
              }
              expanded
              testId="explorer-blocks"
            />
            {blocks.map((b) => (
              <TreeRow
                key={b.elementId}
                depth={1}
                label={`${b.slideName} · ${b.elementId}`}
                onClick={() => select({ slideId: b.slideId, elementIds: [b.elementId] })}
                testId={`explorer-block-${b.elementId}`}
                title="Element source block — edit it from Properties › Source"
              />
            ))}
          </>
        )}
      </div>
    </div>
  );
}
