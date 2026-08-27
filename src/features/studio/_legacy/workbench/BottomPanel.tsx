'use client';

/**
 * R1 Studio — bottom panel (Problems / Output / Terminal).
 *
 * Phase 1: Output shows the real workbench event log; Problems and Terminal
 * render honest future-phase states and become live in their own phases.
 * Resizable via drag on the top edge.
 */

import React, { useCallback, useRef } from 'react';
import { X, Trash2 } from 'lucide-react';
import { useWorkbench, type PanelTab } from './store';

const TABS: Array<{ id: PanelTab; label: string }> = [
  { id: 'problems', label: 'Problems' },
  { id: 'output', label: 'Output' },
  { id: 'terminal', label: 'Terminal' },
];

export function BottomPanel({
  onResizeStart,
}: {
  onResizeStart?: (e: React.MouseEvent, kind: 'sidebar' | 'panel') => void;
}) {
  const { state, dispatch } = useWorkbench();
  const panelRef = useRef<HTMLDivElement>(null);

  const onDragStart = useCallback(
    (e: React.MouseEvent) => {
      if (onResizeStart) {
        onResizeStart(e, 'panel');
        return;
      }
      e.preventDefault();
      const panel = panelRef.current;
      if (!panel) return;
      const startY = e.clientY;
      const startHeight = panel.offsetHeight;
      const onMove = (ev: MouseEvent) => {
        const delta = startY - ev.clientY;
        const next = Math.min(Math.max(120, startHeight + delta), window.innerHeight - 220);
        panel.style.height = `${next}px`;
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [onResizeStart]
  );

  if (!state.panelVisible) return null;

  return (
    <div
      ref={panelRef}
      style={{ height: state.panelHeight }}
      className="flex shrink-0 flex-col border-t border-[#242b36] bg-[#161b24]"
    >
      {/* Drag handle */}
      <div
        onMouseDown={onDragStart}
        className="h-[3px] shrink-0 cursor-row-resize hover:bg-blue-500/40"
        aria-hidden
      />

      <div className="flex h-[32px] shrink-0 items-center gap-1 border-b border-[#1d2330] px-2">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => dispatch({ type: 'panel-tab', tab: tab.id })}
            className={
              state.panelTab === tab.id
                ? 'rounded-[4px] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-100'
                : 'rounded-[4px] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-300'
            }
          >
            {tab.label}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-0.5">
          {state.panelTab === 'output' && (
            <button
              title="Clear output"
              aria-label="Clear output"
              onClick={() => dispatch({ type: 'clear-output' })}
              className="rounded p-1 text-slate-500 hover:bg-[#2a313d] hover:text-slate-200"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            title="Close panel"
            aria-label="Close panel"
            onClick={() => dispatch({ type: 'toggle-panel' })}
            className="rounded p-1 text-slate-500 hover:bg-[#2a313d] hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {state.panelTab === 'problems' && <ProblemsView />}
        {state.panelTab === 'output' && <OutputView />}
        {state.panelTab === 'terminal' && <TerminalPlaceholder />}
      </div>
    </div>
  );
}

function ProblemsView() {
  return (
    <div className="p-4 text-[12px] leading-relaxed text-slate-500">
      No problems detected. Diagnostics from the language layer and preview runtime arrive with the
      run &amp; preview phases.
    </div>
  );
}

function OutputView() {
  const { state } = useWorkbench();
  const scrollRef = useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [state.output.length]);

  return (
    <div ref={scrollRef} className="h-full overflow-y-auto px-3 py-2 font-mono text-[11.5px] leading-relaxed">
      {state.output.length === 0 ? (
        <p className="text-slate-600">Workbench events will appear here.</p>
      ) : (
        state.output.map((line) => (
          <div key={line.id} className="whitespace-pre-wrap text-slate-400">
            <span className="mr-2 select-none text-slate-600">
              {new Date(line.at).toLocaleTimeString([], { hour12: false })}
            </span>
            {line.text}
          </div>
        ))
      )}
    </div>
  );
}

function TerminalPlaceholder() {
  return (
    <div className="p-4 text-[12px] leading-relaxed text-slate-500">
      The integrated terminal runs inside an isolated execution environment — it arrives in the
      terminal phase and never exposes a host shell to project code.
    </div>
  );
}
