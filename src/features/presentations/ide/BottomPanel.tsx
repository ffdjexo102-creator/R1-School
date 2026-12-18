// ─── R1 Presentation Studio: Coding Mode bottom panel ──────────────────────────
// Problems · Output · Preview
//
// Tabs are limited to what this Studio can actually do. There is no Console tab
// because a sandboxed frame is an opaque origin, so its console output cannot
// be read back without weakening the sandbox — a Console that showed nothing
// would be worse than no Console.
//
// There is no AI tab: the agent is docked on the RIGHT, exactly as it is in
// slide mode, so switching modes never moves the conversation. `AgentPanel` is
// therefore mounted once, by the Studio dock, in both modes.

'use client';

import React from 'react';
import { PreviewPanel } from './PreviewPanel';
import { cn } from '@/lib/utils';
import { SOURCE_FILES, type SourceDiagnostic, type SourceFile } from '@/lib/presentations/diagnostics';
import type { Slide } from '@/lib/presentations/schema';

export type BottomTab = 'problems' | 'output' | 'preview';

export interface OutputLine {
  id: number;
  at: number;
  text: string;
  tone: 'info' | 'error' | 'success';
}

export interface BottomPanelProps {
  tab: BottomTab;
  onTab: (tab: BottomTab) => void;
  diagnostics: SourceDiagnostic[];
  output: OutputLine[];
  slide: Slide | null;
  slideIndex: number;
  totalSlides: number;
  runDoc: string | null;
  running: boolean;
  onToggleRun: () => void;
  onReveal: (file: SourceFile, line: number, column: number) => void;
  errorCount: number;
  warningCount: number;
  className?: string;
}

const TABS: { id: BottomTab; label: string }[] = [
  { id: 'problems', label: 'Problems' },
  { id: 'output', label: 'Output' },
  { id: 'preview', label: 'Preview' },
];

function ProblemRow({ d, onReveal }: { d: SourceDiagnostic; onReveal: () => void }) {
  const canJump = d.precise;
  return (
    <li>
      <button
        type="button"
        onClick={onReveal}
        disabled={!canJump}
        title={canJump ? 'Go to location' : 'No measured position for this problem'}
        data-testid="ide-problem"
        data-file={d.file}
        data-line={d.line}
        data-precise={d.precise}
        className={cn(
          'flex w-full items-start gap-2 rounded-[5px] px-2 py-1 text-start transition-colors',
          canJump ? 'cursor-pointer hover:bg-[var(--color-background-hover)]' : 'cursor-default',
        )}
      >
        <span
          aria-hidden
          className={cn(
            'mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full',
            d.severity === 'error' ? 'bg-[var(--color-error)]' : 'bg-[var(--color-warning)]',
          )}
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-1.5">
            <span
              className={cn(
                'text-[10px] font-semibold uppercase tracking-[0.08em]',
                d.severity === 'error'
                  ? 'text-[var(--color-error)]'
                  : 'text-[var(--color-warning)]',
              )}
            >
              {d.file.toUpperCase()}
            </span>
            {/* A line number is shown only when one was actually measured. */}
            {d.precise ? (
              <span className="font-mono text-[10px] text-[var(--color-text-secondary)]">
                Line {d.line}:{d.column}
              </span>
            ) : null}
            <span className="text-[10px] text-[var(--color-text-disabled)]">{SOURCE_FILES[d.file]}</span>
          </span>
          <span className="mt-0.5 block text-[12px] leading-snug text-[var(--color-text-primary)]">
            {d.message}
          </span>
        </span>
      </button>
    </li>
  );
}

export function BottomPanel({
  tab,
  onTab,
  diagnostics,
  output,
  slide,
  slideIndex,
  totalSlides,
  runDoc,
  running,
  onToggleRun,
  onReveal,
  errorCount,
  warningCount,
  className,
}: BottomPanelProps) {
  return (
    <div
      className={cn('flex h-full min-h-0 flex-col bg-[var(--color-background-card)]', className)}
      data-testid="ide-bottom-panel"
    >
      <div
        role="tablist"
        aria-label="Coding Mode panels"
        className="flex h-8 shrink-0 items-stretch gap-0 border-b border-[var(--color-border)] px-1.5"
      >
        {TABS.map((t) => {
          const active = tab === t.id;
          const badge = t.id === 'problems' ? errorCount + warningCount : 0;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`ide-bottom-body-${t.id}`}
              data-testid={`ide-bottom-tab-${t.id}`}
              onClick={() => onTab(t.id)}
              className={cn(
                'relative flex items-center gap-1.5 px-2 text-[11px] font-medium transition-colors',
                active
                  ? 'text-[var(--color-text-primary)]'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]',
              )}
            >
              {t.label}
              {badge > 0 && (
                <span
                  className={cn(
                    'rounded-full px-1 text-[9px] font-semibold leading-[14px]',
                    errorCount > 0
                      ? 'bg-[var(--color-error-muted)] text-[var(--color-on-error-muted)]'
                      : 'bg-[var(--color-warning-muted)] text-[var(--color-on-warning-muted)]',
                  )}
                >
                  {badge}
                </span>
              )}
              {active && (
                <span
                  aria-hidden
                  className="absolute inset-x-1 bottom-0 h-0.5 rounded-t bg-[var(--color-accent)]"
                />
              )}
            </button>
          );
        })}
      </div>

      <div
        id="ide-bottom-body-problems"
        role="tabpanel"
        aria-label="Problems"
        hidden={tab !== 'problems'}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        {diagnostics.length === 0 ? (
          <p className="px-3 py-2.5 text-[12px] text-[var(--color-text-secondary)]">
            No problems in the current slide source.
          </p>
        ) : (
          <ul className="space-y-0.5 p-1.5" data-testid="ide-problem-list">
            {diagnostics.map((d) => (
              <ProblemRow key={d.id} d={d} onReveal={() => onReveal(d.file, d.line, d.column)} />
            ))}
          </ul>
        )}
      </div>

      <div
        id="ide-bottom-body-output"
        role="tabpanel"
        aria-label="Output"
        hidden={tab !== 'output'}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2"
      >
        {output.length === 0 ? (
          <p className="text-[12px] text-[var(--color-text-secondary)]">
            Apply, validation and save events for this session appear here.
          </p>
        ) : (
          <ul
            className="space-y-0.5 font-mono text-[11px] leading-relaxed"
            data-testid="ide-output-list"
          >
            {output.map((line) => (
              <li
                key={line.id}
                className={cn(
                  'flex gap-2',
                  line.tone === 'error'
                    ? 'text-[var(--color-error)]'
                    : line.tone === 'success'
                      ? 'text-[var(--color-success)]'
                      : 'text-[var(--color-text-secondary)]',
                )}
              >
                <span className="shrink-0 text-[var(--color-text-disabled)]">
                  {new Date(line.at).toLocaleTimeString([], { hour12: false })}
                </span>
                <span className="min-w-0 break-words">{line.text}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div
        id="ide-bottom-body-preview"
        role="tabpanel"
        aria-label="Run preview"
        hidden={tab !== 'preview'}
        className="min-h-0 flex-1 overflow-hidden"
      >
        <PreviewPanel
          slide={slide}
          slideIndex={slideIndex}
          totalSlides={totalSlides}
          runDoc={runDoc}
          running={running}
          onToggleRun={onToggleRun}
          dense
        />
      </div>
    </div>
  );
}
