/**
 * Deck editor — mounts the Canva-inspired `MobilePresentationEditor`.
 *
 * Preserves `DeckEditorProps` compatibility while delegating all canvas,
 * filmstrip, contextual toolbar, sheet, history, and autosave behavior to
 * `MobilePresentationEditor`.
 */

import React from 'react';

import type { DeckDocument } from '../deck-api';
import { MobilePresentationEditor } from './MobilePresentationEditor';

export interface DeckEditorProps {
  deckId: string;
  /** The authoritative document as last read from the server. */
  serverDocument: DeckDocument;
  version: number;
  /** Selection lives with the screen so it persists across reloads. */
  selectedSlideId: string | null;
  onSelectSlide: (slideId: string | null) => void;
  /** Explicit server reload (e.g. CAS conflict recovery). */
  onChangedOnServer: () => void;
}

export function DeckEditor({
  deckId,
  serverDocument,
  version,
  selectedSlideId,
  onSelectSlide,
  onChangedOnServer,
}: DeckEditorProps) {
  return (
    <MobilePresentationEditor
      deckId={deckId}
      serverDocument={serverDocument}
      version={version}
      selectedSlideId={selectedSlideId}
      onSelectSlide={onSelectSlide}
      onReloadFromServer={onChangedOnServer}
    />
  );
}
