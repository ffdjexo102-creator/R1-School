// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

import { getSimulationById } from '@/lib/phet/registry';

const mockSendGemini = vi.fn();

vi.mock('@/lib/ai/gemini', () => ({
  sendGeminiStreamingMessage: (...args: unknown[]) => mockSendGemini(...args),
}));

vi.mock('@/lib/ai/use-model-selection', () => ({
  useModelSelection: () => ({
    state: { selection: { modelId: 'gemini-2.5-flash' }, options: [] },
    loading: false,
    saving: false,
    select: vi.fn(),
  }),
}));

vi.mock('@/components/ai/ModelSelector', () => ({
  ModelSelector: () => React.createElement('div', { 'data-testid': 'mock-model-selector' }),
}));

import { SimulationWorkspace } from './SimulationWorkspace';

function installMemoryStorage(): void {
  const store = new Map<string, string>();
  const storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(window, 'localStorage', { configurable: true, value: storage });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
}

describe('SimulationWorkspace', () => {
  beforeEach(() => {
    installMemoryStorage();
    window.localStorage.clear();
    mockSendGemini.mockReset();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('connects PhET bridge on load, supports Play/Pause/Step/Reset, Reload, and toggles panel without hiding button on small screens', async () => {
    const sim = getSimulationById('ohms-law')!;
    render(<SimulationWorkspace sim={sim} />);

    const iframe = document.querySelector('iframe') as HTMLIFrameElement;
    expect(iframe).toBeTruthy();
    expect(iframe.getAttribute('src')).toBe('/phet/sims/ohms-law/ohms-law_en_phet.html');

    let active = true;
    const setMock = vi.fn((v: boolean) => {
      active = v;
    });
    const stepMock = vi.fn();
    const modelResetMock = vi.fn();
    Object.defineProperty(iframe, 'contentWindow', {
      configurable: true,
      value: {
        phet: {
          joist: {
            sim: {
              activeProperty: {
                get value() {
                  return active;
                },
                set: setMock,
              },
              stepSimulation: stepMock,
              selectedScreenProperty: { value: { model: { reset: modelResetMock } } },
              simScreens: [{ model: { reset: modelResetMock } }],
              screens: [{ model: { reset: modelResetMock } }],
            },
          },
        },
        document,
      },
    });

    fireEvent.load(iframe);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Pause' }).hasAttribute('disabled')).toBe(false);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(setMock).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByRole('button', { name: 'Step' }));
    expect(stepMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(modelResetMock).toHaveBeenCalledTimes(1);

    // Panel hide/show toggle remains accessible at all viewport sizes (never `hidden lg:inline-flex`)
    const hideBtn = screen.getAllByRole('button', { name: 'Hide lab panel' })[0];
    fireEvent.click(hideBtn);
    const showBtn = screen.getByRole('button', { name: 'Show lab panel' });
    expect(showBtn.className).not.toContain('hidden ');
    fireEvent.click(showBtn);
    expect(screen.getAllByRole('button', { name: 'Hide lab panel' }).length).toBeGreaterThan(0);

    // Reload mounts fresh iframe
    fireEvent.click(screen.getByRole('button', { name: 'Reload simulation' }));
    expect(screen.getByText('Starting simulation…')).toBeTruthy();
  });

  it('does not leak systemBlock prompt into visible AI Tutor bubbles', async () => {
    const sim = getSimulationById('projectile-motion')!;
    mockSendGemini.mockImplementation((_opts: unknown, onChunk: (c: string) => void, onDone: () => void) => {
      onChunk('At 45° with no drag, sin(2θ) = 1.');
      onDone();
    });

    render(<SimulationWorkspace sim={sim} />);
    fireEvent.click(screen.getByRole('tab', { name: 'AI Tutor' }));

    const input = screen.getByLabelText('Ask the AI Tutor');
    fireEvent.change(input, { target: { value: 'Why does range peak at 45 degrees?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));

    await waitFor(() => {
      expect(screen.getByText(/At 45° with no drag/)).toBeTruthy();
    });

    expect(screen.getByText('Why does range peak at 45 degrees?')).toBeTruthy();
    expect(document.body.textContent).not.toContain('Suggested learning objectives');
    expect(mockSendGemini).toHaveBeenCalledTimes(1);
    const payload = mockSendGemini.mock.calls[0][0] as { messages: Array<{ content: string }> };
    expect(payload.messages[0].content).toContain('Suggested learning objectives');
    expect(payload.messages[1].content).toBe('Why does range peak at 45 degrees?');
  });

  it('surfaces Retry and official PhET fallback when the iframe fails or renders an error document', async () => {
    const sim = getSimulationById('pendulum-lab')!;
    render(<SimulationWorkspace sim={sim} />);

    const iframe = document.querySelector('iframe') as HTMLIFrameElement;
    Object.defineProperty(iframe, 'contentWindow', {
      configurable: true,
      value: {
        location: { href: 'http://localhost:3000/phet/sims/pendulum-lab/pendulum-lab_en_phet.html' },
        document: {
          readyState: 'complete',
          title: '404: This page could not be found.',
          querySelector: (sel: string) => (sel.includes('next-error') ? {} : null),
          scripts: { length: 1 },
          body: { textContent: '404' },
        },
      },
    });
    fireEvent.load(iframe);

    await waitFor(() => {
      expect(screen.getByText('Simulation unavailable')).toBeTruthy();
    });

    const officialBtn = screen.getByRole('button', { name: 'Load official PhET' });
    fireEvent.click(officialBtn);

    await waitFor(() => {
      const updatedIframe = document.querySelector('iframe') as HTMLIFrameElement;
      expect(updatedIframe.getAttribute('src')).toBe(
        'https://phet.colorado.edu/sims/html/pendulum-lab/latest/pendulum-lab_en.html',
      );
    });
  });

  it('resets chat and notes when switching to another simulation', async () => {
    const pm = getSimulationById('projectile-motion')!;
    const ohms = getSimulationById('ohms-law')!;
    const { rerender } = render(<SimulationWorkspace sim={pm} />);

    fireEvent.click(screen.getByRole('tab', { name: 'AI Tutor' }));
    mockSendGemini.mockImplementation((_opts: unknown, onChunk: (c: string) => void, onDone: () => void) => {
      onChunk('Projectile answer.');
      onDone();
    });
    fireEvent.change(screen.getByLabelText('Ask the AI Tutor'), { target: { value: 'Hi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    await waitFor(() => {
      expect(screen.getByText('Projectile answer.')).toBeTruthy();
    });

    rerender(<SimulationWorkspace sim={ohms} />);
    expect(document.body.textContent).not.toContain('Projectile answer.');
    expect((document.querySelector('iframe') as HTMLIFrameElement).getAttribute('src')).toBe(
      '/phet/sims/ohms-law/ohms-law_en_phet.html',
    );
  });
});
