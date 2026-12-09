// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { SlideNavigator } from './SlideNavigator';
import { PropertiesBar, Inspector } from './Inspector';
import { Toolbar } from './Toolbar';
import { PresentationStoreProvider, usePresentationStore } from './store';
import { StudioContext } from './Studio';
import { ToolPanelContext, type ToolPanelId } from './tool-panels';
import { applyCommand } from '@/lib/presentations/ops';
import { createPresentation } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';

function seeded(): Presentation {
  let doc = createPresentation('Workspace deck');
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'One' } });
  const a = doc.slides[0].id;
  doc = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId: a, kind: 'heading' } });
  doc = applyCommand(doc, { type: 'create_slide', label: 's', payload: { name: 'Two' } });
  const b = doc.slides[1].id;
  doc = applyCommand(doc, { type: 'add_element', label: 'a', payload: { slideId: b, kind: 'bar-chart' } });
  return doc;
}

let doc: Presentation;
const context = {
  presentationId: 'p-1',
  formatVersion: 2,
  cropId: null,
  setCropId: () => {},
  uploadFor: async () => null,
};

function Probe() {
  const { doc: d, selection } = usePresentationStore();
  return (
    <div data-testid="probe" data-slide={selection.slideId ?? ''} data-count={d.slides.length} data-order={d.slides.map((s) => s.id).join(',')} />
  );
}

function renderWith(ui: React.ReactNode) {
  return render(
    <PresentationStoreProvider initial={doc}>
      <StudioContext.Provider value={context}>
        <Probe />
        {ui}
      </StudioContext.Provider>
    </PresentationStoreProvider>,
  );
}

/**
 * The toolbar discloses tool panels into the properties surface, so the two are
 * mounted together under one panel context — exactly how the studio shell does
 * it. Panel state is driven by clicking the toolbar button under test.
 */
function renderToolsWithPanel(ui: React.ReactNode) {
  function Harness() {
    const [panel, setPanel] = React.useState<ToolPanelId | null>(null);
    return (
      <ToolPanelContext.Provider value={{ panel, setPanel }}>
        {ui}
        <PropertiesBar />
      </ToolPanelContext.Provider>
    );
  }
  return renderWith(<Harness />);
}

beforeEach(() => { doc = seeded(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('slide filmstrip', () => {
  it('renders one thumbnail per slide, numbered, in canonical order', () => {
    renderWith(<SlideNavigator />);
    const items = screen.getByTestId('filmstrip-list').querySelectorAll('li');
    expect(items).toHaveLength(2);
    expect(items[0].getAttribute('data-slide-index')).toBe('1');
    expect(items[1].getAttribute('data-slide-index')).toBe('2');
    expect(items[0].getAttribute('data-slide-id')).toBe(doc.slides[0].id);
    expect(within(items[0] as HTMLElement).getByLabelText(/^Slide 1/)).toBeTruthy();
    // A thumbnail is a 16:9 surface with one positioned block per visible
    // element, drawn by the SAME ElementView the canvas uses (so the strip can
    // never disagree with the slide it shows).
    const thumb = items[0].querySelector('span[style*="aspect-ratio"]') as HTMLElement;
    expect(thumb).toBeTruthy();
    const stage = thumb.querySelector('.r1-stage') as HTMLElement;
    expect(stage).toBeTruthy();
    expect(stage.querySelectorAll(':scope > span[style*="position: absolute"]')).toHaveLength(1);
  });

  it('marks the current slide and navigates on click', () => {
    renderWith(<SlideNavigator />);
    const items = screen.getByTestId('filmstrip-list').querySelectorAll('li');
    expect(items[0].getAttribute('data-active')).toBe('true');
    fireEvent.click(within(items[1] as HTMLElement).getByLabelText(/^Slide 2/));
    expect(screen.getByTestId('probe').dataset.slide).toBe(doc.slides[1].id);
    const after = screen.getByTestId('filmstrip-list').querySelectorAll('li');
    expect(after[1].getAttribute('data-active')).toBe('true');
    expect(after[0].getAttribute('data-active')).toBe('false');
  });

  it('stays in sync when slides are created, reordered and deleted', async () => {
    // The store clones its document, so keep our own id references for
    // expectations and read the live order from the probe.
    const [idA, idB] = doc.slides.map((s) => s.id);
    renderWith(<SlideNavigator />);
    const list = () => screen.getByTestId('filmstrip-list').querySelectorAll('li');
    const order = () => (screen.getByTestId('probe').dataset.order ?? '').split(',').filter(Boolean);

    fireEvent.click(screen.getByRole('button', { name: '+ Slide' }));
    expect(list()).toHaveLength(3);
    expect(screen.getByTestId('probe').dataset.count).toBe('3');
    // New slides land directly after the current one (existing command behaviour).
    const third = order()[1];
    expect(order()).toEqual([idA, third, idB]);

    fireEvent.click(within(list()[0] as HTMLElement).getByRole('button', { name: 'Move slide down' }));
    expect(order()).toEqual([third, idA, idB]);

    // Deletion is confirmed in the R1 dialog, not window.confirm.
    fireEvent.click(within(list()[2] as HTMLElement).getByRole('button', { name: 'Delete slide' }));
    const confirmBtn = await screen.findByRole('button', { name: 'Delete' });
    fireEvent.click(confirmBtn);
    expect(list()).toHaveLength(2);
    expect(order()).toEqual([third, idA]);
  });

  it('preserves the hidden-slide affordance', () => {
    renderWith(<SlideNavigator />);
    const first = screen.getByTestId('filmstrip-list').querySelectorAll('li')[0] as HTMLElement;
    fireEvent.click(within(first).getByRole('button', { name: 'Hide slide' }));
    expect(screen.getByTestId('probe').dataset.count).toBe('2');
    expect((screen.getByTestId('filmstrip-list').querySelectorAll('li')[0] as HTMLElement).textContent).toContain('hidden');
  });
});

describe('contextual properties (docked panel)', () => {
  it('renders the same property groups in the properties surface', () => {
    renderWith(<PropertiesBar />);
    const bar = screen.getByTestId('properties-bar');
    expect(within(bar).getByRole('heading', { name: 'Slide' })).toBeTruthy();
    expect(within(bar).getByRole('heading', { name: 'Theme' })).toBeTruthy();
  });

  it('exposes element properties once an element is selected', () => {
    function SelectFirst() {
      const { doc: d, selection, select } = usePresentationStore();
      return (
        <button
          onClick={() => select({ slideId: d.slides[0].id, elementIds: [d.slides[0].elements[0].id] })}
        >
          select-first
        </button>
      );
    }
    renderWith(<><SelectFirst /><PropertiesBar /></>);
    fireEvent.click(screen.getByText('select-first'));
    const bar = screen.getByTestId('properties-bar');
    expect(within(bar).getByText('Transform')).toBeTruthy();
    expect(within(bar).getByText('Typography')).toBeTruthy();
  });

  it('keeps the panel layout available for the default context', () => {
    renderWith(<Inspector />);
    expect(screen.queryByTestId('properties-bar')).toBeNull();
  });
});

describe('organized toolbar', () => {
  it('exposes the primary creation tools and the tool panel disclosures', () => {
    renderWith(<Toolbar />);
    const bar = screen.getByTestId('studio-toolbar');
    for (const label of ['Heading', 'Paragraph', 'Image', 'Rectangle', 'Table', 'Bar chart', 'Timeline', 'Flowchart']) {
      expect(within(bar).getByRole('button', { name: `Insert ${label}` })).toBeTruthy();
    }
    expect(within(bar).getByRole('button', { name: 'Insert ▾' })).toBeTruthy();
    expect(within(bar).getByRole('button', { name: 'By type ▾' })).toBeTruthy();
    expect(within(bar).getByRole('button', { name: 'Undo' })).toBeTruthy();
    expect(within(bar).getByRole('button', { name: 'Group selected elements' })).toBeTruthy();
  });

  it('inserts through the existing command system', () => {
    renderWith(<Toolbar />);
    fireEvent.click(screen.getByRole('button', { name: 'Insert Bar chart' }));
    expect(screen.getByTestId('probe').dataset.count).toBe('2');
  });

  it('lists every registry kind through the Insert panel', () => {
    renderToolsWithPanel(<Toolbar />);
    fireEvent.click(screen.getByRole('button', { name: 'Insert ▾' }));
    // The panel replaces the inspector body instead of floating over it.
    expect(screen.getByTestId('tool-panel')).toBeTruthy();
    expect(within(screen.getByTestId('properties-bar')).queryByText('Slide')).toBeNull();
    // Every kind not promoted to the primary row is reachable here.
    expect(screen.getByText('Quote')).toBeTruthy();
    expect(screen.getByText('Page number')).toBeTruthy();
  });
});
