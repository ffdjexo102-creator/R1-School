/**
 * Horizontal (portrait) / Vertical (landscape) Canva-style slide thumbnail filmstrip
 * with virtualized rendering, active slide sync, real drag-and-drop reordering,
 * quick slide actions, + Add Slide, and Grid View switch.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
} from 'react-native';

import { AppText } from '@/design/components/AppText';
import { Icon } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { elevation, radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

import type { DeckTheme, Slide } from '../deck-api';
import { SlideThumbnail } from './SlideThumbnail';

export interface SlideFilmstripProps {
  slides: Slide[];
  activeSlideId: string | null;
  deckTheme?: DeckTheme | null;
  vertical?: boolean;
  onSelectSlide: (slideId: string) => void;
  onAddSlide: () => void;
  onDuplicateSlide: (slideId: string) => void;
  onDeleteSlide: (slideId: string) => void;
  onToggleSlideHidden: (slideId: string) => void;
  onReorderSlide: (slideId: string, toIndex: number) => void;
  onOpenGrid: () => void;
}

const THUMB_WIDTH = 92;
const THUMB_GAP = 8;
const ITEM_STEP = THUMB_WIDTH + THUMB_GAP;

interface FilmstripSlideItemProps {
  item: Slide;
  index: number;
  totalSlides: number;
  isActive: boolean;
  isDragging: boolean;
  isDropSlot: boolean;
  vertical: boolean;
  deckTheme?: DeckTheme | null;
  onPressItem: () => void;
  onDragStart: (slideId: string) => void;
  onDragHover: (targetIndex: number) => void;
  onDragEnd: (slideId: string, startIndex: number, didDrag: boolean) => void;
}

function FilmstripSlideItem({
  item,
  index,
  totalSlides,
  isActive,
  isDragging,
  isDropSlot,
  vertical,
  deckTheme,
  onPressItem,
  onDragStart,
  onDragHover,
  onDragEnd,
}: FilmstripSlideItemProps) {
  const { theme } = useTheme();
  const dragRef = useRef<{
    active: boolean;
    coord0: number;
    timer: ReturnType<typeof setTimeout> | null;
  }>({ active: false, coord0: 0, timer: null });

  const onGrant = (evt: GestureResponderEvent) => {
    const coord = vertical ? evt.nativeEvent.pageY : evt.nativeEvent.pageX;
    if (dragRef.current.timer) clearTimeout(dragRef.current.timer);
    const timer = setTimeout(() => {
      dragRef.current.active = true;
      onDragStart(item.id);
    }, 320);
    dragRef.current = { active: false, coord0: coord, timer };
  };

  const onMove = (evt: GestureResponderEvent) => {
    const g = dragRef.current;
    const coord = vertical ? evt.nativeEvent.pageY : evt.nativeEvent.pageX;
    const delta = coord - g.coord0;
    if (!g.active) {
      if (Math.abs(delta) > 8 && g.timer) {
        clearTimeout(g.timer);
        g.timer = null;
      }
      return;
    }
    const step = vertical ? 64 : ITEM_STEP;
    const nextIdx = Math.max(0, Math.min(totalSlides - 1, index + Math.round(delta / step)));
    onDragHover(nextIdx);
  };

  const onRelease = () => {
    const g = dragRef.current;
    if (g.timer) {
      clearTimeout(g.timer);
      g.timer = null;
    }
    const wasDragging = g.active;
    g.active = false;
    onDragEnd(item.id, index, wasDragging);
  };

  return (
    <View
      onMoveShouldSetResponder={() => dragRef.current.active}
      onResponderGrant={onGrant}
      onResponderMove={onMove}
      onResponderRelease={onRelease}
      onResponderTerminate={onRelease}
      style={[
        styles.itemWrap,
        vertical && styles.itemWrapVertical,
        isDragging && styles.draggingItem,
        isDropSlot && { borderColor: theme.accent, borderWidth: 2, borderRadius: radius.sm },
      ]}>
      <Pressable
        onPress={onPressItem}
        onLongPress={() => onDragStart(item.id)}
        accessibilityRole="button"
        accessibilityLabel={`Slide ${index + 1}`}
        testID={`filmstrip-slide-${item.id}`}>
        <SlideThumbnail
          slide={item}
          index={index}
          width={THUMB_WIDTH}
          active={isActive}
          deckTheme={deckTheme}
        />
      </Pressable>
    </View>
  );
}

export function SlideFilmstrip({
  slides,
  activeSlideId,
  deckTheme,
  vertical = false,
  onSelectSlide,
  onAddSlide,
  onDuplicateSlide,
  onDeleteSlide,
  onToggleSlideHidden,
  onReorderSlide,
  onOpenGrid,
}: SlideFilmstripProps) {
  const { theme } = useTheme();
  const { t } = useI18n();
  const listRef = useRef<FlatList<Slide> | null>(null);

  const [menuSlideId, setMenuSlideId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);

  const activeIndex = slides.findIndex((s) => s.id === activeSlideId);
  const menuSlide = menuSlideId ? slides.find((s) => s.id === menuSlideId) ?? null : null;

  useEffect(() => {
    if (activeIndex >= 0 && slides.length > 1) {
      try {
        listRef.current?.scrollToIndex({ index: activeIndex, animated: true, viewPosition: 0.5 });
      } catch {
        /* initial measure not ready yet */
      }
    }
  }, [activeIndex, slides.length]);

  const renderSlideItem = ({ item, index }: { item: Slide; index: number }) => {
    const isActive = item.id === activeSlideId;
    const isDragging = draggingId === item.id;
    const isDropSlot = dropTargetIndex === index && draggingId !== null && draggingId !== item.id;

    return (
      <FilmstripSlideItem
        item={item}
        index={index}
        totalSlides={slides.length}
        isActive={isActive}
        isDragging={isDragging}
        isDropSlot={isDropSlot}
        vertical={vertical}
        deckTheme={deckTheme}
        onPressItem={() => {
          if (draggingId) return;
          if (isActive) {
            setMenuSlideId((cur) => (cur === item.id ? null : item.id));
          } else {
            setMenuSlideId(null);
            onSelectSlide(item.id);
          }
        }}
        onDragStart={(id) => {
          setDraggingId(id);
          setDropTargetIndex(index);
          setMenuSlideId(id);
        }}
        onDragHover={(target) => setDropTargetIndex(target)}
        onDragEnd={(id, startIdx, didDrag) => {
          if (didDrag && dropTargetIndex !== null && dropTargetIndex !== startIdx) {
            onReorderSlide(id, dropTargetIndex);
          }
          setDraggingId(null);
          setDropTargetIndex(null);
        }}
      />
    );
  };

  return (
    <View
      style={[
        styles.container,
        vertical ? styles.containerVertical : styles.containerHorizontal,
        { backgroundColor: theme.surface, borderTopColor: theme.border, borderRightColor: theme.border },
      ]}
      testID="slide-filmstrip">
      {menuSlide ? (
        <View
          style={[
            styles.slideMenu,
            elevation.card,
            { backgroundColor: theme.surfaceRaised, borderColor: theme.border },
          ]}
          testID="filmstrip-slide-actions">
          <Pressable
            onPress={() => onReorderSlide(menuSlide.id, Math.max(0, slides.findIndex((s) => s.id === menuSlide.id) - 1))}
            disabled={slides.findIndex((s) => s.id === menuSlide.id) <= 0}
            style={styles.menuBtn}
            accessibilityLabel={t('presentations.editor.moveLeft')}
            testID="filmstrip-move-left">
            <Icon name="chevron-back" size={16} color={theme.text} />
          </Pressable>
          <Pressable
            onPress={() =>
              onReorderSlide(
                menuSlide.id,
                Math.min(slides.length - 1, slides.findIndex((s) => s.id === menuSlide.id) + 1),
              )
            }
            disabled={slides.findIndex((s) => s.id === menuSlide.id) >= slides.length - 1}
            style={styles.menuBtn}
            accessibilityLabel={t('presentations.editor.moveRight')}
            testID="filmstrip-move-right">
            <Icon name="chevron-forward" size={16} color={theme.text} />
          </Pressable>
          <Pressable
            onPress={() => {
              onDuplicateSlide(menuSlide.id);
              setMenuSlideId(null);
            }}
            style={styles.menuBtn}
            accessibilityLabel={t('presentations.duplicateSlide')}
            testID="filmstrip-duplicate">
            <Icon name="copy-outline" size={16} color={theme.text} />
          </Pressable>
          <Pressable
            onPress={() => onToggleSlideHidden(menuSlide.id)}
            style={styles.menuBtn}
            accessibilityLabel={t('presentations.hidden')}
            testID="filmstrip-toggle-hidden">
            <Icon
              name={menuSlide.hidden ? 'eye-outline' : 'eye-off-outline'}
              size={16}
              color={theme.text}
            />
          </Pressable>
          <Pressable
            onPress={() => {
              onDeleteSlide(menuSlide.id);
              setMenuSlideId(null);
            }}
            disabled={slides.length <= 1}
            style={[styles.menuBtn, slides.length <= 1 && styles.disabled]}
            accessibilityLabel={t('presentations.deleteSlide')}
            testID="filmstrip-delete">
            <Icon name="trash-outline" size={16} color={theme.danger} />
          </Pressable>
          <Pressable
            onPress={() => setMenuSlideId(null)}
            style={styles.menuBtn}
            accessibilityLabel={t('common.close')}>
            <Icon name="close" size={16} color={theme.textMuted} />
          </Pressable>
        </View>
      ) : null}

      <View style={vertical ? styles.verticalInner : styles.horizontalInner}>
        <FlatList
          ref={listRef}
          data={slides}
          keyExtractor={(item, idx) => item.id || `s-${idx}`}
          renderItem={renderSlideItem}
          horizontal={!vertical}
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          scrollEnabled={!draggingId}
          initialNumToRender={6}
          windowSize={5}
          getItemLayout={
            vertical
              ? undefined
              : (_data, index) => ({
                  length: ITEM_STEP,
                  offset: ITEM_STEP * index,
                  index,
                })
          }
          contentContainerStyle={vertical ? styles.listVertical : styles.listHorizontal}
          onScrollToIndexFailed={() => undefined}
        />

        <View style={vertical ? styles.controlsVertical : styles.controlsHorizontal}>
          <Pressable
            onPress={onAddSlide}
            accessibilityRole="button"
            accessibilityLabel={t('presentations.addSlide')}
            testID="filmstrip-add-slide"
            style={({ pressed }) => [
              styles.ctrlBtn,
              { backgroundColor: theme.surfaceSunken, borderColor: theme.border },
              pressed && styles.pressed,
            ]}>
            <Icon name="add" size={20} color={theme.text} />
          </Pressable>

          <Pressable
            onPress={onOpenGrid}
            accessibilityRole="button"
            accessibilityLabel={t('presentations.editor.gridView')}
            testID="filmstrip-grid-btn"
            style={({ pressed }) => [
              styles.gridBtn,
              { backgroundColor: theme.surfaceSunken, borderColor: theme.border },
              pressed && styles.pressed,
            ]}>
            <Icon name="grid-outline" size={16} color={theme.text} />
            <AppText variant="caption" style={{ color: theme.text, fontWeight: '600' }}>
              {`${Math.max(1, activeIndex + 1)}/${Math.max(1, slides.length)}`}
            </AppText>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
  },
  containerHorizontal: {
    height: 74,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  containerVertical: {
    width: 112,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  horizontalInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  verticalInner: {
    flex: 1,
    flexDirection: 'column',
  },
  listHorizontal: {
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
  },
  listVertical: {
    paddingVertical: spacing.sm,
    alignItems: 'center',
    gap: spacing.xs,
  },
  itemWrap: {
    marginRight: THUMB_GAP,
  },
  itemWrapVertical: {
    marginRight: 0,
    marginBottom: spacing.xs,
  },
  draggingItem: {
    opacity: 0.72,
    transform: [{ scale: 1.06 }],
  },
  controlsHorizontal: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingRight: spacing.sm,
  },
  controlsVertical: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  ctrlBtn: {
    width: 38,
    height: 48,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridBtn: {
    minWidth: 46,
    height: 48,
    paddingHorizontal: 6,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  slideMenu: {
    position: 'absolute',
    bottom: 78,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    height: 38,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    zIndex: 40,
  },
  menuBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.35 },
  pressed: { opacity: 0.7 },
});
