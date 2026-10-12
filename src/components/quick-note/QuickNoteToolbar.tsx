'use client';

/**
 * R1 University — Quick Note toolbar.
 *
 * Three primary modes (Text / Draw / Math) as a compact segmented control —
 * "open instantly, write/draw/calculate, close instantly". Draw mode reveals
 * pen tools (pen, eraser, 4 shapes), a restrained ink palette, width slider
 * and undo/redo/clear. Math mode shows the symbol keyboards plus a live
 * KaTeX preview of the note text.
 */

import {
  ArrowUpRight,
  Circle,
  Eraser,
  Minus,
  PenLine,
  Redo2,
  Sigma,
  Square,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react';
import { useQuickNote } from '@/context/QuickNoteContext';
import { STROKE_COLORS, type DrawTool, type QuickNoteMode } from '@/components/quick-note/types';
import { QuickNoteSymbolKeyboards } from '@/components/quick-note/QuickNoteSymbolKeyboards';
import { MarkdownRenderer } from '@/components/ai/MarkdownRenderer';
import { R1Range } from '@/components/r1/R1Forms';
import { cn } from '@/lib/utils';

const MODES: { id: QuickNoteMode; label: string; icon: typeof Type }[] = [
  { id: 'text', label: 'Text', icon: Type },
  { id: 'draw', label: 'Draw', icon: PenLine },
  { id: 'math', label: 'Math', icon: Sigma },
];

const DRAW_TOOL_BUTTONS: { id: DrawTool; label: string; icon: typeof PenLine }[] = [
  { id: 'pen', label: 'Pen', icon: PenLine },
  { id: 'eraser', label: 'Eraser', icon: Eraser },
  { id: 'rect', label: 'Rectangle', icon: Square },
  { id: 'ellipse', label: 'Circle', icon: Circle },
  { id: 'line', label: 'Line', icon: Minus },
  { id: 'arrow', label: 'Arrow', icon: ArrowUpRight },
];

function toolButtonClass(active: boolean): string {
  return cn(
    'flex h-8 w-8 items-center justify-center rounded-[6px] border transition-colors',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
    active
      ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800',
  );
}

export function QuickNoteToolbar() {
  const {
    mode, setMode, tool, setTool, colorId, setColorId, lineWidth, setLineWidth,
    undo, redo, clearStrokes, canUndo, canRedo, text, strokes,
  } = useQuickNote();

  return (
    <div className="space-y-2">
      {/* Mode switch */}
      <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50/60 p-1 dark:border-slate-700 dark:bg-slate-800/40" role="group" aria-label="Quick Note mode">
        {MODES.map((m) => {
          const Icon = m.icon;
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              aria-pressed={active}
              data-testid={`quick-note-mode-${m.id}`}
              className={cn(
                'flex h-7 flex-1 items-center justify-center gap-1.5 rounded-[6px] text-xs font-semibold transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                active
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100',
              )}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {m.label}
            </button>
          );
        })}
      </div>

      {/* Draw tools */}
      {mode === 'draw' && (
        <div className="space-y-2" aria-label="Drawing tools">
          <div className="flex flex-wrap items-center gap-1">
            {DRAW_TOOL_BUTTONS.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTool(t.id)}
                  aria-pressed={tool === t.id}
                  aria-label={t.label}
                  title={t.label}
                  data-testid={`quick-note-tool-${t.id}`}
                  className={toolButtonClass(tool === t.id)}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </button>
              );
            })}
            <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
            <button
              type="button"
              onClick={undo}
              disabled={!canUndo}
              aria-label="Undo stroke"
              title="Undo"
              data-testid="quick-note-undo"
              className={cn(toolButtonClass(false), 'disabled:cursor-not-allowed disabled:opacity-40')}
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={!canRedo}
              aria-label="Redo stroke"
              title="Redo"
              data-testid="quick-note-redo"
              className={cn(toolButtonClass(false), 'disabled:cursor-not-allowed disabled:opacity-40')}
            >
              <Redo2 className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={clearStrokes}
              disabled={strokes.length === 0}
              aria-label="Clear drawing"
              title="Clear drawing"
              data-testid="quick-note-clear"
              className={cn(toolButtonClass(false), 'disabled:cursor-not-allowed disabled:opacity-40')}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5" role="group" aria-label="Ink color">
              {STROKE_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setColorId(c.id)}
                  aria-pressed={colorId === c.id}
                  aria-label={`${c.label} ink`}
                  title={`${c.label} ink`}
                  style={{ backgroundColor: c.light }}
                  className={cn(
                    'h-5 w-5 rounded-full border transition-transform',
                    colorId === c.id
                      ? 'border-slate-900 ring-2 ring-ring ring-offset-1 dark:border-slate-100'
                      : 'border-slate-300 dark:border-slate-600',
                  )}
                />
              ))}
            </div>
            <label className="sr-only" htmlFor="qn-line-width">
              Pen width
            </label>
            <R1Range
              id="qn-line-width"
              min={1}
              max={8}
              step={1}
              value={lineWidth}
              onChange={(e) => setLineWidth(Number(e.target.value))}
              className="flex-1"
              aria-label="Pen width"
            />
            <span className="w-6 text-right text-[11px] tabular-nums text-slate-500" aria-hidden="true">
              {lineWidth}
            </span>
          </div>
        </div>
      )}

      {/* Math / physics symbols + live preview */}
      {mode === 'math' && (
        <div className="space-y-2">
          <QuickNoteSymbolKeyboards />
          {text.trim() !== '' && (
            <div className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900">
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Preview
              </p>
              <div className="max-h-[160px] overflow-y-auto text-[13px]">
                <MarkdownRenderer content={text} />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
