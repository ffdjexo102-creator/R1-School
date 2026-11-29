/**
 * Interactive 16:9 Canva-inspired presentation slide canvas workspace.
 *
 * Uses native RN touch responder handlers on the workspace and per-element
 * `ElementTouchBox` children so pinch-to-zoom, pan, selection, double-tap
 * editing, long-press multi-select, and snap-guided drag stay fast and
 * React-Compiler clean.
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import { Image } from 'expo-image';

import { AppText } from '@/design/components/AppText';
import { Icon } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { elevation, radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

import type { DeckTheme, PresentationElement, Slide } from '../deck-api';
import {
  classifyElement,
  moveElementsByDelta,
  sortedElementsOf,
  updateElementGeometry,
} from '../elements';
import {
  clampPan,
  clampZoom,
  computeFitViewport,
  computeSnapPosition,
  screenDeltaToSlideDelta,
  type Rect,
  type SnapGuide,
} from '../canvas-geometry';
import { resolveSlideBackground } from '../slide-document';
import { isRichWebViewElement, slideNeedsWebViewSurface } from '../slide-elements-html';
import { SlidePreview } from './SlidePreview';
import { CanvasElementView } from './CanvasElementView';
import { ElementSelectionOverlay } from './ElementSelectionOverlay';

export interface PresentationCanvasProps {
  slide: Slide | null;
  deckTitle: string;
  deckTheme?: DeckTheme | null;
  selectedElementIds: string[];
  multiSelectMode: boolean;
  editingTextElementId: string | null;
  zoom: number;
  pan: { x: number; y: number };
  onZoomChange: (nextZoom: number) => void;
  onPanChange: (nextPan: { x: number; y: number }) => void;
  onResetZoom: () => void;
  onSelectElements: (ids: string[], opts?: { toggle?: boolean }) => void;
  onBeginTextEdit: (elementId: string) => void;
  onLivePreviewElements: (slideId: string, updater: (els: PresentationElement[]) => PresentationElement[]) => void;
  onMoveCommit: (slideId: string, elementIds: string[], dx: number, dy: number) => void;
  onResizeOrRotateCommit: (
    slideId: string,
    elementId: string,
    rect: Partial<Rect & { rotation: number }>,
    label: string,
  ) => void;
  onClearPreview: () => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onToggleLockSelected: () => void;
  onReplaceImageSelected: () => void;
  onOpenLayers: () => void;
  onGroupSelected: () => void;
  onUngroupSelected: () => void;
  onOpenCodeSheet: () => void;
  onTapEmptyCanvas?: () => void;
}

function touchDistance(evt: GestureResponderEvent): number {
  const touches = evt.nativeEvent.touches;
  if (!touches || touches.length < 2) return 0;
  return Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
}

function touchCenter(evt: GestureResponderEvent): { x: number; y: number } {
  const touches = evt.nativeEvent.touches;
  if (!touches || touches.length < 2) {
    return { x: evt.nativeEvent.pageX, y: evt.nativeEvent.pageY };
  }
  return {
    x: (touches[0].pageX + touches[1].pageX) / 2,
    y: (touches[0].pageY + touches[1].pageY) / 2,
  };
}

interface ElementTouchBoxProps {
  slideId: string;
  element: PresentationElement;
  allElements: PresentationElement[];
  selectedElementIds: string[];
  isSelected: boolean;
  multiSelectMode: boolean;
  fitScale: number;
  zoom: number;
  onSelectElements: (ids: string[], opts?: { toggle?: boolean }) => void;
  onBeginTextEdit: (elementId: string) => void;
  onLivePreviewElements: (slideId: string, updater: (els: PresentationElement[]) => PresentationElement[]) => void;
  onMoveCommit: (slideId: string, elementIds: string[], dx: number, dy: number) => void;
  onClearPreview: () => void;
  onGuidesChange: (guides: SnapGuide[]) => void;
}

function ElementTouchBox({
  slideId,
  element,
  allElements,
  selectedElementIds,
  isSelected,
  multiSelectMode,
  fitScale,
  zoom,
  onSelectElements,
  onBeginTextEdit,
  onLivePreviewElements,
  onMoveCommit,
  onClearPreview,
  onGuidesChange,
}: ElementTouchBoxProps) {
  const lastTapRef = useRef(0);
  const dragRef = useRef<{
    active: boolean;
    dragging: boolean;
    didSelectOnDrag: boolean;
    pageX0: number;
    pageY0: number;
    activeSel: string[];
    movedIds: string[];
    initialAnchor: Rect;
    siblings: Rect[];
    finalDelta: { dx: number; dy: number };
    longPressTimer: ReturnType<typeof setTimeout> | null;
    didLongPress: boolean;
  }>({
    active: false,
    dragging: false,
    didSelectOnDrag: false,
    pageX0: 0,
    pageY0: 0,
    activeSel: [],
    movedIds: [],
    initialAnchor: { x: 0, y: 0, w: 0, h: 0 },
    siblings: [],
    finalDelta: { dx: 0, dy: 0 },
    longPressTimer: null,
    didLongPress: false,
  });

  const handleGrant = (evt: GestureResponderEvent) => {
    if (evt.nativeEvent.touches && evt.nativeEvent.touches.length >= 2) return;
    const groupSiblings = element.groupId
      ? allElements.filter((item) => item.groupId === element.groupId).map((item) => item.id)
      : [element.id];
    const alreadySelected = selectedElementIds.includes(element.id);
    const activeSel = alreadySelected ? selectedElementIds : groupSiblings;
    const movedIds = activeSel.filter((id) => {
      const item = allElements.find((e) => e.id === id);
      return item && !item.locked;
    });
    const movedSet = new Set(movedIds);
    const siblings = allElements
      .filter((item) => !movedSet.has(item.id) && !item.hidden)
      .map((item) => ({ x: item.x, y: item.y, w: item.w, h: item.h }));

    if (dragRef.current.longPressTimer) clearTimeout(dragRef.current.longPressTimer);
    const timer = setTimeout(() => {
      if (!dragRef.current.dragging) {
        dragRef.current.didLongPress = true;
        onSelectElements([element.id], { toggle: true });
      }
    }, 420);

    dragRef.current = {
      active: true,
      dragging: false,
      didSelectOnDrag: alreadySelected,
      pageX0: evt.nativeEvent.pageX,
      pageY0: evt.nativeEvent.pageY,
      activeSel,
      movedIds,
      initialAnchor: { x: element.x, y: element.y, w: element.w, h: element.h },
      siblings,
      finalDelta: { dx: 0, dy: 0 },
      longPressTimer: timer,
      didLongPress: false,
    };
  };

  const handleMove = (evt: GestureResponderEvent) => {
    const g = dragRef.current;
    if (!g.active) return;
    if (evt.nativeEvent.touches && evt.nativeEvent.touches.length >= 2) return;
    const dxScreen = evt.nativeEvent.pageX - g.pageX0;
    const dyScreen = evt.nativeEvent.pageY - g.pageY0;
    if (!g.dragging && (Math.abs(dxScreen) > 4 || Math.abs(dyScreen) > 4)) {
      if (g.longPressTimer) {
        clearTimeout(g.longPressTimer);
        g.longPressTimer = null;
      }
      g.dragging = true;
      if (!g.didSelectOnDrag) {
        g.didSelectOnDrag = true;
        onSelectElements(g.activeSel);
      }
    }
    if (!g.dragging || g.movedIds.length === 0) return;

    const rawDelta = screenDeltaToSlideDelta(dxScreen, dyScreen, fitScale, zoom);
    const snapped = computeSnapPosition(
      {
        x: g.initialAnchor.x + rawDelta.dx,
        y: g.initialAnchor.y + rawDelta.dy,
        w: g.initialAnchor.w,
        h: g.initialAnchor.h,
      },
      g.siblings,
    );
    const snappedDx = Math.round(snapped.x - g.initialAnchor.x);
    const snappedDy = Math.round(snapped.y - g.initialAnchor.y);
    g.finalDelta = { dx: snappedDx, dy: snappedDy };
    onGuidesChange(snapped.guides);

    const movedSet = new Set(g.movedIds);
    onLivePreviewElements(slideId, (els) =>
      els.map((item) =>
        movedSet.has(item.id)
          ? { ...item, x: item.x + snappedDx, y: item.y + snappedDy }
          : item,
      ),
    );
  };

  const handleRelease = () => {
    const g = dragRef.current;
    if (g.longPressTimer) {
      clearTimeout(g.longPressTimer);
      g.longPressTimer = null;
    }
    onGuidesChange([]);

    if (g.active && g.dragging && g.movedIds.length > 0 && (g.finalDelta.dx !== 0 || g.finalDelta.dy !== 0)) {
      g.active = false;
      g.dragging = false;
      if (!g.didSelectOnDrag) {
        onSelectElements(g.activeSel);
      }
      onMoveCommit(slideId, g.movedIds, g.finalDelta.dx, g.finalDelta.dy);
      return;
    }
    onClearPreview();
    g.active = false;
    g.dragging = false;

    if (g.didLongPress) return;

    const now = Date.now();
    const isDoubleTap = now - lastTapRef.current < 320;
    lastTapRef.current = now;

    if (multiSelectMode) {
      onSelectElements([element.id], { toggle: true });
      return;
    }

    const groupIds = element.groupId
      ? allElements.filter((item) => item.groupId === element.groupId).map((item) => item.id)
      : [element.id];
    onSelectElements(groupIds);

    if (isDoubleTap && classifyElement(element) === 'text' && !element.locked) {
      onBeginTextEdit(element.id);
    }
  };

  const handleTerminate = () => {
    const g = dragRef.current;
    if (g.longPressTimer) {
      clearTimeout(g.longPressTimer);
      g.longPressTimer = null;
    }
    g.active = false;
    g.dragging = false;
    onGuidesChange([]);
    onClearPreview();
  };

  const rawW = element.w * fitScale;
  const rawH = element.h * fitScale;
  const hitW = Math.max(24, rawW);
  const hitH = Math.max(24, rawH);

  return (
    <View
      onStartShouldSetResponder={(evt) => !(evt?.nativeEvent?.touches && evt.nativeEvent.touches.length >= 2)}
      onMoveShouldSetResponder={(evt) => !(evt?.nativeEvent?.touches && evt.nativeEvent.touches.length >= 2)}
      onResponderTerminationRequest={(evt) => Boolean(evt?.nativeEvent?.touches && evt.nativeEvent.touches.length >= 2)}
      onResponderGrant={handleGrant}
      onResponderMove={handleMove}
      onResponderRelease={handleRelease}
      onResponderTerminate={handleTerminate}
      accessibilityLabel={element.kind}
      testID={`canvas-hit-${element.id}`}
      style={{
        position: 'absolute',
        left: element.x * fitScale - (hitW - rawW) / 2,
        top: element.y * fitScale - (hitH - rawH) / 2,
        width: hitW,
        height: hitH,
        zIndex: isSelected ? 20 : 10,
        transform: element.rotation ? [{ rotate: `${element.rotation}deg` }] : undefined,
      }}
    />
  );
}

export function PresentationCanvas({
  slide,
  deckTitle,
  deckTheme,
  selectedElementIds,
  multiSelectMode,
  editingTextElementId,
  zoom,
  pan,
  onZoomChange,
  onPanChange,
  onResetZoom,
  onSelectElements,
  onBeginTextEdit,
  onLivePreviewElements,
  onMoveCommit,
  onResizeOrRotateCommit,
  onClearPreview,
  onDuplicateSelected,
  onDeleteSelected,
  onToggleLockSelected,
  onReplaceImageSelected,
  onOpenLayers,
  onGroupSelected,
  onUngroupSelected,
  onOpenCodeSheet,
  onTapEmptyCanvas,
}: PresentationCanvasProps) {
  const { theme } = useTheme();
  const { t } = useI18n();

  const [viewport, setViewport] = useState({ width: 360, height: 280 });
  const [guides, setGuides] = useState<SnapGuide[]>([]);

  const bgGestureRef = useRef<{
    mode: 'none' | 'pinch' | 'pan';
    pageX0: number;
    pageY0: number;
    pinchStartDist: number;
    pinchStartZoom: number;
    panStart: { x: number; y: number };
    centerStart: { x: number; y: number };
  }>({
    mode: 'none',
    pageX0: 0,
    pageY0: 0,
    pinchStartDist: 0,
    pinchStartZoom: 1,
    panStart: { x: 0, y: 0 },
    centerStart: { x: 0, y: 0 },
  });

  const handleLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setViewport((prev) =>
        Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1
          ? prev
          : { width, height },
      );
    }
  };

  const fit = useMemo(
    () => computeFitViewport(viewport.width, viewport.height, 14),
    [viewport.width, viewport.height],
  );

  const elements = useMemo(() => sortedElementsOf(slide), [slide]);
  const selectedElements = useMemo(() => {
    const idSet = new Set(selectedElementIds);
    return elements.filter((el) => idSet.has(el.id));
  }, [elements, selectedElementIds]);

  const bgResolved = useMemo(() => resolveSlideBackground(slide?.background), [slide?.background]);
  const bgImageUrl =
    slide?.background && typeof slide.background === 'object' && !Array.isArray(slide.background)
      ? slide.background.imageUrl
      : undefined;
  const hasHtmlScene = Boolean(slide?.source && (slide.source.html?.trim() || slide.source.js?.trim()));
  const maxRichLayer = useMemo(() => {
    let max = -1;
    for (const el of elements) {
      if (!el.hidden && isRichWebViewElement(el)) {
        max = Math.max(max, Number(el.layerIndex ?? 0));
      }
    }
    return max;
  }, [elements]);
  const hasRichElements = maxRichLayer >= 0;
  const webViewElementIds = useMemo(() => {
    const ids = new Set<string>();
    if (maxRichLayer < 0) return ids;
    for (const el of elements) {
      if (el.hidden) continue;
      if (isRichWebViewElement(el) || Number(el.layerIndex ?? 0) < maxRichLayer) {
        ids.add(el.id);
      }
    }
    return ids;
  }, [elements, maxRichLayer]);
  const webViewElementsFilter = useMemo(
    () => (el: PresentationElement) => webViewElementIds.has(el.id),
    [webViewElementIds],
  );
  const showWebViewBackdrop = useMemo(
    () => slideNeedsWebViewSurface(slide),
    [slide],
  );
  const stageBgColor = /gradient\s*\(/i.test(bgResolved.fill) ? theme.surface : bgResolved.fill;

  const onBgGrant = (evt: GestureResponderEvent) => {
    if (evt.nativeEvent.touches && evt.nativeEvent.touches.length >= 2) {
      bgGestureRef.current = {
        mode: 'pinch',
        pageX0: evt.nativeEvent.pageX,
        pageY0: evt.nativeEvent.pageY,
        pinchStartDist: touchDistance(evt),
        pinchStartZoom: zoom,
        panStart: { ...pan },
        centerStart: touchCenter(evt),
      };
    } else {
      bgGestureRef.current = {
        mode: zoom > 1 ? 'pan' : 'none',
        pageX0: evt.nativeEvent.pageX,
        pageY0: evt.nativeEvent.pageY,
        pinchStartDist: 0,
        pinchStartZoom: zoom,
        panStart: { ...pan },
        centerStart: { x: evt.nativeEvent.pageX, y: evt.nativeEvent.pageY },
      };
    }
  };

  const onBgMove = (evt: GestureResponderEvent) => {
    const bg = bgGestureRef.current;
    if (evt.nativeEvent.touches && evt.nativeEvent.touches.length >= 2) {
      if (bg.mode !== 'pinch') {
        bg.mode = 'pinch';
        bg.pinchStartDist = touchDistance(evt);
        bg.pinchStartZoom = zoom;
        bg.centerStart = touchCenter(evt);
        bg.panStart = { ...pan };
      }
      const dist = touchDistance(evt);
      if (bg.pinchStartDist > 10 && dist > 10) {
        const nextZ = clampZoom(bg.pinchStartZoom * (dist / bg.pinchStartDist));
        onZoomChange(nextZ);
        const center = touchCenter(evt);
        onPanChange(
          clampPan(
            bg.panStart.x + (center.x - bg.centerStart.x),
            bg.panStart.y + (center.y - bg.centerStart.y),
            fit.width,
            fit.height,
            nextZ,
            viewport.width,
            viewport.height,
          ),
        );
      }
      return;
    }
    if (bg.mode === 'pan' && zoom > 1) {
      onPanChange(
        clampPan(
          bg.panStart.x + (evt.nativeEvent.pageX - bg.pageX0),
          bg.panStart.y + (evt.nativeEvent.pageY - bg.pageY0),
          fit.width,
          fit.height,
          zoom,
          viewport.width,
          viewport.height,
        ),
      );
    }
  };

  const onBgRelease = (evt: GestureResponderEvent) => {
    const bg = bgGestureRef.current;
    const dx = evt.nativeEvent.pageX - bg.pageX0;
    const dy = evt.nativeEvent.pageY - bg.pageY0;
    if (Math.abs(dx) < 5 && Math.abs(dy) < 5 && bg.mode !== 'pinch') {
      onSelectElements([]);
      onTapEmptyCanvas?.();
    }
    bg.mode = 'none';
  };

  if (!slide) {
    return (
      <View
        onLayout={handleLayout}
        style={[styles.workspace, { backgroundColor: theme.surfaceSunken }]}
        testID="presentation-canvas-empty"
      />
    );
  }

  return (
    <View
      onLayout={handleLayout}
      style={[styles.workspace, { backgroundColor: theme.surfaceSunken }]}
      testID="presentation-canvas-workspace">
      <View
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={(evt) =>
          Boolean(evt?.nativeEvent?.touches && evt.nativeEvent.touches.length >= 2) || zoom > 1
        }
        onResponderGrant={onBgGrant}
        onResponderMove={onBgMove}
        onResponderRelease={onBgRelease}
        onResponderTerminate={() => {
          bgGestureRef.current.mode = 'none';
        }}
        style={styles.gestureStage}>
        <View
          style={[
            styles.stage,
            elevation.card,
            {
              width: fit.width,
              height: fit.height,
              backgroundColor: stageBgColor,
              borderColor: theme.border,
              transform: [{ translateX: pan.x }, { translateY: pan.y }, { scale: zoom }],
            },
          ]}
          testID="presentation-stage-16-9">
          {bgImageUrl && !showWebViewBackdrop ? (
            <Image source={{ uri: bgImageUrl }} contentFit="cover" style={StyleSheet.absoluteFill} />
          ) : null}

          {showWebViewBackdrop ? (
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <SlidePreview
                slide={slide}
                deckTitle={deckTitle}
                deckTheme={deckTheme}
                showElementsOverlay={hasRichElements}
                elementsFilter={webViewElementsFilter}
                style={styles.embeddedWebView}
                testID="canvas-html-scene"
              />
            </View>
          ) : null}

          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {elements.map((el) =>
              el.hidden ? null : (
                <CanvasElementView
                  key={el.id}
                  element={el}
                  scale={fit.scale}
                  deckTheme={deckTheme}
                  transparentVisual={editingTextElementId !== el.id && webViewElementIds.has(el.id)}
                  isInlineEditing={editingTextElementId === el.id}
                />
              ),
            )}
          </View>

          {elements.map((el) =>
            el.hidden ? null : (
              <ElementTouchBox
                key={el.id}
                slideId={slide.id}
                element={el}
                allElements={elements}
                selectedElementIds={selectedElementIds}
                isSelected={selectedElementIds.includes(el.id)}
                multiSelectMode={multiSelectMode}
                fitScale={fit.scale}
                zoom={zoom}
                onSelectElements={onSelectElements}
                onBeginTextEdit={onBeginTextEdit}
                onLivePreviewElements={onLivePreviewElements}
                onMoveCommit={onMoveCommit}
                onClearPreview={onClearPreview}
                onGuidesChange={setGuides}
              />
            ),
          )}

          {guides.map((g, i) =>
            g.axis === 'x' ? (
              <View
                key={`gx-${i}`}
                pointerEvents="none"
                style={[styles.guideVertical, { left: g.position * fit.scale, backgroundColor: theme.accent }]}
              />
            ) : (
              <View
                key={`gy-${i}`}
                pointerEvents="none"
                style={[styles.guideHorizontal, { top: g.position * fit.scale, backgroundColor: theme.accent }]}
              />
            ),
          )}

          {selectedElements.length > 0 && !editingTextElementId ? (
            <ElementSelectionOverlay
              selectedElements={selectedElements}
              scale={fit.scale}
              zoom={zoom}
              stageWidth={fit.width}
              stageHeight={fit.height}
              onLiveGeometry={(elId, rect) => {
                onLivePreviewElements(slide.id, (els) => {
                  const updatedDoc = updateElementGeometry(
                    { schemaVersion: 3, id: 'p', title: 'p', ownerId: '', slides: [{ ...slide, elements: els }] },
                    slide.id,
                    elId,
                    rect,
                  );
                  return updatedDoc.slides[0].elements ?? els;
                });
              }}
              onCommitGeometry={(elId, rect, label) => {
                onResizeOrRotateCommit(slide.id, elId, rect, label);
              }}
              onEditPrimaryText={() => {
                if (selectedElements[0]) onBeginTextEdit(selectedElements[0].id);
              }}
              onReplaceImage={onReplaceImageSelected}
              onDuplicate={onDuplicateSelected}
              onDelete={onDeleteSelected}
              onToggleLock={onToggleLockSelected}
              onOpenLayers={onOpenLayers}
              onGroup={onGroupSelected}
              onUngroup={onUngroupSelected}
            />
          ) : null}
        </View>
      </View>

      {hasHtmlScene ? (
        <Pressable
          onPress={onOpenCodeSheet}
          style={[styles.sceneChip, { backgroundColor: theme.surfaceRaised, borderColor: theme.border }]}
          testID="canvas-html-chip">
          <Icon name="code-slash-outline" size={14} color={theme.accent} />
          <AppText variant="caption" style={{ color: theme.text, fontWeight: '600' }}>
            {t('presentations.editor.htmlSlideHint')}
          </AppText>
        </Pressable>
      ) : null}

      <View
        style={[
          styles.zoomHud,
          elevation.card,
          { backgroundColor: theme.surfaceRaised, borderColor: theme.border },
        ]}
        testID="canvas-zoom-hud">
        <Pressable
          onPress={() => onZoomChange(zoom - 0.25)}
          accessibilityLabel="Zoom out"
          testID="zoom-out"
          style={styles.zoomBtn}>
          <Icon name="remove" size={16} color={theme.text} />
        </Pressable>
        <Pressable
          onPress={onResetZoom}
          accessibilityLabel={t('presentations.editor.fitZoom')}
          testID="zoom-reset"
          style={styles.zoomLabelBtn}>
          <AppText variant="caption" style={{ color: theme.text, fontWeight: '600' }}>
            {`${Math.round(zoom * 100)}%`}
          </AppText>
        </Pressable>
        <Pressable
          onPress={() => onZoomChange(zoom + 0.25)}
          accessibilityLabel="Zoom in"
          testID="zoom-in"
          style={styles.zoomBtn}>
          <Icon name="add" size={16} color={theme.text} />
        </Pressable>
      </View>
    </View>
  );
}

export { moveElementsByDelta };

const styles = StyleSheet.create({
  workspace: {
    flex: 1,
    overflow: 'hidden',
  },
  gestureStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stage: {
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'visible',
    position: 'relative',
  },
  embeddedWebView: {
    width: '100%',
    height: '100%',
    borderRadius: 6,
    borderWidth: 0,
  },
  guideVertical: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    opacity: 0.9,
    zIndex: 25,
  },
  guideHorizontal: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    opacity: 0.9,
    zIndex: 25,
  },
  sceneChip: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  zoomHud: {
    position: 'absolute',
    bottom: spacing.sm,
    right: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 4,
    height: 30,
  },
  zoomBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomLabelBtn: {
    paddingHorizontal: 6,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
