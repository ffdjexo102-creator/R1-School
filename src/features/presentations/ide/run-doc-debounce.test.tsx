// @vitest-environment jsdom

// ─── Run preview rebuilds after a pause, not per keystroke ───────────────────
// Rebuilding the sandbox document reloads the frame and resets script state,
// so the workspace waits for a 350ms typing pause. Stopping clears at once.

import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDebouncedRunDocument } from './CodingWorkspace';

afterEach(() => {
  vi.useRealTimers();
});

describe('useDebouncedRunDocument', () => {
  it('builds nothing while stopped and clears immediately on stop', () => {
    vi.useFakeTimers();
    const build = vi.fn(() => '<doc/>');
    const { result, rerender } = renderHook(
      ({ running, html }) => useDebouncedRunDocument({ running, slideId: 's1', html, css: '', js: '', build }),
      { initialProps: { running: false, html: '<p>a</p>' } },
    );
    expect(result.current).toBeNull();
    expect(build).not.toHaveBeenCalled();

    rerender({ running: true, html: '<p>a</p>' });
    expect(result.current).toBeNull();
    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(result.current).toBe('<doc/>');

    rerender({ running: false, html: '<p>a</p>' });
    expect(result.current).toBeNull();
  });

  it('waits for a typing pause instead of rebuilding per keystroke', () => {
    vi.useFakeTimers();
    let doc = '<doc-1/>';
    const build = vi.fn(() => doc);
    const { result, rerender } = renderHook(
      ({ html }) => useDebouncedRunDocument({ running: true, slideId: 's1', html, css: '', js: '', build }),
      { initialProps: { html: '<p>a</p>' } },
    );
    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(build).toHaveBeenCalledTimes(1);

    // Three keystrokes inside the pause window: one rebuild, with the latest.
    doc = '<doc-4/>';
    rerender({ html: '<p>ab</p>' });
    rerender({ html: '<p>abc</p>' });
    rerender({ html: '<p>abcd</p>' });
    expect(build).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(349);
    });
    expect(build).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(build).toHaveBeenCalledTimes(2);
    expect(result.current).toBe('<doc-4/>');
  });
});
