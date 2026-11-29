/**
 * Canva-inspired touch selection box with 4 corner + 2 side resize handles,
 * bottom rotation knob, and contextual floating quick actions.
 */

import React, { useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type ViewStyle,
} from 'react-native';

import { AppText } from '@/design/components/AppText';
import { Icon } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { elevation, radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

import type { PresentationElement } from '../deck-api';
import { classifyElement, specForKind } from '../elements';
import {
  computeResizedBounds,
  screenDeltaToSlideDelta,
  snapRotationAngle,
  type Rect,
  type ResizeHandle,
} from '../canvas-geometry';

export interface ElementSelectionOverlayProps {
  selectedElements: PresentationElement[];
  scale: number;
  zoom: number;
  stageWidth: number;
  stageHeight: number;
  onLiveGeometry: (elementId: string, rect: Partial<Rect & { rotation: number }>) => void;
  onCommitGeometry: (elementId: string, rect: Partial<Rect & { rotation: number }>, label: string) => void;
  onEditPrimaryText: () => void;
  onReplaceImage: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onToggleLock: () => void;
  onOpenLayers: () => void;
  onGroup: () => void;
  onUngroup: () => void;
}

const HANDLE_HIT = 36;
const HANDLE_VISUAL = 12;

function unionSelectedBox(elements: PresentationElement[]): Rect {
  const minX = Math.min(...elements.map((e) => e.x));
  const minY = Math.min(...elements.map((e) => e.y));
  const maxX = Math.max(...elements.map((e) => e.x + e.w));
  const maxY = Math.max(...elements.map((e) => e.y + e.h));
  return { x: minX, y: minY, w: Math.max(4, maxX - minX), h: Math.max(4, maxY - minY) };
}

interface ResizeHandleKnobProps {
  handle: ResizeHandle;
  element: PresentationElement;
  scale: number;
  zoom: number;
  accentColor: string;
  isSide?: boolean;
  style: ViewStyle;
  onLiveGeometry: (elementId: string, rect: Partial<Rect & { rotation: number }>) => void;
  onCommitGeometry: (elementId: string, rect: Partial<Rect & { rotation: number }>, label: string) => void;
}

function ResizeHandleKnob({
  handle,
  element,
  scale,
  zoom,
  accentColor,
  isSide = false,
  style,
  onLiveGeometry,
  onCommitGeometry,
}: ResizeHandleKnobProps) {
  const gestureRef = useRef<{
    active: boolean;
    pageX0: number;
    pageY0: number;
    startRect: Rect;
    lastBounds: Rect | null;
  }>({
    active: false,
    pageX0: 0,
    pageY0: 0,
    startRect: { x: 0, y: 0, w: 100, h: 100 },
    lastBounds: null,
  });

  const onGrant = (evt: GestureResponderEvent) => {
    if (element.locked) return;
    gestureRef.current = {
      active: true,
      pageX0: evt.nativeEvent.pageX,
      pageY0: evt.nativeEvent.pageY,
      startRect: { x: element.x, y: element.y, w: element.w, h: element.h },
      lastBounds: { x: element.x, y: element.y, w: element.w, h: element.h },
    };
  };

  const onMove = (evt: GestureResponderEvent) => {
    const g = gestureRef.current;
    if (!g.active) return;
    const spec = specForKind(element.kind);
    const delta = screenDeltaToSlideDelta(
      evt.nativeEvent.pageX - g.pageX0,
      evt.nativeEvent.pageY - g.pageY0,
      scale,
      zoom,
    );
    const next = computeResizedBounds(
      g.startRect,
      handle,
      delta.dx,
      delta.dy,
      spec.minWidth,
      spec.minHeight,
      Boolean(spec.fixedAspect),
    );
    g.lastBounds = next;
    onLiveGeometry(element.id, next);
  };

  const onFinish = () => {
    const g = gestureRef.current;
    if (!g.active) return;
    g.active = false;
    if (g.lastBounds) {
      onCommitGeometry(element.id, g.lastBounds, 'Resize element');
    }
  };

  return (
    <View
      onStartShouldSetResponder={() => true}
      onStartShouldSetResponderCapture={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={onGrant}
      onResponderMove={onMove}
      onResponderRelease={onFinish}
      onResponderTerminate={onFinish}
      style={[styles.handleHit, { zIndex: 40 }, style]}
      testID={`resize-handle-${handle}`}>
      <View
        style={[
          isSide ? styles.sidePill : styles.handleDot,
          { borderColor: accentColor },
        ]}
      />
    </View>
  );
}

export function ElementSelectionOverlay({
  selectedElements,
  scale,
  zoom,
  stageHeight,
  onLiveGeometry,
  onCommitGeometry,
  onEditPrimaryText,
  onReplaceImage,
  onDuplicate,
  onDelete,
  onToggleLock,
  onOpenLayers,
  onGroup,
  onUngroup,
}: ElementSelectionOverlayProps) {
  const { theme } = useTheme();
  const { t } = useI18n();
  const [rotatingDeg, setRotatingDeg] = useState<number | null>(null);
  const rotateGestureRef = useRef<{
    active: boolean;
    pageX0: number;
    startDeg: number;
    currentDeg: number;
  }>({ active: false, pageX0: 0, startDeg: 0, currentDeg: 0 });

  const single = selectedElements.length === 1 ? selectedElements[0] : null;
  const isLocked = Boolean(single?.locked);
  const box = selectedElements.length > 0 ? unionSelectedBox(selectedElements) : null;
  const hasGroup =
    selectedElements.length > 1 &&
    Boolean(selectedElements[0]?.groupId) &&
    selectedElements.every((e) => e.groupId === selectedElements[0].groupId);

  if (!box) return null;

  const left = box.x * scale;
  const top = box.y * scale;
  const width = Math.max(8, box.w * scale);
  const height = Math.max(8, box.h * scale);
  const category = single ? classifyElement(single) : 'shape';
  const showSideHandles = Boolean(single && !isLocked && width > 44 && height > 28);
  const placeToolbarBelow = top < 48 && top + height + 44 <= stageHeight + 32;

  const onRotateGrant = (evt: GestureResponderEvent) => {
    if (!single || single.locked) return;
    const startDeg = Number.isFinite(single.rotation) ? Number(single.rotation) : 0;
    rotateGestureRef.current = {
      active: true,
      pageX0: evt.nativeEvent.pageX,
      startDeg,
      currentDeg: startDeg,
    };
    setRotatingDeg(Math.round(startDeg));
  };

  const onRotateMove = (evt: GestureResponderEvent) => {
    if (!single || !rotateGestureRef.current.active) return;
    const dx = evt.nativeEvent.pageX - rotateGestureRef.current.pageX0;
    const nextDeg = snapRotationAngle(rotateGestureRef.current.startDeg + dx * 0.65);
    rotateGestureRef.current.currentDeg = nextDeg;
    setRotatingDeg(nextDeg);
    onLiveGeometry(single.id, { rotation: nextDeg });
  };

  const onRotateFinish = () => {
    if (!single || !rotateGestureRef.current.active) return;
    rotateGestureRef.current.active = false;
    setRotatingDeg(null);
    onCommitGeometry(
      single.id,
      { rotation: rotateGestureRef.current.currentDeg },
      'Rotate element',
    );
  };

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.root,
        {
          left,
          top,
          width,
          height,
          transform: single?.rotation ? [{ rotate: `${single.rotation}deg` }] : undefined,
        },
      ]}
      testID="element-selection-overlay">
      {/* Outline frame */}
      <View
        pointerEvents="none"
        style={[
          styles.outline,
          {
            borderColor: theme.accent,
            borderStyle: isLocked ? 'dashed' : 'solid',
          },
        ]}
      />

      {/* Quick actions floating pill */}
      <View
        style={[
          styles.quickPill,
          elevation.card,
          {
            backgroundColor: theme.surfaceRaised,
            borderColor: theme.border,
            top: placeToolbarBelow ? height + 10 : -40,
          },
        ]}
        testID="selection-quick-pill">
        {single && category === 'text' && !isLocked ? (
          <Pressable
            onPress={onEditPrimaryText}
            style={styles.pillBtn}
            accessibilityLabel={t('presentations.editor.ctxEdit')}
            testID="quick-edit-text">
            <Icon name="create-outline" size={16} color={theme.accent} />
            <AppText variant="caption" style={{ color: theme.accent, fontWeight: '600' }}>
              {t('presentations.editor.ctxEdit')}
            </AppText>
          </Pressable>
        ) : null}
        {single && category === 'image' && !isLocked ? (
          <Pressable
            onPress={onReplaceImage}
            style={styles.pillBtn}
            accessibilityLabel={t('presentations.editor.ctxReplace')}
            testID="quick-replace-image">
            <Icon name="image-outline" size={16} color={theme.accent} />
          </Pressable>
        ) : null}
        {selectedElements.length > 1 ? (
          <Pressable
            onPress={hasGroup ? onUngroup : onGroup}
            style={styles.pillBtn}
            accessibilityLabel={
              hasGroup ? t('presentations.editor.ctxUngroup') : t('presentations.editor.ctxGroup')
            }
            testID="quick-group">
            <Icon name="albums-outline" size={16} color={theme.text} />
          </Pressable>
        ) : null}
        <Pressable
          onPress={onDuplicate}
          style={styles.pillBtn}
          accessibilityLabel={t('presentations.duplicate')}
          testID="quick-duplicate">
          <Icon name="copy-outline" size={16} color={theme.text} />
        </Pressable>
        {single ? (
          <Pressable
            onPress={onToggleLock}
            style={styles.pillBtn}
            accessibilityLabel={
              isLocked ? t('presentations.editor.ctxUnlock') : t('presentations.editor.ctxLock')
            }
            testID="quick-lock">
            <Icon
              name={isLocked ? 'lock-closed-outline' : 'lock-open-outline'}
              size={16}
              color={isLocked ? theme.warning : theme.text}
            />
          </Pressable>
        ) : null}
        <Pressable
          onPress={onOpenLayers}
          style={styles.pillBtn}
          accessibilityLabel={t('presentations.editor.toolLayers')}
          testID="quick-layers">
          <Icon name="layers-outline" size={16} color={theme.text} />
        </Pressable>
        {!isLocked ? (
          <Pressable
            onPress={onDelete}
            style={styles.pillBtn}
            accessibilityLabel={t('presentations.delete')}
            testID="quick-delete">
            <Icon name="trash-outline" size={16} color={theme.danger} />
          </Pressable>
        ) : null}
      </View>

      {/* Corner resize handles */}
      {single && !isLocked ? (
        <>
          <ResizeHandleKnob
            handle="nw"
            element={single}
            scale={scale}
            zoom={zoom}
            accentColor={theme.accent}
            style={{ left: -HANDLE_HIT / 2, top: -HANDLE_HIT / 2 }}
            onLiveGeometry={onLiveGeometry}
            onCommitGeometry={onCommitGeometry}
          />
          <ResizeHandleKnob
            handle="ne"
            element={single}
            scale={scale}
            zoom={zoom}
            accentColor={theme.accent}
            style={{ right: -HANDLE_HIT / 2, top: -HANDLE_HIT / 2 }}
            onLiveGeometry={onLiveGeometry}
            onCommitGeometry={onCommitGeometry}
          />
          <ResizeHandleKnob
            handle="sw"
            element={single}
            scale={scale}
            zoom={zoom}
            accentColor={theme.accent}
            style={{ left: -HANDLE_HIT / 2, bottom: -HANDLE_HIT / 2 }}
            onLiveGeometry={onLiveGeometry}
            onCommitGeometry={onCommitGeometry}
          />
          <ResizeHandleKnob
            handle="se"
            element={single}
            scale={scale}
            zoom={zoom}
            accentColor={theme.accent}
            style={{ right: -HANDLE_HIT / 2, bottom: -HANDLE_HIT / 2 }}
            onLiveGeometry={onLiveGeometry}
            onCommitGeometry={onCommitGeometry}
          />
        </>
      ) : null}

      {/* Mid-edge horizontal width handles */}
      {single && showSideHandles ? (
        <>
          <ResizeHandleKnob
            handle="w"
            element={single}
            scale={scale}
            zoom={zoom}
            accentColor={theme.accent}
            isSide
            style={{ left: -HANDLE_HIT / 2, top: height / 2 - HANDLE_HIT / 2 }}
            onLiveGeometry={onLiveGeometry}
            onCommitGeometry={onCommitGeometry}
          />
          <ResizeHandleKnob
            handle="e"
            element={single}
            scale={scale}
            zoom={zoom}
            accentColor={theme.accent}
            isSide
            style={{ right: -HANDLE_HIT / 2, top: height / 2 - HANDLE_HIT / 2 }}
            onLiveGeometry={onLiveGeometry}
            onCommitGeometry={onCommitGeometry}
          />
        </>
      ) : null}

      {/* Rotation knob */}
      {single && !isLocked ? (
        <View
          onStartShouldSetResponder={() => true}
          onStartShouldSetResponderCapture={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={onRotateGrant}
          onResponderMove={onRotateMove}
          onResponderRelease={onRotateFinish}
          onResponderTerminate={onRotateFinish}
          style={[
            styles.rotateHit,
            { left: width / 2 - HANDLE_HIT / 2, top: height + 10, zIndex: 40 },
          ]}
          testID="rotate-handle">
          <View style={[styles.rotateKnob, elevation.card, { borderColor: theme.accent }]}>
            <Icon name="refresh-outline" size={14} color={theme.accent} />
          </View>
          {rotatingDeg !== null ? (
            <View style={[styles.angleBadge, { backgroundColor: theme.accent }]}>
              <AppText variant="caption" style={{ color: '#FFFFFF', fontWeight: '700' }}>
                {`${rotatingDeg}°`}
              </AppText>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    zIndex: 30,
  },
  outline: {
    ...StyleSheet.absoluteFill,
    borderWidth: 2,
    borderRadius: 2,
  },
  quickPill: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    paddingHorizontal: spacing.xs,
    height: 34,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    height: 30,
    borderRadius: radius.pill,
  },
  handleHit: {
    position: 'absolute',
    width: HANDLE_HIT,
    height: HANDLE_HIT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handleDot: {
    width: HANDLE_VISUAL,
    height: HANDLE_VISUAL,
    borderRadius: HANDLE_VISUAL / 2,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
  },
  sidePill: {
    width: 8,
    height: 18,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
  },
  rotateHit: {
    position: 'absolute',
    width: HANDLE_HIT,
    height: HANDLE_HIT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rotateKnob: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  angleBadge: {
    position: 'absolute',
    top: 28,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
});
