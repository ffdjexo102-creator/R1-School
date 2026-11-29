/**
 * Full-deck Canva-inspired Grid View for multi-slide navigation, reordering,
 * duplicating, hiding, and bulk multi-selection actions.
 */

import React, { useState } from 'react';
import { FlatList, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/design/components/AppText';
import { Icon } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { elevation, hitTarget, radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

import type { DeckTheme, Slide } from '../deck-api';
import { SlideThumbnail } from './SlideThumbnail';

export interface SlideGridViewProps {
  slides: Slide[];
  activeSlideId: string | null;
  deckTheme?: DeckTheme | null;
  onSelectSlideAndClose: (slideId: string) => void;
  onCloseGrid: () => void;
  onAddSlide: () => void;
  onDuplicateSlide: (slideId: string) => void;
  onDeleteSlide: (slideId: string) => void;
  onReorderSlide: (slideId: string, toIndex: number) => void;
  onBulkDuplicate: (slideIds: string[]) => void;
  onBulkDelete: (slideIds: string[]) => void;
}

export function SlideGridView({
  slides,
  activeSlideId,
  deckTheme,
  onSelectSlideAndClose,
  onCloseGrid,
  onAddSlide,
  onDuplicateSlide,
  onDeleteSlide,
  onReorderSlide,
  onBulkDuplicate,
  onBulkDelete,
}: SlideGridViewProps) {
  const { theme } = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();

  const isLandscape = width > height;
  const numColumns = isLandscape ? 4 : 2;
  const cardWidth = Math.max(120, Math.floor((width - spacing.lg * (numColumns + 1)) / numColumns));

  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <View
      style={[
        styles.root,
        { backgroundColor: theme.background, paddingBottom: Math.max(spacing.md, insets.bottom) },
      ]}
      testID="slide-grid-view">
      {/* Grid header */}
      <View style={[styles.header, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}>
        <Pressable
          onPress={onCloseGrid}
          accessibilityRole="button"
          accessibilityLabel={t('presentations.editor.editorView')}
          testID="grid-close"
          style={styles.headerPill}>
          <Icon name="arrow-back" size={18} color={theme.text} />
          <AppText variant="smallStrong">{t('presentations.editor.editorView')}</AppText>
        </Pressable>

        <AppText variant="smallStrong" style={{ color: theme.textMuted }}>
          {selecting
            ? t('presentations.editor.selectedCount', { count: selectedIds.length })
            : t('presentations.slideCount', { count: slides.length })}
        </AppText>

        <View style={styles.headerRight}>
          <Pressable
            onPress={() => {
              setSelecting((s) => !s);
              setSelectedIds([]);
            }}
            testID="grid-select-toggle"
            style={[
              styles.headerBtn,
              { backgroundColor: selecting ? theme.accentSoft : theme.surfaceSunken },
            ]}>
            <AppText variant="caption" style={{ color: selecting ? theme.accentText : theme.text, fontWeight: '600' }}>
              {selecting ? t('common.cancel') : t('presentations.editor.selectSlides')}
            </AppText>
          </Pressable>
          <Pressable
            onPress={onAddSlide}
            accessibilityLabel={t('presentations.addSlide')}
            testID="grid-add-slide"
            style={[styles.addBtn, { backgroundColor: theme.accent }]}>
            <Icon name="add" size={20} color={theme.onAccent} />
          </Pressable>
        </View>
      </View>

      <FlatList
        key={`grid-${numColumns}`}
        data={slides}
        numColumns={numColumns}
        keyExtractor={(item, idx) => item.id || `g-${idx}`}
        contentContainerStyle={styles.listContent}
        columnWrapperStyle={styles.row}
        renderItem={({ item, index }) => {
          const isActive = item.id === activeSlideId;
          const isMulti = selectedIds.includes(item.id);
          return (
            <View
              style={[
                styles.card,
                elevation.card,
                {
                  width: cardWidth,
                  backgroundColor: theme.surface,
                  borderColor: isActive || isMulti ? theme.accent : theme.border,
                },
              ]}>
              <Pressable
                onPress={() => {
                  if (selecting) toggleSelect(item.id);
                  else onSelectSlideAndClose(item.id);
                }}
                testID={`grid-slide-${item.id}`}>
                <SlideThumbnail
                  slide={item}
                  index={index}
                  width={cardWidth - 8}
                  active={isActive && !selecting}
                  multiSelected={isMulti}
                  deckTheme={deckTheme}
                />
              </Pressable>

              {!selecting ? (
                <View style={styles.cardActions}>
                  <Pressable
                    onPress={() => onReorderSlide(item.id, Math.max(0, index - 1))}
                    disabled={index === 0}
                    style={[styles.miniBtn, index === 0 && styles.disabled]}
                    accessibilityLabel={t('presentations.editor.moveLeft')}
                    testID={`grid-move-left-${item.id}`}>
                    <Icon name="chevron-back" size={16} color={theme.text} />
                  </Pressable>
                  <Pressable
                    onPress={() => onReorderSlide(item.id, Math.min(slides.length - 1, index + 1))}
                    disabled={index >= slides.length - 1}
                    style={[styles.miniBtn, index >= slides.length - 1 && styles.disabled]}
                    accessibilityLabel={t('presentations.editor.moveRight')}
                    testID={`grid-move-right-${item.id}`}>
                    <Icon name="chevron-forward" size={16} color={theme.text} />
                  </Pressable>
                  <Pressable
                    onPress={() => onDuplicateSlide(item.id)}
                    style={styles.miniBtn}
                    accessibilityLabel={t('presentations.duplicateSlide')}
                    testID={`grid-duplicate-${item.id}`}>
                    <Icon name="copy-outline" size={15} color={theme.text} />
                  </Pressable>
                  <Pressable
                    onPress={() => onDeleteSlide(item.id)}
                    disabled={slides.length <= 1}
                    style={[styles.miniBtn, slides.length <= 1 && styles.disabled]}
                    accessibilityLabel={t('presentations.deleteSlide')}
                    testID={`grid-delete-${item.id}`}>
                    <Icon name="trash-outline" size={15} color={theme.danger} />
                  </Pressable>
                </View>
              ) : null}
            </View>
          );
        }}
      />

      {selecting && selectedIds.length > 0 ? (
        <View
          style={[styles.bulkBar, { backgroundColor: theme.surfaceRaised, borderTopColor: theme.border }]}
          testID="grid-bulk-bar">
          <Pressable
            onPress={() => {
              onBulkDuplicate(selectedIds);
              setSelecting(false);
              setSelectedIds([]);
            }}
            style={styles.bulkBtn}>
            <Icon name="copy-outline" size={18} color={theme.text} />
            <AppText variant="smallStrong">{t('presentations.duplicateSlide')}</AppText>
          </Pressable>
          <Pressable
            onPress={() => {
              onBulkDelete(selectedIds);
              setSelecting(false);
              setSelectedIds([]);
            }}
            disabled={selectedIds.length >= slides.length}
            style={[styles.bulkBtn, selectedIds.length >= slides.length && styles.disabled]}>
            <Icon name="trash-outline" size={18} color={theme.danger} />
            <AppText variant="smallStrong" style={{ color: theme.danger }}>
              {t('presentations.deleteSlide')}
            </AppText>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: hitTarget.min - 4,
    paddingRight: spacing.xs,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  headerBtn: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  addBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  row: {
    gap: spacing.md,
  },
  card: {
    padding: 4,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: 4,
  },
  cardActions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingVertical: 2,
  },
  miniBtn: {
    width: 32,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bulkBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  bulkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  disabled: { opacity: 0.35 },
});
