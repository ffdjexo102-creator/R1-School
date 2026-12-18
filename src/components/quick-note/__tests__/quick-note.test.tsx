// @vitest-environment jsdom
import { afterEach, describe, expect, it, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import {
  QN_DEFAULT_WIDTH,
  QN_MAX_WIDTH,
  QN_MIN_WIDTH,
  clampWidth,
  loadNoteStrokes,
  loadNoteText,
  loadNoteWidth,
  loadPenSettings,
  saveNoteStrokes,
  saveNoteText,
  saveNoteWidth,
} from '@/components/quick-note/persistence';
import { MATH_GROUPS, PHYSICS_GROUPS, getSymbolGroups } from '@/components/quick-note/symbols';
import {
  arrowHeadPoints,
  normalizeRect,
  strokeHitTest,
} from '@/components/quick-note/geometry';
import { QuickNoteProvider } from '@/context/QuickNoteContext';
import { QuickNoteTrigger } from '@/components/quick-note/QuickNoteTrigger';
import { QuickNotePanel } from '@/components/quick-note/QuickNotePanel';

function Harness() {
  return (
    <QuickNoteProvider>
      <QuickNoteTrigger />
      <QuickNotePanel />
    </QuickNoteProvider>
  );
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe('Quick Note persistence', () => {
  it('clamps width to sensible min/max and never covers the viewport', () => {
    expect(clampWidth(360, 1280)).toBe(360);
    expect(clampWidth(50, 1280)).toBe(QN_MIN_WIDTH);
    expect(clampWidth(2000, 1280)).toBe(QN_MAX_WIDTH);
    // Small phone viewport: max shrinks to viewport − 48
    expect(clampWidth(500, 360)).toBeLessThanOrEqual(360 - 48);
    expect(clampWidth(500, 360)).toBeGreaterThanOrEqual(240);
    expect(clampWidth(NaN, 1280)).toBe(QN_DEFAULT_WIDTH);
  });

  it('round-trips text through localStorage', () => {
    expect(loadNoteText()).toBe('');
    saveNoteText('hello $\\frac{1}{2}$');
    expect(loadNoteText()).toBe('hello $\\frac{1}{2}$');
  });

  it('round-trips strokes and rejects corrupt payloads', () => {
    expect(loadNoteStrokes()).toEqual([]);
    saveNoteStrokes([
      { id: 'a', tool: 'pen', colorId: 'ink', lineWidth: 2, points: [{ x: 1, y: 2 }] },
      { id: 'b', tool: 'rect', colorId: 'ink', lineWidth: 2, points: [{ x: 0, y: 0 }, { x: 5, y: 5 }] },
    ]);
    const loaded = loadNoteStrokes();
    expect(loaded).toHaveLength(2);
    expect(loaded[0].points).toEqual([{ x: 1, y: 2 }]);

    window.localStorage.setItem('r1-quick-note:strokes:v1', 'not-json{{{');
    expect(loadNoteStrokes()).toEqual([]);
    window.localStorage.setItem('r1-quick-note:strokes:v1', JSON.stringify([{ nope: true }]));
    expect(loadNoteStrokes()).toEqual([]);
  });

  it('round-trips width and pen settings with validation', () => {
    expect(loadNoteWidth()).toBe(QN_DEFAULT_WIDTH);
    saveNoteWidth(420);
    expect(loadNoteWidth()).toBe(420);
    saveNoteWidth(-100);
    expect(loadNoteWidth()).toBe(QN_MIN_WIDTH);
    expect(loadPenSettings()).toEqual({ colorId: 'ink', lineWidth: 2, tool: 'pen' });
  });
});

describe('Quick Note symbol catalog', () => {
  it('every entry has display + insert text and a valid caret offset', () => {
    for (const group of [...MATH_GROUPS, ...PHYSICS_GROUPS]) {
      expect(group.entries.length).toBeGreaterThan(0);
      for (const e of group.entries) {
        expect(e.display.length).toBeGreaterThan(0);
        expect(e.insert.length).toBeGreaterThan(0);
        expect(e.cursorBack).toBeGreaterThanOrEqual(0);
        expect(e.cursorBack).toBeLessThanOrEqual(e.insert.length);
      }
    }
  });

  it('structural symbols use LaTeX (KaTeX stack), single symbols stay plain', () => {
    const all = [...MATH_GROUPS, ...PHYSICS_GROUPS].flatMap((g) => g.entries);
    const structured = all.filter((e) => e.structured);
    expect(structured.length).toBeGreaterThan(5);
    for (const e of structured) {
      expect(e.insert).toMatch(/\\|\$/);
    }
    expect(getSymbolGroups('math')).toBe(MATH_GROUPS);
    expect(getSymbolGroups('physics')).toBe(PHYSICS_GROUPS);
  });

  it('covers the required math/physics inventory', () => {
    const displays = new Set(
      [...MATH_GROUPS, ...PHYSICS_GROUPS].flatMap((g) => g.entries.map((e) => e.display)),
    );
    for (const s of ['×', '÷', '√', '∑', '∫', 'x²', 'x₁', 'a⁄b', 'μ', 'Ω', 'λ', 'ρ', '°', 'v⃗']) {
      expect(displays.has(s)).toBe(true);
    }
  });
});

describe('Quick Note canvas geometry', () => {
  it('normalizes drag rects regardless of drag direction', () => {
    expect(normalizeRect(10, 10, 30, 40)).toEqual({ x: 10, y: 10, w: 20, h: 30 });
    expect(normalizeRect(30, 40, 10, 10)).toEqual({ x: 10, y: 10, w: 20, h: 30 });
  });

  it('builds symmetric arrow barbs behind the tip', () => {
    const tip = { x: 10, y: 0 };
    const head = arrowHeadPoints(tip, 0, 10);
    expect(head.left.x).toBeLessThan(tip.x);
    expect(head.right.x).toBeLessThan(tip.x);
    // Symmetric about the shaft axis (y = 0)
    expect(head.left.y).toBeCloseTo(-head.right.y, 6);
  });

  it('hit-tests freehand strokes for the eraser', () => {
    const line = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }];
    expect(strokeHitTest(line, { x: 10, y: 2 }, 5)).toBe(true);
    expect(strokeHitTest(line, { x: 10, y: 20 }, 5)).toBe(false);
    expect(strokeHitTest([], { x: 0, y: 0 }, 5)).toBe(false);
    // Shape fast-path uses the bounding segment
    expect(strokeHitTest([{ x: 0, y: 0 }, { x: 20, y: 20 }], { x: 10, y: 10 }, 4, true)).toBe(true);
  });
});

describe('Quick Note trigger + panel behavior', () => {
  it('toggles open/closed, keeps accessible labels, and edits text', () => {
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Open Quick Note' });
    // Trigger sits on the inline-end edge, level with the panel top (under the
    // header) rather than wedged into the top-right corner of the window.
    const wrapper = trigger.parentElement as HTMLElement;
    expect(wrapper.className).toContain('end-0');
    expect(wrapper.className).toContain('top-14');

    const panel = screen.getByTestId('quick-note-panel');
    expect(panel.getAttribute('data-open')).toBe('false');

    fireEvent.click(trigger);
    expect(panel.getAttribute('data-open')).toBe('true');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    const textarea = screen.getByTestId('quick-note-textarea') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'E = mc^2' } });
    expect(textarea.value).toBe('E = mc^2');

    fireEvent.click(screen.getByTestId('quick-note-close'));
    expect(panel.getAttribute('data-open')).toBe('false');
  });

  it('switches modes: draw shows canvas, math shows symbol keyboards', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Quick Note' }));

    fireEvent.click(screen.getByTestId('quick-note-mode-draw'));
    expect(screen.getByTestId('quick-note-canvas')).toBeTruthy();
    expect(screen.getByTestId('quick-note-tool-rect')).toBeTruthy();
    expect(screen.getByTestId('quick-note-undo')).toBeTruthy();

    fireEvent.click(screen.getByTestId('quick-note-mode-math'));
    expect(screen.getByRole('tab', { name: 'Math' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: 'Physics' }));
    expect(screen.getByText('Constants & units')).toBeTruthy();
  });

  it('inserts a structured LaTeX symbol at the caret', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Quick Note' }));
    fireEvent.click(screen.getByTestId('quick-note-mode-math'));

    const textarea = screen.getByTestId('quick-note-textarea') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'Area ' } });
    // Place caret at end, pick the Structures group, then insert "squared"
    textarea.setSelectionRange(5, 5);
    fireEvent.click(screen.getByRole('combobox', { name: 'Symbol group' }));
    fireEvent.click(screen.getByRole('option', { name: 'Structures' }));
    fireEvent.click(screen.getByRole('button', { name: 'Insert squared' }));
    expect((screen.getByTestId('quick-note-textarea') as HTMLTextAreaElement).value).toContain(
      '$x^{2}$',
    );
  });

  it('exposes a labeled resize control with live width', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Quick Note' }));
    const grip = screen.getByTestId('quick-note-resize');
    expect(grip.getAttribute('role')).toBe('separator');
    expect(grip.getAttribute('aria-label')).toBe('Resize Quick Note panel');
    expect(Number(grip.getAttribute('aria-valuenow'))).toBeGreaterThanOrEqual(240);
  });
});
