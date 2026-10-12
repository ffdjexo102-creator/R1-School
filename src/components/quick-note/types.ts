'use client';

/**
 * R1 University — Quick Note types.
 *
 * The note is a lightweight vector workspace: plain text plus a list of
 * vector strokes. Strokes (not raster data) are what get persisted, which
 * keeps localStorage small and undo/redo trivial.
 */

export type QuickNoteMode = 'text' | 'draw' | 'math';

export type DrawTool = 'pen' | 'eraser' | 'rect' | 'ellipse' | 'line' | 'arrow';

export interface StrokePoint {
  x: number;
  y: number;
}

export interface Stroke {
  id: string;
  tool: DrawTool;
  /** Semantic color id (resolved per theme at draw time) — see STROKE_COLORS. */
  colorId: string;
  lineWidth: number;
  points: StrokePoint[];
}

export interface StrokeColor {
  id: string;
  label: string;
  light: string;
  dark: string;
}

/** Restrained R1 palette — slate ink plus muted academic accents. No neon. */
export const STROKE_COLORS: StrokeColor[] = [
  { id: 'ink', label: 'Ink', light: '#0f172a', dark: '#e2e8f0' },
  { id: 'slate', label: 'Slate', light: '#64748b', dark: '#94a3b8' },
  { id: 'navy', label: 'Navy', light: '#1e3a5f', dark: '#93c5fd' },
  { id: 'clay', label: 'Clay', light: '#9a3412', dark: '#fdba74' },
];

export function resolveStrokeColor(colorId: string, dark: boolean): string {
  const found = STROKE_COLORS.find((c) => c.id === colorId);
  const fallback = STROKE_COLORS[0];
  const entry = found ?? fallback;
  return dark ? entry.dark : entry.light;
}

export function createStrokeId(): string {
  return `qn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
