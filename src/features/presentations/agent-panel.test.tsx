// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AgentPanel } from './AgentPanel';
import { PresentationStoreProvider, usePresentationStore } from './store';
import { StudioContext } from './Studio';
import { applyCommand } from '@/lib/presentations/ops';
import { createPresentation } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';

// The agent's contract: a request opens a DISCUSSION, and only an explicit
// execution command turns the agreed proposal into an actual change — as one
// undo step, on the same document the canvas renders.

function seeded(): Presentation {
  let doc = createPresentation('Agent deck');
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });
  const slide = doc.slides[0].id;
  doc = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId: slide, kind: 'heading' } });
  return doc;
}

const studioContext = {
  presentationId: 'p-1',
  formatVersion: 1,
  cropId: null,
  setCropId: () => {},
  uploadFor: async () => null,
};

let doc: Presentation;

function Probe() {
  const { doc: d, canUndo } = usePresentationStore();
  return <div data-testid="probe" data-title={d.title} data-can-undo={String(canUndo)} data-slides={d.slides.length} />;
}

function renderPanel() {
  return render(
    <PresentationStoreProvider initial={doc}>
      <StudioContext.Provider value={studioContext}>
        <Probe />
        <AgentPanel />
      </StudioContext.Provider>
    </PresentationStoreProvider>,
  );
}

function composer(): HTMLTextAreaElement {
  return screen.getByLabelText('Agent instruction') as HTMLTextAreaElement;
}

function send(text: string) {
  fireEvent.change(composer(), { target: { value: text } });
  fireEvent.keyDown(composer(), { key: 'Enter' });
}

const calls: { action?: string; intent?: string; model?: string }[] = [];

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
    calls.push({ action: body.action as string, intent: body.intent as string, model: body.model as string | undefined });
    const { status, body: payload } = handler(body);
    return { ok: status < 400, status, json: async () => payload } as Response;
  }));
}

beforeEach(() => {
  doc = seeded();
  calls.length = 0;
  savedOptionKey = null;
  if (typeof window !== 'undefined') {
    window.localStorage?.clear?.();
  }
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('agent discussion vs execution', () => {
  it('starts with a centred, empty composer and no transcript', () => {
    mockAgent(() => ({ status: 200, body: {} }));
    renderPanel();
    expect(screen.queryByTestId('agent-transcript')).toBeNull();
    expect(screen.getByText('What should we change?')).toBeTruthy();
    expect(composer()).toBeTruthy();
  });

  it('discusses first: a question never mutates the document', async () => {
    mockAgent(() => ({
      status: 200,
      body: { status: 'discuss', reply: 'Slide 1 has one heading.', proposal: null, needsInput: null },
    }));
    renderPanel();
    send('what is on this slide?');

    await waitFor(() => expect(screen.getByText(/one heading/)).toBeTruthy());
    expect(calls).toMatchObject([{ action: 'discuss', intent: 'what is on this slide?' }]);
    expect(screen.getByTestId('probe').dataset.canUndo).toBe('false');
    // The composer has moved into the conversation.
    expect(screen.getByTestId('agent-transcript')).toBeTruthy();
  });

  it('records the agreed plan and only executes on an explicit command', async () => {
    const intent = 'On slide 1 delete the secondary card and raise the title to 64px';
    mockAgent((body) => {
      if (body.action === 'discuss') {
        return {
          status: 200,
          body: {
            status: 'discuss',
            reply: 'Sure — I suggest removing the secondary card and increasing the title hierarchy.',
            proposal: { intent, steps: ['Delete the secondary card', 'Title to 64px'], destructive: false },
            needsInput: null,
          },
        };
      }
      return {
        status: 200,
        body: {
          status: 'applied',
          document: applyCommand(
            applyCommand(doc, { type: 'update_title', label: 't', payload: { title: 'Applied' } }),
            { type: 'rename_slide', label: 'r', payload: { slideId: doc.slides[0].id, name: 'Revised' } },
          ),
          summary: { lines: ['Modify 1 element'], modifiedElements: 1, affectedSlides: [doc.slides[0].id] },
        },
      };
    });
    renderPanel();
    send("let's make this slide more minimal");

    await waitFor(() => expect(screen.getByText('Proposed plan')).toBeTruthy());
    // Discussed only: the deck is untouched and nothing was planned.
    expect(calls).toHaveLength(1);
    expect(calls[0].action).toBe('discuss');
    expect(screen.getByTestId('probe').dataset.canUndo).toBe('false');

    send('do it');

    await waitFor(() => expect(screen.getByText(/Applied · one undo step/)).toBeTruthy());
    // Execution replays the agreed instruction through the validated pipeline.
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({ action: 'plan', intent });
    expect(screen.getByTestId('probe').dataset.canUndo).toBe('true');
    expect(screen.getByTestId('probe').dataset.slides).toBe('1');
  });

  it('treats a bare "yes" as execution only once a plan exists', async () => {
    mockAgent((body) => {
      if (body.action === 'discuss') {
        return {
          status: 200,
          body: { status: 'discuss', reply: 'Ready when you are.', proposal: { intent: 'retitle slide 1', steps: [], destructive: false }, needsInput: null },
        };
      }
      return {
        status: 200,
        body: { status: 'applied', document: doc, summary: { lines: ['Modify 1 element'] } },
      };
    });
    renderPanel();
    // Before any plan, "yes" is just a question — it must not execute.
    send('yes');
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].action).toBe('discuss');

    send('yes, do that');
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toMatchObject({ action: 'plan', intent: 'retitle slide 1' });
  });

  it('reports a blocked question instead of guessing', async () => {
    mockAgent(() => ({
      status: 200,
      body: { status: 'discuss', reply: 'I need one detail first.', proposal: null, needsInput: 'Which slide should I redesign?' },
    }));
    renderPanel();
    send('make it better');
    await waitFor(() => expect(screen.getByText('Which slide should I redesign?')).toBeTruthy());
    expect(calls).toHaveLength(1);
  });

  it('surfaces a failure with a working retry', async () => {
    let attempt = 0;
    mockAgent((body) => {
      attempt += 1;
      if (attempt === 1) return { status: 502, body: { status: 'error', errors: [{ message: 'AI request failed: offline' }] } };
      return { status: 200, body: { status: 'discuss', reply: 'Back online.', proposal: null, needsInput: null } };
    });
    renderPanel();
    send('hello');
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByText('AI request failed: offline')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.getByText('Back online.')).toBeTruthy());
    expect(calls).toHaveLength(2);
    expect(calls[1].intent).toBe('hello');
  });

  it('asks for approval before a destructive, broad change', async () => {
    mockAgent((body) => {
      if (body.action === 'discuss') {
        return { status: 200, body: { status: 'discuss', reply: 'Plan ready.', proposal: { intent: 'redesign', steps: [], destructive: true }, needsInput: null } };
      }
      if (body.action === 'plan') {
        return {
          status: 200,
          body: { status: 'preview', operations: [{ op: 'delete_slide', slideId: doc.slides[0].id }], summary: { lines: ['Delete 1 slide'], deletedSlides: 1, explicitDestructive: true } },
        };
      }
      return { status: 200, body: { status: 'applied', document: doc, summary: { lines: ['Delete 1 slide'] } } };
    });
    renderPanel();
    send('redesign everything');
    await waitFor(() => expect(screen.getByText(/Proposed plan/)).toBeTruthy());

    send('do it');
    await waitFor(() => expect(screen.getByLabelText('Agent preview awaiting approval')).toBeTruthy());
    // Nothing is committed until the user approves.
    expect(screen.getByTestId('probe').dataset.canUndo).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: 'Apply changes' }));
    await waitFor(() => expect(calls).toHaveLength(3));
    expect(calls[1].action).toBe('plan');
    expect(calls[2].action).toBe('apply');
  });
});

describe('the model picker in the panel', () => {
  async function waitForSelector() {
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'AI model' })).toBeTruthy());
  }

  it('offers the configured models in the context bar', async () => {
    mockAgent(() => ({ status: 200, body: { status: 'discuss', reply: 'ok', proposal: null, needsInput: null } }));
    renderPanel();
    await waitForSelector();
    fireEvent.click(screen.getByRole('combobox', { name: 'AI model' }));
    for (const option of OPTIONS) {
      expect(await screen.findByRole('option', { name: new RegExp(option.modelId) })).toBeTruthy();
    }
  });

  it('sends the default model with a request when nothing was chosen', async () => {
    mockAgent(() => ({ status: 200, body: { status: 'discuss', reply: 'ok', proposal: null, needsInput: null } }));
    renderPanel();
    await waitForSelector();
    send('hello');
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].model).toBe(OPTIONS[0].modelId);
  });

  it('sends the model the user picked, and keeps it across requests', async () => {
    mockAgent(() => ({ status: 200, body: { status: 'discuss', reply: 'ok', proposal: null, needsInput: null } }));
    renderPanel();
    await waitForSelector();

    const target = OPTIONS[1];
    fireEvent.click(screen.getByRole('combobox', { name: 'AI model' }));
    fireEvent.click(await screen.findByRole('option', { name: new RegExp(target.modelId) }));

    send('first');
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].model).toBe(target.modelId);

    send('second');
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1].model).toBe(target.modelId);
  });
});

describe('source file uploads in AgentPanel', () => {
  it('uploads and extracts attached source files, displays ready status, and forwards context.fileIds on submit', async () => {
    const agentPayloads: Record<string, unknown>[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : String(input);
        if (url.includes('/api/ai/selection')) {
          return { ok: true, status: 200, json: async () => selectionState() } as Response;
        }
        if (url === '/api/files' && init?.method === 'POST') {
          return {
            ok: true,
            status: 201,
            json: async () => ({
              file: { id: 'src-file-1', originalName: 'brief.md', kind: 'markdown', sizeBytes: 120, extension: 'md' },
            }),
          } as Response;
        }
        if (url === '/api/files/src-file-1/extract' && init?.method === 'POST') {
          return {
            ok: true,
            status: 200,
            json: async () => ({ ok: true, status: 'ready', chunks: 3, tables: 1, images: 0 }),
          } as Response;
        }
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        agentPayloads.push(body);
        return {
          ok: true,
          status: 200,
          json: async () => ({ status: 'discuss', reply: 'Grounded in brief.md.', proposal: null, needsInput: null }),
        } as Response;
      }),
    );

    renderPanel();
    const input = screen.getByTestId('source-files-input') as HTMLInputElement;
    const file = new File(['# Overview\n\nSolar efficiency is 24%.'], 'brief.md', { type: 'text/markdown' });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => expect(screen.getByText('brief.md')).toBeTruthy());
    await waitFor(() => expect(screen.getByText(/3 sections/)).toBeTruthy());

    send('summarize the attached brief');
    await waitFor(() => expect(agentPayloads).toHaveLength(1));
    expect(agentPayloads[0]?.context).toEqual({
      fileIds: ['src-file-1'],
      taskQuery: 'summarize the attached brief',
    });
  });
});
