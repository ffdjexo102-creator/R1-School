// ─── R1 Presentation Studio: Coding Mode status bar ────────────────────────────
// Every field is measured. Nothing here is a placeholder, an estimate, or a
// number invented to look complete: if the Studio does not know a value, the
// field is absent rather than faked.

'use client';

import React from 'react';
import { CircleAlert, CircleCheck, CloudUpload, Loader2, Save } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SOURCE_FILE_LANGUAGE } from '@/lib/presentations/diagnostics';
import type { CursorPosition } from './CodeEditor';

export type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

export interface StatusBarProps {
  slideNumber: number;
  slideTotal: number;
  slideName: string;
  file: string;
  sourceVersion: number | null;
  /** The active file's text, used to report its real encoding. */
  activeText: string;
  tabSize: number;
  cursor: CursorPosition | null;
  errorCount: number;
  warningCount: number;
  dirty: boolean;
  blocked: boolean;
  conflict: boolean;
  running: boolean;
  saveState: SaveState;
  className?: string;
}

/** UTF-16 storage with no non-ASCII characters is pure ASCII; anything else is
 *  genuinely multi-byte. Reported as a real fact, not a fixed label. */
function encodingOf(text: string): string {
  // eslint-disable-next-line no-control-regex
  return /^[\x00-\x7F]*$/.test(text) ? 'ASCII' : 'UTF-8';
}

function Item({ children, title, testId }: { children: React.ReactNode; title?: string; testId?: string }) {
  return (
    <span
      title={title}
      data-testid={testId}
      className="flex shrink-0 items-center gap-1 px-2 text-[11px] leading-none text-slate-600 dark:text-slate-300"
    >
      {children}
    </span>
  );
}

export function StatusBar({
  slideNumber,
  slideTotal,
  slideName,
  file,
  sourceVersion,
  activeText,
  tabSize,
  cursor,
  errorCount,
  warningCount,
  dirty,
  blocked,
  conflict,
  running,
  saveState,
  className,
}: StatusBarProps) {
  const validation = blocked
    ? { tone: 'error' as const, label: 'Blocked' }
    : errorCount > 0
      ? { tone: 'error' as const, label: `${errorCount} error${errorCount === 1 ? '' : 's'}` }
      : warningCount > 0
        ? { tone: 'warn' as const, label: `${warningCount} warning${warningCount === 1 ? '' : 's'}` }
        : { tone: 'ok' as const, label: 'Validated' };

  return (
    <div
      className={cn(
        'flex h-6 shrink-0 items-center overflow-x-auto whitespace-nowrap border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950',
        className,
      )}
      data-testid="ide-status-bar"
      role="status"
      aria-live="polite"
    >
      <Item testId="status-slide" title={slideName}>
        <span className="font-medium">Slide {String(slideNumber).padStart(2, '0')}</span>
        <span className="text-slate-400">/ {slideTotal}</span>
      </Item>

      <span aria-hidden className="h-3 w-px shrink-0 bg-slate-200 dark:bg-slate-800" />

      <Item testId="status-file" title="The virtual file being edited">
        <span className="font-mono uppercase">{file}</span>
      </Item>

      {sourceVersion !== null && (
        <>
          <span aria-hidden className="h-3 w-px shrink-0 bg-slate-200 dark:bg-slate-800" />
          <Item testId="status-version" title="Canonical source revision">
            <span className="font-mono">Source v{sourceVersion}</span>
          </Item>
        </>
      )}

      <span aria-hidden className="h-3 w-px shrink-0 bg-slate-200 dark:bg-slate-800" />
      <Item testId="status-validation">
        {validation.tone === 'ok' ? (
          <CircleCheck className="h-3 w-3 text-emerald-500" strokeWidth={2} aria-hidden />
        ) : validation.tone === 'warn' ? (
          <CircleAlert className="h-3 w-3 text-amber-500" strokeWidth={2} aria-hidden />
        ) : (
          <CircleAlert className="h-3 w-3 text-red-500" strokeWidth={2} aria-hidden />
        )}
        <span
          className={cn(
            validation.tone === 'ok' && 'text-emerald-600 dark:text-emerald-400',
            validation.tone === 'warn' && 'text-amber-600 dark:text-amber-400',
            validation.tone === 'error' && 'text-red-600 dark:text-red-400',
          )}
        >
          {validation.label}
        </span>
      </Item>

      <span aria-hidden className="h-3 w-px shrink-0 bg-slate-200 dark:bg-slate-800" />
      <Item testId="status-buffer">
        {dirty ? (
          <span className="text-amber-600 dark:text-amber-400">Unsaved</span>
        ) : (
          <span className="text-slate-500 dark:text-slate-400">No changes</span>
        )}
      </Item>

      {conflict && (
        <>
          <span aria-hidden className="h-3 w-px shrink-0 bg-slate-200 dark:bg-slate-800" />
          <Item testId="status-conflict">
            <CircleAlert className="h-3 w-3 text-red-500" strokeWidth={2} aria-hidden />
            <span className="text-red-600 dark:text-red-400">Source changed elsewhere</span>
          </Item>
        </>
      )}

      <span className="ms-auto flex shrink-0 items-center">
        {running && (
          <Item testId="status-sandbox" title="Slide scripts run only inside the sandboxed frame">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
            <span className="text-emerald-600 dark:text-emerald-400">Sandbox on</span>
          </Item>
        )}
        <Item testId="status-save" title="Autosave">
          {saveState === 'saving' ? (
            <Loader2 className="h-3 w-3 animate-spin text-slate-500" strokeWidth={2} aria-hidden />
          ) : saveState === 'saved' ? (
            <CloudUpload className="h-3 w-3 text-emerald-500" strokeWidth={2} aria-hidden />
          ) : saveState === 'error' ? (
            <CircleAlert className="h-3 w-3 text-red-500" strokeWidth={2} aria-hidden />
          ) : (
            <Save className="h-3 w-3 text-slate-400" strokeWidth={2} aria-hidden />
          )}
          <span className="capitalize">{saveState}</span>
        </Item>
        <span aria-hidden className="h-3 w-px shrink-0 bg-slate-200 dark:bg-slate-800" />
        <Item testId="status-encoding" title="Detected from the current file's characters">
          <span className="font-mono">{encodingOf(activeText)}</span>
        </Item>
        <span aria-hidden className="h-3 w-px shrink-0 bg-slate-200 dark:bg-slate-800" />
        <Item testId="status-indent" title="Indentation used by the editor">
          <span className="font-mono">Spaces: {tabSize}</span>
        </Item>
        {cursor && (
          <>
            <span aria-hidden className="h-3 w-px shrink-0 bg-slate-200 dark:bg-slate-800" />
            <Item testId="status-cursor" title="Caret position">
              <span className="font-mono">
                Ln {cursor.line}, Col {cursor.column}
              </span>
              {cursor.selected > 0 && (
                <span className="font-mono text-slate-400">({cursor.selected} selected)</span>
              )}
            </Item>
          </>
        )}
      </span>
    </div>
  );
}

export { SOURCE_FILE_LANGUAGE };
