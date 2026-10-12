'use client';

import React from 'react';
import { GitCommitHorizontal, History, Redo2, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function VisualToolbar({
  version,
  dirty,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  editing,
  onToggleEdit,
  canEdit,
  extra,
}: {
  version: number;
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  editing: boolean;
  onToggleEdit: () => void;
  canEdit: boolean;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <span
        className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-widest text-slate-400"
        title="Structured-data version"
      >
        <GitCommitHorizontal className="h-3 w-3" /> v{version}
      </span>
      {dirty && (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-400">
          <History className="h-2.5 w-2.5" /> Unsaved
        </span>
      )}
      <span className="flex-1" />
      {extra}
      <Button
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-[11px]"
        disabled={!canUndo}
        onClick={onUndo}
        aria-label="Undo"
        title="Undo"
      >
        <Undo2 className="h-3.5 w-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-[11px]"
        disabled={!canRedo}
        onClick={onRedo}
        aria-label="Redo"
        title="Redo"
      >
        <Redo2 className="h-3.5 w-3.5" />
      </Button>
      {canEdit && (
        <Button
          variant={editing ? 'secondary' : 'outline'}
          size="sm"
          className={cn('h-7 px-2.5 text-[11px] font-semibold', editing && 'border-emerald-200 text-emerald-700 dark:border-emerald-900 dark:text-emerald-400')}
          onClick={onToggleEdit}
        >
          {editing ? 'Done' : 'Edit'}
        </Button>
      )}
    </div>
  );
}
