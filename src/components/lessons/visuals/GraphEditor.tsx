'use client';

import React, { useState } from 'react';
import { Link2, Plus, Trash2, Unlink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { applyLocalRefinement } from '@/lib/lessons/visual-objects/engine';
import { validateVisualBlock } from '@/lib/lessons/visual-objects/types';
import type { VisualBlock } from '@/lib/lessons/visual-objects/types';
import { CommitInput, CommitTextarea, Field, Select } from './EditorFields';

type GraphBlock = Extract<VisualBlock, { type: 'graph' }>;

export function GraphEditor({
  block,
  onCommit,
  selectedId,
  onSelect,
}: {
  block: GraphBlock;
  onCommit: (b: VisualBlock) => void;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
}) {
  const [newLabel, setNewLabel] = useState('');
  const [edgeFrom, setEdgeFrom] = useState(block.data.nodes[0]?.id ?? '');
  const [edgeTo, setEdgeTo] = useState(block.data.nodes[1]?.id ?? block.data.nodes[0]?.id ?? '');
  const [edgeLabel, setEdgeLabel] = useState('');

  const structural = (fn: (b: GraphBlock) => VisualBlock) => {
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
      const next: GraphBlock = {
        ...block,
        data: {
          ...block.data,
          nodes: block.data.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)),
          edges: [...block.data.edges],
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
    structural((b) => applyLocalRefinement(b, { op: 'add_node', node: { label } }));
    setNewLabel('');
  };

  const addEdge = () => {
    if (!edgeFrom || !edgeTo || edgeFrom === edgeTo) return;
    try {
      const next: GraphBlock = {
        ...block,
        data: {
          ...block.data,
          nodes: [...block.data.nodes],
          edges: [
            ...block.data.edges,
            {
              id: `edge-${Date.now().toString(36)}`,
              from: edgeFrom,
              to: edgeTo,
              label: edgeLabel.trim(),
              relationship: edgeLabel.trim(),
            },
          ],
        },
      };
      onCommit(validateVisualBlock(next));
      setEdgeLabel('');
    } catch (err) {
      console.warn('[visual-objects] edge rejected', err instanceof Error ? err.message : err);
    }
  };

  const nodeOptions = block.data.nodes.map((n) => ({ value: n.id, label: n.label }));

  return (
    <div className="space-y-4">
      <Field label="Graph title">
        <CommitInput value={block.data.title} onCommit={commitTitle} ariaLabel="Graph title" />
      </Field>

      <div>
        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">Nodes</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {block.data.nodes.map((node) => {
            const open = selectedId === node.id;
            const connected = block.data.edges.some((e) => e.from === node.id || e.to === node.id);
            return (
              <div
                key={node.id}
                className={cn(
                  'rounded-lg border p-2.5',
                  open ? 'border-emerald-500' : 'border-slate-200 dark:border-slate-800',
                )}
              >
                <div className="flex items-center gap-1.5">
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
                    aria-label={`Delete node ${node.label}`}
                    title="Delete node (and its relationships)"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
                {open && (
                  <div className="mt-2 space-y-2">
                    <Field label="Label">
                      <CommitInput value={node.label} onCommit={(v) => v.trim() && commitNodeField(node.id, { label: v.trim() })} ariaLabel="Node label" />
                    </Field>
                    <Field label="Description">
                      <CommitTextarea value={node.description || ''} onCommit={(v) => commitNodeField(node.id, { description: v })} ariaLabel="Node description" />
                    </Field>
                    <Field label="Kind">
                      <CommitInput value={node.kind || ''} onCommit={(v) => commitNodeField(node.id, { kind: v.trim() })} placeholder="Optional type" ariaLabel="Node kind" />
                    </Field>
                    {!connected && (
                      <p className="text-[11px] text-amber-600 dark:text-amber-400">
                        Isolated node — add a relationship below.
                      </p>
                    )}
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
            placeholder="New node label"
            aria-label="New node label"
            className="w-full flex-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <Button size="sm" className="gap-1.5 text-xs" onClick={addNode} disabled={!newLabel.trim()}>
            <Plus className="h-3.5 w-3.5" /> Add
          </Button>
        </div>
      </div>

      <div>
        <p className="mb-1.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
          <Link2 className="h-3 w-3" /> Relationships
        </p>
        <ul className="space-y-1.5">
          {block.data.edges.map((edge) => {
            const from = block.data.nodes.find((n) => n.id === edge.from);
            const to = block.data.nodes.find((n) => n.id === edge.to);
            return (
              <li
                key={edge.id}
                className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-800"
              >
                <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-300">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{from?.label}</span>
                  <span className="mx-1.5 text-slate-400">→</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{to?.label}</span>
                  {(edge.relationship || edge.label) && (
                    <span className="ms-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {edge.relationship || edge.label}
                    </span>
                  )}
                </span>
                <CommitInput
                  value={edge.relationship || edge.label || ''}
                  onCommit={(v) => {
                    try {
                      const next: GraphBlock = {
                        ...block,
                        data: {
                          ...block.data,
                          nodes: [...block.data.nodes],
                          edges: block.data.edges.map((e) =>
                            e.id === edge.id ? { ...e, relationship: v.trim(), label: v.trim() } : e,
                          ),
                        },
                      };
                      onCommit(validateVisualBlock(next));
                    } catch {
                      // ignore
                    }
                  }}
                  placeholder="Relation"
                  ariaLabel={`Relationship label for ${from?.label} to ${to?.label}`}
                  className="w-28"
                />
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 shrink-0 p-0 text-slate-400 hover:text-red-600"
                  disabled={block.data.edges.length <= 1}
                  onClick={() => structural((b) => applyLocalRefinement(b, { op: 'remove_edge', id: edge.id }))}
                  aria-label="Remove relationship"
                  title="Remove relationship"
                >
                  <Unlink className="h-3.5 w-3.5" />
                </Button>
              </li>
            );
          })}
        </ul>
        <div className="mt-2 grid grid-cols-2 gap-2 rounded-lg border border-dashed border-slate-200 p-2.5 dark:border-slate-700 sm:grid-cols-[1fr_1fr_1fr_auto]">
          <Select value={edgeFrom} onChange={setEdgeFrom} options={nodeOptions} ariaLabel="Relationship from" />
          <Select value={edgeTo} onChange={setEdgeTo} options={nodeOptions} ariaLabel="Relationship to" />
          <input
            value={edgeLabel}
            onChange={(e) => setEdgeLabel(e.target.value)}
            placeholder="Relation (optional)"
            aria-label="New relationship label"
            className="col-span-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:col-span-1"
          />
          <Button size="sm" className="gap-1.5 text-xs" onClick={addEdge} disabled={!edgeFrom || !edgeTo || edgeFrom === edgeTo}>
            <Plus className="h-3.5 w-3.5" /> Add
          </Button>
        </div>
      </div>
    </div>
  );
}
