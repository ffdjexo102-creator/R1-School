// @vitest-environment jsdom

// ─── V3 QA: one source, two editors, one model picker ─────────────────────────
// A full-surface regression check for the V3 promise, exercised through the real
// components and the real store — not a mock of them:
//
//   1. the Agent and Coding Mode write the SAME canonical `slide.source`;
//   2. a Coding Mode edit is the source the agent's context is built from;
//   3. the model the user picks is the one every request carries.

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AgentPanel } from './AgentPanel';
import { SlideSourceEditor } from './SourceEditor';
import { PresentationStoreProvider, usePresentationStore } from './store';
import { StudioContext } from './Studio';
import { createPresentation, createSlide } from '@/lib/presentations/schema';
import { slideSourceScope } from '@/lib/presentations/custom-code';
import { buildAgentContext } from '@/lib/presentations/agent/context';
import { applyCommand } from '@/lib/presentations/ops';
import type { Presentation } from '@/lib/presentations/schema';

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const studioContext = {
  presentationId: 'p-1',
  formatVersion: 1,
  cropId: null,
  setCropId: () => {},
  uploadFor: async () => null,
};

const calls: { action?: string; model?: string }[] = [];

// The models as the selection API offers them (the client no longer owns a
// hardcoded catalog): cheap default first, picked state persisted server-side.
const OPTIONS = [
  { key: 'gemini||gemini-3.5-flash-lite', modelId: 'gemini-3.5-flash-lite', providerId: 'gemini', providerLabel: 'Gemini', connectionId: null, source: 'gemini' },
  { key: 'gemini||gemini-3.1-pro', modelId: 'gemini-3.1-pro', providerId: 'gemini', providerLabel: 'Gemini', connectionId: null, source: 'gemini' },
  { key: 'gemini||gemini-3.7-flash', modelId: 'gemini-3.7-flash', providerId: 'gemini', providerLabel: 'Gemini', connectionId: null, source: 'gemini' },
] as const;

let savedOptionKey: string | null = null;

function selectionState() {
  const picked = savedOptionKey ? OPTIONS.find((o) => o.key === savedOptionKey) ?? null : null;
  const option = picked ?? OPTIONS[0];
  return {
    feature: 'presentation',
    configured: true,
    options: OPTIONS.map((o) => ({ ...o })),
    selection: {
      modelId: option.modelId,
      optionKey: option.key,
      providerId: option.providerId,
      providerLabel: option.providerLabel,
      source: picked ? ('feature' as const) : ('default' as const),
    },
    featureSelected: Boolean(picked),
  };
}

function mockAgent(handler: (body: Record<string, unknown>) => { status: number; body: unknown }) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : String(input);
    if (url.includes('/api/ai/selection')) {
      if (init?.method === 'PUT') {
        const body = JSON.parse(String(init.body)) as { optionKey?: string | null };
        savedOptionKey = body.optionKey ?? null;
      }
      return { ok: true, status: 200, json: async () => selectionState() } as Response;
    }
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    calls.push({ action: body.action as string, model: body.model as string | undefined });
    const { status, body: payload } = handler(body);
    return { ok: status < 400, status, json: async () => payload } as Response;
  }));
}

function seeded(): Presentation {
  const slide = createSlide('S1');
  return { ...createPresentation('Deck'), slides: [slide] };
}

function Probe() {
  const { doc, canUndo } = usePresentationStore();
  return (
    <div
      data-testid="probe"
      data-can-undo={String(canUndo)}
      data-source={doc.slides[0]?.source?.html ?? ''}
      data-version={String(doc.slides[0]?.source?.sourceVersion ?? 0)}
    />
  );
}

function renderAll(doc: Presentation) {
  return render(
    <PresentationStoreProvider initial={doc}>
      <StudioContext.Provider value={studioContext}>
        <Probe />
        <SlideSourceEditor slideId={doc.slides[0].id} />
        <AgentPanel />
      </StudioContext.Provider>
    </PresentationStoreProvider>,
  );
}

describe('the agent and Coding Mode share one canonical source', () => {
  it('a Coding Mode edit lands on slide.source and bumps its revision', () => {
    const doc = seeded();
    renderAll(doc);
    const textarea = screen.getAllByRole('textbox')[0] as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '<section class="slide"><h1>Hand written</h1></section>' } });
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    });

    const probe = screen.getByTestId('probe');
    expect(probe.dataset.source).toContain('Hand written');
    expect(probe.dataset.version).toBe('1');
    // And it is undoable as one step.
    expect(probe.dataset.canUndo).toBe('true');
  });

  it('the source the human writes is the source the agent is given', () => {
    const doc = seeded();
    const withSource = applyCommand(doc, {
      type: 'set_slide_source',
      label: 'seed',
      payload: { slideId: doc.slides[0].id, source: { html: '<section class="slide"><h1>Shared</h1></section>', css: '', js: '' } },
    });

    // The agent context builder sees the same artifact Coding Mode wrote.
    const ctx = buildAgentContext(withSource, { slideId: withSource.slides[0].id, elementIds: [] });
    expect(JSON.stringify(ctx)).toContain('Shared');

    // …and the scene is scoped to this slide, so it cannot leak sideways.
    expect(slideSourceScope(withSource.slides[0].id)).toContain('r1s-');
  });

  it('a blank scene is not stored as an empty frame', () => {
    const doc = seeded();
    renderAll(doc);
    const textarea = screen.getAllByRole('textbox')[0] as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '   ' } });
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    });
    expect(screen.getByTestId('probe').dataset.source).toBe('');
  });
});

describe('the chosen model is what every request carries', () => {
  it('defaults, and follows the user on the next request', async () => {
    calls.length = 0;
    savedOptionKey = null;
    const doc = seeded();
    mockAgent(() => ({ status: 200, body: { status: 'discuss', reply: 'ok', proposal: null, needsInput: null } }));
    renderAll(doc);
    // The selector must be loaded before the first send, or no model travels yet.
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'AI model' })).toBeTruthy());

    // No choice made yet → the default travels with the request.
    const composer = screen.getByLabelText('Agent instruction') as HTMLTextAreaElement;
    fireEvent.change(composer, { target: { value: 'hello' } });
    fireEvent.keyDown(composer, { key: 'Enter' });
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].model).toBe(OPTIONS[0].modelId);

    // Pick a different model; it is what the next request carries. The
    // composer is re-queried because the first send cleared and re-rendered it.
    const target = OPTIONS[1];
    fireEvent.click(screen.getByRole('combobox', { name: 'AI model' }));
    fireEvent.click(await screen.findByRole('option', { name: new RegExp(target.modelId) }));

    const composer2 = screen.getByLabelText('Agent instruction') as HTMLTextAreaElement;
    fireEvent.change(composer2, { target: { value: 'again' } });
    fireEvent.keyDown(composer2, { key: 'Enter' });
    await waitFor(() => expect(calls.length).toBeGreaterThanOrEqual(2));
    expect(calls[calls.length - 1].model).toBe(target.modelId);
  });
});
