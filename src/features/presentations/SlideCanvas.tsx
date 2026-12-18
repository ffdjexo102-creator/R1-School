// ─── R1 Presentation Studio: slide canvas engine (M1, custom, no deps) ───────
'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { SLIDE_HEIGHT, SLIDE_WIDTH, newId, tableCellStyle, tableKeyToCell, textFromString, textToPlain } from '@/lib/presentations/schema';
import type { TableData } from '@/lib/presentations/schema';
import type { PresentationElement } from '@/lib/presentations/schema';
import { clampGeometry, computeGuides, normalizeRotation, rotateGroupChildren, scaleGroupChildren, snapRotation, snapToGrid, unionBounds } from '@/lib/presentations/geometry';
import type { Bounds, GuideLine } from '@/lib/presentations/geometry';
import { usePresentationStore } from './store';
import { useStudio } from './Studio';
import { ElementView, SlideSourceView } from './ElementView';
import { ToolButton } from './editor-ui';
import { DEFAULT_TEXT_COLOR } from '@/lib/presentations/registry';
import { stageCssVars, STAGE_BASELINE_CLASS, STAGE_BASELINE_CSS } from '@/lib/presentations/stage-baseline';
import { ArrowDownToLine, ArrowUpToLine, Copy, Lock, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';

interface LiveBounds { x: number; y: number; w: number; h: number; rotation: number }

type Session =
  | { mode: null }
  | { mode: 'move'; startX: number; startY: number; orig: Record<string, LiveBounds>; moved: boolean }
  | { mode: 'resize'; id: string; handle: string; startX: number; startY: number; orig: LiveBounds; shift: boolean }
  | { mode: 'rotate'; id: string; centerX: number; centerY: number }
  | { mode: 'group-resize'; groupId: string; handle: string; startX: number; startY: number; orig: Bounds; childOrig: Record<string, LiveBounds> }
  | { mode: 'group-rotate'; groupId: string; centerX: number; centerY: number; lastAng: number | null; total: number }
  | { mode: 'marquee'; startX: number; startY: number; curX: number; curY: number };

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;

function handleCursor(h: string): string {
  if (h === 'nw' || h === 'se') return 'nwse-resize';
  if (h === 'ne' || h === 'sw') return 'nesw-resize';
  if (h === 'n' || h === 's') return 'ns-resize';
  return 'ew-resize';
}

export function SlideCanvas() {
  const { doc, selection, select, dispatch, guidesVisible, setGuidesVisible, readOnly, animationPainter, disarmAnimationPainter } = usePresentationStore();
  const studio = useStudio();
  const wrapRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(0.5);
  const [zoom, setZoom] = useState<number | null>(null); // null = fit
  const scale = zoom ?? fitScale;
  const [session, setSession] = useState<Session>({ mode: null });
  const sessionRef = useRef<Session>({ mode: null });
  const [live, setLive] = useState<Record<string, LiveBounds>>({});
  const [guides, setGuides] = useState<GuideLine[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  // In-progress table cell edit. x/y/w/h are slide coordinates measured from
  // the rendered cell, so the overlay sits exactly over it.
  const [cellEdit, setCellEdit] = useState<{
    id: string; header: boolean; index: number; col: number;
    x: number; y: number; w: number; h: number;
  } | null>(null);
  const [cellDraft, setCellDraft] = useState('');
  // Escape sets this before clearing cellEdit so the subsequent blur knows to
  // discard instead of commit (mirrors the text-edit cancel contract).
  const cellCancelRef = useRef(false);
  const [isolated, setIsolated] = useState<string | null>(null); // group id in isolation mode

  const slide = useMemo(
    () => doc.slides.find((s) => s.id === selection.slideId) ?? doc.slides[0] ?? null,
    [doc, selection.slideId],
  );

  useEffect(() => {
    sessionRef.current = session;
  }, [session ]);

  // Fit = the largest scale that fits BOTH axes, so the 16:9 slide is always
  // fully visible and centred in the canvas region without any page scrolling.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth - 40;
      const h = el.clientHeight - 40;
      if (w <= 0 || h <= 0) return;
      setFitScale(Math.max(0.05, Math.min(1.5, Math.min(w / SLIDE_WIDTH, h / SLIDE_HEIGHT))));
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);

  // Escape exits isolation / crop mode.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (studio.cropId) studio.setCropId(null);
      else if (isolated) setIsolated(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [studio, isolated]);

  const toSlideCoords = useCallback(
    (clientX: number, clientY: number, surface: HTMLElement) => {
      const r = surface.getBoundingClientRect();
      return { x: (clientX - r.left) / scale, y: (clientY - r.top) / scale };
    },
    [scale],
  );

  const boundsOf = useCallback(
    (id: string): LiveBounds | null => {
      if (live[id]) return live[id];
      const e = slide?.elements.find((x) => x.id === id);
      return e ? { x: e.x, y: e.y, w: e.w, h: e.h, rotation: e.rotation ?? 0 } : null;
    },
    [live, slide],
  );

  const selectIds = useCallback(
    (ids: string[], additive: boolean) => {
      if (!slide) return;
      // Expand group clicks to the whole group.
      const expanded = new Set<string>();
      for (const id of ids) {
        const el = slide.elements.find((e) => e.id === id);
        if (el?.groupId) {
          slide.elements.forEach((e) => { if (e.groupId === el.groupId) expanded.add(e.id); });
        } else expanded.add(id);
      }
      const nextIds = additive
        ? Array.from(new Set([...selection.elementIds, ...expanded]))
        : Array.from(expanded);
      select({ slideId: slide.id, elementIds: nextIds });
    },
    [slide, selection, select],
  );

  const commitTextEdit = useCallback(() => {
    if (!editingId || !slide) { setEditingId(null); return; }
    const el = slide.elements.find((e) => e.id === editingId);
    if (el && !el.locked) {
      const style = el.text?.paragraphs[0]?.runs[0];
      const content = textFromString(editText);
      if (style) {
        content.paragraphs.forEach((p) => p.runs.forEach((r) => {
          r.fontSize = style.fontSize; r.weight = style.weight;
          r.color = style.color ?? DEFAULT_TEXT_COLOR;
          r.fontFamily = style.fontFamily; r.italic = style.italic; r.underline = style.underline;
        }));
        content.alignment = el.text?.alignment ?? 'start';
        content.lineHeight = el.text?.lineHeight ?? 1.2;
      }
      // Split lines into paragraphs.
      const lines = editText.split('\n');
      content.paragraphs = lines.map(() => ({ id: '', runs: [{ text: '', weight: style?.weight ?? 'normal', italic: style?.italic ?? false, underline: style?.underline ?? false, fontSize: style?.fontSize, color: style?.color ?? DEFAULT_TEXT_COLOR, fontFamily: style?.fontFamily }] }));
      lines.forEach((ln, i) => { content.paragraphs[i].runs[0].text = ln; });
      dispatch({ type: 'update_text', label: 'Edit text', payload: { slideId: slide.id, elementId: editingId, text: content } });
    }
    setEditingId(null);
  }, [editingId, slide, editText, dispatch]);

  const commitCellEdit = useCallback(() => {
    if (cellCancelRef.current) { cellCancelRef.current = false; setCellEdit(null); return; }
    if (!cellEdit || !slide) { setCellEdit(null); return; }
    const el = slide.elements.find((e) => e.id === cellEdit.id);
    if (el && el.kind === 'table' && !el.locked) {
      const t: TableData = el.tableData ?? { headers: [], rows: [], style: {}, cells: {} };
      const headers = [...t.headers];
      const rows = t.rows.map((r) => [...r]);
      const value = cellDraft.replace(/\n/g, ' ');
      if (cellEdit.header) {
        while (headers.length <= cellEdit.col) headers.push('');
        headers[cellEdit.col] = value.slice(0, 200);
      } else {
        while (rows.length <= cellEdit.index) rows.push([]);
        const row = [...(rows[cellEdit.index] ?? [])];
        while (row.length <= cellEdit.col) row.push('');
        row[cellEdit.col] = value.slice(0, 500);
        rows[cellEdit.index] = row;
      }
      dispatch({ type: 'update_data', label: 'Edit table cell', payload: { slideId: slide.id, elementId: el.id, field: 'tableData', value: { ...t, headers, rows } } });
    }
    setCellEdit(null);
  }, [cellEdit, cellDraft, slide, dispatch]);

  const cancelCellEdit = useCallback(() => {
    cellCancelRef.current = true;
    setCellEdit(null);
  }, []);

  // ── pointer handlers ──────────────────────────────────────────────────────

  const onSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (editingId) commitTextEdit();
    if (cellEdit) commitCellEdit();
    if (e.button !== 0) return;
    // M11: clicking empty canvas disarms the Animation Painter.
    if (animationPainter) disarmAnimationPainter();
    const surface = e.currentTarget;
    const p = toSlideCoords(e.clientX, e.clientY, surface);
    surface.setPointerCapture(e.pointerId);
    setSession({ mode: 'marquee', startX: p.x, startY: p.y, curX: p.x, curY: p.y });
    sessionRef.current = { mode: 'marquee', startX: p.x, startY: p.y, curX: p.x, curY: p.y };
  };

  const onGroupHandlePointerDown = (e: React.PointerEvent, groupId: string) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const surface = (e.currentTarget as HTMLElement).closest('[data-surface]') as HTMLElement | null;
    if (!surface || !slide) return;
    const group = slide.groups.find((g) => g.id === groupId);
    if (!group || group.locked) return;
    const p = toSlideCoords(e.clientX, e.clientY, surface);
    try { surface.setPointerCapture(e.pointerId); } catch { /* noop */ }
    const handle = (e.target as HTMLElement).closest('[data-group-handle]')?.getAttribute('data-group-handle');
    const childOrig: Record<string, LiveBounds> = {};
    for (const id of group.children) {
      const b = boundsOf(id);
      if (b) childOrig[id] = b;
    }
    if (handle === 'g-rotate') {
      setSession({ mode: 'group-rotate', groupId, centerX: group.bounds.x + group.bounds.w / 2, centerY: group.bounds.y + group.bounds.h / 2, lastAng: null, total: 0 });
      return;
    }
    void childOrig;
    setSession({ mode: 'group-resize', groupId, handle: handle ?? 'se', startX: p.x, startY: p.y, orig: { ...group.bounds }, childOrig });
  };

  const onElementPointerDown = (e: React.PointerEvent, el: PresentationElement) => {
    // M11: armed Animation Painter — clicking an element paints the copied
    // animation set onto it (group members together), then disarms.
    if (animationPainter && e.button === 0 && !readOnly && slide) {
      e.stopPropagation();
      const targetIds =
        el.groupId && !isolated
          ? slide.elements.filter((x) => x.groupId === el.groupId).map((x) => x.id)
          : [el.id];
      dispatch({
        type: 'apply_animation_painter',
        label: 'Paint animations',
        payload: { slideId: slide.id, targetIds, animation: animationPainter.animation },
      });
      // Single-shot painter (DeckCraft's default; see docs/deckcraft-integration.md).
      disarmAnimationPainter();
      return;
    }
    if (editingId && editingId !== el.id) commitTextEdit();
    if (cellEdit && cellEdit.id !== el.id) commitCellEdit();
    if (e.button !== 0 || el.locked || el.hidden) return;
    // Read-only (shared view/comment): selection only — no move, resize,
    // crop or edit sessions. Mutations are additionally gated in the store.
    if (readOnly) {
      e.stopPropagation();
      if (!selection.elementIds.includes(el.id)) {
        select({ slideId: slide?.id ?? null, elementIds: [el.id] });
      }
      return;
    }
    e.stopPropagation();
    const surface = (e.currentTarget as HTMLElement).closest('[data-surface]') as HTMLElement | null;
    if (!surface) return;
    const p = toSlideCoords(e.clientX, e.clientY, surface);
    // NOTE: no pointer capture here. Capturing on mousedown retargets the
    // mouseup and breaks native click/dblclick delivery (text edit, crop,
    // group isolation). Capture engages below once a real drag starts.
    (surface as HTMLElement & { __r1pid?: number }).__r1pid = e.pointerId;

    // Isolation mode: only group members are interactive.
    if (isolated && el.groupId !== isolated) {
      const iso = slide?.groups.find((g) => g.id === isolated);
      if (iso && !iso.children.includes(el.id)) {
        setIsolated(null);
        select({ slideId: slide?.id ?? null, elementIds: [el.id] });
        return;
      }
    }

    const handle = (e.target as HTMLElement).closest('[data-handle]')?.getAttribute('data-handle');
    if (handle === 'rotate') {
      const b = boundsOf(el.id);
      if (!b) return;
      setSession({ mode: 'rotate', id: el.id, centerX: b.x + b.w / 2, centerY: b.y + b.h / 2 });
      return;
    }
    if (handle) {
      const b = boundsOf(el.id);
      if (!b) return;
      setSession({ mode: 'resize', id: el.id, handle, startX: p.x, startY: p.y, orig: b, shift: e.shiftKey });
      return;
    }
    // Move: ensure selection first.
    let active = selection.elementIds.includes(el.id) ? selection.elementIds : [];
    if (!selection.elementIds.includes(el.id)) {
      const expanded = new Set<string>([el.id]);
      if (el.groupId && !isolated && slide) {
        slide.elements.forEach((x) => { if (x.groupId === el.groupId) expanded.add(x.id); });
      }
      active = Array.from(expanded);
      select({ slideId: slide?.id ?? null, elementIds: active });
    }
    // Alt+drag duplicates synchronously, then moves the fresh copies.
    // Orig bounds come from the copies themselves (the doc closure is stale
    // until the next render).
    if (e.altKey && slide) {
      const srcs = active
        .map((id) => slide.elements.find((x) => x.id === id))
        .filter((x): x is PresentationElement => x !== undefined && !x.locked);
      const copies: PresentationElement[] = srcs.map((s, i) => ({
        ...JSON.parse(JSON.stringify(s)) as PresentationElement,
        id: newId('el'), x: s.x + 24, y: s.y + 24,
        layerIndex: slide.elements.length + i, groupId: undefined,
      }));
      if (copies.length > 0) {
        dispatch({
          type: 'apply_transaction', label: `Duplicate ${copies.length} by drag`,
          payload: {
            slideId: slide.id,
            ops: copies.map((c) => ({ type: 'add_element', label: 'Duplicate', payload: { slideId: slide.id, kind: c.kind, x: c.x, y: c.y, w: c.w, h: c.h, props: c } })),
          },
        });
        active = copies.map((c) => c.id);
        select({ slideId: slide.id, elementIds: active });
        const orig: Record<string, LiveBounds> = {};
        for (const c of copies) orig[c.id] = { x: c.x, y: c.y, w: c.w, h: c.h, rotation: c.rotation ?? 0 };
        setSession({ mode: 'move', startX: p.x, startY: p.y, orig, moved: false });
        return;
      }
    }
    const orig: Record<string, LiveBounds> = {};
    for (const id of active) {
      const b = boundsOf(id);
      if (b) orig[id] = b;
    }
    if (!orig[el.id]) {
      const b = boundsOf(el.id);
      if (b) { orig[el.id] = b; active = [el.id]; }
    }
    setSession({ mode: 'move', startX: p.x, startY: p.y, orig, moved: false });
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = sessionRef.current;
    if (s.mode === null || !slide) return;
    const surface = e.currentTarget;
    const p = toSlideCoords(e.clientX, e.clientY, surface);
    const snapGrid = doc.settings?.snap?.grid ?? true;
    const snapGuides = doc.settings?.snap?.guides ?? true;

    if (s.mode === 'marquee') {
      const ns = { ...s, curX: p.x, curY: p.y };
      sessionRef.current = ns;
      setSession(ns);
      return;
    }
    if (s.mode === 'move') {
      let dx = p.x - s.startX;
      let dy = p.y - s.startY;
      if (!s.moved) {
        // Below the drag threshold: no capture, no preview — click/dblclick stay intact.
        if (Math.hypot(dx, dy) < 3) return;
        try { surface.setPointerCapture((surface as HTMLElement & { __r1pid?: number }).__r1pid ?? e.pointerId); } catch { /* noop */ }
      } else if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      const ids = Object.keys(s.orig);
      const primary = slide.elements.find((x) => x.id === ids[0]);
      const nextLive: Record<string, LiveBounds> = {};
      for (const id of ids) {
        const o = s.orig[id];
        nextLive[id] = { ...o, x: Math.round(o.x + dx), y: Math.round(o.y + dy) };
      }
      let g: GuideLine[] = [];
      if (snapGuides && primary && ids.length >= 1) {
        const dragged = { ...nextLive[primary.id], id: primary.id };
        const siblings = slide.elements
          .filter((x) => !ids.includes(x.id) && !x.hidden)
          .map((x) => ({ x: x.x, y: x.y, w: x.w, h: x.h, id: x.id }));
        const res = computeGuides(dragged, siblings);
        g = res.guides;
        if (res.dx !== 0 || res.dy !== 0) {
          for (const id of ids) {
            nextLive[id] = { ...nextLive[id], x: nextLive[id].x + res.dx, y: nextLive[id].y + res.dy };
          }
        } else if (snapGrid) {
          const o = s.orig[primary.id];
          const gx = snapToGrid(o.x + dx) - (o.x + dx);
          const gy = snapToGrid(o.y + dy) - (o.y + dy);
          if (Math.abs(gx) < 6) { dx += gx; for (const id of ids) nextLive[id].x = Math.round(s.orig[id].x + dx); }
          if (Math.abs(gy) < 6) { dy += gy; for (const id of ids) nextLive[id].y = Math.round(s.orig[id].y + dy); }
        }
      } else if (snapGrid) {
        dx = snapToGrid(s.orig[ids[0]].x + dx) - s.orig[ids[0]].x;
        dy = snapToGrid(s.orig[ids[0]].y + dy) - s.orig[ids[0]].y;
        for (const id of ids) nextLive[id] = { ...s.orig[id], x: Math.round(s.orig[id].x + dx), y: Math.round(s.orig[id].y + dy) };
      }
      setLive(nextLive);
      setGuides(g);
      const ns = { ...s, moved: true };
      sessionRef.current = ns;
      setSession(ns);
      return;
    }
    if (s.mode === 'resize') {
      const el = slide.elements.find((x) => x.id === s.id);
      if (!el) return;
      const o = s.orig;
      let { x, y, w, h } = o;
      const dx = p.x - s.startX;
      const dy = p.y - s.startY;
      const hh = s.handle;
      if (hh.includes('e')) w = o.w + dx;
      if (hh.includes('s')) h = o.h + dy;
      if (hh.includes('w')) { w = o.w - dx; x = o.x + dx; }
      if (hh.includes('n')) { h = o.h - dy; y = o.y + dy; }
      // Aspect lock: circle + shift key.
      const lockAspect = el.constraints?.aspectRatio === 1 || s.shift;
      let cw = Math.max(4, w);
      let ch = Math.max(4, h);
      if (lockAspect) {
        const ratio = el.constraints?.aspectRatio ?? o.w / Math.max(1, o.h);
        if (hh === 'e' || hh === 'w') ch = cw / ratio;
        else if (hh === 'n' || hh === 's') cw = ch * ratio;
        else {
          const sMax = Math.max(cw / ratio, ch);
          ch = sMax; cw = sMax * ratio;
        }
        if (hh.includes('w')) x = o.x + (o.w - cw);
        if (hh.includes('n')) y = o.y + (o.h - ch);
      }
      const clamped = clampGeometry(el, cw, ch);
      // Re-anchor after clamping for w/n handles.
      if (hh.includes('w')) x = o.x + (o.w - clamped.w);
      if (hh.includes('n')) y = o.y + (o.h - clamped.h);
      if (snapGrid) {
        x = snapToGrid(x); y = snapToGrid(y);
      }
      setLive({ [s.id]: { x: Math.round(x), y: Math.round(y), w: clamped.w, h: clamped.h, rotation: o.rotation } });
      return;
    }
    if (s.mode === 'rotate') {
      const ang = (Math.atan2(p.y - s.centerY, p.x - s.centerX) * 180) / Math.PI + 90;
      const snapped = snapRotation(ang, (e as unknown as { shiftKey?: boolean }).shiftKey ?? true);
      setLive({ [s.id]: { ...(boundsOf(s.id) ?? { x: 0, y: 0, w: 8, h: 8 }), rotation: normalizeRotation(Math.round(snapped)) } });
      return;
    }
    if (s.mode === 'group-resize') {
      const o = s.orig;
      let { x, y, w, h } = o;
      const dx = p.x - s.startX;
      const dy = p.y - s.startY;
      const hh = s.handle;
      if (hh.includes('e')) w = o.w + dx;
      if (hh.includes('s')) h = o.h + dy;
      if (hh.includes('w')) { w = o.w - dx; x = o.x + dx; }
      if (hh.includes('n')) { h = o.h - dy; y = o.y + dy; }
      w = Math.max(8, w);
      h = Math.max(8, h);
      if (hh.includes('w')) x = o.x + (o.w - w);
      if (hh.includes('n')) y = o.y + (o.h - h);
      if (snapGrid) { x = snapToGrid(x); y = snapToGrid(y); }
      const to = { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
      const kids = Object.entries(s.childOrig).map(([id, b]) => ({ id, ...b }));
      const scaled = scaleGroupChildren(o, to, kids);
      const nextLive: Record<string, LiveBounds> = {};
      for (const [id, v] of Object.entries(scaled)) {
        nextLive[id] = { ...v, rotation: s.childOrig[id]?.rotation ?? 0 };
      }
      setLive(nextLive);
      const ns = { ...s, orig: to };
      void ns;
      return;
    }
    if (s.mode === 'group-rotate') {
      const ang = (Math.atan2(p.y - s.centerY, p.x - s.centerX) * 180) / Math.PI + 90;
      const snapped = snapRotation(ang, true);
      if (s.lastAng === null) {
        const ns = { ...s, lastAng: snapped };
        sessionRef.current = ns;
        setSession(ns);
        return;
      }
      const delta = normalizeRotation(snapped - s.lastAng);
      if (delta === 0) return;
      // Incremental: rotate current live positions around the group center.
      const cur: Record<string, LiveBounds> = { ...live };
      if (Object.keys(cur).length === 0 && slide) {
        const group = slide.groups.find((g) => g.id === s.groupId);
        for (const id of group?.children ?? []) {
          const b = boundsOf(id);
          if (b) cur[id] = b;
        }
      }
      const rotated = rotateGroupChildren(
        { x: s.centerX, y: s.centerY },
        delta,
        Object.entries(cur).map(([id, b]) => ({ id, x: b.x, y: b.y, w: b.w, h: b.h, rotation: b.rotation ?? 0 })),
      );
      const nextLive: Record<string, LiveBounds> = {};
      for (const [id, v] of Object.entries(rotated)) {
        const c = cur[id];
        nextLive[id] = { ...v, w: c?.w ?? 8, h: c?.h ?? 8 };
      }
      setLive(nextLive);
      const ns = { ...s, lastAng: snapped, total: normalizeRotation(s.total + delta) };
      sessionRef.current = ns;
      setSession(ns);
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = sessionRef.current;
    sessionRef.current = { mode: null };
    setSession({ mode: null });
    setGuides([]);
    if (!slide) { setLive({}); return; }
    if (s.mode === 'marquee') {
      const x1 = Math.min(s.startX, s.curX);
      const y1 = Math.min(s.startY, s.curY);
      const x2 = Math.max(s.startX, s.curX);
      const y2 = Math.max(s.startY, s.curY);
      if (Math.abs(x2 - x1) < 4 && Math.abs(y2 - y1) < 4) {
        select({ slideId: slide.id, elementIds: [] });
      } else {
        const hit = slide.elements
          .filter((el) => !el.hidden && el.x < x2 && el.x + el.w > x1 && el.y < y2 && el.y + el.h > y1)
          .map((el) => el.id);
        select({ slideId: slide.id, elementIds: hit });
      }
      return;
    }
    if (s.mode === 'move') {
      const preview = { ...live };
      setLive({});
      if (!s.moved) return;
      const moves: Record<string, { x: number; y: number }> = {};
      for (const [id, b] of Object.entries(preview)) {
        const o = s.orig[id];
        if (o && (o.x !== b.x || o.y !== b.y)) moves[id] = { x: b.x, y: b.y };
      }
      if (Object.keys(moves).length > 0) {
        dispatch({ type: 'move_element', label: `Move ${Object.keys(moves).length} element(s)`, payload: { slideId: slide.id, moves } });
      }
      return;
    }
    if (s.mode === 'resize') {
      const b = live[s.id];
      setLive({});
      if (!b) return;
      // Corner handles (nw/ne/sw/se) scale text with the box; edge handles
      // reflow it. Width ratio drives the factor, so a purely vertical drag
      // never changes type size.
      let scaleText: number | undefined;
      const el = slide.elements.find((e) => e.id === s.id);
      if (el?.text && s.handle.length === 2 && s.orig.w > 0 && b.w > 0) {
        const f = b.w / s.orig.w;
        if (Number.isFinite(f) && Math.abs(f - 1) > 0.001) {
          scaleText = Math.max(0.1, Math.min(10, f));
        }
      }
      dispatch({ type: 'resize_element', label: 'Resize', payload: { slideId: slide.id, elementId: s.id, x: b.x, y: b.y, w: b.w, h: b.h, ...(scaleText === undefined ? {} : { scaleText }) } });
      return;
    }
    if (s.mode === 'rotate') {
      const b = live[s.id];
      setLive({});
      if (!b) return;
      dispatch({ type: 'rotate_element', label: 'Rotate', payload: { slideId: slide.id, elementId: s.id, rotation: b.rotation } });
      return;
    }
    if (s.mode === 'group-resize') {
      const preview = { ...live };
      setLive({});
      const vals = Object.values(preview);
      if (vals.length === 0) return;
      const to = unionBounds(vals.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h })));
      dispatch({ type: 'resize_group', label: 'Resize group', payload: { slideId: slide.id, groupId: s.groupId, bounds: to } });
      return;
    }
    if (s.mode === 'group-rotate') {
      setLive({});
      if (!s.total) return;
      dispatch({ type: 'rotate_group', label: 'Rotate group', payload: { slideId: slide.id, groupId: s.groupId, delta: Math.round(s.total * 10) / 10 } });
      return;
    }
    void e;
  };

  const marqueeRect = session.mode === 'marquee' ? {
    x: Math.min(session.startX, session.curX),
    y: Math.min(session.startY, session.curY),
    w: Math.abs(session.curX - session.startX),
    h: Math.abs(session.curY - session.startY),
  } : null;

  // Null-safe: the empty-state early return lives below, after every hook,
  // so hook order is identical on every render (rules-of-hooks).
  const sorted = useMemo(
    () => (slide ? [...slide.elements].sort((a, b) => a.layerIndex - b.layerIndex) : []),
    [slide],
  );
  const selected = useMemo(
    () => sorted.filter((e) => selection.elementIds.includes(e.id)),
    [sorted, selection.elementIds],
  );

  // Group selection: selection exactly matches one group's children.
  const groupSelection = useMemo(() => {
    if (!slide || selection.elementIds.length < 2) return null;
    const set = new Set(selection.elementIds);
    return slide.groups.find((g) => g.children.length === set.size && g.children.every((c) => set.has(c))) ?? null;
  }, [slide, selection.elementIds]);

  const groupLiveBounds = useCallback((group: NonNullable<typeof groupSelection>): Bounds | null => {
    const vals = group.children.map((id) => live[id]).filter(Boolean);
    if (vals.length === group.children.length && vals.length > 0) {
      return unionBounds(vals.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h })));
    }
    return { ...group.bounds };
  }, [live]);

  const cropTarget = useMemo(() => {
    if (!studio.cropId || !slide) return null;
    return slide.elements.find((e) => e.id === studio.cropId) ?? null;
  }, [studio.cropId, slide]);

  const isolatedGroup = isolated ? slide?.groups.find((g) => g.id === isolated) ?? null : null;

  const zoomToFitSelection = useCallback(() => {
    if (!slide || selection.elementIds.length === 0) { setZoom(null); return; }
    const box = unionBounds(
      selection.elementIds
        .map((id) => slide.elements.find((e) => e.id === id))
        .filter((e): e is PresentationElement => Boolean(e))
        .map((e) => ({ x: e.x, y: e.y, w: e.w, h: e.h })),
    );
    const boxW = Math.max(80, box.w + 160);
    const boxH = Math.max(80, box.h + 160);
    const avail = wrapRef.current;
    const aw = (avail?.clientWidth ?? 800) - 48;
    const ah = (avail?.clientHeight ?? 600) - 48;
    setZoom(Math.max(0.1, Math.min(3, Math.min(aw / boxW, ah / boxH, 2))));
  }, [slide, selection.elementIds]);

  if (!slide) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-[var(--color-text-secondary)]">
        No slides yet — add one to begin.
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col">
      {(isolatedGroup || studio.cropId) && (
        <div className="flex h-8 shrink-0 items-center justify-between gap-2 bg-[var(--color-accent)] px-2.5 text-[11px] text-[var(--color-on-accent)]">
          <span className="truncate">
            {studio.cropId ? 'Crop mode — drag to reposition, corners to resize' : `Editing group · ${isolatedGroup?.children.length ?? 0} items`}
            <span className="ms-1.5 opacity-75">Esc to exit</span>
          </span>
          <button
            type="button"
            onClick={() => { if (studio.cropId) studio.setCropId(null); else setIsolated(null); }}
            className="shrink-0 rounded-[4px] bg-[color-mix(in_srgb,var(--color-on-accent)_18%,transparent)] px-1.5 py-0.5 font-medium transition-colors hover:bg-[color-mix(in_srgb,var(--color-on-accent)_28%,transparent)]"
          >
            Exit
          </button>
        </div>
      )}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-hidden bg-[var(--color-background-surface)]" style={{ minHeight: 0 }}>
      <div ref={wrapRef} className="flex h-full w-full items-center justify-center p-2 md:p-5">
      <div
        data-surface
        data-slide-id={slide.id}
        onPointerDown={onSurfacePointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        style={{ width: SLIDE_WIDTH * scale, height: SLIDE_HEIGHT * scale }}
        className="relative shrink-0 overflow-hidden rounded-[4px] bg-white shadow-2xl ring-1 ring-slate-900/10 dark:ring-white/10"
      >
        <div
          data-slide-stage
          className={STAGE_BASELINE_CLASS}
          style={{ width: SLIDE_WIDTH, height: SLIDE_HEIGHT, transform: `scale(${scale})`, transformOrigin: 'top left', position: 'relative', background: slide.background?.fill ?? '#ffffff', ...stageCssVars(doc.theme) }}
        >
          <style>{STAGE_BASELINE_CSS}</style>
          <SlideSourceView slide={slide} />
          {sorted.map((el) => {
            if (el.hidden) return null;
            const b = boundsOf(el.id) ?? { x: el.x, y: el.y, w: el.w, h: el.h, rotation: el.rotation ?? 0 };
            const selected = selection.elementIds.includes(el.id);
            const editing = editingId === el.id ? el.text ?? null : null;
            const editingRun = editing?.paragraphs[0]?.runs[0];
            return (
              <div
                key={el.id}
                data-id={el.id}
                onPointerDown={(e) => onElementPointerDown(e, el)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (el.locked || readOnly) return;
                  if ((el.kind === 'image' || el.kind === 'image-slot') && (el.imageUrl || el.imageSlot?.imageUrl)) {
                    studio.setCropId(el.id);
                    return;
                  }
                  if (el.groupId && !isolated) {
                    setIsolated(el.groupId);
                    select({ slideId: slide.id, elementIds: slide.elements.filter((x) => x.groupId === el.groupId).map((x) => x.id) });
                    return;
                  }
                  if (el.kind === 'table' && el.tableData) {
                    // Cell editing: commit any in-progress cell, then open the
                    // double-clicked cell in an overlay measured from the DOM
                    // so it sits exactly over the rendered cell.
                    const td = (e.target as HTMLElement).closest?.('[data-cell]') as HTMLElement | null;
                    const key = td?.getAttribute('data-cell');
                    if (!td || !key) return;
                    const { header, index, col } = tableKeyToCell(key);
                    if (cellEdit && (cellEdit.id !== el.id || cellEdit.header !== header || cellEdit.index !== index || cellEdit.col !== col)) {
                      commitCellEdit();
                    }
                    const t = el.tableData;
                    const surf = (e.currentTarget as HTMLElement).closest('[data-surface]');
                    const cellRect = td.getBoundingClientRect();
                    const surfRect = surf?.getBoundingClientRect();
                    let cx = el.x;
                    let cy = el.y;
                    let cw = Math.max(40, el.w / Math.max(1, t.headers.length));
                    let ch = 28;
                    if (surfRect && surfRect.width > 0) {
                      cx = (cellRect.left - surfRect.left) / scale;
                      cy = (cellRect.top - surfRect.top) / scale;
                      cw = Math.max(24, cellRect.width / scale);
                      ch = Math.max(24, cellRect.height / scale);
                    }
                    setCellEdit({ id: el.id, header, index, col, x: cx, y: cy, w: cw, h: ch });
                    setCellDraft(header ? (t.headers[col] ?? '') : (t.rows[index]?.[col] ?? ''));
                    return;
                  }
                  if (el.text) {
                    // Already editing this block: leave the in-progress text alone,
                    // otherwise a second double-click silently reverts it.
                    if (editingId === el.id) return;
                    setEditingId(el.id);
                    setEditText(textToPlain(el.text));
                  }
                }}
                style={{
                  position: 'absolute', left: b.x, top: b.y, width: b.w, height: b.h,
                  transform: `rotate(${b.rotation ?? 0}deg)`,
                  outline: selected ? '2px solid #4f46e5' : 'none',
                  outlineOffset: selected ? 0 : undefined,
                  cursor: el.locked ? 'not-allowed' : 'move',
                  opacity: el.locked ? 0.85 : 1,
                  userSelect: 'none',
                  touchAction: 'none',
                }}
              >
                {editing && editingRun ? (
                  <textarea
                    autoFocus
                    dir="auto"
                    value={editText}
                    onChange={(ev) => setEditText(ev.target.value)}
                    onBlur={commitTextEdit}
                    onKeyDown={(ev) => {
                      ev.stopPropagation();
                      if (ev.key === 'Escape') setEditingId(null);
                      if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) commitTextEdit();
                    }}
                    onPointerDown={(ev) => ev.stopPropagation()}
                    style={{
                      // Mirror the rendered text exactly so typing never changes
                      // how the block looks — including in .dark, where the UA
                      // textarea colours used to win over the white slide.
                      boxSizing: 'border-box',
                      width: '100%',
                      height: '100%',
                      padding: 0,
                      margin: 0,
                      border: 'none',
                      outline: 'none',
                      background: 'transparent',
                      resize: 'none',
                      overflow: 'auto',
                      color: editingRun.color ?? DEFAULT_TEXT_COLOR,
                      fontFamily: editingRun.fontFamily,
                      fontSize: editingRun.fontSize ?? 20,
                      fontWeight: editingRun.weight === 'bold' ? 700 : 400,
                      fontStyle: editingRun.italic ? 'italic' : 'normal',
                      textDecoration: editingRun.underline ? 'underline' : 'none',
                      textAlign: editing.alignment,
                      lineHeight: editing.lineHeight,
                      letterSpacing: editing.letterSpacing,
                      whiteSpace: 'pre-wrap',
                      overflowWrap: 'break-word',
                      cursor: 'text',
                      userSelect: 'text',
                      touchAction: 'auto',
                      caretColor: '#1d4ed8',
                    }}
                    aria-label="Edit text"
                  />
                ) : (
                  <ElementView el={{ ...el, x: b.x, y: b.y, w: b.w, h: b.h }} />
                )}
                {cellEdit && cellEdit.id === el.id && el.kind === 'table' && (() => {
                  const t: TableData = el.tableData ?? { headers: [], rows: [], style: {}, cells: {} };
                  const cs = tableCellStyle(t, cellEdit.header, cellEdit.index, cellEdit.col);
                  return (
                    <textarea
                      autoFocus
                      dir="auto"
                      value={cellDraft}
                      onChange={(ev) => setCellDraft(ev.target.value)}
                      onBlur={commitCellEdit}
                      onKeyDown={(ev) => {
                        ev.stopPropagation();
                        if (ev.key === 'Escape') cancelCellEdit();
                        else if (ev.key === 'Enter') {
                          // Single-line cells: Enter commits (Shift+Enter too —
                          // newlines are normalised away on commit).
                          ev.preventDefault();
                          commitCellEdit();
                        }
                      }}
                      onPointerDown={(ev) => ev.stopPropagation()}
                      onDoubleClick={(ev) => ev.stopPropagation()}
                      style={{
                        position: 'absolute',
                        left: cellEdit.x - b.x,
                        top: cellEdit.y - b.y,
                        width: cellEdit.w,
                        height: Math.max(cellEdit.h, 30),
                        zIndex: 5,
                        boxSizing: 'border-box',
                        padding: '6px 10px',
                        margin: 0,
                        border: '2px solid #1d4ed8',
                        borderRadius: 2,
                        background: '#ffffff',
                        color: cs.color ?? '#111827',
                        fontSize: t.style?.fontSize ?? 15,
                        cursor: 'text',
                        resize: 'none',
                        overflow: 'auto',
                        whiteSpace: 'pre',
                      }}
                      aria-label="Edit table cell"
                    />
                  );
                })()}
                {el.locked && (
                  <span style={{ position: 'absolute', top: -20, insetInlineEnd: 0, fontSize: 11, color: '#6b7280' }}>locked</span>
                )}
                {selected && !el.locked && !readOnly && editingId !== el.id && !(cellEdit && cellEdit.id === el.id) && (
                  <>
                    {selection.elementIds.length === 1 && !studio.cropId && (
                      <div
                        data-testid="element-quick-actions"
                        onPointerDown={(ev) => ev.stopPropagation()}
                        onDoubleClick={(ev) => ev.stopPropagation()}
                        style={{
                          position: 'absolute',
                          ...(b.y < 52 ? { bottom: -40 } : { top: -40 }),
                          left: '50%',
                          transform: 'translateX(-50%)',
                          zIndex: 30,
                        }}
                        className="flex items-center gap-0.5 rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-card)] px-1.5 py-1 text-[var(--color-text-primary)] shadow-[var(--shadow-high)]"
                      >
                        <button
                          type="button"
                          title="Duplicate"
                          aria-label="Duplicate element"
                          onClick={() => dispatch({ type: 'duplicate_element', label: 'Duplicate', payload: { slideId: slide.id, elementIds: [el.id] } })}
                          className="rounded p-1 hover:bg-[var(--color-background-hover)]"
                        >
                          <Copy size={13} />
                        </button>
                        <button
                          type="button"
                          title="Bring to front"
                          aria-label="Bring element to front"
                          onClick={() => dispatch({ type: 'set_layer', label: 'Bring to front', payload: { slideId: slide.id, elementId: el.id, op: 'front' } })}
                          className="rounded p-1 hover:bg-[var(--color-background-hover)]"
                        >
                          <ArrowUpToLine size={13} />
                        </button>
                        <button
                          type="button"
                          title="Send to back"
                          aria-label="Send element to back"
                          onClick={() => dispatch({ type: 'set_layer', label: 'Send to back', payload: { slideId: slide.id, elementId: el.id, op: 'back' } })}
                          className="rounded p-1 hover:bg-[var(--color-background-hover)]"
                        >
                          <ArrowDownToLine size={13} />
                        </button>
                        <button
                          type="button"
                          title="Lock element"
                          aria-label="Lock element"
                          onClick={() => dispatch({ type: 'set_lock', label: 'Lock', payload: { slideId: slide.id, elementIds: [el.id], locked: true } })}
                          className="rounded p-1 hover:bg-[var(--color-background-hover)]"
                        >
                          <Lock size={13} />
                        </button>
                        <button
                          type="button"
                          title="Delete element"
                          aria-label="Delete element"
                          onClick={() => dispatch({ type: 'remove_element', label: 'Delete', payload: { slideId: slide.id, elementIds: [el.id] } })}
                          className="rounded p-1 text-[var(--color-error)] hover:bg-[var(--color-error-muted)]"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    )}
                    {HANDLES.map((h) => (
                      <span
                        key={h}
                        data-handle={h}
                        onPointerDown={(ev) => onElementPointerDown(ev, el)}
                        style={{
                          position: 'absolute',
                          // Geometry comes from studio-mobile.css so the
                          // coarse-pointer query can widen every handle for a
                          // fingertip. Desktop resolves to the same 12px boxes.
                          width: 'var(--r1-handle-size, 12px)',
                          height: 'var(--r1-handle-size, 12px)',
                          background: '#fff',
                          border: '2px solid #4f46e5',
                          borderRadius: h.length === 2 ? '50%' : 3,
                          boxShadow: '0 1px 4px rgba(15, 23, 42, 0.25)',
                          cursor: handleCursor(h),
                          ...(h.includes('n') ? { top: 'var(--r1-handle-offset, -7px)' } : {}),
                          ...(h.includes('s') ? { bottom: 'var(--r1-handle-offset, -7px)' } : {}),
                          ...(h.includes('w') ? { left: 'var(--r1-handle-offset, -7px)' } : {}),
                          ...(h.includes('e') ? { right: 'var(--r1-handle-offset, -7px)' } : {}),
                          ...(h === 'n' || h === 's' ? { left: 'calc(50% - var(--r1-handle-size, 12px) / 2)' } : {}),
                          ...(h === 'e' || h === 'w' ? { top: 'calc(50% - var(--r1-handle-size, 12px) / 2)' } : {}),
                        }}
                      />
                    ))}
                    <span
                      data-handle="rotate"
                      onPointerDown={(ev) => onElementPointerDown(ev, el)}
                      title="Rotate"
                      style={{
                        position: 'absolute',
                        top: -30,
                        left: 'calc(50% - var(--r1-rotate-size, 14px) / 2)',
                        width: 'var(--r1-rotate-size, 14px)',
                        height: 'var(--r1-rotate-size, 14px)',
                        borderRadius: '50%',
                        background: '#4f46e5',
                        border: '2px solid #fff',
                        boxShadow: '0 1px 4px rgba(15, 23, 42, 0.25)',
                        cursor: 'grab',
                        touchAction: 'none',
                      }}
                    />
                  </>
                )}
              </div>
            );
          })}
          {/* group box overlay */}
          {groupSelection && (() => {
            const gb = groupLiveBounds(groupSelection);
            if (!gb) return null;
            const locked = groupSelection.locked;
            return (
              <div
                style={{ position: 'absolute', left: gb.x, top: gb.y, width: gb.w, height: gb.h, border: '2px solid #047857', pointerEvents: 'none' }}
              >
                {!locked && (
                  <span style={{ pointerEvents: 'auto' }}>
                    {(['nw', 'ne', 'sw', 'se'] as const).map((h) => (
                      <span
                        key={h}
                        data-group-handle={h}
                        onPointerDown={(ev) => onGroupHandlePointerDown(ev, groupSelection.id)}
                        style={{
                          position: 'absolute',
                          width: 'var(--r1-group-handle-size, 14px)',
                          height: 'var(--r1-group-handle-size, 14px)',
                          background: '#fff',
                          border: '2px solid #047857', borderRadius: 2, cursor: handleCursor(h),
                          ...(h.includes('n') ? { top: 'var(--r1-group-handle-offset, -8px)' } : { bottom: 'var(--r1-group-handle-offset, -8px)' }),
                          ...(h.includes('w') ? { left: 'var(--r1-group-handle-offset, -8px)' } : { right: 'var(--r1-group-handle-offset, -8px)' }),
                        }}
                      />
                    ))}
                    <span
                      data-group-handle="g-rotate"
                      onPointerDown={(ev) => onGroupHandlePointerDown(ev, groupSelection.id)}
                      title="Rotate group"
                      style={{
                        position: 'absolute',
                        top: -32,
                        left: 'calc(50% - var(--r1-rotate-size, 14px) / 2)',
                        width: 'var(--r1-rotate-size, 14px)',
                        height: 'var(--r1-rotate-size, 14px)',
                        borderRadius: '50%',
                        background: '#047857',
                        border: '2px solid #fff',
                        cursor: 'grab',
                        touchAction: 'none',
                      }}
                    />
                  </span>
                )}
              </div>
            );
          })()}
          {/* crop overlay */}
          {cropTarget && (
            <CropOverlay
              key={cropTarget.id}
              slideId={slide.id}
              el={cropTarget}
              onClose={() => studio.setCropId(null)}
            />
          )}
          {/* guides overlay */}
          {guidesVisible && guides.map((g, i) => (
            <div
              key={i}
              style={{
                position: 'absolute',
                background: '#e11d48',
                ...(g.orientation === 'vertical'
                  ? { left: g.position, top: 0, width: 1, height: SLIDE_HEIGHT }
                  : { top: g.position, left: 0, height: 1, width: SLIDE_WIDTH }),
                pointerEvents: 'none',
              }}
            />
          ))}
          {/* marquee */}
          {marqueeRect && (
            <div style={{ position: 'absolute', left: marqueeRect.x, top: marqueeRect.y, width: marqueeRect.w, height: marqueeRect.h, background: 'rgba(29,78,216,0.12)', border: '1px solid #1d4ed8', pointerEvents: 'none' }} />
          )}
        </div>
      </div>
      </div>
      </div>
      <div
        className={cn(
          // `r1-studio-zoombar` is the hook studio-mobile.css uses for phone
          // spacing. The editor hides the five-item bar; the start inset is
          // retained from the radial-trigger era as breathing room.
          'r1-studio-zoombar flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-t border-[var(--color-border)] bg-[var(--color-background-card)] px-2 r1-scroll-none md:h-8',
          // Scrolling only appears when the user deliberately zooms past fit.
          scale > fitScale + 0.001 && 'overflow-y-auto',
          // Desktop keeps clipping the strip at fit. A phone does not: the
          // controls are ~400px wide against a ~335px canvas, so clipping
          // would hide "Fit selection" and "Snap guides" with no way to reach
          // them. On a phone the strip always scrolls.
          scale <= fitScale + 0.001 && 'md:overflow-hidden',
        )}
      >
        <ToolButton label="Zoom out" iconOnly size="xs" tip="top" onClick={() => setZoom(Math.max(0.1, Math.round(((zoom ?? fitScale) - 0.1) * 10) / 10))} icon={<MinusGlyph />} />
        <ToolButton
          label={zoom === null ? 'Fit slide to window' : 'Reset zoom to fit'}
          size="xs"
          tip="top"
          className="min-w-[3.25rem] tabular-nums"
          onClick={() => setZoom(null)}
        >
          {Math.round(scale * 100)}%
        </ToolButton>
        <ToolButton label="Zoom in" iconOnly size="xs" tip="top" onClick={() => setZoom(Math.min(3, Math.round(((zoom ?? fitScale) + 0.1) * 10) / 10))} icon={<PlusGlyph />} />
        <ToolButton label="Fit selection" size="xs" tip="top" disabled={selection.elementIds.length === 0} onClick={zoomToFitSelection}>
          Fit
        </ToolButton>
        <span className="mx-1 h-4 w-px bg-[var(--color-border)]" aria-hidden="true" />
        <ToolButton
          label="Snap guides"
          size="xs"
          tip="top"
          active={guidesVisible}
          className={
            guidesVisible
              ? '!border !border-[var(--color-border-success)] !bg-[var(--color-success-muted)] !text-[var(--color-on-success-muted)]'
              : undefined
          }
          onClick={() => setGuidesVisible(!guidesVisible)}
        />
        <span className="ms-auto flex shrink-0 items-center gap-2 ps-2 text-[10px] text-[var(--color-text-disabled)]">
          <span className="hidden tabular-nums lg:inline">
            {selected.length === 0 ? 'Nothing selected' : `${selected.length} selected`}
          </span>
          <span className="hidden lg:inline">1280 × 720</span>
        </span>
      </div>
    </div>
  );
}

function MinusGlyph() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M5 12h14" />
    </svg>
  );
}

function PlusGlyph() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

/** Non-destructive crop overlay: drag repositions, corners resize, slider zooms. */
function CropOverlay({ slideId, el, onClose }: { slideId: string; el: PresentationElement; onClose: () => void }) {
  const { dispatch } = usePresentationStore();
  const src = el.imageUrl ?? el.imageSlot?.imageUrl ?? '';
  const [draft, setDraft] = useState(() => ({ ...(el.crop ?? { x: 0, y: 0, w: 1, h: 1 }), zoom: el.crop?.zoom ?? 1 }));
  const [drag, setDrag] = useState<null | { mode: 'move' | 'nw' | 'ne' | 'sw' | 'se'; sx: number; sy: number; orig: typeof draft }>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  const toFrac = (clientX: number, clientY: number) => {
    const r = boxRef.current?.getBoundingClientRect();
    if (!r) return { fx: 0, fy: 0, w: 1, h: 1 };
    return { fx: (clientX - r.left) / r.width, fy: (clientY - r.top) / r.height, w: r.width, h: r.height };
  };

  const onDown = (mode: 'move' | 'nw' | 'ne' | 'sw' | 'se') => (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const f = toFrac(e.clientX, e.clientY);
    setDrag({ mode, sx: f.fx, sy: f.fy, orig: { ...draft } });
  };

  const onMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const f = toFrac(e.clientX, e.clientY);
    const dx = f.fx - drag.sx;
    const dy = f.fy - drag.sy;
    const o = drag.orig;
    let next = { ...o };
    if (drag.mode === 'move') {
      next.x = Math.min(Math.max(0, o.x + dx), 1 - o.w);
      next.y = Math.min(Math.max(0, o.y + dy), 1 - o.h);
    } else {
      if (drag.mode.includes('e')) next.w = Math.max(0.05, o.w + dx);
      if (drag.mode.includes('s')) next.h = Math.max(0.05, o.h + dy);
      if (drag.mode.includes('w')) { next.w = Math.max(0.05, o.w - dx); next.x = Math.min(o.x + dx, o.x + o.w - 0.05); }
      if (drag.mode.includes('n')) { next.h = Math.max(0.05, o.h - dy); next.y = Math.min(o.y + dy, o.y + o.h - 0.05); }
      next.w = Math.min(1 - next.x, next.w);
      next.h = Math.min(1 - next.y, next.h);
    }
    setDraft(next);
  };

  const apply = () => {
    dispatch({ type: 'set_crop', label: 'Crop image', payload: { slideId, elementId: el.id, crop: { x: round3(draft.x), y: round3(draft.y), w: round3(draft.w), h: round3(draft.h), zoom: draft.zoom } } });
    onClose();
  };

  return (
    <div ref={boxRef} style={{ position: 'absolute', left: el.x, top: el.y, width: el.w, height: el.h, zIndex: 50 }} onPointerMove={onMove} onPointerUp={() => setDrag(null)}>
      {src && (
        <Image
          src={src}
          alt=""
          width={1600}
          height={900}
          draggable={false}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'fill' }}
        />
      )}
      {/* dim outside the crop window */}
      <div style={{ position: 'absolute', left: 0, top: 0, right: 0, height: `${draft.y * 100}%`, background: 'rgba(0,0,0,0.55)' }} />
      <div style={{ position: 'absolute', left: 0, bottom: 0, right: 0, height: `${(1 - draft.y - draft.h) * 100}%`, background: 'rgba(0,0,0,0.55)' }} />
      <div style={{ position: 'absolute', top: `${draft.y * 100}%`, height: `${draft.h * 100}%`, left: 0, width: `${draft.x * 100}%`, background: 'rgba(0,0,0,0.55)' }} />
      <div style={{ position: 'absolute', top: `${draft.y * 100}%`, height: `${draft.h * 100}%`, right: 0, width: `${(1 - draft.x - draft.w) * 100}%`, background: 'rgba(0,0,0,0.55)' }} />
      {/* crop window */}
      <div
        onPointerDown={onDown('move')}
        style={{ position: 'absolute', left: `${draft.x * 100}%`, top: `${draft.y * 100}%`, width: `${draft.w * 100}%`, height: `${draft.h * 100}%`, border: '2px solid #fff', cursor: 'move', touchAction: 'none' }}
      >
        {(['nw', 'ne', 'sw', 'se'] as const).map((h) => (
          <span
            key={h} onPointerDown={onDown(h)}
            style={{
              position: 'absolute',
              width: 'var(--r1-group-handle-size, 14px)',
              height: 'var(--r1-group-handle-size, 14px)',
              background: '#fff',
              border: '2px solid #047857',
              cursor: `${h}-resize`,
              ...(h.includes('n') ? { top: 'var(--r1-group-handle-offset, -8px)' } : { bottom: 'var(--r1-group-handle-offset, -8px)' }),
              ...(h.includes('w') ? { left: 'var(--r1-group-handle-offset, -8px)' } : { right: 'var(--r1-group-handle-offset, -8px)' }),
            }}
          />
        ))}
      </div>
      {/* controls */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: -44, display: 'flex', gap: 6, alignItems: 'center', background: 'rgba(6,78,59,0.95)', borderRadius: 8, padding: '6px 8px', color: '#fff', fontSize: 12 }} onPointerDown={(e) => e.stopPropagation()}>
        <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>Zoom
          <input type="range" min={1} max={4} step={0.1} value={draft.zoom} onChange={(e) => setDraft({ ...draft, zoom: Number(e.target.value) })} style={{ width: 90 }} aria-label="Crop zoom" />
        </label>
        <button onClick={apply} style={{ background: '#fff', color: '#064e3b', borderRadius: 6, padding: '2px 10px', fontWeight: 700 }}>Apply</button>
        <button onClick={onClose} style={{ border: '1px solid #fff', borderRadius: 6, padding: '2px 10px' }}>Cancel</button>
        <button onClick={() => { dispatch({ type: 'set_crop', label: 'Reset crop', payload: { slideId, elementId: el.id, crop: null } }); onClose(); }} style={{ border: '1px solid #fff', borderRadius: 6, padding: '2px 10px' }}>Reset</button>
      </div>
    </div>
  );
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
