'use client';

import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Milestone, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { applyLocalRefinement } from '@/lib/lessons/visual-objects/engine';
import { validateVisualBlock } from '@/lib/lessons/visual-objects/types';
import type { VisualBlock } from '@/lib/lessons/visual-objects/types';
import { CommitInput, CommitTextarea, Field } from './EditorFields';

type TimelineBlock = Extract<VisualBlock, { type: 'timeline' }>;

function commitTitle(block: TimelineBlock, title: string, onCommit: (b: VisualBlock) => void) {
  const v = title.trim();
  if (!v || v === block.data.title) return;
  try {
    onCommit(applyLocalRefinement(block, { op: 'retitle', title: v }));
  } catch {
    // keep previous title on validation failure
  }
}

function commitEventField(
  block: TimelineBlock,
  eventId: string,
  patch: Record<string, string | boolean>,
  onCommit: (b: VisualBlock) => void,
) {
  try {
    const next: TimelineBlock = {
      ...block,
      data: {
        ...block.data,
        eras: [...(block.data.eras ?? [])],
        events: block.data.events.map((e) => (e.id === eventId ? { ...e, ...patch } : e)),
      },
    };
    onCommit(validateVisualBlock(next));
  } catch {
    // invalid intermediate values are ignored; the draft stays in the field
  }
}

export function TimelineEditor({
  block,
  onCommit,
  selectedId,
  onSelect,
}: {
  block: TimelineBlock;
  onCommit: (b: VisualBlock) => void;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
}) {
  const [newLabel, setNewLabel] = useState('');
  const [newDate, setNewDate] = useState('');

  const structural = (fn: (b: TimelineBlock) => VisualBlock) => {
    try {
      onCommit(fn(block));
    } catch (err) {
      console.warn('[visual-objects] edit rejected', err instanceof Error ? err.message : err);
    }
  };

  const addEvent = () => {
    const label = newLabel.trim();
    if (!label) return;
    structural((b) =>
      applyLocalRefinement(b, { op: 'add_event', event: { label, date: newDate.trim() } }),
    );
    setNewLabel('');
    setNewDate('');
  };

  return (
    <div className="space-y-4">
      <Field label="Timeline title">
        <CommitInput value={block.data.title} onCommit={(v) => commitTitle(block, v, onCommit)} ariaLabel="Timeline title" />
      </Field>

      <div className="space-y-2">
        {block.data.events.map((event, i) => {
          const open = selectedId === event.id;
          return (
            <div
              key={event.id}
              className={cn(
                'rounded-lg border p-2.5',
                open
                  ? 'border-slate-900 dark:border-slate-100'
                  : 'border-slate-200 dark:border-slate-800',
              )}
            >
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onSelect?.(open ? null : event.id)}
                  className="min-w-0 flex-1 truncate text-left text-[13px] font-bold text-slate-900 dark:text-slate-100"
                  title="Expand"
                >
                  <span className="me-1.5 text-[10px] font-bold tabular-nums text-slate-400">{i + 1}.</span>
                  {event.label}
                </button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0"
                  disabled={i === 0}
                  onClick={() => structural((b) => applyLocalRefinement(b, { op: 'move_event', id: event.id, direction: -1 }))}
                  aria-label={`Move ${event.label} earlier`}
                  title="Move earlier"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0"
                  disabled={i === block.data.events.length - 1}
                  onClick={() => structural((b) => applyLocalRefinement(b, { op: 'move_event', id: event.id, direction: 1 }))}
                  aria-label={`Move ${event.label} later`}
                  title="Move later"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className={cn('h-7 w-7 p-0', event.milestone && 'text-emerald-600 dark:text-emerald-400')}
                  onClick={() => commitEventField(block, event.id, { milestone: !event.milestone }, onCommit)}
                  aria-label="Toggle milestone"
                  title="Toggle milestone"
                >
                  <Milestone className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0 text-slate-400 hover:text-red-600"
                  disabled={block.data.events.length <= 2}
                  onClick={() => structural((b) => applyLocalRefinement(b, { op: 'remove_event', id: event.id }))}
                  aria-label={`Delete ${event.label}`}
                  title="Delete event"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
              {open && (
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <Field label="Label">
                    <CommitInput value={event.label} onCommit={(v) => v.trim() && commitEventField(block, event.id, { label: v.trim() }, onCommit)} ariaLabel="Event label" />
                  </Field>
                  <Field label="Date">
                    <CommitInput value={event.date || ''} onCommit={(v) => commitEventField(block, event.id, { date: v.trim(), sortKey: v.trim() }, onCommit)} placeholder="e.g. 1453" ariaLabel="Event date" />
                  </Field>
                  <div className="sm:col-span-2">
                    <Field label="Description">
                      <CommitTextarea value={event.description || ''} onCommit={(v) => commitEventField(block, event.id, { description: v }, onCommit)} placeholder="One or two sentences for learners." ariaLabel="Event description" />
                    </Field>
                  </div>
                  <Field label="Category">
                    <CommitInput value={event.category || ''} onCommit={(v) => commitEventField(block, event.id, { category: v.trim() }, onCommit)} placeholder="Optional grouping" ariaLabel="Event category" />
                  </Field>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-col gap-2 rounded-lg border border-dashed border-slate-200 p-2.5 dark:border-slate-700 sm:flex-row">
        <input
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') addEvent();
          }}
          placeholder="New event label"
          aria-label="New event label"
          className="w-full flex-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
        <input
          value={newDate}
          onChange={(e) => setNewDate(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') addEvent();
          }}
          placeholder="Date"
          aria-label="New event date"
          className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:w-28"
        />
        <Button size="sm" className="gap-1.5 text-xs" onClick={addEvent} disabled={!newLabel.trim()}>
          <Plus className="h-3.5 w-3.5" /> Add
        </Button>
      </div>
    </div>
  );
}
