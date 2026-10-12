'use client';

import { useCallback, useMemo, useState } from 'react';
import {
  VisualHistory,
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from '@/lib/lessons/visual-objects/engine';
import type { VisualBlock } from '@/lib/lessons/visual-objects/types';

/**
 * Shared undo/redo state for every visual editor. History entries are full
 * validated VisualBlocks with bumped versions — save persists the present
 * state, restore resets to the last saved snapshot.
 */
export function useVisualHistory(initial: VisualBlock) {
  const [history, setHistory] = useState<VisualHistory>(() => createHistory(initial));
  const [savedVersion, setSavedVersion] = useState<number>(initial.version ?? 1);

  const apply = useCallback((next: VisualBlock) => {
    setHistory((h) => pushHistory(h, next));
  }, []);

  const undo = useCallback(() => setHistory((h) => undoHistory(h)), []);
  const redo = useCallback(() => setHistory((h) => redoHistory(h)), []);
  const reset = useCallback((block: VisualBlock) => {
    setHistory(createHistory(block));
    setSavedVersion(block.version ?? 1);
  }, []);
  const markSaved = useCallback((version: number) => setSavedVersion(version), []);

  const present = history.present;
  const dirty = useMemo(() => present.version !== savedVersion, [present.version, savedVersion]);

  return {
    present,
    apply,
    undo,
    redo,
    reset,
    markSaved,
    dirty,
    savedVersion,
    canUndo: canUndo(history),
    canRedo: canRedo(history),
  };
}
