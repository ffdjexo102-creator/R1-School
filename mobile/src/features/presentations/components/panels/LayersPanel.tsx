/**
 * Real layer stack management panel for the active slide.
 *
 * Displays layers top-to-bottom (highest layerIndex first), preserves or updates
 * canvas element selection, and mutates real rendering order, lock, visibility,
 * duplication, and deletion.
 */

import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AppText } from '@/design/components/AppText';
import { Icon, type IconName } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

import type { Slide } from '../../deck-api';
import { classifyElement, getElementLabel, sortedElementsOf } from '../../elements';

export interface LayersPanelProps {
  slide: Slide | null;
  selectedElementIds: string[];
  onSelectElement: (elementId: string) => void;
  onMoveLayer: (elementId: string, dir: 'front' | 'back' | 'forward' | 'backward') => void;
  onToggleHidden: (elementId: string) => void;
  onToggleLock: (elementId: string) => void;
  onDuplicate: (elementId: string) => void;
  onDelete: (elementId: string) => void;
}

export function LayersPanel({
  slide,
  selectedElementIds,
  onSelectElement,
  onMoveLayer,
  onToggleHidden,
  onToggleLock,
  onDuplicate,
  onDelete,
}: LayersPanelProps) {
  const { theme } = useTheme();
  const { t } = useI18n();

  // Front-most layer shown first in the panel.
  const layers = sortedElementsOf(slide).slice().reverse();

  if (layers.length === 0) {
    return (
      <View style={styles.empty} testID="layers-panel-empty">
        <Icon name="layers-outline" size={28} color={theme.textFaint} />
        <AppText variant="small" tone="muted" align="center">
          {t('presentations.editor.layersEmpty')}
        </AppText>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="layers-panel">
      {layers.map((el, visualIndex) => {
        const selected = selectedElementIds.includes(el.id);
        const category = classifyElement(el);
        const icon: IconName =
          category === 'text'
            ? 'text-outline'
            : category === 'image'
              ? 'image-outline'
              : category === 'data'
                ? 'bar-chart-outline'
                : category === 'code'
                  ? 'code-slash-outline'
                  : 'shapes-outline';

        return (
          <View
            key={el.id}
            style={[
              styles.row,
              {
                backgroundColor: selected ? theme.accentSoft : theme.surfaceSunken,
                borderColor: selected ? theme.accent : theme.border,
              },
            ]}
            testID={`layer-row-${el.id}`}>
            <Pressable onPress={() => onSelectElement(el.id)} style={styles.rowMain}>
              <Icon name={icon} size={18} color={selected ? theme.accent : theme.textMuted} />
              <View style={styles.rowText}>
                <AppText
                  variant="smallStrong"
                  numberOfLines={1}
                  style={{ color: selected ? theme.accentText : theme.text }}>
                  {getElementLabel(el)}
                </AppText>
                <AppText variant="caption" tone="faint">
                  {el.kind}
                </AppText>
              </View>
            </Pressable>

            <View style={styles.rowActions}>
              <Pressable
                onPress={() => onMoveLayer(el.id, 'forward')}
                disabled={visualIndex === 0}
                style={[styles.iconBtn, visualIndex === 0 && styles.disabled]}
                accessibilityLabel={t('presentations.editor.bringForward')}
                testID={`layer-up-${el.id}`}>
                <Icon name="chevron-up" size={16} color={theme.text} />
              </Pressable>
              <Pressable
                onPress={() => onMoveLayer(el.id, 'backward')}
                disabled={visualIndex === layers.length - 1}
                style={[styles.iconBtn, visualIndex === layers.length - 1 && styles.disabled]}
                accessibilityLabel={t('presentations.editor.sendBackward')}
                testID={`layer-down-${el.id}`}>
                <Icon name="chevron-down" size={16} color={theme.text} />
              </Pressable>
              <Pressable
                onPress={() => onToggleHidden(el.id)}
                style={styles.iconBtn}
                accessibilityLabel={t('presentations.hidden')}
                testID={`layer-hide-${el.id}`}>
                <Icon
                  name={el.hidden ? 'eye-off-outline' : 'eye-outline'}
                  size={16}
                  color={el.hidden ? theme.warning : theme.text}
                />
              </Pressable>
              <Pressable
                onPress={() => onToggleLock(el.id)}
                style={styles.iconBtn}
                accessibilityLabel={t('presentations.editor.ctxLock')}
                testID={`layer-lock-${el.id}`}>
                <Icon
                  name={el.locked ? 'lock-closed-outline' : 'lock-open-outline'}
                  size={16}
                  color={el.locked ? theme.warning : theme.text}
                />
              </Pressable>
              <Pressable
                onPress={() => onDuplicate(el.id)}
                style={styles.iconBtn}
                accessibilityLabel={t('presentations.duplicate')}
                testID={`layer-dup-${el.id}`}>
                <Icon name="copy-outline" size={15} color={theme.text} />
              </Pressable>
              <Pressable
                onPress={() => onDelete(el.id)}
                disabled={Boolean(el.locked)}
                style={[styles.iconBtn, el.locked && styles.disabled]}
                accessibilityLabel={t('presentations.delete')}
                testID={`layer-del-${el.id}`}>
                <Icon name="trash-outline" size={15} color={theme.danger} />
              </Pressable>
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.sm,
  },
  content: {
    padding: spacing.md,
    gap: spacing.xs,
    paddingBottom: spacing.xxxl,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 40,
  },
  rowText: { flex: 1 },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconBtn: {
    width: 30,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.35 },
});
