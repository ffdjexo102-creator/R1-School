// ─── R1 Presentation Studio: Coding Mode activity bar ─────────────────────────
// The narrow vertical rail on the left of the IDE workspace. Icon-only, one
// active view at a time, 32px hit targets — the density contract in
// editor-ui.tsx applies here too, so this reads as a control strip rather than
// a row of buttons.

'use client';

import React from 'react';
import { Bug, Eye, Files, Search, Sparkles, Code } from 'lucide-react';
import { cn } from '@/lib/utils';

export type ActivityView = 'explorer' | 'search' | 'source' | 'preview' | 'ai';

// 'ai' is a request, not a sidebar view: the agent is docked on the RIGHT by the
// Studio shell (as in slide mode), so selecting it asks the shell to open that
// dock instead of rendering a panel in this rail.

export interface ActivityBarProps {
  view: ActivityView;
  onChange: (view: ActivityView) => void;
  /** Real counts only: live error and warning totals for the Problems badge. */
  errorCount: number;
  warningCount: number;
  /** True while a run preview is live, so the Preview entry reads as active. */
  running: boolean;
}

const ITEMS: { id: ActivityView; label: string; keys: string; Icon: typeof Files }[] = [
  { id: 'explorer', label: 'Explorer', keys: 'Ctrl+B', Icon: Files },
  { id: 'search', label: 'Search in source', keys: 'Ctrl+Shift+F', Icon: Search },
  { id: 'source', label: 'Slide source', keys: '', Icon: Code },
  { id: 'preview', label: 'Live preview', keys: 'Ctrl+Alt+P', Icon: Eye },
  { id: 'ai', label: 'AI agent', keys: '', Icon: Sparkles },
];

export function ActivityBar({ view, onChange, errorCount, warningCount, running }: ActivityBarProps) {
  return (
    <div
      role="tablist"
      aria-label="Coding Mode views"
      aria-orientation="vertical"
      data-testid="ide-activity-bar"
      className="flex w-11 shrink-0 flex-col items-center gap-0.5 border-e border-[var(--color-border)] bg-[var(--color-background-card)] py-1.5"
    >
      {ITEMS.map(({ id, label, keys, Icon }) => {
        const active = view === id;
        const badge = id === 'source' ? errorCount + warningCount : 0;
        const tone =
          id === 'source' && errorCount > 0
            ? 'bg-[var(--color-error)] text-[var(--color-on-error)]'
            : id === 'source' && warningCount > 0
              ? 'bg-[var(--color-warning)] text-[var(--color-on-warning)]'
              : 'bg-[var(--color-background-surface)] text-[var(--color-text-secondary)]';
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={label}
            title={keys ? `${label} (${keys})` : label}
            data-testid={`ide-activity-${id}`}
            data-active={active}
            onClick={() => onChange(id)}
            className={cn(
              'relative flex h-8 w-8 items-center justify-center rounded-[5px] transition-colors',
              active
                ? 'bg-[var(--color-background-surface)] text-[var(--color-text-primary)] shadow-[var(--shadow-low)] ring-1 ring-[var(--color-border)]'
                : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)]',
            )}
          >
            <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden />
            {id === 'preview' && running && (
              <span
                aria-hidden
                className="absolute end-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-[var(--color-accent)]"
              />
            )}
            {badge > 0 && (
              <span
                aria-hidden
                className={cn(
                  'absolute -end-0.5 -top-0.5 min-w-[14px] rounded-full px-1 text-[9px] font-semibold leading-[14px] text-center',
                  tone,
                )}
              >
                {badge > 99 ? '99+' : badge}
              </span>
            )}
          </button>
        );
      })}

      <div className="mt-auto flex flex-col items-center gap-1 pb-0.5">
        {errorCount > 0 && (
          <span
            title={`${errorCount} problem${errorCount === 1 ? '' : 's'}`}
            aria-label={`${errorCount} problems`}
            data-testid="ide-activity-problems"
            className="text-[var(--color-error)]"
          >
            <Bug className="h-4 w-4" strokeWidth={1.75} aria-hidden />
          </span>
        )}
      </div>
    </div>
  );
}
