// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';

afterEach(() => cleanup());
import { PresentationStoreProvider, usePresentationStore } from './store';
import { createPresentation } from '@/lib/presentations/schema';

function Harness() {
  const api = usePresentationStore();
  const slideId = api.doc.slides[0]?.id ?? '';
  const elId = api.doc.slides[0]?.elements[0]?.id ?? '';
  return (
    <div>
      <span data-testid="slides">{api.doc.slides.length}</span>
      <span data-testid="elements">{api.doc.slides[0]?.elements.length ?? 0}</span>
      <span data-testid="x">{api.doc.slides[0]?.elements[0]?.x ?? -1}</span>
      <span data-testid="can-undo">{String(api.canUndo)}</span>
      <span data-testid="can-redo">{String(api.canRedo)}</span>
      <button onClick={() => api.dispatch({ type: 'create_slide', label: 'add', payload: { name: 'S' } })}>add-slide</button>
      <button onClick={() => api.dispatch({ type: 'add_element', label: 'add', payload: { slideId, kind: 'heading' } })}>add-el</button>
      <button onClick={() => api.dispatch({ type: 'move_element', label: 'mv', payload: { slideId, moves: { [elId]: { x: 500, y: 500 } } } })}>move</button>
      <button onClick={() => api.dispatch({ type: 'remove_element', label: 'del', payload: { slideId, elementIds: [elId] } })}>del</button>
      <button onClick={() => api.select({ slideId, elementIds: [elId] })}>select</button>
      <button onClick={api.undo}>undo</button>
      <button onClick={api.redo}>redo</button>
      <button
        onClick={() => {
          const next = JSON.parse(JSON.stringify(api.doc));
          next.slides[0]?.elements.push({
            id: 'el-ai-1', kind: 'heading', x: 10, y: 10, w: 200, h: 60, rotation: 0,
            layerIndex: 99, locked: false, hidden: false, constraints: {}, appearance: {}, metadata: {},
          });
          next.slides[0]?.elements.push({
            id: 'el-ai-2', kind: 'paragraph', x: 10, y: 80, w: 200, h: 60, rotation: 0,
            layerIndex: 100, locked: false, hidden: false, constraints: {}, appearance: {}, metadata: {},
          });
          api.commitExternal(next, 'AI: multi-element layout');
        }}
      >ai-commit</button>
    </div>
  );
}

function setup() {
  const doc = createPresentation('Store test');
  render(
    <PresentationStoreProvider initial={doc}>
      <Harness />
    </PresentationStoreProvider>,
  );
}

describe('presentation store workflows', () => {
  it('creates slides and elements, moves, undoes, redoes', () => {
    setup();
    expect(screen.getByTestId('slides').textContent).toBe('0');
    fireEvent.click(screen.getByText('add-slide'));
    expect(screen.getByTestId('slides').textContent).toBe('1');
    fireEvent.click(screen.getByText('add-el'));
    expect(screen.getByTestId('elements').textContent).toBe('1');
    expect(screen.getByTestId('can-undo').textContent).toBe('true');
    fireEvent.click(screen.getByText('move'));
    expect(screen.getByTestId('x').textContent).toBe('500');
    fireEvent.click(screen.getByText('undo'));
    expect(screen.getByTestId('x').textContent).not.toBe('500');
    expect(screen.getByTestId('can-redo').textContent).toBe('true');
    fireEvent.click(screen.getByText('redo'));
    expect(screen.getByTestId('x').textContent).toBe('500');
  });

  it('rejects invalid commands without corrupting state', () => {
    setup();
    fireEvent.click(screen.getByText('add-slide'));
    fireEvent.click(screen.getByText('del')); // no elements �?" remove of unknown selection is a no-op-ish path
    expect(screen.getByTestId('elements').textContent).toBe('0');
    expect(screen.getByTestId('slides').textContent).toBe('1');
  });

  it('commits an external AI result as exactly one undo step', () => {
    setup();
    fireEvent.click(screen.getByText('add-slide'));
    expect(screen.getByTestId('elements').textContent).toBe('0');
    fireEvent.click(screen.getByText('ai-commit'));
    expect(screen.getByTestId('elements').textContent).toBe('2');
    fireEvent.click(screen.getByText('undo'));
    // One undo removes BOTH AI elements (single transaction).
    expect(screen.getByTestId('elements').textContent).toBe('0');
    expect(screen.getByTestId('slides').textContent).toBe('1');
    fireEvent.click(screen.getByText('redo'));
    expect(screen.getByTestId('elements').textContent).toBe('2');
  });
});
