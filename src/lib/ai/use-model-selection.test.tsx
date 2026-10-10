// @vitest-environment jsdom
// The shared selection hook: server state is the source of truth — load on
// mount, optimistic save reconciled by the server, and a window broadcast so
// every mounted selector for the same feature stays in sync.

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useModelSelection, type UseModelSelection } from './use-model-selection';
import type { ModelSelectionFeature, ModelSelectionState } from './model-selection';
import {
  ModelSelectionRequestError,
  fetchModelSelection,
  saveModelSelection,
} from './model-selection-client';

vi.mock('@/lib/ai/model-selection-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ai/model-selection-client')>();
  return { ...actual, fetchModelSelection: vi.fn(), saveModelSelection: vi.fn() };
});

const fetchMock = fetchModelSelection as unknown as ReturnType<typeof vi.fn>;
const saveMock = saveModelSelection as unknown as ReturnType<typeof vi.fn>;

function state(modelId: string, source: 'default' | 'feature'): ModelSelectionState {
  const key = `gemini||${modelId}`;
  return {
    feature: 'tutor',
    configured: true,
    options: [
      {
        key: 'gemini||gemini-3.5-flash-lite',
        modelId: 'gemini-3.5-flash-lite',
        providerId: 'gemini',
        providerLabel: 'Gemini',
        connectionId: null,
        source: 'gemini',
      },
      {
        key,
        modelId,
        providerId: 'gemini',
        providerLabel: 'Gemini',
        connectionId: null,
        source: 'gemini',
      },
    ],
    selection: {
      modelId,
      optionKey: key,
      providerId: 'gemini',
      providerLabel: 'Gemini',
      source,
    },
    featureSelected: source === 'feature',
  };
}

const STATE_A = state('gemini-3.5-flash-lite', 'default');
const STATE_B = state('gemini-3.1-pro', 'feature');

function Harness({ feature }: { feature?: ModelSelectionFeature }) {
  const sel: UseModelSelection = useModelSelection(feature);
  return (
    <div>
      <span data-testid="model">
        {sel.state ? (sel.state.selection?.modelId ?? 'none') : 'null'}
      </span>
      <span data-testid="loading">{String(sel.loading)}</span>
      <span data-testid="error">{sel.error ?? ''}</span>
      <button
        data-testid="pick"
        onClick={() => {
          void sel.select('gemini||gemini-3.1-pro').catch(() => {});
        }}
      >
        pick
      </button>
    </div>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockResolvedValue(STATE_A);
  saveMock.mockResolvedValue(STATE_B);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('useModelSelection', () => {
  it('loads the feature state on mount and settles loading', async () => {
    render(<Harness feature="tutor" />);
    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    expect(fetchMock).toHaveBeenCalledWith('tutor');
    expect(screen.getByTestId('model').textContent).toBe('gemini-3.5-flash-lite');
    expect(screen.getByTestId('error').textContent).toBe('');
  });

  it('does nothing without a feature', async () => {
    render(<Harness />);
    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByTestId('model').textContent).toBe('null');
  });

  it('surfaces a load failure as state=null with the server’s message', async () => {
    fetchMock.mockRejectedValue(new ModelSelectionRequestError('boom', 502));
    render(<Harness feature="tutor" />);
    await waitFor(() => expect(screen.getByTestId('error').textContent).toBe('boom'));
    expect(screen.getByTestId('model').textContent).toBe('null');
  });

  it('saves the picked option, applies the fresh state and broadcasts the change', async () => {
    const broadcast = vi.fn();
    window.addEventListener('r1:ai-model-selection-changed', broadcast);
    try {
      render(<Harness feature="tutor" />);
      await waitFor(() => expect(screen.getByTestId('model').textContent).toBe('gemini-3.5-flash-lite'));

      // The hook re-reads after broadcasting; keep it on the saved state.
      fetchMock.mockResolvedValue(STATE_B);
      fireEvent.click(screen.getByTestId('pick'));

      await waitFor(() => expect(saveMock).toHaveBeenCalledWith('tutor', 'gemini||gemini-3.1-pro'));
      await waitFor(() => expect(screen.getByTestId('model').textContent).toBe('gemini-3.1-pro'));
      await waitFor(() => expect(broadcast).toHaveBeenCalled());
      const detail = (broadcast.mock.calls[0][0] as CustomEvent).detail;
      expect(detail.feature).toBe('tutor');
    } finally {
      window.removeEventListener('r1:ai-model-selection-changed', broadcast);
    }
  });

  it('reverts the optimistic state and reports the error when the save fails', async () => {
    saveMock.mockRejectedValue(new ModelSelectionRequestError('save failed', 500));
    render(<Harness feature="tutor" />);
    await waitFor(() => expect(screen.getByTestId('model').textContent).toBe('gemini-3.5-flash-lite'));

    fireEvent.click(screen.getByTestId('pick'));
    await waitFor(() => expect(screen.getByTestId('error').textContent).toBe('save failed'));
    expect(screen.getByTestId('model').textContent).toBe('gemini-3.5-flash-lite');
  });

  it('reloads only for its own feature when another selector broadcasts', async () => {
    render(<Harness feature="tutor" />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    window.dispatchEvent(
      new CustomEvent('r1:ai-model-selection-changed', { detail: { feature: 'course' } }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    window.dispatchEvent(
      new CustomEvent('r1:ai-model-selection-changed', { detail: { feature: 'tutor' } }),
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });
});
