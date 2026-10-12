'use client';

import React, { useState } from 'react';
import { ArrowRight, Plus, Trash2, Unlink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { applyLocalRefinement } from '@/lib/lessons/visual-objects/engine';
import { validateVisualBlock } from '@/lib/lessons/visual-objects/types';
import type { VisualBlock } from '@/lib/lessons/visual-objects/types';
import { CommitInput, CommitTextarea, Field, Select } from './EditorFields';

type DiagramBlock = Extract<VisualBlock, { type: 'diagram' }>;

export function DiagramEditor({
  block,
  onCommit,
  selectedId,
  onSelect,
}: {
  block: DiagramBlock;
  onCommit: (b: VisualBlock) => void;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
}) {
  const [newLabel, setNewLabel] = useState('');
  const [connFrom, setConnFrom] = useState(block.data.nodes[0]?.id ?? '');
  const [connTo, setConnTo] = useState(block.data.nodes[1]?.id ?? block.data.nodes[0]?.id ?? '');
  const [connLabel, setConnLabel] = useState('');

  const structural = (fn: (b: DiagramBlock) => VisualBlock) => {
    try {
      onCommit(fn(block));
    } catch (err) {
      console.warn('[visual-objects] edit rejected', err instanceof Error ? err.message : err);
    }
  };

  const commitTitle = (title: string) => {
    const v = title.trim();
    if (!v || v === block.data.title) return;
    structural((b) => applyLocalRefinement(b, { op: 'retitle', title: v }));
  };

  const commitNodeField = (nodeId: string, patch: Record<string, string>) => {
    try {
      const next: DiagramBlock = {
        ...block,
        data: {
          ...block.data,
          nodes: block.data.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)),
          connections: [...block.data.connections],
        },
      };
      onCommit(validateVisualBlock(next));
    } catch {
      // ignore invalid intermediate values
    }
  };

  const addNode = () => {
    const label = newLabel.trim();
    if (!label) return;
    structural((b) => applyLocalRefinement(b, { op: 'add_diagram_node', node: { label } }));
    setNewLabel('');
  };

  const addConnection = () => {
    if (!connFrom || !connTo || connFrom === connTo) return;
    try {
      const next: DiagramBlock = {
        ...block,
        data: {
          ...block.data,
          nodes: [...block.data.nodes],
          connections: [
            ...block.data.connections,
            {
              id: `conn-${Date.now().toString(36)}`,
              from: connFrom,
              to: connTo,
              label: connLabel.trim(),
              relationship: connLabel.trim(),
            },
          ],
        },
      };
      onCommit(validateVisualBlock(next));
      setConnLabel('');
    } catch (err) {
      console.warn('[visual-objects] connection rejected', err instanceof Error ? err.message : err);
    }
  };

  const nodeOptions = block.data.nodes.map((n) => ({ value: n.id, label: n.label }));

  return (
    <div className="space-y-4">
      <Field label="Diagram title">
        <CommitInput value={block.data.title} onCommit={commitTitle} ariaLabel="Diagram title" />
      </Field>

      <div>
        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">Steps & shapes</p>
        <div className="space-y-2">
          {block.data.nodes.map((node, i) => {
            const open = selectedId === node.id;
            return (
              <div
                key={node.id}
                className={cn(
                  'rounded-lg border p-2.5',
                  open ? 'border-slate-900 dark:border-slate-100' : 'border-slate-200 dark:border-slate-800',
                )}
              >
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold tabular-nums text-slate-400">{i + 1}.</span>
                  <button
                    type="button"
                    onClick={() => onSelect?.(open ? null : node.id)}
                    className="min-w-0 flex-1 truncate text-left text-[13px] font-bold text-slate-900 dark:text-slate-100"
                  >
                    {node.label}
                  </button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0 text-slate-400 hover:text-red-600"
                    disabled={block.data.nodes.length <= 2}
                    onClick={() => structural((b) => applyLocalRefinement(b, { op: 'remove_node', id: node.id }))}
                    aria-label={`Delete step ${node.label}`}
                    title="Delete step (and its connections)"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
                {open && (
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <Field label="Label">
                      <CommitInput value={node.label} onCommit={(v) => v.trim() && commitNodeField(node.id, { label: v.trim() })} ariaLabel="Step label" />
                    </Field>
                    <Field label="Group">
                      <CommitInput value={node.group || ''} onCommit={(v) => commitNodeField(node.id, { group: v.trim() })} placeholder="Optional group" ariaLabel="Step group" />
                    </Field>
                    <div className="sm:col-span-2">
                      <Field label="Description">
                        <CommitTextarea value={node.description || ''} onCommit={(v) => commitNodeField(node.id, { description: v })} ariaLabel="Step description" />
                      </Field>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex gap-2">
          <input
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addNode();
            }}
            placeholder="New step label"
            aria-label="New step label"
            className="w-full flex-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <Button size="sm" className="gap-1.5 text-xs" onClick={addNode} disabled={!newLabel.trim()}>
            <Plus className="h-3.5 w-3.5" /> Add
          </Button>
        </div>
      </div>

      <div>
        <p className="mb-1.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
          <ArrowRight className="h-3 w-3" /> Connections
        </p>
        <ul className="space-y-1.5">
          {block.data.connections.map((conn) => {
            const from = block.data.nodes.find((n) => n.id === conn.from);
            const to = block.data.nodes.find((n) => n.id === conn.to);
            return (
              <li
                key={conn.id}
                className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-800"
              >
                <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-300">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{from?.label}</span>
                  <span className="mx-1.5 text-slate-400">→</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{to?.label}</span>
                  {(conn.relationship || conn.label) && (
                    <span className="ms-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {conn.relationship || conn.label}
                    </span>
                  )}
                </span>
                <CommitInput
                  value={conn.label || conn.relationship || ''}
                  onCommit={(v) => {
                    try {
                      const next: DiagramBlock = {
                        ...block,
                        data: {
                          ...block.data,
                          nodes: [...block.data.nodes],
                          connections: block.data.connections.map((c) =>
                            c.id === conn.id ? { ...c, label: v.trim(), relationship: v.trim() } : c,
                          ),
                        },
                      };
                      onCommit(validateVisualBlock(next));
                    } catch {
                      // ignore
                    }
                  }}
                  placeholder="Label"
                  ariaLabel="Connection label"
                  className="w-28"
                />
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 shrink-0 p-0 text-slate-400 hover:text-red-600"
                  disabled={block.data.connections.length <= 1}
                  onClick={() => structural((b) => applyLocalRefinement(b, { op: 'remove_connection', id: conn.id }))}
                  aria-label="Remove connection"
                  title="Remove connection"
                >
                  <Unlink className="h-3.5 w-3.5" />
                </Button>
              </li>
            );
          })}
        </ul>
        <div className="mt-2 grid grid-cols-2 gap-2 rounded-lg border border-dashed border-slate-200 p-2.5 dark:border-slate-700 sm:grid-cols-[1fr_1fr_1fr_auto]">
          <Select value={connFrom} onChange={setConnFrom} options={nodeOptions} ariaLabel="Connection from" />
          <Select value={connTo} onChange={setConnTo} options={nodeOptions} ariaLabel="Connection to" />
          <input
            value={connLabel}
            onChange={(e) => setConnLabel(e.target.value)}
            placeholder="Label (optional)"
            aria-label="New connection label"
            className="col-span-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:col-span-1"
          />
          <Button size="sm" className="gap-1.5 text-xs" onClick={addConnection} disabled={!connFrom || !connTo || connFrom === connTo}>
            <Plus className="h-3.5 w-3.5" /> Add
          </Button>
        </div>
      </div>
    </div>
  );
}
