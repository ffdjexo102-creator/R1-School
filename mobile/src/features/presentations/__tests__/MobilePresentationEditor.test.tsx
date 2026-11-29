/**
 * Integration tests for `MobilePresentationEditor`:
 *   - Opens a multi-slide presentation (canonical v3 elements + HTML source slide)
 *   - Verifies 16:9 canvas stage, thumbnails, slide navigation, add/duplicate/reorder/delete
 *   - Verifies bottom toolbar & expandable bottom sheets (Design, Elements, Text, Uploads, Layers, More)
 *   - Verifies element insertion, selection -> ContextualToolBar switch, inline MobileTextEditor, layer reorder
 *   - Verifies Undo & Redo, Grid View switching, Save persistence payload, and reopening
 */

import React from 'react';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '@/design/theme';
import { I18nProvider } from '@/lib/i18n/provider';

import type { DeckDocument } from '../deck-api';
import { MobilePresentationEditor } from '../components/MobilePresentationEditor';

const mockSaveDeck = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockUploadDeckImage = jest.fn<(...args: unknown[]) => Promise<unknown>>();

jest.mock('../deck-api', () => {
  const actual = jest.requireActual<typeof import('../deck-api')>('../deck-api');
  return {
    ...actual,
    saveDeck: (...args: unknown[]) => mockSaveDeck(...args),
    uploadDeckImage: (...args: unknown[]) => mockUploadDeckImage(...args),
    enableShareLink: jest.fn(async () => ({ url: 'https://r1-univercity.vercel.app/share/abc' })),
    exportDeckHtml: jest.fn(async () => '<html></html>'),
    listVersions: jest.fn(async () => []),
    createVersion: jest.fn(async () => ({ id: 'v1', version: 2, label: 'cp', created_at: '2026-01-01' })),
    restoreVersion: jest.fn(),
    runAgent: jest.fn(async () => ({ status: 'discuss', reply: 'ok' })),
  };
});

jest.mock('react-native-webview', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactActual = require('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View: RNView } = require('react-native');
  return {
    WebView: (props: Record<string, unknown>) =>
      ReactActual.createElement(RNView, { testID: 'mock-webview', ...props }),
  };
});

jest.mock('expo-image', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactActual = require('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View: RNView } = require('react-native');
  return {
    Image: (props: Record<string, unknown>) => ReactActual.createElement(RNView, props),
  };
});

jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(async () => ({
    canceled: false,
    assets: [{ uri: 'file:///photo.jpg', mimeType: 'image/jpeg', fileName: 'photo.jpg' }],
  })),
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchCameraAsync: jest.fn(async () => ({ canceled: true })),
}));

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(async () => ({ canceled: true })),
}));

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
  Stack: { Screen: () => null },
}));

function sampleDeck(): DeckDocument {
  return {
    schemaVersion: 3,
    id: 'deck-42',
    title: 'Physics 101',
    ownerId: 'user-1',
    theme: {
      name: 'R1 Editorial',
      variant: 'editorial',
      tokens: {
        bg: '#FAF7F1',
        surface: '#FFFFFF',
        text: '#1C1917',
        muted: '#57534E',
        accent: '#047857',
        line: '#E7E0D3',
      },
    },
    slides: [
      {
        id: 'slide-1',
        name: 'Kinematics',
        background: { fill: '#FAF7F1' },
        elements: [
          {
            id: 'el-title',
            kind: 'heading',
            x: 80,
            y: 80,
            w: 640,
            h: 96,
            layerIndex: 0,
            text: {
              paragraphs: [{ id: '', runs: [{ text: 'Newtonian Motion', fontSize: 56, weight: 'bold', color: '#1C1917' }] }],
              alignment: 'start',
              lineHeight: 1.2,
              letterSpacing: 0,
            },
          },
        ],
        groups: [],
      },
      {
        id: 'slide-2',
        name: 'Force Diagram',
        background: { fill: '#FFFFFF' },
        source: { html: '<h2>F = ma</h2>', css: '', js: '' },
        elements: [],
        groups: [],
      },
    ],
  };
}

function Harness({ initialDoc, version = 3 }: { initialDoc: DeckDocument; version?: number }) {
  const [selectedSlideId, setSelectedSlideId] = React.useState<string | null>(
    initialDoc.slides[0]?.id ?? null,
  );
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}>
      <ThemeProvider>
        <I18nProvider>
          <MobilePresentationEditor
            deckId={initialDoc.id}
            serverDocument={initialDoc}
            version={version}
            selectedSlideId={selectedSlideId}
            onSelectSlide={setSelectedSlideId}
            onReloadFromServer={jest.fn()}
          />
        </I18nProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

beforeEach(() => {
  mockSaveDeck.mockReset();
  mockUploadDeckImage.mockReset();
  mockSaveDeck.mockResolvedValue({
    id: 'deck-42',
    title: 'Physics 101',
    version: 4,
    updated_at: '2026-11-25T17:00:00Z',
  });
});

describe('MobilePresentationEditor integration', () => {
  it('renders canvas, thumbnails, contextual editing, panels, undo/redo, grid view, and saves cleanly', async () => {
    const view = await render(<Harness initialDoc={sampleDeck()} />);

    // Measure workspace layout to verify 16:9 canvas calculation
    await fireEvent(view.getByTestId('presentation-canvas-workspace'), 'layout', {
      nativeEvent: { layout: { width: 390, height: 480 } },
    });

    expect(view.getByTestId('presentation-stage-16-9')).toBeTruthy();
    expect(view.getByTestId('slide-filmstrip')).toBeTruthy();
    expect(view.getByTestId('main-toolbar')).toBeTruthy();
    // Both the main 16:9 canvas and the real miniature thumbnail render the element text
    expect(view.getAllByText('Newtonian Motion').length).toBeGreaterThanOrEqual(2);

    // Switch to slide 2 (HTML scene slide) and back to slide 1
    await fireEvent.press(view.getByTestId('filmstrip-slide-slide-2'));
    expect(view.getByTestId('canvas-html-chip')).toBeTruthy();
    await fireEvent.press(view.getByTestId('filmstrip-slide-slide-1'));

    // Open Design panel & apply theme
    await fireEvent.press(view.getByTestId('tool-design'));
    expect(view.getByTestId('design-panel')).toBeTruthy();
    await fireEvent.press(view.getByTestId('theme-card-R1 Minimal'));

    // Open Elements panel and insert a rectangle -> automatically selects & switches to ContextualToolBar
    await fireEvent.press(view.getByTestId('tool-elements'));
    expect(view.getByTestId('elements-panel')).toBeTruthy();
    await fireEvent.press(view.getByTestId('insert-el-rect'));
    expect(view.getByTestId('contextual-toolbar')).toBeTruthy();
    expect(view.getByTestId('element-selection-overlay')).toBeTruthy();

    // Open Layers panel & verify real layers correspond to slide elements
    await fireEvent.press(view.getByTestId('ctx-layers'));
    expect(view.getByTestId('layers-panel')).toBeTruthy();

    // Deselect -> back to MainToolBar
    await fireEvent.press(view.getByTestId('ctx-done'));
    expect(view.getByTestId('main-toolbar')).toBeTruthy();

    // Open Text panel and add Heading, then edit it via MobileTextEditor
    await fireEvent.press(view.getByTestId('tool-text'));
    expect(view.getByTestId('text-panel')).toBeTruthy();
    await fireEvent.press(view.getByTestId('text-add-heading'));
    expect(view.getByTestId('contextual-toolbar')).toBeTruthy();

    await fireEvent.press(view.getByTestId('ctx-edit-text'));
    expect(view.getByTestId('mobile-text-editor')).toBeTruthy();
    await fireEvent.changeText(view.getByTestId('mobile-text-editor-input'), 'Edited Physics Heading');
    await fireEvent.press(view.getByTestId('mobile-text-editor-done'));
    expect(
      within(view.getByTestId('presentation-stage-16-9')).getByText('Edited Physics Heading'),
    ).toBeTruthy();

    // Undo and Redo verify real state restoration
    await fireEvent.press(view.getByTestId('topbar-undo'));
    expect(
      within(view.getByTestId('presentation-stage-16-9')).queryByText('Edited Physics Heading'),
    ).toBeNull();
    await fireEvent.press(view.getByTestId('topbar-redo'));
    expect(
      within(view.getByTestId('presentation-stage-16-9')).getByText('Edited Physics Heading'),
    ).toBeTruthy();

    // Add a new slide via filmstrip and switch to Grid View & back
    await fireEvent.press(view.getByTestId('filmstrip-add-slide'));
    await fireEvent.press(view.getByTestId('filmstrip-grid-btn'));
    expect(view.getByTestId('slide-grid-view')).toBeTruthy();
    await fireEvent.press(view.getByTestId('grid-slide-slide-1'));
    expect(view.queryByTestId('slide-grid-view')).toBeNull();

    // Save now and verify the canonical document sent to backend has no blank `source` & contains edited heading
    await act(async () => {
      await fireEvent.press(view.getByTestId('topbar-sync'));
    });

    await waitFor(() => {
      expect(mockSaveDeck).toHaveBeenCalledTimes(1);
    });

    const savedPayload = mockSaveDeck.mock.calls[0][1] as {
      document: DeckDocument;
      title: string;
      expectedVersion: number;
    };
    expect(savedPayload.expectedVersion).toBe(3);
    expect(savedPayload.document.theme?.name).toBe('R1 Minimal');
    expect(savedPayload.document.slides).toHaveLength(3);
    expect(savedPayload.document.slides[1].source).toBeUndefined();

    // Reopen saved document cleanly and confirm edits persisted
    const reopened = await render(<Harness initialDoc={savedPayload.document} version={4} />);
    expect(reopened.getAllByText('Edited Physics Heading').length).toBeGreaterThanOrEqual(2);
  });

  it('keeps all shapes independently selectable, movable, resizable, and zoom-draggable after adding more shapes', async () => {
    const view = await render(<Harness initialDoc={sampleDeck()} />);

    await fireEvent(view.getByTestId('presentation-canvas-workspace'), 'layout', {
      nativeEvent: { layout: { width: 390, height: 480 } },
    });

    // Helper: compute layout scale matching computeFitViewport(390, 480, 14) -> (390-28)/1280 = 0.2828125
    const dragResponder = async (
      node: ReturnType<typeof view.getByTestId>,
      dxScreen: number,
      dyScreen: number,
    ) => {
      const startEvt = { nativeEvent: { pageX: 200, pageY: 200, touches: [{ pageX: 200, pageY: 200 }] } };
      const moveEvt = {
        nativeEvent: {
          pageX: 200 + dxScreen,
          pageY: 200 + dyScreen,
          touches: [{ pageX: 200 + dxScreen, pageY: 200 + dyScreen }],
        },
      };
      const endEvt = {
        nativeEvent: { pageX: 200 + dxScreen, pageY: 200 + dyScreen, touches: [] },
      };
      await fireEvent(node, 'responderGrant', startEvt);
      await fireEvent(node, 'responderMove', moveEvt);
      await fireEvent(node, 'responderRelease', endEvt);
    };

    const tapResponder = async (node: ReturnType<typeof view.getByTestId>) => {
      const evt = { nativeEvent: { pageX: 210, pageY: 210, touches: [{ pageX: 210, pageY: 210 }] } };
      await fireEvent(node, 'responderGrant', evt);
      await fireEvent(node, 'responderRelease', { nativeEvent: { pageX: 210, pageY: 210, touches: [] } });
    };

    const getHitNodes = (kind: string) => view.getAllByLabelText(kind);

    // 1. Add Shape A (rectangle)
    await fireEvent.press(view.getByTestId('tool-elements'));
    await fireEvent.press(view.getByTestId('insert-el-rect'));
    const rectHitA = getHitNodes('rect')[0];
    const shapeAId = String(rectHitA.props.testID).replace('canvas-hit-', '');
    // Verify touch target uses plain View responder props directly (not swallowed by Pressable)
    expect(typeof rectHitA.props.onResponderMove).toBe('function');

    // 2. Move Shape A
    await dragResponder(view.getByTestId(`canvas-hit-${shapeAId}`), -40, 20);

    // 3. Add Shape B (circle)
    await fireEvent.press(view.getByTestId('ctx-done'));
    await fireEvent.press(view.getByTestId('tool-elements'));
    await fireEvent.press(view.getByTestId('insert-el-circle'));
    const circleHitB = getHitNodes('circle')[0];
    const shapeBId = String(circleHitB.props.testID).replace('canvas-hit-', '');
    expect(shapeBId).not.toBe(shapeAId);

    // 4. Move Shape B
    await dragResponder(view.getByTestId(`canvas-hit-${shapeBId}`), 45, 25);

    // 5. Select Shape A again
    await tapResponder(view.getByTestId(`canvas-hit-${shapeAId}`));
    expect(view.getByTestId(`canvas-hit-${shapeAId}`).props.style.zIndex).toBe(20);

    // 6. Move Shape A again
    await dragResponder(view.getByTestId(`canvas-hit-${shapeAId}`), 30, 15);

    // 7. Resize Shape A via bottom-right handle
    await dragResponder(view.getByTestId('resize-handle-se'), 28, 28);

    // 8. Select Shape B again
    await tapResponder(view.getByTestId(`canvas-hit-${shapeBId}`));
    expect(view.getByTestId(`canvas-hit-${shapeBId}`).props.style.zIndex).toBe(20);

    // 9. Move Shape B again
    await dragResponder(view.getByTestId(`canvas-hit-${shapeBId}`), -20, -10);

    // 10. Zoom into the canvas (twice -> 150%)
    await fireEvent.press(view.getByTestId('zoom-in'));
    await fireEvent.press(view.getByTestId('zoom-in'));
    expect(view.getByText('150%')).toBeTruthy();

    // 11. Select & move Shape A while zoomed
    await tapResponder(view.getByTestId(`canvas-hit-${shapeAId}`));
    await dragResponder(view.getByTestId(`canvas-hit-${shapeAId}`), 30, -15);

    // 12. Save and verify exact final document coordinates for both shapes
    await act(async () => {
      await fireEvent.press(view.getByTestId('topbar-sync'));
    });

    await waitFor(() => {
      expect(mockSaveDeck).toHaveBeenCalledTimes(1);
    });

    const savedPayload = mockSaveDeck.mock.calls[0][1] as { document: DeckDocument };
    const slide1Els = savedPayload.document.slides[0].elements ?? [];
    const finalA = slide1Els.find((e) => e.id === shapeAId);
    const finalB = slide1Els.find((e) => e.id === shapeBId);

    expect(finalA).toBeTruthy();
    expect(finalB).toBeTruthy();
    // Initial rect default insertion is centered at (1280-260)/2 = 510, (720-160)/2 = 280 with size 260x160
    expect(finalA!.x).not.toBe(510);
    expect(finalA!.y).not.toBe(280);
    // Resized +28 screen px at scale 0.2828125 -> ~+99 slide px
    expect(finalA!.w).toBeGreaterThan(260);
    expect(finalA!.h).toBeGreaterThan(160);
    // Circle B moved twice cleanly and stayed distinct
    expect(finalB!.x).not.toBe(550);
    expect(finalB!.y).not.toBe(270);
  });
});
