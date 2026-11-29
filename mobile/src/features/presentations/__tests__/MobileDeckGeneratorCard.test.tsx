import React from 'react';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

import { ThemeProvider } from '@/design/theme';
import { I18nProvider } from '@/lib/i18n/provider';
import { AppError } from '@/lib/api/errors';
import { MobileDeckGeneratorCard } from '../components/MobileDeckGeneratorCard';

const mockCreateDeck = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockRunAgent = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockUploadSourceFile = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockExtractSourceFile = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockPickSourceDocuments = jest.fn<(...args: unknown[]) => Promise<unknown[]>>();
const mockPickImageFromLibrary = jest.fn<(...args: unknown[]) => Promise<unknown>>();

jest.mock('../deck-api', () => {
  const actual = jest.requireActual<typeof import('../deck-api')>('../deck-api');
  return {
    ...actual,
    createDeck: (...args: unknown[]) => mockCreateDeck(...args),
    runAgent: (...args: unknown[]) => mockRunAgent(...args),
    uploadSourceFile: (...args: unknown[]) => mockUploadSourceFile(...args),
    extractSourceFile: (...args: unknown[]) => mockExtractSourceFile(...args),
  };
});

jest.mock('@/lib/native/media', () => ({
  pickSourceDocuments: (...args: unknown[]) => mockPickSourceDocuments(...args),
  pickImageFromLibrary: (...args: unknown[]) => mockPickImageFromLibrary(...args),
}));

async function renderCard() {
  const onCancel = jest.fn();
  const onGenerated = jest.fn();
  const view = await render(
    <ThemeProvider>
      <I18nProvider>
        <MobileDeckGeneratorCard onCancel={onCancel} onGenerated={onGenerated} />
      </I18nProvider>
    </ThemeProvider>,
  );
  return { view, onCancel, onGenerated };
}

beforeEach(() => {
  mockCreateDeck.mockReset();
  mockRunAgent.mockReset();
  mockUploadSourceFile.mockReset();
  mockExtractSourceFile.mockReset();
  mockPickSourceDocuments.mockReset();
  mockPickImageFromLibrary.mockReset();
});

describe('MobileDeckGeneratorCard', () => {
  it('attaches source files, creates a deck once, runs plan + apply, and navigates on completion', async () => {
    mockPickSourceDocuments.mockResolvedValueOnce([
      {
        uri: 'file:///tmp/notes.pptx',
        name: 'notes.pptx',
        mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        sizeBytes: 1024,
        extension: 'pptx',
      },
    ]);
    mockUploadSourceFile.mockResolvedValueOnce({
      id: 'file-pptx-1',
      originalName: 'notes.pptx',
      kind: 'slides',
      sizeBytes: 1024,
      extension: 'pptx',
    });
    mockExtractSourceFile.mockResolvedValueOnce({
      ok: true,
      status: 'ready',
      chunks: 4,
      tables: 1,
      images: 0,
    });
    mockCreateDeck.mockResolvedValueOnce({ id: 'new-deck-1', title: 'Clinical Overview' });
    mockRunAgent
      .mockResolvedValueOnce({
        status: 'preview',
        operations: [{ op: 'create_slide', ref: 's1', name: 'Cover' }],
        summary: { summary: 'Planned deck' },
      })
      .mockResolvedValueOnce({
        status: 'applied',
        document: { schemaVersion: 3, id: 'new-deck-1', title: 'Clinical Overview', ownerId: 'u1', slides: [] },
        version: 2,
      });

    const { view, onGenerated } = await renderCard();

    await fireEvent.press(view.getByTestId('attach-source-files'));
    await waitFor(() => {
      expect(view.getByText('notes.pptx')).toBeTruthy();
      expect(view.getByText('Ready')).toBeTruthy();
    });

    await fireEvent.changeText(view.getByTestId('ai-generator-intent'), 'Clinical Overview');
    await fireEvent.changeText(view.getByTestId('ai-generator-slides'), '7');
    await fireEvent.press(view.getByTestId('ai-generator-submit'));

    await waitFor(() => {
      expect(onGenerated).toHaveBeenCalledTimes(1);
    });

    expect(mockCreateDeck).toHaveBeenCalledTimes(1);
    expect(mockRunAgent).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        presentationId: 'new-deck-1',
        action: 'plan',
        intent: 'Create a 7-slide presentation: Clinical Overview',
        context: { fileIds: ['file-pptx-1'], taskQuery: 'Clinical Overview' },
      }),
    );
    expect(mockRunAgent).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        presentationId: 'new-deck-1',
        action: 'apply',
      }),
    );
    expect(onGenerated).toHaveBeenCalledWith(
      'new-deck-1',
      expect.objectContaining({ status: 'applied', version: 2 }),
    );
  });

  it('reuses the created deck ID on retry after failure instead of creating a duplicate deck', async () => {
    mockCreateDeck.mockResolvedValueOnce({ id: 'deck-retry-1', title: 'Solar Storage' });
    mockRunAgent
      .mockRejectedValueOnce(new AppError('timeout', { status: 504, detail: 'Generation timed out' }))
      .mockResolvedValueOnce({
        status: 'applied',
        document: { schemaVersion: 3, id: 'deck-retry-1', title: 'Solar Storage', ownerId: 'u1', slides: [] },
        version: 2,
      });

    const { view, onGenerated } = await renderCard();

    await fireEvent.changeText(view.getByTestId('ai-generator-intent'), 'Solar Storage');
    await fireEvent.press(view.getByTestId('ai-generator-submit'));

    await waitFor(() => {
      expect(view.getByTestId('ai-generator-error')).toBeTruthy();
    });
    expect(view.getByText('Generation timed out')).toBeTruthy();

    await fireEvent.press(view.getByTestId('ai-generator-submit'));
    await waitFor(() => {
      expect(onGenerated).toHaveBeenCalledTimes(1);
    });
    expect(mockCreateDeck).toHaveBeenCalledTimes(1);
    expect(mockRunAgent).toHaveBeenCalledTimes(2);
  });
});
