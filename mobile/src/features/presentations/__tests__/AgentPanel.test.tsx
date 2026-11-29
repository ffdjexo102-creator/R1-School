import React from 'react';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

import { ThemeProvider } from '@/design/theme';
import { I18nProvider } from '@/lib/i18n/provider';
import { AppError } from '@/lib/api/errors';
import { ROUTES } from '@/lib/routing/routes';
import { AgentPanel } from '../components/AgentPanel';

const mockRunAgent = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockUploadSourceFile = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockExtractSourceFile = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockPickSourceDocuments = jest.fn<(...args: unknown[]) => Promise<unknown[]>>();
const mockPickImageFromLibrary = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockNavigatePush = jest.fn<(route: string) => void>();

jest.mock('../deck-api', () => {
  const actual = jest.requireActual<typeof import('../deck-api')>('../deck-api');
  return {
    ...actual,
    runAgent: (...args: unknown[]) => mockRunAgent(...args),
    uploadSourceFile: (...args: unknown[]) => mockUploadSourceFile(...args),
    extractSourceFile: (...args: unknown[]) => mockExtractSourceFile(...args),
  };
});

jest.mock('@/lib/native/media', () => ({
  pickSourceDocuments: (...args: unknown[]) => mockPickSourceDocuments(...args),
  pickImageFromLibrary: (...args: unknown[]) => mockPickImageFromLibrary(...args),
}));

jest.mock('@/lib/routing/navigation', () => ({
  navigatePush: (route: string) => mockNavigatePush(route),
}));

async function renderPanel() {
  const onApplied = jest.fn();
  const view = await render(
    <ThemeProvider>
      <I18nProvider>
        <AgentPanel
          deckId="deck-1"
          slideId="slide-1"
          themeName="R1 Midnight Executive"
          selectedElementIds={['el-1']}
          onApplied={onApplied}
        />
      </I18nProvider>
    </ThemeProvider>,
  );
  return { view, onApplied };
}

beforeEach(() => {
  mockRunAgent.mockReset();
  mockUploadSourceFile.mockReset();
  mockExtractSourceFile.mockReset();
  mockPickSourceDocuments.mockReset();
  mockPickImageFromLibrary.mockReset();
  mockNavigatePush.mockReset();
});

describe('mobile AgentPanel retry & error handling', () => {
  it('preserves prompt on transient failure, shows Retry, prevents duplicate calls, and re-executes cleanly', async () => {
    mockRunAgent.mockRejectedValueOnce(new AppError('timeout', { status: 504, detail: 'Timed out waiting for AI' }));

    const { view } = await renderPanel();

    await fireEvent.changeText(view.getByTestId('agent-intent'), 'Summarize Fourier series on slide 1');
    await fireEvent.press(view.getByTestId('agent-discuss'));

    await waitFor(() => {
      expect(view.getByTestId('agent-retry')).toBeTruthy();
    });
    expect(view.getByText('Timed out waiting for AI')).toBeTruthy();
    expect(view.getByTestId('agent-intent').props.value).toBe('Summarize Fourier series on slide 1');

    let resolveRetry!: (val: unknown) => void;
    mockRunAgent.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRetry = resolve;
        }),
    );

    // Starting Retry clears the error banner, enters busy state, and blocks duplicate requests
    await fireEvent.press(view.getByTestId('agent-retry'));
    expect(view.queryByTestId('agent-retry')).toBeNull();
    expect(view.getByTestId('agent-discuss').props.accessibilityState).toMatchObject({
      busy: true,
      disabled: true,
    });
    await fireEvent.press(view.getByTestId('agent-discuss'));
    expect(mockRunAgent).toHaveBeenCalledTimes(2);
    expect(mockRunAgent).toHaveBeenLastCalledWith(
      expect.objectContaining({
        presentationId: 'deck-1',
        action: 'discuss',
        intent: 'Summarize Fourier series on slide 1',
      }),
    );

    resolveRetry({ status: 'discuss', reply: 'Summary ready.' });
    await waitFor(() => {
      expect(view.getByText('Summary ready.')).toBeTruthy();
    });
    expect(view.queryByTestId('agent-retry')).toBeNull();
  });

  it('distinguishes missing API key / auth failure and offers Settings navigation', async () => {
    mockRunAgent.mockRejectedValueOnce(new AppError('unauthorized', { status: 401 }));

    const { view } = await renderPanel();

    await fireEvent.changeText(view.getByTestId('agent-intent'), 'Redesign cover slide');
    await fireEvent.press(view.getByTestId('agent-design'));

    await waitFor(() => {
      expect(view.getByTestId('agent-open-settings')).toBeTruthy();
    });

    await fireEvent.press(view.getByTestId('agent-open-settings'));
    expect(mockNavigatePush).toHaveBeenCalledWith(ROUTES.settings);
  });

  it('sends action: plan from agent-design, renders structured object summaries, handles proposal CTA, and passes version on apply', async () => {
    mockRunAgent
      .mockResolvedValueOnce({
        status: 'discuss',
        reply: 'Let us structure an 8-slide investor deck.',
        proposal: {
          title: 'Series A Architecture Plan',
          summary: 'Cover, problem, solution, KPI grid, and roadmap.',
          intent: 'Build an 8-slide Series A presentation on clinical triage AI',
          slideCount: 8,
        },
      })
      .mockResolvedValueOnce({
        status: 'preview',
        operations: [{ op: 'create_slide', ref: 's1', name: 'Cover' }],
        summary: { summary: 'Prepared 8 slides with full integrity checks.', created: 8, updated: 0 },
        integrity: { ok: true, slideCount: 8, blockingCount: 0, warningCount: 0 },
      })
      .mockResolvedValueOnce({
        status: 'applied',
        document: { schemaVersion: 3, id: 'deck-1', title: 'Series A', ownerId: 'u1', slides: [] },
        summary: { summary: 'Committed 8-slide deck.', created: 8 },
        version: 4,
        integrity: { ok: true, slideCount: 8, blockingCount: 0, warningCount: 0 },
      });

    const { view, onApplied } = await renderPanel();

    await fireEvent.changeText(view.getByTestId('agent-intent'), 'Plan an investor deck');
    await fireEvent.press(view.getByTestId('agent-discuss'));

    await waitFor(() => {
      expect(view.getByTestId('agent-apply-proposal')).toBeTruthy();
    });
    expect(view.getByText('Series A Architecture Plan')).toBeTruthy();

    await fireEvent.press(view.getByTestId('agent-apply-proposal'));
    await waitFor(() => {
      expect(view.getByTestId('agent-apply')).toBeTruthy();
    });

    expect(mockRunAgent).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        presentationId: 'deck-1',
        action: 'plan',
        intent: 'Build an 8-slide Series A presentation on clinical triage AI',
        theme: 'R1 Midnight Executive',
        selection: { elementIds: ['el-1'] },
      }),
    );
    expect(view.getByText('Prepared 8 slides with full integrity checks.')).toBeTruthy();

    await fireEvent.press(view.getByTestId('agent-apply'));
    await waitFor(() => {
      expect(onApplied).toHaveBeenCalledTimes(1);
    });
    expect(onApplied).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'deck-1' }),
      4,
    );
  });

  it('attaches source files, uploads & extracts them, and forwards context.fileIds to runAgent', async () => {
    mockPickSourceDocuments.mockResolvedValueOnce([
      {
        uri: 'file:///tmp/brief.pdf',
        name: 'brief.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 2048,
        extension: 'pdf',
      },
    ]);
    mockUploadSourceFile.mockResolvedValueOnce({
      id: 'file-pdf-9',
      originalName: 'brief.pdf',
      kind: 'pdf',
      sizeBytes: 2048,
      extension: 'pdf',
    });
    mockExtractSourceFile.mockResolvedValueOnce({
      ok: true,
      status: 'ready',
      chunks: 6,
      tables: 0,
      images: 0,
    });
    mockRunAgent.mockResolvedValueOnce({
      status: 'discuss',
      reply: 'Grounded in brief.pdf.',
    });

    const { view } = await renderPanel();

    await fireEvent.press(view.getByTestId('attach-source-files'));
    await waitFor(() => {
      expect(view.getByText('brief.pdf')).toBeTruthy();
      expect(view.getByText('Ready')).toBeTruthy();
    });

    await fireEvent.press(view.getByTestId('agent-design'));
    await waitFor(() => {
      expect(mockRunAgent).toHaveBeenCalledTimes(1);
    });
    expect(mockRunAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        presentationId: 'deck-1',
        action: 'plan',
        context: expect.objectContaining({ fileIds: ['file-pdf-9'] }),
      }),
    );
  });
});
