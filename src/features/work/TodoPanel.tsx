'use client';

/**
 * Work Mode — TODO panel. Lightweight persistent task list shared by the
 * user and the agent (the agent manages the same rows through R1 tools).
 */

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { WorkTodo } from '@/features/work/types';
import { createWorkTodo, deleteWorkTodo, listWorkTodos, updateWorkTodo } from '@/features/work/api';

interface Props {
  projectId: string;
  /** Increment to refetch (e.g. after the agent changes TODOs). */
  refreshSignal: number;
}

const STATUS_CYCLE: WorkTodo['status'][] = ['open', 'doing', 'done'];

export function TodoPanel({ projectId, refreshSignal }: Props) {
  const [todos, setTodos] = useState<WorkTodo[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const res = await listWorkTodos(projectId);
    if (res.todos) setTodos(res.todos);
    setLoading(false);
  }, [projectId]);

  useEffect(() => {
    setLoading(true);
    void refresh();
  }, [projectId, refreshSignal, refresh]);

  const add = useCallback(async () => {
    const t = title.trim();
    if (!t) return;
    setError(null);
    const res = await createWorkTodo(projectId, t);
    if (res.error) {
      setError(res.error.message);
      return;
    }
    setTitle('');
    if (res.todo) setTodos((prev) => [...prev, res.todo as WorkTodo]);
  }, [title, projectId]);

  const cycle = useCallback(
    async (todo: WorkTodo) => {
      const next = STATUS_CYCLE[(STATUS_CYCLE.indexOf(todo.status) + 1) % STATUS_CYCLE.length];
      const res = await updateWorkTodo(projectId, todo.id, { status: next });
      if (res.todo) setTodos((prev) => prev.map((t) => (t.id === todo.id ? (res.todo as WorkTodo) : t)));
    },
    [projectId]
  );

  const remove = useCallback(
    async (id: string) => {
      const res = await deleteWorkTodo(projectId, id);
      if (!res.error) setTodos((prev) => prev.filter((t) => t.id !== id));
    },
    [projectId]
  );

  const reorder = useCallback(
    async (index: number, dir: -1 | 1) => {
      const next = [...todos];
      const j = index + dir;
      if (j < 0 || j >= next.length) return;
      const [moved] = next.splice(index, 1);
      next.splice(j, 0, moved);
      // Persist positions for the two affected rows.
      const first = next[Math.min(index, j)];
      const second = next[Math.max(index, j)];
      setTodos(next.map((t, i) => ({ ...t, position: i })));
      await updateWorkTodo(projectId, first.id, { position: Math.min(index, j) });
      await updateWorkTodo(projectId, second.id, { position: Math.max(index, j) });
    },
    [todos, projectId]
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 gap-1.5 px-3 py-2">
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void add();
          }}
          placeholder="New TODO…"
          aria-label="New TODO"
          className="h-8 text-xs"
        />
        <Button size="sm" onClick={() => void add()} disabled={!title.trim()} aria-label="Add TODO">
          <Plus className="h-4 w-4" />
        </Button>
      </div>
      {error && (
        <p role="alert" className="mx-3 mb-2 shrink-0 text-[11px] text-[var(--color-text-error)]">
          {error}
        </p>
      )}
      <ul className="work-scroll min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-3">
        {loading ? (
          <li className="flex justify-center py-6">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--color-text-secondary)]" />
          </li>
        ) : todos.length === 0 ? (
          <li className="py-4 text-center text-xs text-[var(--color-text-secondary)]">
            No TODOs yet — add one above or ask the agent to plan the work.
          </li>
        ) : (
          todos.map((t, i) => (
            <li
              key={t.id}
              className={cn(
                'group flex items-center gap-1.5 rounded-[var(--radius-element,8px)] border px-2 py-1.5',
                t.status === 'done'
                  ? 'border-[var(--color-border)] bg-[var(--color-background-surface)]'
                  : 'border-[var(--color-border)] bg-[var(--color-background-card)]'
              )}
            >
              <button
                type="button"
                onClick={() => void cycle(t)}
                aria-label={`Mark ${t.title} as ${STATUS_CYCLE[(STATUS_CYCLE.indexOf(t.status) + 1) % STATUS_CYCLE.length]}`}
                title="Advance status"
                className={cn(
                  'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
                  t.status === 'done'
                    ? 'border-[var(--color-success)] bg-[var(--color-success)] text-[var(--color-on-accent)]'
                    : t.status === 'doing'
                      ? 'border-[var(--color-warning)] text-[var(--color-warning)]'
                      : 'border-[var(--color-border-emphasized)] text-transparent'
                )}
              >
                <Check className="h-3 w-3" />
              </button>
              <span
                className={cn(
                  'min-w-0 flex-1 truncate text-[13px]',
                  t.status === 'done' ? 'text-[var(--color-text-disabled)] line-through' : 'text-[var(--color-text-primary)]'
                )}
                title={t.title}
              >
                {t.title}
              </span>
              <span className="hidden shrink-0 items-center group-hover:flex">
                <button type="button" onClick={() => void reorder(i, -1)} aria-label="Move up" className="rounded p-1 text-[var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)]">
                  <ArrowUp className="h-3 w-3" />
                </button>
                <button type="button" onClick={() => void reorder(i, 1)} aria-label="Move down" className="rounded p-1 text-[var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)]">
                  <ArrowDown className="h-3 w-3" />
                </button>
                <button type="button" onClick={() => void remove(t.id)} aria-label={`Delete ${t.title}`} className="rounded p-1 text-[var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)] hover:text-[var(--color-text-error)]">
                  <Trash2 className="h-3 w-3" />
                </button>
              </span>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
