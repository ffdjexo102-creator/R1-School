'use client';

/**
 * R1 University — Quick Note state provider.
 *
 * Global mounting point: `GlobalQuickNote` (rendered from `AppShell` next to
 * `GlobalQuickAI`). State lives here; the canvas keeps in-progress pointer
 * data in refs (no re-render per pointermove) and only commits finished
 * strokes to this context. Text/strokes/width persist to localStorage with
 * debounced writes — no server traffic.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { DrawTool, QuickNoteMode, Stroke } from '@/components/quick-note/types';
import {
  QN_DEFAULT_WIDTH,
  clampWidth,
  loadNoteStrokes,
  loadNoteText,
  loadNoteWidth,
  loadPenSettings,
  saveNoteStrokes,
  saveNoteText,
  saveNoteWidth,
  savePenSettings,
} from '@/components/quick-note/persistence';
import type { SymbolEntry } from '@/components/quick-note/symbols';

const TEXT_SAVE_DELAY_MS = 400;
const STROKES_SAVE_DELAY_MS = 600;

interface QuickNoteContextType {
  open: boolean;
  setOpen: (v: boolean) => void;
  toggle: () => void;
  mode: QuickNoteMode;
  setMode: (m: QuickNoteMode) => void;
  text: string;
  setText: (t: string) => void;
  /** Insert a symbol snippet at the editor caret (falls back to append). */
  insertSymbol: (entry: SymbolEntry) => void;
  /**
   * Mutable holder for the editor element (NOT a useRef object: installed
   * React types mark RefObject.current readonly, and RefObject variance
   * rejects `| null` as a direct ref prop). Written via callback ref.
   */
  editorRef: { current: HTMLTextAreaElement | null };
  width: number;
  setWidth: (w: number, persist?: boolean) => void;
  strokes: Stroke[];
  commitStrokes: (next: Stroke[]) => void;
  addStroke: (s: Stroke) => void;
  undo: () => void;
  redo: () => void;
  clearStrokes: () => void;
  canUndo: boolean;
  canRedo: boolean;
  tool: DrawTool;
  setTool: (t: DrawTool) => void;
  colorId: string;
  setColorId: (c: string) => void;
  lineWidth: number;
  setLineWidth: (w: number) => void;
}

const QuickNoteContext = createContext<QuickNoteContextType | undefined>(undefined);

const DRAW_TOOLS: DrawTool[] = ['pen', 'eraser', 'rect', 'ellipse', 'line', 'arrow'];

function asDrawTool(v: string): DrawTool {
  return (DRAW_TOOLS as string[]).includes(v) ? (v as DrawTool) : 'pen';
}

export function QuickNoteProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<QuickNoteMode>('text');
  const [text, setText] = useState('');
  const [width, setWidthState] = useState(QN_DEFAULT_WIDTH);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [past, setPast] = useState<Stroke[][]>([]);
  const [future, setFuture] = useState<Stroke[][]>([]);
  const [tool, setToolState] = useState<DrawTool>('pen');
  const [colorId, setColorIdState] = useState('ink');
  const [lineWidth, setLineWidthState] = useState(2);
  const [hydrated, setHydrated] = useState(false);

  // Stable mutable holder (see interface note) — written by the editor's
  // callback ref, read by insertSymbol for caret-anchored insertion.
  const editorRef = useMemo(() => ({ current: null as HTMLTextAreaElement | null }), []);
  const strokesRef = useRef<Stroke[]>([]);
  strokesRef.current = strokes;

  // Hydrate from localStorage after mount (avoids SSR mismatches).
  useEffect(() => {
    setText(loadNoteText());
    setWidthState(loadNoteWidth());
    setStrokes(loadNoteStrokes());
    const pen = loadPenSettings();
    setToolState(asDrawTool(pen.tool));
    setColorIdState(pen.colorId);
    setLineWidthState(pen.lineWidth);
    setHydrated(true);
  }, []);

  // Debounced text persistence.
  useEffect(() => {
    if (!hydrated) return;
    const t = window.setTimeout(() => saveNoteText(text), TEXT_SAVE_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [text, hydrated]);

  // Debounced strokes persistence.
  useEffect(() => {
    if (!hydrated) return;
    const t = window.setTimeout(() => saveNoteStrokes(strokes), STROKES_SAVE_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [strokes, hydrated]);

  useEffect(() => {
    if (open) {
      window.dispatchEvent(new CustomEvent('r1-panel:opened', { detail: 'quick-note' }));
    }
  }, [open]);

  useEffect(() => {
    const onOtherOpened = (e: Event) => {
      if ((e as CustomEvent<string>).detail === 'quick-ai') {
        setOpen(false);
      }
    };
    window.addEventListener('r1-panel:opened', onOtherOpened);
    return () => window.removeEventListener('r1-panel:opened', onOtherOpened);
  }, []);

  const toggle = useCallback(() => setOpen((v) => !v), []);

  const setWidth = useCallback((w: number, persist = false) => {
    const clamped = clampWidth(w);
    setWidthState(clamped);
    if (persist) saveNoteWidth(clamped);
  }, []);

  const persistPen = useCallback((next: { colorId: string; lineWidth: number; tool: DrawTool }) => {
    savePenSettings({ colorId: next.colorId, lineWidth: next.lineWidth, tool: next.tool });
  }, []);

  const setTool = useCallback(
    (t: DrawTool) => {
      setToolState(t);
      persistPen({ colorId, lineWidth, tool: t });
    },
    [colorId, lineWidth, persistPen],
  );

  const setColorId = useCallback(
    (c: string) => {
      setColorIdState(c);
      persistPen({ colorId: c, lineWidth, tool });
    },
    [lineWidth, tool, persistPen],
  );

  const setLineWidth = useCallback(
    (w: number) => {
      const v = Math.min(12, Math.max(1, Math.round(w)));
      setLineWidthState(v);
      persistPen({ colorId, lineWidth: v, tool });
    },
    [colorId, tool, persistPen],
  );

  const commitStrokes = useCallback((next: Stroke[]) => {
    const prev = strokesRef.current;
    setPast((p) => [...p.slice(-49), prev]);
    setFuture([]);
    setStrokes(next);
  }, []);

  const addStroke = useCallback(
    (s: Stroke) => {
      commitStrokes([...strokesRef.current, s]);
    },
    [commitStrokes],
  );

  const undo = useCallback(() => {
    setPast((p) => {
      if (p.length === 0) return p;
      const prev = p[p.length - 1];
      setFuture((f) => [strokesRef.current, ...f].slice(0, 50));
      setStrokes(prev);
      return p.slice(0, -1);
    });
  }, []);

  const redo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const [next, ...rest] = f;
      setPast((p) => [...p.slice(-49), strokesRef.current]);
      setStrokes(next);
      return rest;
    });
  }, []);

  const clearStrokes = useCallback(() => {
    if (strokesRef.current.length === 0) return;
    commitStrokes([]);
  }, [commitStrokes]);

  const insertSymbol = useCallback(
    (entry: SymbolEntry) => {
      const el = editorRef.current;
      if (!el) {
        setText((t) => `${t}${entry.insert}`);
        return;
      }
      const start = el.selectionStart ?? text.length;
      const end = el.selectionEnd ?? text.length;
      const next = text.slice(0, start) + entry.insert + text.slice(end);
      setText(next);
      const caret = start + entry.insert.length - entry.cursorBack;
      requestAnimationFrame(() => {
        el.focus();
        try {
          el.setSelectionRange(caret, caret);
        } catch {
          /* ignore */
        }
      });
    },
    [text, editorRef],
  );

  const value = useMemo<QuickNoteContextType>(
    () => ({
      open,
      setOpen,
      toggle,
      mode,
      setMode,
      text,
      setText,
      insertSymbol,
      editorRef,
      width,
      setWidth,
      strokes,
      commitStrokes,
      addStroke,
      undo,
      redo,
      clearStrokes,
      canUndo: past.length > 0,
      canRedo: future.length > 0,
      tool,
      setTool,
      colorId,
      setColorId,
      lineWidth,
      setLineWidth,
    }),
    [
      open, toggle, mode, text, insertSymbol, editorRef, width, setWidth, strokes,
      commitStrokes, addStroke, undo, redo, clearStrokes,
      past.length, future.length, tool, setTool, colorId, setColorId,
      lineWidth, setLineWidth,
    ],
  );

  return <QuickNoteContext.Provider value={value}>{children}</QuickNoteContext.Provider>;
}

export function useQuickNote(): QuickNoteContextType {
  const ctx = useContext(QuickNoteContext);
  if (!ctx) throw new Error('useQuickNote must be used within a QuickNoteProvider');
  return ctx;
}
