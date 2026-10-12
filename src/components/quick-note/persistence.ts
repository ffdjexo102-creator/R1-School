'use client';

/**
 * R1 University — Quick Note local persistence.
 *
 * Strategy: local-first. Text, vector strokes, panel width and pen settings
 * live in localStorage (debounced writes, capped sizes, no per-keystroke
 * server traffic). No database migration — the note is a scratch workspace,
 * and the existing R1 architecture has no per-user scratch table to reuse
 * cleanly. A future hybrid (sync on demand) can reuse these same load/save
 * helpers as the local layer.
 */

import type { Stroke } from './types';

export const QN_TEXT_KEY = 'r1-quick-note:text:v1';
export const QN_STROKES_KEY = 'r1-quick-note:strokes:v1';
export const QN_WIDTH_KEY = 'r1-quick-note:width:v1';
export const QN_PEN_KEY = 'r1-quick-note:pen:v1';

export const QN_MIN_WIDTH = 280;
export const QN_MAX_WIDTH = 560;
export const QN_DEFAULT_WIDTH = 360;

/** Hard caps so a long-lived note can never blow the ~5MB localStorage quota. */
export const QN_MAX_STROKES = 400;
export const QN_MAX_POINTS_PER_STROKE = 1500;
export const QN_MAX_TEXT_CHARS = 20000;

function canUseStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function readRaw(key: string): string | null {
  if (!canUseStorage()) return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeRaw(key: string, value: string): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* quota or private mode — the note still works in memory */
  }
}

/**
 * Clamp a requested panel width to sensible bounds for the current viewport.
 * The panel can never become unusably small nor cover the whole app:
 * max is capped at 560px AND at (viewport − 48px).
 */
export function clampWidth(requested: number, viewportW?: number): number {
  const vw =
    typeof viewportW === 'number'
      ? viewportW
      : typeof window !== 'undefined'
        ? window.innerWidth
        : 1280;
  if (!Number.isFinite(requested)) return QN_DEFAULT_WIDTH;
  const max = Math.max(240, Math.min(QN_MAX_WIDTH, vw - 48));
  const min = Math.min(QN_MIN_WIDTH, max);
  return Math.min(max, Math.max(min, Math.round(requested)));
}

export function loadNoteText(): string {
  return readRaw(QN_TEXT_KEY) ?? '';
}

export function saveNoteText(text: string): void {
  writeRaw(QN_TEXT_KEY, text.slice(0, QN_MAX_TEXT_CHARS));
}

export function loadNoteWidth(): number {
  const raw = readRaw(QN_WIDTH_KEY);
  const parsed = raw === null ? NaN : Number(raw);
  return clampWidth(parsed);
}

export function saveNoteWidth(width: number): void {
  writeRaw(QN_WIDTH_KEY, String(clampWidth(width)));
}

function isValidStroke(s: unknown): s is Stroke {
  if (typeof s !== 'object' || s === null) return false;
  const o = s as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    typeof o.tool === 'string' &&
    typeof o.colorId === 'string' &&
    typeof o.lineWidth === 'number' &&
    Array.isArray(o.points) &&
    o.points.every(
      (p) =>
        typeof p === 'object' &&
        p !== null &&
        typeof (p as { x: unknown }).x === 'number' &&
        typeof (p as { y: unknown }).y === 'number',
    )
  );
}

export function loadNoteStrokes(): Stroke[] {
  const raw = readRaw(QN_STROKES_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as unknown[])
      .filter(isValidStroke)
      .slice(0, QN_MAX_STROKES)
      .map((s) => ({
        ...s,
        points: s.points.slice(0, QN_MAX_POINTS_PER_STROKE),
      }));
  } catch {
    return [];
  }
}

export function saveNoteStrokes(strokes: Stroke[]): void {
  try {
    const trimmed = strokes.slice(-QN_MAX_STROKES).map((s) => ({
      ...s,
      points: s.points.slice(-QN_MAX_POINTS_PER_STROKE),
    }));
    writeRaw(QN_STROKES_KEY, JSON.stringify(trimmed));
  } catch {
    /* ignore — in-memory note keeps working */
  }
}

export interface PenSettings {
  colorId: string;
  lineWidth: number;
  tool: string;
}

export function loadPenSettings(): PenSettings {
  const raw = readRaw(QN_PEN_KEY);
  if (!raw) return { colorId: 'ink', lineWidth: 2, tool: 'pen' };
  try {
    const parsed = JSON.parse(raw) as Partial<PenSettings>;
    return {
      colorId: typeof parsed.colorId === 'string' ? parsed.colorId : 'ink',
      lineWidth:
        typeof parsed.lineWidth === 'number'
          ? Math.min(12, Math.max(1, parsed.lineWidth))
          : 2,
      tool: typeof parsed.tool === 'string' ? parsed.tool : 'pen',
    };
  } catch {
    return { colorId: 'ink', lineWidth: 2, tool: 'pen' };
  }
}

export function savePenSettings(settings: PenSettings): void {
  writeRaw(QN_PEN_KEY, JSON.stringify(settings));
}
