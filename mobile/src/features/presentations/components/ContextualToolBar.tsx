/**
 * Element-aware contextual editing toolbar.
 *
 * Replaces `MainToolBar` whenever one or more elements are selected on the slide,
 * adapting controls cleanly between Text, Image, Shape/Data/Code, and Multi-select.
 */

import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/design/components/AppText';
import { Icon, type IconName } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { hitTarget, radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

import type { PresentationElement } from '../deck-api';
import { classifyElement } from '../elements';
import type { EditorPanelId } from '../usePresentationEditor';

export type ContextualActionId =
  | 'done'
  | 'edit-text'
  | 'prop-font'
  | 'prop-size'
  | 'prop-color'
  | 'prop-format'
  | 'replace-image'
  | 'prop-crop'
  | 'flip-h'
  | 'flip-v'
  | 'prop-border'
  | 'prop-opacity'
  | 'prop-position'
  | 'prop-rotate'
  | 'layers'
  | 'group'
  | 'ungroup'
  | 'duplicate'
  | 'lock'
  | 'delete'
  | 'multi-toggle';

export interface ContextualToolBarProps {
  selectedElements: PresentationElement[];
  multiSelectMode: boolean;
  activePanel: EditorPanelId | null;
  vertical?: boolean;
  onAction: (action: ContextualActionId) => void;
}

interface CtxButton {
  id: ContextualActionId;
  icon: IconName;
  label: string;
  panelMatch?: EditorPanelId;
  tone?: 'accent' | 'danger' | 'warning';
  active?: boolean;
}

export function ContextualToolBar({
  selectedElements,
  multiSelectMode,
  activePanel,
  vertical = false,
  onAction,
}: ContextualToolBarProps) {
  const { theme } = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();

  if (selectedElements.length === 0) return null;

  const single = selectedElements.length === 1 ? selectedElements[0] : null;
  const isLocked = Boolean(single?.locked);
  const category = single ? classifyElement(single) : 'shape';
  const hasGroup =
    selectedElements.length > 1 &&
    Boolean(selectedElements[0]?.groupId) &&
    selectedElements.every((e) => e.groupId === selectedElements[0].groupId);

  const items: CtxButton[] = [];

  if (selectedElements.length > 1) {
    items.push(
      {
        id: hasGroup ? 'ungroup' : 'group',
        icon: 'albums-outline',
        label: hasGroup ? t('presentations.editor.ctxUngroup') : t('presentations.editor.ctxGroup'),
      },
      {
        id: 'prop-position',
        icon: 'swap-horizontal-outline',
        label: t('presentations.editor.ctxAlign'),
        panelMatch: 'prop-position',
      },
      { id: 'layers', icon: 'layers-outline', label: t('presentations.editor.toolLayers'), panelMatch: 'layers' },
      { id: 'duplicate', icon: 'copy-outline', label: t('presentations.duplicate') },
      { id: 'delete', icon: 'trash-outline', label: t('presentations.delete'), tone: 'danger' },
    );
  } else if (single && category === 'text') {
    if (!isLocked) {
      items.push(
        { id: 'edit-text', icon: 'create-outline', label: t('presentations.editor.ctxEdit'), tone: 'accent' },
        { id: 'prop-font', icon: 'text-outline', label: t('presentations.editor.ctxFont'), panelMatch: 'prop-font' },
        { id: 'prop-size', icon: 'resize-outline', label: t('presentations.editor.ctxSize'), panelMatch: 'prop-size' },
        { id: 'prop-color', icon: 'color-fill-outline', label: t('presentations.editor.ctxColor'), panelMatch: 'prop-color' },
        { id: 'prop-format', icon: 'options-outline', label: t('presentations.editor.ctxFormat'), panelMatch: 'prop-format' },
        { id: 'prop-position', icon: 'move-outline', label: t('presentations.editor.ctxPosition'), panelMatch: 'prop-position' },
        { id: 'prop-rotate', icon: 'refresh-outline', label: t('presentations.editor.ctxRotate'), panelMatch: 'prop-rotate' },
      );
    }
    items.push(
      { id: 'layers', icon: 'layers-outline', label: t('presentations.editor.toolLayers'), panelMatch: 'layers' },
      { id: 'duplicate', icon: 'copy-outline', label: t('presentations.duplicate') },
      {
        id: 'lock',
        icon: isLocked ? 'lock-closed-outline' : 'lock-open-outline',
        label: isLocked ? t('presentations.editor.ctxUnlock') : t('presentations.editor.ctxLock'),
        tone: isLocked ? 'warning' : undefined,
      },
    );
    if (!isLocked) {
      items.push({ id: 'delete', icon: 'trash-outline', label: t('presentations.delete'), tone: 'danger' });
    }
  } else if (single && category === 'image') {
    if (!isLocked) {
      items.push(
        { id: 'replace-image', icon: 'image-outline', label: t('presentations.editor.ctxReplace'), tone: 'accent' },
        { id: 'prop-crop', icon: 'crop-outline', label: t('presentations.editor.ctxCrop'), panelMatch: 'prop-crop' },
        { id: 'flip-h', icon: 'swap-horizontal-outline', label: t('presentations.editor.ctxFlipH') },
        { id: 'flip-v', icon: 'swap-vertical-outline', label: t('presentations.editor.ctxFlipV') },
        { id: 'prop-border', icon: 'square-outline', label: t('presentations.editor.ctxBorder'), panelMatch: 'prop-border' },
        { id: 'prop-opacity', icon: 'contrast-outline', label: t('presentations.editor.ctxOpacity'), panelMatch: 'prop-opacity' },
        { id: 'prop-rotate', icon: 'refresh-outline', label: t('presentations.editor.ctxRotate'), panelMatch: 'prop-rotate' },
        { id: 'prop-position', icon: 'move-outline', label: t('presentations.editor.ctxPosition'), panelMatch: 'prop-position' },
      );
    }
    items.push(
      { id: 'layers', icon: 'layers-outline', label: t('presentations.editor.toolLayers'), panelMatch: 'layers' },
      { id: 'duplicate', icon: 'copy-outline', label: t('presentations.duplicate') },
      {
        id: 'lock',
        icon: isLocked ? 'lock-closed-outline' : 'lock-open-outline',
        label: isLocked ? t('presentations.editor.ctxUnlock') : t('presentations.editor.ctxLock'),
        tone: isLocked ? 'warning' : undefined,
      },
    );
    if (!isLocked) {
      items.push({ id: 'delete', icon: 'trash-outline', label: t('presentations.delete'), tone: 'danger' });
    }
  } else if (single) {
    if (!isLocked) {
      items.push(
        { id: 'prop-color', icon: 'color-fill-outline', label: t('presentations.editor.ctxFill'), panelMatch: 'prop-color' },
        { id: 'prop-border', icon: 'square-outline', label: t('presentations.editor.ctxBorder'), panelMatch: 'prop-border' },
        { id: 'prop-opacity', icon: 'contrast-outline', label: t('presentations.editor.ctxOpacity'), panelMatch: 'prop-opacity' },
        { id: 'prop-position', icon: 'move-outline', label: t('presentations.editor.ctxPosition'), panelMatch: 'prop-position' },
        { id: 'prop-rotate', icon: 'refresh-outline', label: t('presentations.editor.ctxRotate'), panelMatch: 'prop-rotate' },
      );
    }
    items.push(
      { id: 'layers', icon: 'layers-outline', label: t('presentations.editor.toolLayers'), panelMatch: 'layers' },
      { id: 'duplicate', icon: 'copy-outline', label: t('presentations.duplicate') },
      {
        id: 'lock',
        icon: isLocked ? 'lock-closed-outline' : 'lock-open-outline',
        label: isLocked ? t('presentations.editor.ctxUnlock') : t('presentations.editor.ctxLock'),
        tone: isLocked ? 'warning' : undefined,
      },
    );
    if (!isLocked) {
      items.push({ id: 'delete', icon: 'trash-outline', label: t('presentations.delete'), tone: 'danger' });
    }
  }

  items.push({
    id: 'multi-toggle',
    icon: 'checkbox-outline',
    label: t('presentations.editor.ctxMultiSelect'),
    active: multiSelectMode,
  });

  const renderBtn = (item: CtxButton) => {
    const isActive = Boolean(item.active || (item.panelMatch && activePanel === item.panelMatch));
    const fg =
      item.tone === 'danger'
        ? theme.danger
        : item.tone === 'warning'
          ? theme.warning
          : item.tone === 'accent' || isActive
            ? theme.accent
            : theme.text;

    return (
      <Pressable
        key={item.id}
        onPress={() => onAction(item.id)}
        accessibilityRole="button"
        accessibilityLabel={item.label}
        testID={`ctx-${item.id}`}
        style={({ pressed }) => [
          vertical ? styles.railItem : styles.barItem,
          isActive && { backgroundColor: theme.accentSoft },
          pressed && styles.pressed,
        ]}>
        <Icon name={item.icon} size={20} color={fg} />
        <AppText
          variant="caption"
          numberOfLines={1}
          style={{ color: fg, fontSize: 10, fontWeight: isActive ? '600' : '400' }}>
          {item.label}
        </AppText>
      </Pressable>
    );
  };

  return (
    <View
      style={[
        vertical ? styles.rail : styles.bar,
        {
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
          borderLeftColor: theme.border,
          paddingBottom: Math.max(spacing.xs, insets.bottom),
          paddingRight: vertical ? Math.max(spacing.xs, insets.right) : 0,
        },
      ]}
      testID="contextual-toolbar"
      accessibilityLabel={`contextual-${selectedElements.length > 1 ? 'multi' : category}`}>
      <Pressable
        onPress={() => onAction('done')}
        accessibilityRole="button"
        accessibilityLabel={t('presentations.editor.ctxDone')}
        testID="ctx-done"
        style={[
          styles.doneBtn,
          vertical && styles.doneBtnVertical,
          { backgroundColor: theme.surfaceSunken, borderColor: theme.border },
        ]}>
        <Icon name="close" size={18} color={theme.text} />
      </Pressable>

      <ScrollView
        horizontal={!vertical}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={vertical ? styles.railContent : styles.barContent}>
        {items.map(renderBtn)}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.xs,
    paddingLeft: spacing.xs,
  },
  barContent: {
    alignItems: 'center',
    paddingRight: spacing.sm,
    gap: spacing.xxs,
  },
  barItem: {
    minWidth: 58,
    minHeight: hitTarget.min + 4,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  rail: {
    width: 72,
    borderLeftWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    paddingTop: spacing.xs,
  },
  railContent: {
    alignItems: 'center',
    gap: spacing.xs,
    paddingBottom: spacing.sm,
  },
  railItem: {
    width: 60,
    minHeight: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  doneBtn: {
    width: 38,
    height: 44,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.xs,
  },
  doneBtnVertical: {
    marginRight: 0,
    marginBottom: spacing.xs,
    width: 56,
    height: 36,
  },
  pressed: { opacity: 0.7 },
});
