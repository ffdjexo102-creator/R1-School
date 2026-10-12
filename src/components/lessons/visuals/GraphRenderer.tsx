'use client';

import React, { useMemo } from 'react';
import { cn } from '@/lib/utils';
import type { GraphData } from '@/lib/lessons/visual-objects/types';

/**
 * R1 Graph template. Owns ALL presentation: node layout, edges, labels,
 * selection, connection visualization. Positions are computed at render time
 * (circle layout) and never persisted — the structured data stays
 * coordinate-free.
 */
export function GraphRenderer({
  data,
  selectedId,
  onSelect,
}: {
  data: GraphData;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
}) {
  const layout = useMemo(() => {
    const n = data.nodes.length;
    const cx = 150;
    const cy = 110;
    const rx = 118;
    const ry = 82;
    const pos = new Map<string, { x: number; y: number }>();
    data.nodes.forEach((node, i) => {
      if (n === 1) {
        pos.set(node.id, { x: cx, y: cy });
      } else {
        const angle = (2 * Math.PI * i) / n - Math.PI / 2;
        pos.set(node.id, { x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) });
      }
    });
    return pos;
  }, [data.nodes]);

  const selected = data.nodes.find((n) => n.id === selectedId) ?? null;
  const selectedEdges = selected
    ? data.edges.filter((e) => e.from === selected.id || e.to === selected.id)
    : [];

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-900/60">
        <svg
          viewBox="0 0 300 220"
          className="mx-auto block h-auto w-full max-w-[420px]"
          role="img"
          aria-label={`Relationship graph: ${data.title}`}
        >
          {data.edges.map((edge) => {
            const a = layout.get(edge.from);
            const b = layout.get(edge.to);
            if (!a || !b) return null;
            const active = selected && (edge.from === selected.id || edge.to === selected.id);
            return (
              <g key={edge.id}>
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  className={active ? 'stroke-emerald-500' : 'stroke-slate-300 dark:stroke-slate-600'}
                  strokeWidth={active ? 2.5 : 1.5}
                />
                {edge.label || edge.relationship ? (
                  <text
                    x={(a.x + b.x) / 2}
                    y={(a.y + b.y) / 2 - 4}
                    textAnchor="middle"
                    className="fill-slate-500 dark:fill-slate-400"
                    fontSize="8"
                    fontWeight="600"
                  >
                    {(edge.label || edge.relationship || '').slice(0, 24)}
                  </text>
                ) : null}
              </g>
            );
          })}
          {data.nodes.map((node) => {
            const p = layout.get(node.id);
            if (!p) return null;
            const isSelected = selectedId === node.id;
            return (
              <g
                key={node.id}
                onClick={() => onSelect?.(isSelected ? null : node.id)}
                className="cursor-pointer"
                role="button"
                aria-label={node.label}
              >
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={isSelected ? 20 : 16}
                  className={cn(
                    isSelected
                      ? 'fill-emerald-50 stroke-emerald-500 dark:fill-emerald-950'
                      : 'fill-white stroke-slate-300 dark:fill-slate-800 dark:stroke-slate-600',
                  )}
                  strokeWidth={isSelected ? 2.5 : 1.5}
                />
                <text
                  x={p.x}
                  y={p.y + 3.5}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="700"
                  className="fill-slate-700 dark:fill-slate-200"
                >
                  {node.label.slice(0, 2).toUpperCase()}
                </text>
                <text
                  x={p.x}
                  y={p.y + (isSelected ? 34 : 30)}
                  textAnchor="middle"
                  fontSize="8.5"
                  fontWeight="600"
                  className="fill-slate-600 dark:fill-slate-300"
                >
                  {node.label.slice(0, 18)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <ul className="grid gap-2 sm:grid-cols-2">
        {data.nodes.map((node) => {
          const isSelected = selectedId === node.id;
          return (
            <li key={node.id}>
              <button
                type="button"
                onClick={() => onSelect?.(isSelected ? null : node.id)}
                className={cn(
                  'w-full rounded-lg border p-2.5 text-left transition-colors',
                  isSelected
                    ? 'border-emerald-500 bg-emerald-50/50 dark:border-emerald-600 dark:bg-emerald-950/30'
                    : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700',
                )}
              >
                <p className="text-[13px] font-bold text-slate-900 dark:text-slate-100">{node.label}</p>
                {node.kind && (
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">{node.kind}</p>
                )}
                {isSelected && node.description && (
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{node.description}</p>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      {selected && selectedEdges.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Relationships of {selected.label}
          </p>
          <ul className="mt-1.5 space-y-1">
            {selectedEdges.map((edge) => {
              const other = data.nodes.find((n) => n.id === (edge.from === selected.id ? edge.to : edge.from));
              return (
                <li key={edge.id} className="text-xs text-slate-600 dark:text-slate-400">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{other?.label}</span>
                  {edge.relationship || edge.label ? (
                    <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {edge.relationship || edge.label}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
