// ─── R1 Presentation Studio: agent panel (M3) ────────────────────────────────
// A Presentation Agent, not a chatbot: selection-aware input, lifecycle
// states (generating → previewing → applying → saved), human-readable
// preview cards with Apply/Cancel, structured errors with retry.

'use client';

import React, { useMemo, useState } from 'react';
import { usePresentationStore } from './store';
import { useStudio } from './Studio';
import type { Presentation } from '@/lib/presentations/schema';

type Phase =
  | { name: 'idle' }
  | { name: 'generating' }
  | { name: 'applying' }
  | { name: 'saved'; lines: string[] }
  | { name: 'error'; errors: { message: string }[]; retryIntent: string };

interface PreviewState {
  operations: unknown[];
  lines: string[];
  counts: { created: number; modified: number; deleted: number };
  destructive: boolean;
}

interface AgentSummary {
  lines?: string[];
  createdSlides?: number;
  createdElements?: number;
  modifiedElements?: number;
  deletedElements?: number;
  deletedSlides?: number;
  explicitDestructive?: boolean;
}

function asLines(summary: AgentSummary | undefined): string[] {
  if (!summary) return [];
  if (Array.isArray(summary.lines) && summary.lines.length > 0) return summary.lines;
  const out: string[] = [];
  if (summary.createdSlides) out.push(`Create ${summary.createdSlides} slide(s)`);
  if (summary.createdElements) out.push(`Add ${summary.createdElements} element(s)`);
  if (summary.modifiedElements) out.push(`Modify ${summary.modifiedElements} element(s)`);
  if (summary.deletedElements) out.push(`Delete ${summary.deletedElements} element(s)`);
  if (summary.deletedSlides) out.push(`Delete ${summary.deletedSlides} slide(s)`);
  return out;
}

export function AgentPanel() {
  const { doc, selection, commitExternal, undo, canUndo } = usePresentationStore();
  const { presentationId } = useStudio();
  const [intent, setIntent] = useState('');
  const [phase, setPhase] = useState<Phase>({ name: 'idle' });
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const busy = phase.name === 'generating' || phase.name === 'applying';

  const slide = useMemo(
    () => doc.slides.find((s) => s.id === selection.slideId) ?? doc.slides[0] ?? null,
    [doc, selection.slideId],
  );
  const selectedKinds = useMemo(() => {
    if (!slide) return [];
    return [...new Set(slide.elements.filter((e) => selection.elementIds.includes(e.id)).map((e) => e.kind))];
  }, [slide, selection.elementIds]);

  async function submit(currentIntent: string) {
    const text = currentIntent.trim();
    if (!text || busy) return;
    setPreview(null);
    setPhase({ name: 'generating' });
    try {
      const res = await fetch('/api/presentations/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          presentationId,
          action: 'plan',
          intent: text,
          slideId: selection.slideId ?? slide?.id,
          selection: { elementIds: selection.elementIds },
          label: text,
        }),
      });
      const data = await res.json().catch(() => null);
      if (data?.status === 'preview') {
        const s = (data.summary ?? {}) as AgentSummary;
        setPreview({
          operations: Array.isArray(data.operations) ? data.operations : [],
          lines: asLines(s),
          counts: {
            created: (s.createdSlides ?? 0) + (s.createdElements ?? 0),
            modified: s.modifiedElements ?? 0,
            deleted: (s.deletedElements ?? 0) + (s.deletedSlides ?? 0),
          },
          destructive: !!s.explicitDestructive,
        });
        setPhase({ name: 'idle' });
        return;
      }
      if (data?.status === 'applied') {
        commitExternal(data.document as Presentation, `AI: ${text.slice(0, 80)}`);
        setIntent('');
        setPhase({ name: 'saved', lines: asLines(data.summary) });
        return;
      }
      const errors = Array.isArray(data?.errors) && data.errors.length > 0
        ? data.errors.map((e: { message?: string }) => ({ message: e.message ?? 'Request failed.' }))
        : [{ message: `Request failed (${res.status}).` }];
      setPhase({ name: 'error', errors, retryIntent: text });
    } catch (e) {
      setPhase({ name: 'error', errors: [{ message: e instanceof Error ? e.message : 'Network error.' }], retryIntent: text });
    }
  }

  async function applyPreview() {
    if (!preview || busy) return;
    setPhase({ name: 'applying' });
    try {
      const res = await fetch('/api/presentations/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ presentationId, action: 'apply', operations: preview.operations, slideId: selection.slideId ?? slide?.id, label: intent || 'AI edit' }),
      });
      const data = await res.json().catch(() => null);
      if (data?.status === 'applied') {
        commitExternal(data.document as Presentation, `AI: ${(intent || 'edit').slice(0, 80)}`);
        setPreview(null);
        setIntent('');
        setPhase({ name: 'saved', lines: asLines(data.summary) });
        return;
      }
      const errors = Array.isArray(data?.errors) && data.errors.length > 0
        ? data.errors.map((e: { message?: string }) => ({ message: e.message ?? 'Apply failed.' }))
        : [{ message: `Apply failed (${res.status}).` }];
      setPhase({ name: 'error', errors, retryIntent: intent });
    } catch (e) {
      setPhase({ name: 'error', errors: [{ message: e instanceof Error ? e.message : 'Network error.' }], retryIntent: intent });
    }
  }

  return (
    <div className="flex h-full flex-col gap-3 p-3">
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <p className="font-semibold text-slate-800 dark:text-slate-100">Agent context</p>
        <p className="mt-0.5">
          {slide ? `Slide “${slide.name || 'untitled'}”` : 'No slide'}
          {' · '}
          {selection.elementIds.length === 0
            ? 'no selection (slide scope)'
            : `${selection.elementIds.length} selected [${selectedKinds.join(', ')}]`}
        </p>
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Tell the agent what to change</span>
        <textarea
          value={intent}
          onChange={(e) => setIntent(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void submit(intent);
            e.stopPropagation();
          }}
          rows={3}
          placeholder="e.g. Make the title larger and dark charcoal"
          disabled={busy}
          className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
          aria-label="Agent instruction"
        />
      </label>
      <button
        onClick={() => void submit(intent)}
        disabled={busy || !intent.trim()}
        className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900"
      >
        {phase.name === 'generating' ? 'Designing…' : phase.name === 'applying' ? 'Applying…' : 'Ask agent (Ctrl+Enter)'}
      </button>

      {preview && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/30" role="region" aria-label="Agent preview">
          <p className="text-xs font-bold uppercase tracking-wide text-amber-800 dark:text-amber-200">
            Preview {preview.destructive ? '· destructive' : ''}
          </p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-sm">
            {preview.lines.map((l, i) => <li key={i}>{l}</li>)}
          </ul>
          <p className="mt-1 text-xs text-slate-500">
            +{preview.counts.created} · ~{preview.counts.modified} · −{preview.counts.deleted}
          </p>
          <div className="mt-2 flex gap-2">
            <button onClick={() => void applyPreview()} disabled={busy} className="flex-1 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40 dark:bg-slate-100 dark:text-slate-900">
              Apply
            </button>
            <button onClick={() => setPreview(null)} disabled={busy} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700">
              Cancel
            </button>
          </div>
        </div>
      )}

      {phase.name === 'saved' && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950/30" role="status">
          <p className="text-xs font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-200">Applied · one undo step</p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-sm">
            {phase.lines.map((l, i) => <li key={i}>{l}</li>)}
          </ul>
          <button onClick={undo} disabled={!canUndo} className="mt-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-40 dark:border-slate-700">
            Undo agent change
          </button>
        </div>
      )}

      {phase.name === 'error' && (
        <div className="rounded-lg border border-red-300 bg-red-50 p-3 dark:border-red-800 dark:bg-red-950/30" role="alert">
          <p className="text-xs font-bold uppercase tracking-wide text-red-800 dark:text-red-200">Agent couldn’t apply that</p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-sm">
            {phase.errors.map((e, i) => <li key={i}>{e.message}</li>)}
          </ul>
          <button onClick={() => void submit(phase.retryIntent)} disabled={busy} className="mt-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-40 dark:border-slate-700">
            Retry
          </button>
        </div>
      )}

      <p className="mt-auto text-[11px] leading-relaxed text-slate-400">
        The agent edits through validated operations — never raw HTML. Large or destructive changes ask for approval first, and every change undoes in one step.
      </p>
    </div>
  );
}
