// ─── R1 Presentation Studio: editor shell ────────────────────────────────────
// The workspace is ONE grid. Toggling Properties or the Agent changes a column
// width, never a row height, so the canvas, filmstrip, toolbar and header never
// move when a panel opens or closes.
//
//   row 1  header     (auto)  title · save state · document actions · Present
//   row 2  tools      (auto)  Toolbar
//   row 3  workspace  (1fr)   filmstrip │ canvas │ properties / agent
//
// Editor state (selection, history, scroll, zoom) survives presentation mode:
// the overlay is a sibling, not a re-render of the editor.
//
// ── Phone layout (md:) ──────────────────────────────────────────────────────
// The three columns above need 468px of fixed chrome before the canvas gets a
// single pixel, which is wider than a 375px phone — so below `md` the SAME
// elements are re-flowed, never re-mounted:
//
//   · the filmstrip becomes a slide-over drawer opened from the header, so
//     slide navigation (and every slide action) stays reachable while the
//     canvas keeps the full width when it is closed;
//   · the properties / agent dock becomes a bottom sheet at 72dvh, still
//     mounted while closed so an agent conversation is never lost;
//   · the toolbar and the zoom bar grow to the 44px touch floor the shared
//     mobile shell enforces, and stay one swipeable row each.
//
// Nothing about the store, the canvas engine, autosave, transitions or the
// save path changes: this file only changes where the same nodes are painted.

'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Presentation } from '@/lib/presentations/schema';
import { newId } from '@/lib/presentations/schema';
import { cn } from '@/lib/utils';
import { PresentationStoreProvider, usePresentationStore } from './store';
import { SlideCanvas } from './SlideCanvas';
import { CodingWorkspace } from './ide/CodingWorkspace';
import { CodingDraftsProvider } from './ide/coding-drafts';
import { CodingContextPanel } from './ide/ContextPanel';
import { SlideNavigator } from './SlideNavigator';
import { PropertiesBar } from './Inspector';
import { AnimationsPanel } from './AnimationsPanel';
import { VisualEditingSurface } from '@/features/editing/VisualEditingSurface';
import { VisualDock } from '@/features/editing/VisualDock';
import { AgentPanel } from './AgentPanel';
import { PresentationMode, requestFullscreenBestEffort } from './PresentationMode';
import { VersionHistory } from './VersionHistory';
import { Toolbar } from './Toolbar';
import { ToolPanelContext, type ToolPanelId } from './tool-panels';
import { SHORTCUTS, isTextEditingTarget } from './shortcuts';
import { validatePresentation } from '@/lib/presentations/validator';
import { loadPortableFile, portableFilename } from '@/lib/presentations/portable';
import { useAutosave } from './useAutosave';
import { snapshotVersion } from '@/lib/presentations/client';
import { StatusDot, ToolButton, ToolDivider } from './editor-ui';
import { useI18n } from '@/lib/i18n/provider';
import { ChevronLeft, Download, Package, PanelRight, Save, Share2, Sparkles, Upload, X, LayoutPanelLeft } from 'lucide-react';
import { CommentsPanel, SharedRoleBadge } from './SharePanels';
import { ShareDialog } from './ShareDialog';
import { R1ptPackageDialog, type ImportedR1ptMeta } from './R1ptPackageDialog';
import type { SharedRole } from '@/lib/presentations/client';
import { ConfirmDialog, useConfirm } from '@/components/ui/useConfirm';
import { isCandidateImageFile, prepareImageForUpload } from './image-upload';
import { useIsPhoneLayout } from '@/lib/hooks/useMediaQuery';
import './studio-mobile.css';

export interface StudioContextValue {
  presentationId: string;
  /** Format version of the open document (M7 fail-closed versioning). */
  formatVersion: number | null;
  /** Element currently in crop mode (viewport-local, not history). */
  cropId: string | null;
  setCropId: (id: string | null) => void;
  /** Collapse the docked AI Agent sidebar cleanly without prop-drilling into tests. */
  collapseAgent?: () => void;
  /**
   * Upload a file and attach it: new image, or replace/fill target element.
   * Resolves to the stored URL, or null when the upload was rejected/failed.
   * `quiet` suppresses the user-facing alerts (paste uses its own fallback).
   */
  uploadFor: (
    target: { kind: 'new' } | { kind: 'replace'; elementId: string },
    file: File,
    opts?: { quiet?: boolean },
  ) => Promise<string | null>;
}

export const StudioContext = React.createContext<StudioContextValue>({
  presentationId: '',
  formatVersion: null,
  cropId: null,
  setCropId: () => {},
  uploadFor: async () => null,
});

export function useStudio(): StudioContextValue {
  return React.useContext(StudioContext);
}

const DOCK_MIN = 248;
const DOCK_MAX = 460;
const AGENT_MIN = 300;
const AGENT_MAX = 560;
const AGENT_WIDTH_STORAGE_KEY = 'r1-studio-agent-w-v1';

export interface SharedStudioAccess {
  token: string;
  role: SharedRole;
}

function Shell({ presentationId, shared }: { presentationId: string; shared?: SharedStudioAccess }) {
  const { doc, selection, dispatch, undo, redo, select, commitExternal, disarmAnimationPainter } = usePresentationStore();
  const { t } = useI18n();
  const { status, saveNow, lastSaved } = useAutosave(presentationId, shared ? { shareToken: shared.token } : undefined);
  // Link-shared view/comment roles cannot mutate: the store gates every
  // command and the server re-enforces the role on each request.
  const readOnly = Boolean(shared && shared.role !== 'edit');
  const [presenting, setPresenting] = useState(false);
  const [dockTab, setDockTab] = useState<'properties' | 'context' | 'comments' | 'animations' | 'visual'>('properties');
  const [dockOpen, setDockOpen] = useState(true);
  const [agentOpen, setAgentOpen] = useState(!shared);
  const [dockWidth, setDockWidth] = useState(320);
  const [agentWidth, setAgentWidth] = useState(() => {
    if (typeof window === 'undefined') return 368;
    try {
      const saved = Number(window.localStorage?.getItem(AGENT_WIDTH_STORAGE_KEY));
      if (Number.isFinite(saved) && saved >= AGENT_MIN && saved <= AGENT_MAX) return saved;
    } catch {
      /* noop */
    }
    return 368;
  });
  const [historyOpen, setHistoryOpen] = useState(false);
  const [cropId, setCropId] = useState<string | null>(null);
  /* Phone-only: the filmstrip is a slide-over drawer rather than a column, so
     the canvas gets the full width of a 375px screen. Desktop ignores this
     entirely — `isPhone` is false above `md`, and the drawer's positioning
     classes are all `md:`-prefixed. */
  const isPhone = useIsPhoneLayout();
  const [filmstripOpen, setFilmstripOpen] = useState(false);
  /* A phone starts with the dock, agent drawer and filmstrip shut: overlays on a
     375px screen would cover the canvas on load. This runs ONCE on entering the
     phone layout. */
  const phoneLayoutHandled = useRef(false);
  useEffect(() => {
    if (phoneLayoutHandled.current || !isPhone) return;
    phoneLayoutHandled.current = true;
    setDockOpen(false);
    setAgentOpen(false);
    setFilmstripOpen(false);
  }, [isPhone]);

  // Escape closes the drawer. It runs after the presentation-mode guard below,
  // so F5 / presenting is unaffected.
  useEffect(() => {
    if (!isPhone || !filmstripOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFilmstripOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isPhone, filmstripOpen]);

  // Choosing a slide is the whole point of the drawer on a phone: close it so
  // the canvas the user just selected into is actually visible.
  const lastSlideRef = useRef(selection.slideId);
  useEffect(() => {
    if (selection.slideId !== lastSlideRef.current) {
      lastSlideRef.current = selection.slideId;
      if (filmstripOpen) setFilmstripOpen(false);
    }
  }, [selection.slideId, filmstripOpen]);
  // Which contextual tool panel (Insert / By type / Align / Arrange) the
  // properties dock is showing. Opening one always raises the dock, so a click
  // on a toolbar tool is never silently swallowed by a closed panel.
  const [toolPanel, setToolPanelState] = useState<ToolPanelId | null>(null);
  // The Share dialog is the professional sharing surface: it owns the
  // visibility, the link, the role, the copy action and the revocation.
  const [shareOpen, setShareOpen] = useState(false);
  const [r1ptOpen, setR1ptOpen] = useState(false);
  const [importedR1ptMeta, setImportedR1ptMeta] = useState<ImportedR1ptMeta | null>(null);
  const setToolPanel = useCallback((next: ToolPanelId | null) => {
    setToolPanelState(next);
    if (next) {
      setDockTab('properties');
      setDockOpen(true);
    }
  }, []);
  // Coding Mode is viewport-local Studio state (like cropId): the same slide,
  // same store, same presentation — only the canvas cell changes.
  const [mode, setMode] = useState<'slide' | 'code'>('slide');
  /* Phone: Coding Mode is withheld entirely. The desktop code editor is a
     keyboard-first IDE that cannot work on a 375px screen, so the toolbar
     toggle is not rendered below `md` (see the `isPhone` branch at the Shell's
     Toolbar wiring) and a live code view is snapped back here — this also
     covers a desktop window resized below the boundary while coding. Desktop
     behaviour (the tool button and Ctrl+E) is untouched. */
  useEffect(() => {
    if (isPhone) setMode('slide');
  }, [isPhone]);
  const [importError, setImportError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const { open: confirmOpen, dialogProps: confirmProps, confirm, close: closeConfirm } = useConfirm();
  const fileRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const agentDockRef = useRef<HTMLDivElement>(null);

  // ── Coding Mode asks for the agent over a DOM event ────────────────────
  // The agent is docked HERE, on the right, in both modes. Coding Mode has no
  // bottom panel for it, so a click on its activity-bar entry (or its palette
  // command) requests this dock instead of owning a second copy of the panel.
  const openAgentDock = useCallback(() => {
    if (!shared) setAgentOpen(true);
  }, [shared]);
  useEffect(() => {
    window.addEventListener('r1-ide:open-agent', openAgentDock);
    return () => window.removeEventListener('r1-ide:open-agent', openAgentDock);
  }, [openAgentDock]);

  // ── dock resizing: real editor sliders, not fixed columns ───────────────
  const onDockResize = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = dockRef.current?.offsetWidth ?? 320;
    const move = (ev: PointerEvent) => {
      setDockWidth(Math.max(DOCK_MIN, Math.min(DOCK_MAX, startW - (ev.clientX - startX))));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }, []);

  const onAgentResize = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = agentDockRef.current?.offsetWidth ?? 368;
    let latestW = startW;
    const move = (ev: PointerEvent) => {
      latestW = Math.max(AGENT_MIN, Math.min(AGENT_MAX, startW - (ev.clientX - startX)));
      setAgentWidth(latestW);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      try {
        window.localStorage?.setItem(AGENT_WIDTH_STORAGE_KEY, String(Math.round(latestW)));
      } catch {
        /* noop */
      }
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }, []);

  // M4: canonical .r1presentation download — the exact Presentation State
  // document (validated before download so the file always re-imports cleanly).
  const downloadR1File = useCallback(() => {
    setExportError(null);
    try {
      const check = validatePresentation(doc);
      if (!check.valid) {
        setExportError(check.issues[0]?.message ?? 'Document is invalid.');
        return;
      }
      const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = portableFilename(doc.title);
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setExportError(e instanceof Error ? e.message : 'Export failed');
    }
  }, [doc]);

  // M5: import a canonical .r1presentation file. The file is re-validated with
  // the same parse + presentation gates as server state, then committed as ONE
  // undo step (Ctrl+Z returns to the deck that was open).
  const onImportFile = useCallback(async (f: File) => {
    setImportError(null);
    const res = await loadPortableFile(f);
    if (!res.ok) { setImportError(res.error); return; }
    confirm({
      title: t('studio.import.title'),
      message: t('studio.import.confirm', { title: res.title }),
      confirmLabel: t('common.save'),
      destructive: false,
      onConfirm: () => {
        commitExternal(res.doc, 'Import .r1presentation');
        select({ slideId: res.doc.slides[0]?.id ?? null, elementIds: [] });
        saveNow();
      },
    });
  }, [commitExternal, select, saveNow, confirm, t]);

  // ── global shortcuts ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTextEditingTarget(e)) return;
      if (presenting) return;
      // F5 presents from anywhere in the editor. A keypress is a user gesture,
      // so fullscreen can be requested here too (and is skipped if refused).
      if (e.key === 'F5') { e.preventDefault(); requestFullscreenBestEffort(); setPresenting(true); return; }
      const hit = SHORTCUTS.find((s) => {
        try { return s.match(e); } catch { return false; }
      });
      if (!hit) return;
      const slide = doc.slides.find((s) => s.id === selection.slideId);
      const ids = selection.elementIds;
      switch (hit.id) {
        case 'undo': e.preventDefault(); undo(); return;
        case 'redo': e.preventDefault(); redo(); return;
        case 'duplicate':
          if (slide && ids.length) { e.preventDefault(); dispatch({ type: 'duplicate_element', label: 'Duplicate', payload: { slideId: slide.id, elementIds: ids } }); }
          return;
        case 'delete':
          if (slide && ids.length) { e.preventDefault(); dispatch({ type: 'remove_element', label: 'Delete', payload: { slideId: slide.id, elementIds: ids } }); }
          return;
        case 'lock':
          if (slide && ids.length) {
            e.preventDefault();
            const anyUnlocked = slide.elements.some((x) => ids.includes(x.id) && !x.locked);
            dispatch({ type: 'set_lock', label: anyUnlocked ? 'Lock' : 'Unlock', payload: { slideId: slide.id, elementIds: ids, locked: anyUnlocked } });
          }
          return;
        case 'hide':
          if (slide && ids.length) { e.preventDefault(); dispatch({ type: 'set_hidden', label: 'Hide', payload: { slideId: slide.id, elementIds: ids, hidden: true } }); }
          return;
        case 'forward':
          if (slide && ids.length === 1) { e.preventDefault(); dispatch({ type: 'set_layer', label: 'Bring forward', payload: { slideId: slide.id, elementId: ids[0], op: 'forward' } }); }
          return;
        case 'backward':
          if (slide && ids.length === 1) { e.preventDefault(); dispatch({ type: 'set_layer', label: 'Send backward', payload: { slideId: slide.id, elementId: ids[0], op: 'backward' } }); }
          return;
        case 'escape':
          disarmAnimationPainter();
          if (ids.length) select({ slideId: selection.slideId, elementIds: [] });
          return;
        case 'select-all':
          if (slide) { e.preventDefault(); select({ slideId: slide.id, elementIds: slide.elements.filter((x) => !x.hidden).map((x) => x.id) }); }
          return;
        case 'group':
          if (slide && ids.length >= 2) { e.preventDefault(); dispatch({ type: 'group', label: 'Group', payload: { slideId: slide.id, elementIds: ids } }); }
          return;
        case 'ungroup': {
          if (!slide || ids.length === 0) return;
          const groupId = slide.elements.find((x) => ids.includes(x.id))?.groupId;
          if (groupId) { e.preventDefault(); dispatch({ type: 'ungroup', label: 'Ungroup', payload: { slideId: slide.id, groupId } }); }
          return;
        }
        case 'copy':
          if (slide && ids.length) {
            e.preventDefault();
            const els = slide.elements.filter((x) => ids.includes(x.id)).map((x) => JSON.parse(JSON.stringify(x)));
            void navigator.clipboard?.writeText(JSON.stringify({ r1presentation: true, elements: els })).catch(() => {});
            (window as unknown as { __r1clip?: unknown }).__r1clip = els;
          }
          return;
        case 'paste': {
          // Text/image files handled by paste listener; this is element paste.
          const clip = (window as unknown as { __r1clip?: unknown[] }).__r1clip;
          if (slide && Array.isArray(clip) && clip.length) {
            e.preventDefault();
            const raw = clip as unknown as Array<Record<string, unknown>>;
            const copies: Array<Record<string, unknown>> = raw.map((c) => ({
              ...c,
              id: newId('el'),
              x: (typeof c.x === 'number' ? c.x : 96) + 24,
              y: (typeof c.y === 'number' ? c.y : 96) + 24,
            }));
            dispatch({
              type: 'apply_transaction', label: `Paste ${copies.length} element(s)`,
              payload: {
                slideId: slide.id,
                ops: copies.map((c) => ({
                  type: 'add_element', label: 'Paste',
                  payload: {
                    slideId: slide.id,
                    kind: typeof c.kind === 'string' ? c.kind : 'rect',
                    x: c.x, y: c.y, w: c.w, h: c.h, props: c,
                  },
                })),
              },
            });
          }
          return;
        }
        case 'nudge-up': case 'nudge-down': case 'nudge-left': case 'nudge-right': {
          if (slide && ids.length) {
            e.preventDefault();
            const step = e.shiftKey ? 10 : 1;
            const moves: Record<string, { x: number; y: number }> = {};
            for (const el of slide.elements) {
              if (!ids.includes(el.id) || el.locked) continue;
              moves[el.id] = {
                x: el.x + (hit.id === 'nudge-left' ? -step : hit.id === 'nudge-right' ? step : 0),
                y: el.y + (hit.id === 'nudge-up' ? -step : hit.id === 'nudge-down' ? step : 0),
              };
            }
            dispatch({ type: 'move_element', label: 'Nudge', payload: { slideId: slide.id, moves } });
          }
          return;
        }
        case 'prev-slide': case 'next-slide': {
          const i = doc.slides.findIndex((s) => s.id === selection.slideId);
          const n = hit.id === 'prev-slide' ? i - 1 : i + 1;
          if (doc.slides[n]) { e.preventDefault(); select({ slideId: doc.slides[n].id, elementIds: [] }); }
          return;
        }
        case 'html-mode': {
          /* Phone layout: no Coding Mode (no tool button, no shortcut). The
             snap-back effect beside the mode state already guarantees the
             slide canvas; this skips the flip so nothing ever enters a mode
             it cannot leave. */
          if (isPhone) return;
          e.preventDefault();
          setMode((m) => (m === 'slide' ? 'code' : 'slide'));
          return;
        }
        default:
          return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doc, selection, dispatch, undo, redo, select, presenting, isPhone]);

  const uploadFor = useCallback(async (
    target: { kind: 'new' } | { kind: 'replace'; elementId: string },
    f: File,
    opts?: { quiet?: boolean },
  ): Promise<string | null> => {
    if (!selection.slideId) return null;
    const fail = (message: string): null => {
      if (!opts?.quiet) alert(message);
      return null;
    };
    if (!isCandidateImageFile(f)) {
      return fail(`“${f.name || 'That file'}” is not a supported image (use PNG, JPEG, WebP, or GIF).`);
    }
    if (f.size === 0) return fail('Image file is empty.');
    if (f.size > 6 * 1024 * 1024) return fail('Image is larger than 6 MB.');
    // Import perf: camera-roll photos arrive at 4–12 MB but a slide never
    // renders past 1280px. Downscale off the critical path before the upload so
    // read/encode/network/storage all scale with the pixels actually shown. The
    // original is returned untouched when no gain is possible.
    const payload = await prepareImageForUpload(f);
    const fd = new FormData();
    fd.append('file', payload, payload.name || f.name || 'image');
    // Link-shared editors upload through the token-validated endpoint.
    const uploadUrl = shared
      ? `/api/shared/${encodeURIComponent(shared.token)}/images`
      : `/api/presentations/${presentationId}/images`;
    let res: Response;
    try {
      res = await fetch(uploadUrl, { method: 'POST', body: fd });
    } catch {
      return fail('Upload failed. Check your connection and try again.');
    }
    if (!res.ok) {
      const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
      return fail(errBody?.error || `Upload failed (${res.status}).`);
    }
    let url: string;
    try {
      ({ url } = await res.json());
    } catch {
      return fail('Upload failed. The server sent an unreadable response.');
    }
    if (typeof url !== 'string' || !url) return fail('Upload failed. The server sent an unreadable response.');
    const slide = doc.slides.find((s) => s.id === selection.slideId);
    if (target.kind === 'replace' && slide) {
      const el = slide.elements.find((e) => e.id === target.elementId);
      if (el?.kind === 'image') {
        dispatch({ type: 'set_image_url', label: 'Replace image', payload: { slideId: slide.id, elementId: el.id, imageUrl: url } });
        return url;
      }
      if (el?.kind === 'image-slot') {
        dispatch({ type: 'fill_image_slot', label: 'Fill image slot', payload: { slideId: slide.id, elementId: el.id, imageUrl: url } });
        return url;
      }
    }
    dispatch({ type: 'add_element', label: 'Upload image', payload: { slideId: selection.slideId, kind: 'image', x: 200, y: 150, w: 480, h: 320, props: { imageUrl: url } } });
    return url;
  }, [selection.slideId, presentationId, dispatch, doc.slides, shared]);

  // ── image paste / file upload ──
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.files;
      if (!items || items.length === 0) return;
      const file = Array.from(items).find((f) => isCandidateImageFile(f));
      if (!file || !selection.slideId || readOnly) return;
      e.preventDefault();
      if (file.size > 6 * 1024 * 1024) { alert('Image is larger than 6 MB.'); return; }
      const slide = doc.slides.find((s) => s.id === selection.slideId);
      const selectedSlot = slide?.elements.find((x) => selection.elementIds.includes(x.id) && x.kind === 'image-slot');
      // Prefer the stored upload (keeps the document lean and shareable);
      // fall back to an inline data URL only when the upload is unavailable.
      const stored = await uploadFor(
        selectedSlot && slide ? { kind: 'replace', elementId: selectedSlot.id } : { kind: 'new' },
        file,
        { quiet: true },
      );
      if (stored) return;
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = reject;
        r.readAsDataURL(file);
      });
      if (selectedSlot && slide) {
        dispatch({ type: 'fill_image_slot', label: 'Fill image slot', payload: { slideId: slide.id, elementId: selectedSlot.id, imageUrl: dataUrl } });
      } else {
        dispatch({
          type: 'add_element', label: 'Paste image',
          payload: { slideId: selection.slideId, kind: 'image', x: 200, y: 150, w: 480, h: 320, props: { imageUrl: dataUrl } },
        });
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [doc, selection, dispatch, uploadFor, readOnly]);

  const onUploadFile = async (f: File) => {
    await uploadFor({ kind: 'new' }, f);
  };

  const collapseAgent = useCallback(() => setAgentOpen(false), []);

  const studioCtx = useMemo<StudioContextValue>(() => ({
    presentationId,
    formatVersion: doc.schemaVersion ?? null,
    cropId,
    setCropId,
    collapseAgent,
    uploadFor: (target, file, opts) => uploadFor(target, file, opts),
  }), [presentationId, doc.schemaVersion, cropId, collapseAgent, uploadFor]);

  const doSnapshot = useCallback(async () => {
    try {
      await snapshotVersion(presentationId, 'Manual checkpoint');
      setHistoryOpen(true);
    } catch {
      alert('Could not save version.');
    }
  }, [presentationId]);

  const slideCount = doc.slides.length;
  const currentIndex = doc.slides.findIndex((s) => s.id === selection.slideId) + 1;

  /* The secondary actions (save / version / upload / download / import /
     share). On a phone only, they slide horizontally as one full-width row
     under the title, so the title, slide counter and Present stay reachable in
     the first row. On desktop these exact nodes sit directly in the header —
     the wrapper element does not exist there at all, which keeps the desktop
     DOM and layout byte-identical to the pre-phone version. */
  const secondaryTools = (
    <>
      {!readOnly && (
        <>
          <ToolButton label="Save now" iconOnly tip="left" onClick={saveNow} icon={<Save size={15} strokeWidth={1.75} />} />
          {!shared && (
            <ToolButton label="Save a version" iconOnly tip="left" onClick={() => void doSnapshot()} icon={<HistoryGlyph />} />
          )}
          <ToolButton
            label="Upload image"
            iconOnly
            tip="left"
            onClick={() => fileRef.current?.click()}
            icon={<Upload size={15} strokeWidth={1.75} />}
          />
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,.png,.jpg,.jpeg,.webp,.gif"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void onUploadFile(f); e.target.value = ''; }}
          />
          <ToolButton
            label="Download .r1presentation"
            iconOnly
            tip="left"
            onClick={downloadR1File}
            icon={<Download size={15} strokeWidth={1.75} />}
          />
          <ToolButton
            label="Import .r1presentation"
            iconOnly
            tip="left"
            onClick={() => importRef.current?.click()}
            icon={<Upload size={15} strokeWidth={1.75} className="-scale-y-100" />}
          />
          <input
            ref={importRef}
            type="file"
            accept=".r1presentation.json,application/json"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void onImportFile(f); e.target.value = ''; }}
          />

          <ToolDivider />
        </>
      )}
      <ToolButton
        label="Studio 4.0 .r1pt Package"
        iconOnly
        tip="left"
        onClick={() => setR1ptOpen(true)}
        data-testid="studio-r1pt-open"
        icon={<Package size={15} strokeWidth={1.75} />}
      />
      {!shared && (
        <ToolButton
          label={t('studio.share.title')}
          iconOnly
          tip="left"
          onClick={() => setShareOpen(true)}
          icon={<Share2 size={15} strokeWidth={1.75} />}
        />
      )}
    </>
  );

  return (
    <ToolPanelContext.Provider value={{ panel: toolPanel, setPanel: setToolPanel }}>
    <StudioContext.Provider value={studioCtx}>
      <div
        className="relative grid h-full min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[auto_auto_minmax(0,1fr)] overflow-hidden bg-white dark:bg-slate-950"
        data-testid="studio-shell"
      >
        {/* ── header ──────────────────────────────────────────────────────
            `grid-cols-[minmax(0,1fr)]` on the shell above is load-bearing.
            Without it the single implicit column is `auto`, whose maximum is
            max-content — and the min-content width of a slide canvas is the
            1280px stage. That track would grow past the viewport and the
            canvas would be clipped instead of refitting to a phone. */}
        <header className="flex h-11 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-2.5 max-md:h-auto max-md:flex-wrap max-md:gap-y-1 max-md:py-1 dark:border-slate-800 dark:bg-slate-950">
          {/* Phone only: the filmstrip is a drawer there, so it needs a handle.
              `aria-expanded` + `aria-controls` mirror the drawer exactly, which
              is what a screen reader announces on both ends. */}
          {mode !== 'code' && (
            <ToolButton
              label={t('studio.chrome.slidesRegion')}
              iconOnly
              className="md:hidden"
              aria-expanded={filmstripOpen}
              aria-controls="r1-studio-filmstrip"
              onClick={() => setFilmstripOpen((v) => !v)}
              icon={filmstripOpen ? <X size={15} strokeWidth={1.75} /> : <LayoutPanelLeft size={15} strokeWidth={1.75} />}
            />
          )}
          <input
            value={doc.title}
            onChange={(e) => dispatch({ type: 'update_title', label: 'Rename presentation', payload: { title: e.target.value } })}
            aria-label={t('studio.chrome.title')}
            className="h-7 min-w-0 max-w-[22rem] flex-1 rounded-[5px] border border-transparent bg-transparent px-1.5 text-[13px] font-semibold tracking-[-0.01em] text-slate-900 transition-colors hover:border-slate-200 focus:border-slate-400 focus:outline-none dark:text-slate-50 dark:hover:border-slate-700 dark:focus:border-slate-600"
          />
          <span className="hidden shrink-0 items-center gap-1.5 text-[11px] text-slate-400 sm:flex">
            <StatusDot tone={status === 'saving' ? 'busy' : status === 'error' ? 'error' : 'ok'} />
            <span className="tabular-nums" aria-live="polite">
              {status === 'saving' ? 'Saving…' : status === 'error' ? 'Save failed' : lastSaved ? `Saved ${lastSaved}` : 'Local changes'}
            </span>
          </span>
          {/* Save state is hidden below `sm`; slide position takes its place on
              a phone precisely because the filmstrip is a drawer there and the
              user otherwise has no way to tell where they are in the deck. */}
          <span className="shrink-0 tabular-nums text-[11px] text-slate-400 md:hidden" aria-label={t('studio.chrome.slidePosition')}>
            {currentIndex > 0 ? `${currentIndex} / ${slideCount}` : `${slideCount} slides`}
          </span>
          <span className="hidden shrink-0 tabular-nums text-[11px] text-slate-400 md:inline" aria-label={t('studio.chrome.slidePosition')}>
            {currentIndex > 0 ? `${currentIndex} / ${slideCount}` : `${slideCount} slides`}
          </span>
          {shared && <SharedRoleBadge role={shared.role} />}
          {importedR1ptMeta && (
            <button
              type="button"
              onClick={() => setR1ptOpen(true)}
              data-testid="studio-r1pt-header-badge"
              title={importedR1ptMeta.detail}
              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                importedR1ptMeta.statusKey === 'verified-publisher'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : importedR1ptMeta.statusKey === 'unsigned'
                    ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
              }`}
            >
              {importedR1ptMeta.statusKey === 'verified-publisher'
                ? 'Verified .r1pt'
                : importedR1ptMeta.statusKey === 'unsigned'
                  ? 'Unsigned .r1pt'
                  : 'Untrusted .r1pt'}
            </button>
          )}

          <span className="hidden min-w-0 flex-1 md:block" aria-hidden="true" />
          <ToolDivider className="hidden md:inline-block" />

          {isPhone ? (
            <div className="r1-scroll-none flex items-center gap-1.5 max-md:order-5 max-md:w-full max-md:flex-nowrap max-md:overflow-x-auto max-md:py-0.5">
              {secondaryTools}
            </div>
          ) : (
            secondaryTools
          )}

          <ToolButton
            label="Present"
            keys="F5"
            variant="primary"
            className="ms-auto max-md:order-4 md:hidden"
            onClick={() => {
              // Fullscreen is requested HERE, inside the click gesture, because
              // the browser rejects it from an effect once this mode mounts.
              requestFullscreenBestEffort();
              setPresenting(true);
            }}
            icon={<PresentationGlyph />}
          />

          {(importError || exportError) && (
            <span className="max-w-[14rem] shrink-0 truncate text-[11px] text-red-600" role="alert">
              {importError ?? exportError}
            </span>
          )}
        </header>

        {/* ── tools ──────────────────────────────────────────────────────── */}
        <div className="shrink-0 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
          <Toolbar
            onPresent={isPhone ? undefined : () => {
              requestFullscreenBestEffort();
              setPresenting(true);
            }}
            onOpenHistory={shared ? undefined : () => setHistoryOpen(true)}
            onToggleProperties={() => {
              if (dockOpen && dockTab === 'properties') setDockOpen(false);
              else { setDockTab('properties'); setDockOpen(true); }
            }}
            propertiesOpen={dockOpen && dockTab === 'properties'}
            onToggleAgent={shared ? undefined : () => setAgentOpen((o) => !o)}
            agentOpen={agentOpen}
            mode={mode}
            /* Phone: the Coding Mode switch is not offered (see the snap-back
               effect at the mode state). `undefined` makes the Toolbar drop
               the button; desktop above `md` keeps Ctrl+E and the switch. */
            onToggleMode={shared || isPhone ? undefined : () =>
              // The agent lives in the right dock in BOTH modes, so the dock is
              // never collapsed for a mode switch: the conversation and the
              // editor stay exactly where the user left them.
              setMode((m) => (m === 'slide' ? 'code' : 'slide'))
            }
          />
        </div>

        {/* ── workspace: filmstrip/canvas │ properties dock │ docked AI Agent */}
        <div
          className="r1-studio-workspace grid min-h-0 min-w-0"
          data-dock={dockOpen ? 'open' : 'closed'}
          data-agent={!shared && agentOpen && !presenting ? 'open' : 'closed'}
        >
          {/* Coding Mode takes the whole workspace cell: its own activity bar
              and explorer replace the filmstrip, so the editor gets the space
              the filmstrip would have used. The dock, header and toolbar are
              untouched, and the same store serves both modes.
              The drafts provider sits ABOVE the mode switch (keyed by
              presentation): unsaved source buffers survive toggling between
              slide and code mode, and reset when another deck opens. */}
          <CodingDraftsProvider key={presentationId}>
          <div
            className="r1-studio-columns relative grid min-h-0 min-w-0"
            data-code={mode === 'code'}
          >
            {/* Scrim: on a phone the filmstrip floats over the canvas, so a tap
                outside it must dismiss it. `md:hidden` keeps it out of the
                desktop tree entirely. */}
            {filmstripOpen && (
              <div
                className="absolute inset-0 z-20 bg-slate-950/40 md:hidden"
                aria-hidden="true"
                onClick={() => setFilmstripOpen(false)}
              />
            )}
            {mode !== 'code' && (
              <aside
                id="r1-studio-filmstrip"
                className={cn(
                  'min-h-0 overflow-hidden border-e border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950',
                  // Phone: a slide-over anchored to the inline-start edge, above
                  // the canvas, below the header. Closed it is removed from the
                  // layout entirely so the canvas really does get the width.
                  'max-md:absolute max-md:inset-y-0 max-md:start-0 max-md:z-30 max-md:w-[min(82vw,264px)] max-md:border-e-0 max-md:border-e max-md:shadow-elevated',
                  filmstripOpen ? 'max-md:block' : 'max-md:hidden',
                )}
                data-testid="workspace-left"
                aria-label={t('studio.chrome.slidesRegion')}
              >
                <SlideNavigator onNavigate={() => setFilmstripOpen(false)} />
              </aside>
            )}
            <main
              className="min-h-0 min-w-0 overflow-hidden"
              data-testid="workspace-canvas"
              aria-label={mode === 'code' ? 'Coding Mode' : t('studio.chrome.canvasRegion')}
            >
              {mode === 'code' ? <CodingWorkspace saveState={status} /> : <VisualEditingSurface><SlideCanvas /></VisualEditingSurface>}
            </main>
          </div>
          </CodingDraftsProvider>

          <div
            ref={dockRef}
            className={cn(
              'r1-studio-dock relative flex min-h-0 min-w-0 overflow-hidden',
              'max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:h-[72dvh] max-md:rounded-t-xl max-md:border-t max-md:border-slate-200 max-md:shadow-elevated dark:max-md:border-slate-800',
              // Closed on a phone the sheet must leave the viewport entirely —
              // the wrapper is what paints, not the <aside> inside it.
              !dockOpen && 'max-md:hidden',
            )}
            style={{ ['--r1-dock-w' as string]: dockOpen ? `${dockWidth}px` : '0px' }}
          >
            {dockOpen && (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label={t('studio.chrome.resizePanel')}
                onPointerDown={onDockResize}
                className="absolute -start-1 top-0 z-10 hidden h-full w-2 cursor-col-resize md:block"
              >
                <span className="absolute start-1 top-0 h-full w-px bg-slate-200 transition-colors hover:bg-slate-900 dark:bg-slate-800 dark:hover:bg-slate-100" />
              </div>
            )}
                {/* The dock shell is ALWAYS rendered: `hidden` removes it from
                    layout, tab order and assistive tech without unmounting, so
                    the AgentPanel below never loses its conversation when the
                    dock closes or another tab is selected. Minimizing is pure
                    chrome around a living session. */}
                <aside
                  className={cn(
                    'min-h-0 w-full flex-col border-s border-slate-200 bg-white max-md:border-s-0 dark:border-slate-800 dark:bg-slate-950',
                    dockOpen ? 'flex' : 'hidden',
                  )}
                  data-testid="workspace-dock"
                  aria-label={t('studio.chrome.dockRegion')}
                >
                  <div className="flex h-11 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-slate-200 px-1.5 r1-scroll-none md:h-9 dark:border-slate-800">
                    <ToolButton label={t('studio.dock.properties')} size="sm" active={dockTab === 'properties'} onClick={() => setDockTab('properties')} />
                    {!shared && (
                      <ToolButton label="Animations" size="sm" active={dockTab === 'animations'} onClick={() => setDockTab('animations')} />
                    )}
                    {!shared && (
                      <ToolButton label="Visual" size="sm" active={dockTab === 'visual'} onClick={() => setDockTab('visual')} />
                    )}
                    {(shared || (doc.comments?.length ?? 0) > 0 || doc.sharing?.visibility === 'link') && (
                      <ToolButton
                        label={t('studio.comments.title')}
                        size="sm"
                        active={dockTab === 'comments'}
                        onClick={() => setDockTab('comments')}
                      />
                    )}
                    {mode === 'code' && (
                      <ToolButton
                        label="Slide context"
                        size="sm"
                        active={dockTab === 'context'}
                        onClick={() => setDockTab('context')}
                      />
                    )}
                    <span className="ms-auto">
                      <ToolButton
                        label="Collapse panel"
                        iconOnly
                        size="sm"
                        tip="left"
                        onClick={() => setDockOpen(false)}
                        icon={<PanelRight size={15} strokeWidth={1.75} />}
                      />
                    </span>
                  </div>
                  <div className="min-h-0 flex-1 overflow-hidden">
                    {dockTab === 'context' ? (
                      <CodingContextPanel />
                    ) : dockTab === 'visual' ? (
                      <VisualDock />
                    ) : dockTab === 'animations' ? (
                      <AnimationsPanel />
                    ) : dockTab === 'comments' ? (
                      <CommentsPanel
                        presentationId={presentationId}
                        token={shared?.token}
                        mode={shared ? 'shared' : 'owner'}
                        role={shared?.role ?? 'edit'}
                      />
                    ) : (
                      <PropertiesBar />
                    )}
                  </div>
                </aside>
          </div>

          {/* Antigravity-style docked resizable AI Agent panel on the right
              workspace column on desktop; clean bottom sheet drawer on mobile. */}
          {!shared && (
            <div
              ref={agentDockRef}
              className={cn(
                'r1-studio-agent relative flex min-h-0 min-w-0 overflow-hidden',
                'max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-40 max-md:h-[76dvh] max-md:rounded-t-2xl max-md:border-t max-md:border-slate-200 max-md:shadow-2xl dark:max-md:border-slate-800',
                !agentOpen && 'max-md:hidden',
              )}
              style={{ ['--r1-agent-w' as string]: agentOpen && !presenting ? `${agentWidth}px` : '0px' }}
            >
              {agentOpen && !presenting && (
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Resize AI Agent panel"
                  data-testid="agent-resize-handle"
                  onPointerDown={onAgentResize}
                  className="group absolute -start-1 top-0 z-10 hidden h-full w-2 cursor-col-resize md:block"
                >
                  <span className="absolute start-1 top-0 h-full w-px bg-slate-200 transition-colors group-hover:w-0.5 group-hover:bg-emerald-500 dark:bg-slate-800 dark:group-hover:bg-emerald-400" />
                </div>
              )}
              <aside
                data-testid="agent-sidebar"
                aria-label={t('studio.dock.agent')}
                className={cn(
                  'min-h-0 w-full flex-col border-s border-slate-200 bg-white max-md:border-s-0 dark:border-slate-800 dark:bg-slate-950',
                  agentOpen && !presenting ? 'flex' : 'hidden',
                )}
              >
                <div
                  data-testid="agent-keepalive"
                  className={agentOverlayVisibleClass(agentOpen, presenting)}
                >
                  <AgentPanel />
                </div>
              </aside>
            </div>
          )}
        </div>

        {/* Docked right-edge opener rail when the AI Agent panel is collapsed:
            replaces the old floating modal/pill without floating over the slide. */}
        {!presenting && !agentOpen && !shared && (
          <button
            type="button"
            data-testid="agent-rail-open"
            onClick={() => setAgentOpen(true)}
            aria-label="Open AI Agent panel"
            className={cn(
              'fixed end-0 top-1/2 z-30 flex -translate-y-1/2 flex-col items-center gap-1.5 rounded-s-xl border border-e-0 border-slate-200 bg-white/95 px-1.5 py-3 text-[11px] font-semibold text-slate-700 shadow-lg transition-colors hover:bg-slate-50 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-emerald-300',
              'max-md:top-auto max-md:bottom-[calc(env(safe-area-inset-bottom)+3.75rem)] max-md:translate-y-0',
            )}
          >
            <Sparkles size={14} strokeWidth={2} className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span className="max-md:hidden" style={{ writingMode: 'vertical-rl' }}>AI Agent</span>
          </button>
        )}
        {!presenting && !dockOpen && (
          <div
            className={cn(
              'absolute z-20 flex flex-col items-center gap-1',
              mode === 'code' ? 'bottom-2 end-2' : 'end-2 top-[5.25rem]',
              'max-md:bottom-[calc(env(safe-area-inset-bottom)+4.25rem)] max-md:end-2 max-md:top-auto max-md:flex-row',
            )}
          >
            <ToolButton
              label={t('studio.chrome.showProperties')}
              iconOnly
              tip="left"
              onClick={() => { setDockTab('properties'); setDockOpen(true); }}
              className="shadow-elevated"
              icon={<ChevronLeft size={15} strokeWidth={1.75} />}
            />
          </div>
        )}

        {historyOpen && (
          <div
            className="fixed inset-0 z-40 flex justify-end bg-black/30"
            role="dialog"
            aria-modal="true"
            aria-label={t('studio.chrome.versionHistory')}
            onClick={() => setHistoryOpen(false)}
          >
            <div
              className="h-full w-80 overflow-y-auto border-s border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950"
              onClick={(e) => e.stopPropagation()}
            >
              <VersionHistory />
            </div>
          </div>
        )}
        {presenting && <PresentationMode onExit={() => setPresenting(false)} />}
        <ShareDialog
          open={shareOpen}
          presentationId={presentationId}
          title={doc.title}
          onClose={() => setShareOpen(false)}
        />
        <R1ptPackageDialog
          open={r1ptOpen}
          onClose={() => setR1ptOpen(false)}
          doc={doc}
          readOnly={readOnly}
          importedMeta={importedR1ptMeta}
          onImported={(nextDoc, meta) => {
            commitExternal(nextDoc, 'Import .r1pt package');
            select({ slideId: nextDoc.slides[0]?.id ?? null, elementIds: [] });
            setImportedR1ptMeta(meta);
            saveNow();
          }}
        />
        <ConfirmDialog {...confirmProps} open={confirmOpen} onCancel={closeConfirm} />
      </div>
    </StudioContext.Provider>
    </ToolPanelContext.Provider>
  );
}

function PresentationGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.5" y="4" width="19" height="12.5" rx="1.6" />
      <path d="M12 16.5v3M9 20h6" />
    </svg>
  );
}

function HistoryGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 9A9 9 0 1 1 3 12.5" />
      <path d="M3 4.5V9h4.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}

function agentOverlayVisibleClass(open: boolean, presenting: boolean): string {
  return open && !presenting ? 'min-h-0 flex-1 overflow-hidden' : 'hidden';
}

export function Studio({ presentationId, initial, shared }: { presentationId: string; initial: Presentation; shared?: SharedStudioAccess }) {
  return (
    <PresentationStoreProvider initial={initial} readOnly={Boolean(shared && shared.role !== 'edit')}>
      <Shell presentationId={presentationId} shared={shared} />
    </PresentationStoreProvider>
  );
}
