/**
 * Authoritative mobile Presentation Editor controller hook.
 *
 * Separates document state (canonical `DeckDocument` + undo/redo history +
 * queued debounced autosave + CAS conflict handling) from ephemeral mobile UI
 * state (active slide, selection, zoom/pan, open bottom sheet, grid vs editor,
 * inline text editing).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { AppError } from '@/lib/api/errors';

import { saveDeck, type DeckDocument } from './deck-api';
import { findSlide, slidesOf } from './deck';
import { findElement } from './elements';
import { safeStringifyDocument } from './draft';
import {
  canRedoHistory,
  canUndoHistory,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  type EditorHistoryState,
} from './history';
import { clampZoom } from './canvas-geometry';

export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict';
export type ViewMode = 'editor' | 'grid';
export type SheetSnap = 'closed' | 'half' | 'full';

export type EditorPanelId =
  | 'design'
  | 'elements'
  | 'text'
  | 'uploads'
  | 'layers'
  | 'more'
  | 'ai'
  | 'code'
  | 'checkpoints'
  | 'prop-color'
  | 'prop-font'
  | 'prop-size'
  | 'prop-format'
  | 'prop-border'
  | 'prop-opacity'
  | 'prop-crop'
  | 'prop-position'
  | 'prop-rotate';

export interface RecentUploadItem {
  url: string;
  key?: string;
  label?: string;
}

export interface UsePresentationEditorArgs {
  deckId: string;
  serverDocument: DeckDocument;
  initialVersion: number;
  selectedSlideId: string | null;
  onSelectSlide: (slideId: string | null) => void;
  onReloadFromServer?: () => void;
}

const AUTOSAVE_DELAY_MS = 1400;

export function usePresentationEditor({
  deckId,
  serverDocument,
  initialVersion,
  selectedSlideId,
  onSelectSlide,
  onReloadFromServer,
}: UsePresentationEditorArgs) {
  // ── Document & History ─────────────────────────────────────────────────────
  const [history, setHistory] = useState<EditorHistoryState>(() => createHistory(serverDocument));
  /** Transient live preview during continuous drag/resize/rotate gestures. */
  const [livePreviewDoc, setLivePreviewDoc] = useState<DeckDocument | null>(null);

  const doc = livePreviewDoc ?? history.present;
  const committedDoc = history.present;

  // ── Persistence & Autosave Queue ──────────────────────────────────────────
  const [serverVersion, setServerVersion] = useState<number>(initialVersion);
  const serverVersionRef = useRef<number>(initialVersion);
  const lastSavedSnapshotRef = useRef<string>(safeStringifyDocument(serverDocument) ?? '');
  const [lastSavedSnapshot, setLastSavedSnapshot] = useState<string>(
    () => safeStringifyDocument(serverDocument) ?? '',
  );
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'error' | 'conflict'>('idle');
  const [saveError, setSaveError] = useState<AppError | null>(null);

  const latestCommittedRef = useRef<DeckDocument>(committedDoc);
  const mountedRef = useRef(true);
  const inFlightSaveRef = useRef(false);
  const rerunRequestedRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    latestCommittedRef.current = committedDoc;
  }, [committedDoc]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const currentSnapshot = useMemo(
    () => safeStringifyDocument(committedDoc) ?? '',
    [committedDoc],
  );
  const dirty = currentSnapshot !== lastSavedSnapshot;

  const saveStatus: SaveStatus =
    saveState === 'saving'
      ? 'saving'
      : saveState === 'conflict'
        ? 'conflict'
        : saveState === 'error'
          ? 'error'
          : dirty
            ? 'dirty'
            : 'saved';

  const executeSave = useCallback(
    async (options: { ignoreVersionConflict?: boolean } = {}): Promise<boolean> => {
      if (inFlightSaveRef.current) {
        rerunRequestedRef.current = true;
        return true;
      }

      inFlightSaveRef.current = true;
      let ignoreConflict = Boolean(options.ignoreVersionConflict);
      let ok = true;

      try {
        do {
          rerunRequestedRef.current = false;
          const targetDoc = latestCommittedRef.current;
          const targetSnap = safeStringifyDocument(targetDoc) ?? '';
          if (targetSnap === lastSavedSnapshotRef.current && !ignoreConflict) {
            if (mountedRef.current) setSaveState('idle');
            ok = true;
            break;
          }

          if (mountedRef.current) {
            setSaveState('saving');
            setSaveError(null);
          }

          try {
            const title = typeof targetDoc.title === 'string' ? targetDoc.title : '';
            const receipt = await saveDeck(deckId, {
              document: targetDoc,
              title,
              ...(ignoreConflict ? {} : { expectedVersion: serverVersionRef.current }),
            });

            serverVersionRef.current = receipt.version;
            lastSavedSnapshotRef.current = targetSnap;

            if (mountedRef.current) {
              setServerVersion(receipt.version);
              setLastSavedSnapshot(targetSnap);
              setSaveState('idle');
              setSaveError(null);
            }
            ok = true;
          } catch (thrown) {
            const appErr = thrown instanceof AppError ? thrown : new AppError('unknown');
            if (mountedRef.current) {
              setSaveError(appErr);
              setSaveState(appErr.status === 409 ? 'conflict' : 'error');
            }
            ok = false;
            break;
          }
          ignoreConflict = false;
        } while (rerunRequestedRef.current && mountedRef.current);
      } finally {
        inFlightSaveRef.current = false;
      }
      return ok;
    },
    [deckId],
  );

  // Schedule debounced autosave whenever `committedDoc` differs from `lastSavedSnapshot`.
  useEffect(() => {
    if (!dirty || saveState === 'conflict') {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      return;
    }
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void executeSave();
    }, AUTOSAVE_DELAY_MS);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [dirty, currentSnapshot, saveState, executeSave]);

  const saveNow = useCallback(async (): Promise<boolean> => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    return executeSave();
  }, [executeSave]);

  const resolveConflictKeepLocal = useCallback(async (): Promise<boolean> => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    return executeSave({ ignoreVersionConflict: true });
  }, [executeSave]);

  const resolveConflictReload = useCallback(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    onReloadFromServer?.();
  }, [onReloadFromServer]);

  // ── Ephemeral UI State ────────────────────────────────────────────────────
  const slides = slidesOf(doc);
  const activeSlideId =
    selectedSlideId && findSlide(doc, selectedSlideId) ? selectedSlideId : slides[0]?.id ?? null;
  const activeSlide = activeSlideId ? findSlide(doc, activeSlideId) : null;

  const [selectedElementIds, setSelectedElementIds] = useState<string[]>([]);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [activePanel, setActivePanel] = useState<EditorPanelId | null>(null);
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>('closed');
  const [viewMode, setViewMode] = useState<ViewMode>('editor');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [editingTextElementId, setEditingTextElementId] = useState<string | null>(null);
  const [recentUploads, setRecentUploads] = useState<RecentUploadItem[]>([]);
  const [presenting, setPresenting] = useState(false);
  const [presentIndex, setPresentIndex] = useState(0);

  // Repair element selection cleanly if active slide no longer contains those elements.
  const validSelectedElementIds = useMemo(() => {
    if (!activeSlide || selectedElementIds.length === 0) return [];
    return selectedElementIds.filter((id) => Boolean(findElement(activeSlide, id)));
  }, [activeSlide, selectedElementIds]);

  const activeTextEditId =
    editingTextElementId && activeSlide && findElement(activeSlide, editingTextElementId)
      ? editingTextElementId
      : null;

  // ── Document Operations ───────────────────────────────────────────────────
  const commitDocument = useCallback((next: DeckDocument, label: string) => {
    setLivePreviewDoc(null);
    setSaveState((prev) => (prev === 'error' ? 'idle' : prev));
    setHistory((prev) => pushHistory(prev, next, label));
  }, []);

  const previewDocument = useCallback((next: DeckDocument | null) => {
    setLivePreviewDoc(next);
  }, []);

  const commitExternalDocument = useCallback(
    (nextDoc: DeckDocument, label: string, nextVersion?: number) => {
      setLivePreviewDoc(null);
      setHistory((prev) => pushHistory(prev, nextDoc, label));
      const snap = safeStringifyDocument(nextDoc) ?? '';
      lastSavedSnapshotRef.current = snap;
      setLastSavedSnapshot(snap);
      if (typeof nextVersion === 'number' && Number.isFinite(nextVersion)) {
        serverVersionRef.current = nextVersion;
        setServerVersion(nextVersion);
      }
      setSaveState('idle');
      setSaveError(null);
    },
    [],
  );

  const undo = useCallback(() => {
    setLivePreviewDoc(null);
    setHistory((prev) => undoHistory(prev));
  }, []);

  const redo = useCallback(() => {
    setLivePreviewDoc(null);
    setHistory((prev) => redoHistory(prev));
  }, []);

  // Sync if serverDocument updates cleanly from an external reload when not dirty.
  const syncFromServer = useCallback(
    (freshDoc: DeckDocument, freshVersion: number) => {
      setLivePreviewDoc(null);
      setHistory(createHistory(freshDoc));
      const snap = safeStringifyDocument(freshDoc) ?? '';
      lastSavedSnapshotRef.current = snap;
      setLastSavedSnapshot(snap);
      serverVersionRef.current = freshVersion;
      setServerVersion(freshVersion);
      setSaveState('idle');
      setSaveError(null);
      setSelectedElementIds([]);
      setEditingTextElementId(null);
    },
    [],
  );

  // ── Selection & Panels ────────────────────────────────────────────────────
  const selectSlide = useCallback(
    (slideId: string | null) => {
      setLivePreviewDoc(null);
      setSelectedElementIds([]);
      setMultiSelectMode(false);
      setEditingTextElementId(null);
      onSelectSlide(slideId);
    },
    [onSelectSlide],
  );

  const selectElements = useCallback(
    (ids: string[], opts?: { toggle?: boolean }) => {
      if (opts?.toggle && ids.length === 1) {
        const target = ids[0];
        setSelectedElementIds((prev) =>
          prev.includes(target) ? prev.filter((id) => id !== target) : [...prev, target],
        );
        return;
      }
      setSelectedElementIds(ids);
      if (ids.length === 0) {
        setEditingTextElementId(null);
        setActivePanel((cur) => (cur && cur.startsWith('prop-') ? null : cur));
        setSheetSnap((cur) => (activePanel?.startsWith('prop-') ? 'closed' : cur));
      }
    },
    [activePanel],
  );

  const openPanel = useCallback((panel: EditorPanelId, snap: SheetSnap = 'half') => {
    setActivePanel(panel);
    setSheetSnap(snap);
  }, []);

  const closePanel = useCallback(() => {
    setActivePanel(null);
    setSheetSnap('closed');
  }, []);

  const setZoomClamped = useCallback((nextZoom: number) => {
    const z = clampZoom(nextZoom);
    setZoom(z);
    if (z <= 1) setPan({ x: 0, y: 0 });
  }, []);

  const zoomIn = useCallback(() => setZoomClamped(zoom + 0.25), [zoom, setZoomClamped]);
  const zoomOut = useCallback(() => setZoomClamped(zoom - 0.25), [zoom, setZoomClamped]);
  const resetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const recordUpload = useCallback((item: RecentUploadItem) => {
    setRecentUploads((prev) => {
      const deduped = prev.filter((p) => p.url !== item.url);
      return [item, ...deduped].slice(0, 24);
    });
  }, []);

  return {
    doc,
    committedDoc,
    activeSlideId,
    activeSlide,
    serverVersion,
    dirty,
    saveStatus,
    saveError,
    canUndo: canUndoHistory(history),
    canRedo: canRedoHistory(history),
    selectedElementIds: validSelectedElementIds,
    multiSelectMode,
    setMultiSelectMode,
    activePanel,
    sheetSnap,
    setSheetSnap,
    viewMode,
    setViewMode,
    zoom,
    pan,
    setPan,
    setZoom: setZoomClamped,
    zoomIn,
    zoomOut,
    resetZoom,
    editingTextElementId: activeTextEditId,
    setEditingTextElementId,
    recentUploads,
    recordUpload,
    presenting,
    setPresenting,
    presentIndex,
    setPresentIndex,
    commitDocument,
    previewDocument,
    commitExternalDocument,
    syncFromServer,
    undo,
    redo,
    saveNow,
    resolveConflictKeepLocal,
    resolveConflictReload,
    selectSlide,
    selectElements,
    openPanel,
    closePanel,
  };
}
