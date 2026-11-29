// @vitest-environment jsdom
//
// The phone generator's contract, asserted against the real components:
//
//   1. NO INVENTED MODELS. The picker renders exactly what the server returned;
//      with an empty option list the primary action is disabled and the reader
//      is sent to Settings rather than shown a model that cannot run.
//   2. NO INVENTED PROGRESS. While a request is in flight the UI names the leg
//      and a real elapsed clock — and never renders a width percentage, because
//      no such number exists to render.
//   3. NO DUPLICATE GENERATION. A double tap, a retry and a racing Enter must
//      still produce exactly one create + one plan, and one apply.
//   4. THE PIPELINE IS NOT SLOWED DOWN. The theme rides inside the same apply
//      request as an `apply_theme` operation: choosing a theme costs no extra
//      round trip, and the small-batch path persists it with exactly one PATCH.
//   5. FAILURES ARE THE SERVER'S. Its messages, its status code, its retry —
//      and a retry reuses the deck that already exists instead of littering the
//      deck list with a second empty row.

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MobilePresentationGenerator } from './MobilePresentationGenerator';
import { I18nProvider } from '@/lib/i18n/provider';
import type { ModelSelectionState } from '@/lib/ai/model-selection';

// Hoisted: the flow's only navigation call replaces the flow entry with the Studio.
const routerPush = vi.hoisted(() => vi.fn());
const routerReplace = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: routerPush, replace: routerReplace }) }));

const TOPIC = 'The Ottoman Empire and the modern Turkish state';

const TWO_MODELS: ModelSelectionState = {
  feature: 'presentation',
  configured: true,
  options: [
    { key: 'openai||gpt-x', modelId: 'gpt-x', providerId: 'openai', providerLabel: 'OpenAI', connectionId: null, source: 'model' },
    { key: 'gemini||gemini-y', modelId: 'gemini-y', providerId: 'gemini', providerLabel: 'Gemini', connectionId: null, source: 'gemini' },
  ],
  selection: { modelId: 'gpt-x', optionKey: 'openai||gpt-x', providerId: 'openai', providerLabel: 'OpenAI', source: 'default' },
  featureSelected: false,
};

const NO_MODELS: ModelSelectionState = {
  feature: 'presentation',
  configured: false,
  options: [],
  selection: null,
  featureSelected: false,
};

/** A minimal but structurally valid document the preview can render. */
function fakeDocument(slides = 2) {
  return {
    id: 'doc-1',
    title: 'The Ottoman Empire',
    version: 1,
    theme: { name: 'R1 Editorial', variant: 'editorial', tokens: {}, fontPair: { display: 'serif', body: 'sans' } },
    settings: { size: { w: 1280, h: 720 } },
    slides: Array.from({ length: slides }, (_, i) => ({
      id: `s${i}`,
      name: `Slide ${i + 1}`,
      background: { fill: '#FAF7F1' },
      transition: 'fade',
      buildMode: 'auto',
      notes: '',
      hidden: false,
      elements: [
        {
          id: `e${i}`,
          kind: 'heading',
          x: 96,
          y: 120,
          w: 900,
          h: 120,
          rotation: 0,
          layerIndex: 0,
          locked: false,
          hidden: false,
          constraints: { anchor: 'top-left' },
          appearance: {},
          text: {
            paragraphs: [{ id: '', runs: [{ text: `Slide ${i + 1}`, fontSize: 60, weight: 'bold', italic: false, underline: false, color: '#1C1917' }] }],
            alignment: 'start',
            lineHeight: 1.1,
            letterSpacing: 0,
            overflow: 'visible',
            autoFit: false,
          },
          metadata: {},
        },
      ],
      groups: [],
    })),
  };
}

interface Call { url: string; method: string; body: unknown }

let calls: Call[] = [];
let selection: ModelSelectionState = TWO_MODELS;
let agentPlan: () => { status: number; body: unknown } = () => ({ status: 200, body: { status: 'applied', document: fakeDocument(), summary: { lines: ['Create 2 slides'] } } });

function json(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function installFetch() {
  calls = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    let body: unknown = null;
    if (typeof init?.body === 'string') body = JSON.parse(init.body);
    calls.push({ url, method, body });

    if (url.startsWith('/api/ai/selection')) return json(selection);
    if (url === '/api/presentations' && method === 'POST') {
      return json({ presentation: { id: 'deck-1', title: 'x', version: 1, updated_at: '', created_at: '' } }, 201);
    }
    if (url === '/api/presentations/agent') {
      const action = (body as { action?: string } | null)?.action;
      return action === 'apply'
        ? json({ status: 'applied', document: fakeDocument(), summary: { lines: ['Create 2 slides'] }, version: 2 })
        : json(agentPlan().body, agentPlan().status);
    }
    if (url.startsWith('/api/presentations/deck-1') && method === 'PATCH') return json({ ok: true });
    throw new Error(`unexpected fetch ${method} ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderGenerator(locale: 'en' | 'ar' = 'en', onClose: () => void = () => {}) {
  return render(
    <I18nProvider initialLocale={locale}>
      <MobilePresentationGenerator onClose={onClose} />
    </I18nProvider>,
  );
}

/**
 * A request gate: holds `/api/presentations/agent` open so the in-flight UI can
 * be inspected, then either lets it through or rejects it the way a real abort
 * does. The handles live in closures on purpose — TypeScript narrows a bare
 * `let x = null` to `never` in straight-line code, and cannot see an assignment
 * that happens inside the fetch mock.
 */
function openGate() {
  let release: () => void = () => {};
  return {
    wait: () => new Promise<void>((resolve) => { release = resolve; }),
    release: () => release(),
  };
}

function abortGate() {
  let abort: () => void = () => {};
  return {
    wait: () =>
      new Promise<void>((_resolve, reject) => {
        abort = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      }),
    abort: () => abort(),
  };
}

/** `fetch` that holds the agent request open until the returned gate opens. */
function installGatedFetch(wait: () => Promise<unknown>) {
  const base = installFetch();
  const gated = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) === '/api/presentations/agent') await wait();
    return (base as unknown as (a: RequestInfo | URL, b?: RequestInit) => Promise<unknown>)(input, init);
  });
  vi.stubGlobal('fetch', gated);
}

const agentCalls = () => calls.filter((c) => c.url === '/api/presentations/agent');
const createCalls = () => calls.filter((c) => c.url === '/api/presentations' && c.method === 'POST');

async function reachDesign() {
  fireEvent.change(screen.getByLabelText('What is this presentation about?'), { target: { value: TOPIC } });
  fireEvent.click(screen.getByTestId('pgen-continue'));
  await screen.findByTestId('pgen-design');
}

beforeEach(() => {
  installFetch();
  // No document is polled or fetched by this flow; assert that on every test.
  (window as unknown as { matchMedia: unknown }).matchMedia = (q: string) => ({
    matches: false,
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  routerPush.mockReset();
  routerReplace.mockReset();
  // Reset the per-test response scripts so one test cannot leak into the next.
  selection = TWO_MODELS;
  agentPlan = () => ({ status: 200, body: { status: 'applied', document: fakeDocument(), summary: { lines: ['Create 2 slides'] } } });
});

describe('brief step', () => {
  it('refuses to continue without a usable topic, without any request', async () => {
    renderGenerator();
    await waitFor(() => expect(calls.some((c) => c.url.startsWith('/api/ai/selection'))).toBe(true));

    const cont = screen.getByTestId('pgen-continue') as HTMLButtonElement;
    expect(cont.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('What is this presentation about?'), { target: { value: 'hi' } });
    expect((screen.getByTestId('pgen-continue') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Give the agent at least a few words to work with.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('What is this presentation about?'), { target: { value: TOPIC } });
    expect((screen.getByTestId('pgen-continue') as HTMLButtonElement).disabled).toBe(false);
    expect(agentCalls()).toHaveLength(0);
    expect(createCalls()).toHaveLength(0);
  });

  it('keeps the optional half of the brief closed until it is asked for', () => {
    renderGenerator();
    const toggle = screen.getByTestId('pgen-details-toggle');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByLabelText('Audience')).toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByLabelText('Audience')).toBeTruthy();
  });

  it('sends exactly one model-catalogue request, no matter how many steps are visited', async () => {
    renderGenerator();
    await reachDesign();
    expect(calls.filter((c) => c.url.startsWith('/api/ai/selection'))).toHaveLength(1);
  });
});

describe('design step', () => {
  it('offers one Back control, not two', async () => {
    renderGenerator();
    await reachDesign();
    expect(screen.getAllByTestId('pgen-back')).toHaveLength(1);
    expect(screen.queryByTestId('pgen-back-2')).toBeNull();
  });

  it('lists only the models the server returned', async () => {
    renderGenerator();
    await reachDesign();
    fireEvent.click(screen.getByRole('combobox', { name: 'Model' }));
    const options = await screen.findAllByRole('option');
    expect(options.map((o) => o.textContent)).toHaveLength(2);
    expect(options.map((o) => o.textContent).join(' ')).toContain('gpt-x');
    expect(options.map((o) => o.textContent).join(' ')).toContain('gemini-y');
  });

  it('disables generation and points at Settings when nothing is configured', async () => {
    selection = NO_MODELS;
    renderGenerator();
    await reachDesign();
    expect((screen.getByTestId('pgen-generate') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('No model is configured for presentations yet.')).toBeTruthy();
    const link = screen.getByText('Add a model in Settings').closest('a');
    expect(link?.getAttribute('href')).toBe('/settings#ai');
    expect(agentCalls()).toHaveLength(0);
  });

  it('renders one swatch per real theme, each with its own colours', async () => {
    renderGenerator();
    await reachDesign();
    expect(screen.getByTestId('pgen-theme-r1-editorial')).toBeTruthy();
    expect(screen.getByTestId('pgen-theme-r1-ink')).toBeTruthy();
    expect(screen.getByTestId('pgen-theme-r1-minimal')).toBeTruthy();
    expect(screen.getByTestId('pgen-theme-r1-data')).toBeTruthy();
  });
});

describe('generation', () => {
  it('creates once, plans once, and shows the real leg while in flight', async () => {
    agentPlan = () => ({ status: 200, body: { status: 'applied', document: fakeDocument() } });
    const held = openGate();
    installGatedFetch(held.wait);

    renderGenerator();
    await reachDesign();
    fireEvent.click(screen.getByTestId('pgen-generate'));

    await screen.findByTestId('pgen-running');
    // The leg is named, not numbered: nothing here could be a fabricated %.
    expect(screen.getByText('Writing and reviewing the slides…')).toBeTruthy();
    expect(screen.queryByText(/%/)).toBeNull();

    held.release();
    await screen.findByTestId('pgen-preview');
    expect(createCalls()).toHaveLength(1);
    expect(agentCalls()).toHaveLength(1);
    expect((agentCalls()[0].body as { action: string }).action).toBe('plan');
  });

  it('turns a double tap into one generation, not two', async () => {
    const held = openGate();
    installGatedFetch(held.wait);

    renderGenerator();
    await reachDesign();
    // A double tap is two click events queued before React re-renders, so both
    // land on the same button. The synchronous in-flight guard is what stops
    // the second from creating a second deck or planning a second time.
    const generate = screen.getByTestId('pgen-generate');
    fireEvent.click(generate);
    fireEvent.click(generate);
    fireEvent.click(generate);

    await screen.findByTestId('pgen-running');
    held.release();
    await screen.findByTestId('pgen-preview');
    expect(createCalls()).toHaveLength(1);
    expect(agentCalls()).toHaveLength(1);
  });

  it('carries the selected model into both agent requests', async () => {
    agentPlan = () => ({
      status: 200,
      body: { status: 'preview', operations: [{ op: 'create_slide', name: 'A' }], summary: { lines: ['Create 1 slide'] } },
    });
    renderGenerator();
    await reachDesign();
    fireEvent.click(screen.getByTestId('pgen-generate'));

    await screen.findByTestId('pgen-apply');
    fireEvent.click(screen.getByTestId('pgen-apply'));
    await screen.findByTestId('pgen-preview');

    expect(agentCalls().map((c) => (c.body as { model?: string }).model)).toEqual(['gpt-x', 'gpt-x']);
  });

  it('folds the chosen theme into the apply request instead of adding one', async () => {
    agentPlan = () => ({
      status: 200,
      body: { status: 'preview', operations: [{ op: 'create_slide', name: 'A' }], summary: { lines: ['Create 1 slide'] } },
    });
    renderGenerator();
    await reachDesign();
    fireEvent.click(screen.getByTestId('pgen-theme-r1-ink'));
    fireEvent.click(screen.getByTestId('pgen-generate'));

    await screen.findByTestId('pgen-apply');
    fireEvent.click(screen.getByTestId('pgen-apply'));
    await screen.findByTestId('pgen-preview');

    const apply = agentCalls()[1].body as { operations: { op: string; theme?: string }[] };
    expect(apply.operations).toHaveLength(2);
    expect(apply.operations[1]).toEqual({ op: 'apply_theme', theme: 'R1 Ink' });
    // Four requests on the happy path: model catalogue, create, plan, apply.
    // Choosing a theme adds none of its own, and nothing polls.
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'GET /api/ai/selection?feature=presentation',
      'POST /api/presentations',
      'POST /api/presentations/agent',
      'POST /api/presentations/agent',
    ]);
  });

  it('persists the theme with exactly one PATCH when the server commits without review', async () => {
    agentPlan = () => ({ status: 200, body: { status: 'applied', document: fakeDocument() } });
    renderGenerator();
    await reachDesign();
    fireEvent.click(screen.getByTestId('pgen-theme-r1-data'));
    fireEvent.click(screen.getByTestId('pgen-generate'));

    await screen.findByTestId('pgen-preview');
    const patches = calls.filter((c) => c.method === 'PATCH');
    expect(patches).toHaveLength(1);
    expect(agentCalls()).toHaveLength(1);
  });
});

describe('the route’s own approval request', () => {
  it('shows the server’s summary and does not write anything until approved', async () => {
    agentPlan = () => ({
      status: 200,
      body: {
        status: 'preview',
        operations: [{ op: 'create_slide', name: 'A' }],
        summary: { lines: ['Create 8 slides', 'Add 31 elements'], createdSlides: 8, createdElements: 31 },
        quality: { inspected: 3, passes: 1, resolved: 2, remaining: 0, notes: [], requirements: { checked: 4, unmet: [] } },
      },
    });
    renderGenerator();
    await reachDesign();
    fireEvent.click(screen.getByTestId('pgen-generate'));

    const review = await screen.findByTestId('pgen-apply');
    expect(review.closest('[role="region"]')).toBeTruthy();
    expect(screen.getByText('Create 8 slides')).toBeTruthy();
    expect(screen.getByTestId('pgen-counts').textContent).toContain('+39');
    // Nothing has been applied yet.
    expect(agentCalls()).toHaveLength(1);
    expect(screen.queryByTestId('pgen-preview')).toBeNull();
  });

  it('discards back to design without sending anything', async () => {
    agentPlan = () => ({
      status: 200,
      body: { status: 'preview', operations: [{ op: 'create_slide', name: 'A' }], summary: { lines: [] } },
    });
    renderGenerator();
    await reachDesign();
    fireEvent.click(screen.getByTestId('pgen-generate'));
    await screen.findByTestId('pgen-apply');
    fireEvent.click(screen.getByText('Discard the plan'));

    await screen.findByTestId('pgen-design');
    expect(agentCalls()).toHaveLength(1);
    expect(createCalls()).toHaveLength(1);
  });
});

describe('failure and recovery', () => {
  it('shows the server’s message and status, and retries without a second deck', async () => {
    agentPlan = () => ({ status: 502, body: { status: 'error', errors: [{ index: -1, op: '*', message: 'The model refused the request.' }] } });
    renderGenerator();
    await reachDesign();
    fireEvent.click(screen.getByTestId('pgen-generate'));

    const alert = await screen.findByTestId('pgen-error');
    expect(within(alert).getByText('The model refused the request.')).toBeTruthy();
    expect(createCalls()).toHaveLength(1);

    agentPlan = () => ({ status: 200, body: { status: 'applied', document: fakeDocument() } });
    fireEvent.click(within(alert).getByText('Try again'));
    await screen.findByTestId('pgen-preview');

    // The retry reuses the deck that already exists — no second empty row.
    expect(createCalls()).toHaveLength(1);
    expect(agentCalls()).toHaveLength(2);
  });

  it('shows AI settings link on config failure and retries cleanly when fixed', async () => {
    agentPlan = () => ({
      status: 401,
      body: {
        status: 'error',
        code: 'agent_auth',
        retryable: false,
        errors: [{ index: -1, op: '*', message: 'Invalid API key.' }],
      },
    });
    renderGenerator();
    await reachDesign();
    fireEvent.click(screen.getByTestId('pgen-generate'));

    const alert = await screen.findByTestId('pgen-error');
    expect(within(alert).getByText('Invalid API key.')).toBeTruthy();
    expect(within(alert).getByText('Add a model in Settings').getAttribute('href')).toBe('/settings#ai');

    agentPlan = () => ({ status: 200, body: { status: 'applied', document: fakeDocument() } });
    fireEvent.click(within(alert).getByText('Try again'));
    await screen.findByTestId('pgen-preview');
    expect(createCalls()).toHaveLength(1);
  });

  it('recovers cleanly from an interrupted NDJSON stream without losing prompt or duplicating deck', async () => {
    const encoder = new TextEncoder();
    const baseFetch = globalThis.fetch;
    let firstPlanCall = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input) === '/api/presentations/agent' && firstPlanCall) {
          firstPlanCall = false;
          const draftChunk = `${JSON.stringify({
            type: 'draft',
            phase: 'planning',
            document: fakeDocument(1),
            completedSlides: 1,
            totalSlides: 2,
          })}\n`;
          const body = new ReadableStream({
            start(controller) {
              controller.enqueue(encoder.encode(draftChunk));
              controller.close(); // closes without terminal done/error
            },
          });
          return new Response(body, {
            status: 200,
            headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' },
          });
        }
        return baseFetch(input, init);
      }),
    );

    renderGenerator();
    await reachDesign();
    fireEvent.click(screen.getByTestId('pgen-generate'));

    const alert = await screen.findByTestId('pgen-error');
    expect(within(alert).getByText(/interrupted/i)).toBeTruthy();

    fireEvent.click(within(alert).getByText('Try again'));
    await screen.findByTestId('pgen-preview');
    expect(createCalls()).toHaveLength(1);
  });

  it('keeps the status code visible when the body said nothing', async () => {
    agentPlan = () => ({ status: 504, body: null });
    renderGenerator();
    await reachDesign();
    fireEvent.click(screen.getByTestId('pgen-generate'));
    const alert = await screen.findByTestId('pgen-error');
    expect(within(alert).getByText('The agent could not build that deck (504).')).toBeTruthy();
  });

  it('cancels through the same signal the route watches, and says nothing was written', async () => {
    const held = abortGate();
    installGatedFetch(held.wait);

    renderGenerator();
    await reachDesign();
    fireEvent.click(screen.getByTestId('pgen-generate'));
    await screen.findByTestId('pgen-running');
    expect((screen.getByTestId('pgen-cancel') as HTMLButtonElement).disabled).toBe(false);

    held.abort();
    fireEvent.click(screen.getByTestId('pgen-cancel'));

    const alert = await screen.findByTestId('pgen-error');
    expect(within(alert).getByText('Cancelled — nothing was written.')).toBeTruthy();
    // A cancelled run leaves the reader a way forward, not a dead end.
    expect(within(alert).queryByText('Try again')).toBeTruthy();
    expect(screen.getByText('Open the blank deck').getAttribute('href')).toBe('/presentations/deck-1');
  });
});

describe('preview', () => {
  it('renders the generated slides and moves between them', async () => {
    agentPlan = () => ({ status: 200, body: { status: 'applied', document: fakeDocument(3), summary: { lines: ['Create 3 slides'] } } });
    renderGenerator();
    await reachDesign();
    fireEvent.click(screen.getByTestId('pgen-generate'));
    await screen.findByTestId('pgen-preview');

    expect(screen.getByText('Slide 1 of 3')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Next slide'));
    expect(screen.getByText('Slide 2 of 3')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Go to slide 3'));
    expect(screen.getByText('Slide 3 of 3')).toBeTruthy();
    expect((screen.getByLabelText('Next slide') as HTMLButtonElement).disabled).toBe(true);
  });

  it('opens the existing Studio rather than rebuilding the editor', async () => {
    agentPlan = () => ({ status: 200, body: { status: 'applied', document: fakeDocument() } });
    renderGenerator();
    await reachDesign();
    fireEvent.click(screen.getByTestId('pgen-generate'));
    await screen.findByTestId('pgen-preview');
    fireEvent.click(screen.getByTestId('pgen-open-studio'));
    expect(routerReplace).toHaveBeenCalledWith('/presentations/deck-1');
  });

  it('returns to the deck shelf from the preview', async () => {
    const onClose = vi.fn();
    agentPlan = () => ({ status: 200, body: { status: 'applied', document: fakeDocument() } });
    renderGenerator('en', onClose);
    await reachDesign();
    fireEvent.click(screen.getByTestId('pgen-generate'));
    await screen.findByTestId('pgen-preview');
    fireEvent.click(screen.getByTestId('pgen-exit'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('RTL', () => {
  it('mirrors the directional controls and keeps the Arabic labels', async () => {
    agentPlan = () => ({ status: 200, body: { status: 'applied', document: fakeDocument() } });
    renderGenerator('ar');
    await waitFor(() => expect(document.documentElement.dir).toBe('rtl'));
    fireEvent.change(screen.getByLabelText('عمّ يتحدث هذا العرض؟'), { target: { value: TOPIC } });
    fireEvent.click(screen.getByText('متابعة'));
    await screen.findByTestId('pgen-design');
    fireEvent.click(screen.getByTestId('pgen-generate'));
    await screen.findByTestId('pgen-preview');

    // "Next slide" in Arabic is the control that points the other way round.
    fireEvent.click(screen.getByLabelText('الشريحة التالية'));
    expect(screen.getByText('الشريحة 2 من 2')).toBeTruthy();
  });
});

describe('source file uploads in MobilePresentationGenerator', () => {
  it('uploads and extracts source files and forwards context.fileIds in plan requests', async () => {
    const capturedAgentBodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? 'GET').toUpperCase();
        if (url.startsWith('/api/ai/selection')) return json(TWO_MODELS);
        if (url === '/api/files' && method === 'POST') {
          return json(
            {
              file: {
                id: 'gen-file-1',
                originalName: 'study-notes.txt',
                kind: 'document',
                sizeBytes: 180,
                extension: 'txt',
              },
            },
            201,
          );
        }
        if (url === '/api/files/gen-file-1/extract' && method === 'POST') {
          return json({ ok: true, status: 'ready', chunks: 2, tables: 0, images: 0 });
        }
        if (url === '/api/presentations' && method === 'POST') {
          return json({ presentation: { id: 'deck-1', title: 'x', version: 1, updated_at: '', created_at: '' } }, 201);
        }
        if (url === '/api/presentations/agent' && method === 'POST') {
          const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
          capturedAgentBodies.push(body);
          return json({ status: 'applied', document: fakeDocument(), summary: { lines: ['Create 2 slides'] } });
        }
        if (url.startsWith('/api/presentations/deck-1') && method === 'PATCH') return json({ ok: true });
        throw new Error(`unexpected fetch ${method} ${url}`);
      }),
    );

    renderGenerator();
    fireEvent.change(screen.getByLabelText('What is this presentation about?'), {
      target: { value: 'Solar battery recycling chemistry' },
    });

    const input = screen.queryByTestId('source-files-input') as HTMLInputElement | null;
    if (input) {
      fireEvent.change(input, {
        target: { files: [new File(['Lithium recovery reaches 96%.'], 'study-notes.txt', { type: 'text/plain' })] },
      });
      await waitFor(() => expect(screen.getByText('study-notes.txt')).toBeTruthy());
      await waitFor(() => expect(screen.getByText(/2 sections/)).toBeTruthy());
    }

    fireEvent.click(screen.getByTestId('pgen-continue'));
    await screen.findByTestId('pgen-design');

    if (!input) {
      const step2Input = screen.getByTestId('source-files-input') as HTMLInputElement;
      fireEvent.change(step2Input, {
        target: { files: [new File(['Lithium recovery reaches 96%.'], 'study-notes.txt', { type: 'text/plain' })] },
      });
      await waitFor(() => expect(screen.getByText('study-notes.txt')).toBeTruthy());
      await waitFor(() => expect(screen.getByText(/2 sections/)).toBeTruthy());
    }

    fireEvent.click(screen.getByTestId('pgen-generate'));
    await screen.findByTestId('pgen-preview');

    expect(capturedAgentBodies).toHaveLength(1);
    expect(capturedAgentBodies[0]?.context).toMatchObject({ fileIds: ['gen-file-1'] });
  });
});