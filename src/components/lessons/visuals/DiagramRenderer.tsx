'use client';

import React from 'react';
import { ArrowDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { DiagramData } from '@/lib/lessons/visual-objects/types';

/**
 * R1 Diagram template. Owns ALL presentation: shapes, arrows/connections,
 * labels, grouping, selection. The AI provides semantic structure only.
 * Order follows node array order; connections render as labeled steps.
 */
export function DiagramRenderer({
  data,
  selectedId,
  onSelect,
}: {
  data: DiagramData;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
}) {
  const nodeById = new Map(data.nodes.map((n) => [n.id, n]));
  const groups = new Map<string, typeof data.nodes>();
  for (const node of data.nodes) {
    const key = node.group?.trim() || '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(node);
  }
  const showGroups = [...groups.keys()].some((k) => k !== '');

  const renderNode = (node: (typeof data.nodes)[number]) => {
    const isSelected = selectedId === node.id;
    const outgoing = data.connections.filter((c) => c.from === node.id);
    return (
      <div key={node.id} className="relative">
        <button
          type="button"
          onClick={() => onSelect?.(isSelected ? null : node.id)}
          className={cn(
            'w-full rounded-lg border p-3 text-left transition-colors sm:p-4',
            isSelected
              ? 'border-slate-900 bg-slate-50 dark:border-slate-100 dark:bg-slate-800/70'
              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700',
          )}
          aria-expanded={isSelected}
        >
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">{node.label}</span>
            {node.shape && (
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                {node.shape}
              </span>
            )}
          </div>
          {(isSelected || !node.description) && node.description && (
            <p className="mt-1 text-[13px] leading-relaxed text-slate-600 dark:text-slate-400">{node.description}</p>
          )}
          {outgoing.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {outgoing.map((c) => (
                <span
                  key={c.id}
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-400"
                  title={c.relationship || undefined}
                >
                  → {nodeById.get(c.to)?.label || c.to}
                  {c.label ? `: ${c.label}` : ''}
                </span>
              ))}
            </div>
          )}
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {showGroups ? (
        [...groups.entries()].map(([group, nodes]) => (
          <div
            key={group || 'ungrouped'}
            className="rounded-lg border border-dashed border-slate-200 p-3 dark:border-slate-700"
          >
            {group && (
              <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">{group}</p>
            )}
            <div className="space-y-2">
              {nodes.map((node, i) => (
                <React.Fragment key={node.id}>
                  {renderNode(node)}
                  {i < nodes.length - 1 && (
                    <div className="flex justify-center py-0.5" aria-hidden>
                      <ArrowDown className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600" />
                    </div>
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>
        ))
      ) : (
        <div className="space-y-2">
          {data.nodes.map((node, i) => (
            <React.Fragment key={node.id}>
              {renderNode(node)}
              {i < data.nodes.length - 1 && (
                <div className="flex justify-center py-0.5" aria-hidden>
                  <ArrowDown className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600" />
                </div>
              )}
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
