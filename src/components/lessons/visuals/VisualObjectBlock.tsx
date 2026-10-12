'use client';

import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  GitFork,
  Loader2,
  Rows3,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { VisualBlock } from '@/lib/lessons/visual-objects/types';
import { useVisualHistory } from './useVisualHistory';
import { VisualObjectRenderer } from './VisualObjectRenderer';
import { VisualObjectEditor } from './VisualObjectEditor';
import { VisualToolbar } from './VisualToolbar';

const TYPE_META = {
  timeline: { label: 'Timeline', icon: Rows3 },
  graph: { label: 'Graph', icon: GitFork },
  diagram: { label: 'Diagram', icon: BarChart3 },
} as const;

/**
 * First-class visual lesson block: R1-native card wrapping the predefined
 * template renderer, the interactive editor, versioned undo/redo, save, and
 * scoped AI refinement (never regenerates lesson content).
 */
export function VisualObjectBlock({
  initial,
  lessonId,
  partNumber,
  language,
  canEdit,
  onSaved,
  onDeleted,
  onSave,
  onRefine,
  onDelete,
}: {
  initial: VisualBlock;
  lessonId: string;
  partNumber: number;
  /** Index inside part.content.visuals for pre-migration embedded deletes. */
  embeddedIndex?: number;
  language?: string | null;
  canEdit: boolean;
  onSaved: (block: VisualBlock) => void;
  onDeleted: (id: string) => void;
  onSave: (block: VisualBlock) => Promise<VisualBlock>;
  onRefine: (block: VisualBlock, instruction: string) => Promise<VisualBlock>;
  onDelete: (block: VisualBlock) => Promise<void>;
}) {
  const { present, apply, undo, redo, reset, dirty, canUndo, canRedo } =
    useVisualHistory(initial);
  const [editing, setEditing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [refineOpen, setRefineOpen] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [refining, setRefining] = useState(false);
  const [refineError, setRefineError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  // External updates (e.g. a fresh fetch) replace the block wholesale.
  useEffect(() => {
    reset(initial);
    setSelectedId(null);
    setEditing(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial.id, lessonId, partNumber]);

  const meta = TYPE_META[present.type];
  const Icon = meta.icon;

  const handleSave = async () => {
    setSaving(true);
    setSaveError('');
    try {
      const saved = await onSave(present);
      reset(saved);
      onSaved(saved);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save the visual object.');
    } finally {
      setSaving(false);
    }
  };

  const handleRefine = async () => {
    const text = instruction.trim();
    if (!text || refining) return;
    setRefining(true);
    setRefineError('');
    try {
      const refined = await onRefine(present, text);
      reset(refined);
      onSaved(refined);
      setInstruction('');
      setRefineOpen(false);
    } catch (err) {
      setRefineError(err instanceof Error ? err.message : 'Could not refine the visual object.');
    } finally {
      setRefining(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    try {
      await onDelete(present);
      onDeleted(present.id);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not delete the visual object.');
      setSaving(false);
    } finally {
      setConfirmDelete(false);
    }
  };

  const title = (present.data as { title?: string }).title || meta.label;

  return (
    <section
      aria-label={`${meta.label}: ${title}`}
      className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800 sm:px-5">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-900 text-white dark:bg-slate-800 dark:text-slate-100">
            <Icon className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Visual · {meta.label}
            </p>
            <h3 className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {title}
            </h3>
          </div>
          {canEdit && dirty && (
            <Button size="sm" className="h-7 gap-1.5 px-2.5 text-[11px]" onClick={handleSave} disabled={saving}>
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save
            </Button>
          )}
        </div>
        <div className="mt-2">
          <VisualToolbar
            version={present.version}
            dirty={dirty}
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={undo}
            onRedo={redo}
            editing={editing}
            onToggleEdit={() => setEditing((e) => !e)}
            canEdit={canEdit}
          />
        </div>
      </div>

      <div className="px-4 py-4 sm:px-5">
        <VisualObjectRenderer block={present} selectedId={selectedId} onSelect={setSelectedId} />

        {canEdit && editing && (
          <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
            <VisualObjectEditor block={present} onCommit={apply} selectedId={selectedId} onSelect={setSelectedId} />
          </div>
        )}

        {saveError && (
          <p role="alert" className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600 dark:border-red-900 dark:bg-red-950/40 dark:text-red-400">
            {saveError}
          </p>
        )}

        {canEdit && (
          <div className="mt-3 flex flex-col gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            {!refineOpen ? (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1.5 px-2.5 text-[11px]"
                  onClick={() => {
                    setRefineOpen(true);
                    setRefineError('');
                  }}
                >
                  <Sparkles className="h-3.5 w-3.5" /> Refine with AI
                </Button>
                <span className="flex-1" />
                <Button
                  variant="ghost"
                  size="sm"
                  className={cn(
                    'h-7 gap-1.5 px-2.5 text-[11px]',
                    confirmDelete ? 'text-red-600 hover:text-red-700' : 'text-slate-400 hover:text-red-600',
                  )}
                  onClick={handleDelete}
                  disabled={saving}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {confirmDelete ? 'Confirm delete' : 'Delete'}
                </Button>
              </div>
            ) : (
              <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 dark:border-slate-700 dark:bg-slate-800/40">
                <label className="mb-1 block text-[10px] font-bold uppercase tracking-widest text-slate-400" htmlFor={`refine-${present.id}`}>
                  Describe the change — only this visual updates
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id={`refine-${present.id}`}
                    value={instruction}
                    onChange={(e) => setInstruction(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleRefine();
                      if (e.key === 'Escape') setRefineOpen(false);
                    }}
                    placeholder='e.g. "Add the fall of Constantinople"'
                    className="w-full flex-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    disabled={refining}
                  />
                  <div className="flex gap-1.5">
                    <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={() => void handleRefine()} disabled={!instruction.trim() || refining}>
                      {refining ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                      Apply
                    </Button>
                    <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={() => setRefineOpen(false)} disabled={refining}>
                      Cancel
                    </Button>
                  </div>
                </div>
                {refineError && (
                  <p role="alert" className="mt-1.5 text-[11px] text-red-600 dark:text-red-400">{refineError}</p>
                )}
                <p className="mt-1.5 text-[11px] text-slate-400">
                  {language === 'ar' ? 'Refinement replies in Arabic.' : language === 'fr' ? 'Refinement replies in French.' : 'Refinement replies in English.'} Lesson text is never touched.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export { TYPE_META as VISUAL_TYPE_META };
