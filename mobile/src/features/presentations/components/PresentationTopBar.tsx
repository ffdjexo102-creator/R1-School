/**
 * Compact Canva-style top navigation bar for the mobile presentation editor.
 *
 * Independent of the 16:9 canvas: handles back (with leave-guard caller),
 * inline title rename trigger, live sync badge, Undo/Redo, Present, and project menu.
 */

import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/design/components/AppText';
import { Button } from '@/design/components/Button';
import { Icon } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { hitTarget, radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

import type { SaveStatus } from '../usePresentationEditor';

export interface PresentationTopBarProps {
  title: string;
  compactLandscape?: boolean;
  saveStatus: SaveStatus;
  canUndo: boolean;
  canRedo: boolean;
  canPresent: boolean;
  onBack: () => void;
  onRenameTitle: (nextTitle: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onSaveNow: () => void;
  onPresent: () => void;
  onOpenMore: () => void;
  onConflictReload: () => void;
  onConflictKeepLocal: () => void;
}

export function PresentationTopBar({
  title,
  compactLandscape = false,
  saveStatus,
  canUndo,
  canRedo,
  canPresent,
  onBack,
  onRenameTitle,
  onUndo,
  onRedo,
  onSaveNow,
  onPresent,
  onOpenMore,
  onConflictReload,
  onConflictKeepLocal,
}: PresentationTopBarProps) {
  const { theme } = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { width: winWidth } = useWindowDimensions();
  const hideSyncText = compactLandscape || winWidth < 400;
  const [renaming, setRenaming] = useState(false);
  const [draftTitle, setDraftTitle] = useState(title);

  const openRename = () => {
    setDraftTitle(title);
    setRenaming(true);
  };

  const commitRename = () => {
    const trimmed = draftTitle.trim();
    if (trimmed) onRenameTitle(trimmed);
    setRenaming(false);
  };

  const syncIcon = (() => {
    if (saveStatus === 'saving') {
      return <ActivityIndicator size="small" color={theme.accent} testID="topbar-saving" />;
    }
    if (saveStatus === 'error' || saveStatus === 'conflict') {
      return <Icon name="alert-circle" size={18} color={theme.danger} />;
    }
    if (saveStatus === 'dirty') {
      return <Icon name="cloud-upload-outline" size={18} color={theme.warning} />;
    }
    return <Icon name="checkmark-circle" size={18} color={theme.accent} />;
  })();

  const syncLabel =
    saveStatus === 'saving'
      ? t('presentations.editor.savingStatus')
      : saveStatus === 'dirty'
        ? t('presentations.editor.unsavedStatus')
        : saveStatus === 'error' || saveStatus === 'conflict'
          ? t('presentations.editor.saveRetry')
          : t('presentations.editor.savedStatus');

  return (
    <View
      style={[
        styles.wrapper,
        {
          backgroundColor: theme.chrome,
          borderBottomColor: theme.border,
          paddingTop: insets.top,
          paddingLeft: Math.max(spacing.xs, insets.left),
          paddingRight: Math.max(spacing.xs, insets.right),
        },
      ]}>
      <View style={[styles.bar, compactLandscape && styles.barCompact]}>
        <Pressable
          onPress={onBack}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          testID="topbar-back"
          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}>
          <Icon name="arrow-back" size={22} color={theme.text} />
        </Pressable>

        <Pressable
          onPress={openRename}
          accessibilityRole="button"
          accessibilityLabel={t('presentations.rename')}
          testID="topbar-title"
          style={styles.titleWrap}>
          <AppText variant="smallStrong" numberOfLines={1} style={styles.titleText}>
            {title || t('presentations.untitled')}
          </AppText>
        </Pressable>

        <Pressable
          onPress={onSaveNow}
          accessibilityRole="button"
          accessibilityLabel={syncLabel}
          testID="topbar-sync"
          style={[
            styles.syncPill,
            {
              backgroundColor:
                saveStatus === 'error' || saveStatus === 'conflict'
                  ? theme.dangerSoft
                  : theme.surfaceSunken,
            },
          ]}>
          {syncIcon}
          {!hideSyncText ? (
            <AppText
              variant="caption"
              style={{
                color:
                  saveStatus === 'error' || saveStatus === 'conflict'
                    ? theme.danger
                    : theme.textMuted,
              }}>
              {syncLabel}
            </AppText>
          ) : null}
        </Pressable>

        <Pressable
          onPress={onUndo}
          disabled={!canUndo}
          accessibilityRole="button"
          accessibilityLabel={t('presentations.editor.undo')}
          testID="topbar-undo"
          style={({ pressed }) => [
            styles.iconBtn,
            !canUndo && styles.disabled,
            pressed && canUndo && styles.pressed,
          ]}>
          <Icon name="arrow-undo" size={20} color={canUndo ? theme.text : theme.textFaint} />
        </Pressable>

        <Pressable
          onPress={onRedo}
          disabled={!canRedo}
          accessibilityRole="button"
          accessibilityLabel={t('presentations.editor.redo')}
          testID="topbar-redo"
          style={({ pressed }) => [
            styles.iconBtn,
            !canRedo && styles.disabled,
            pressed && canRedo && styles.pressed,
          ]}>
          <Icon name="arrow-redo" size={20} color={canRedo ? theme.text : theme.textFaint} />
        </Pressable>

        <Pressable
          onPress={onPresent}
          disabled={!canPresent}
          accessibilityRole="button"
          accessibilityLabel={t('presentations.present')}
          testID="topbar-present"
          style={({ pressed }) => [
            styles.presentBtn,
            { backgroundColor: canPresent ? theme.accent : theme.surfaceSunken },
            pressed && canPresent && styles.pressed,
          ]}>
          <Icon name="play" size={16} color={canPresent ? theme.onAccent : theme.textFaint} />
        </Pressable>

        <Pressable
          onPress={onOpenMore}
          accessibilityRole="button"
          accessibilityLabel={t('presentations.editor.toolMore')}
          testID="topbar-more"
          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}>
          <Icon name="ellipsis-horizontal" size={20} color={theme.text} />
        </Pressable>
      </View>

      {saveStatus === 'conflict' ? (
        <View
          style={[styles.banner, { backgroundColor: theme.warningSoft, borderTopColor: theme.border }]}
          testID="topbar-conflict-banner">
          <AppText variant="caption" style={[styles.bannerText, { color: theme.warning }]} numberOfLines={2}>
            {t('presentations.editor.conflictTitle')}
          </AppText>
          <View style={styles.bannerActions}>
            <Pressable
              onPress={onConflictReload}
              style={[styles.bannerBtn, { backgroundColor: theme.surface }]}>
              <AppText variant="caption" style={{ color: theme.text }}>
                {t('presentations.editor.conflictReload')}
              </AppText>
            </Pressable>
            <Pressable
              onPress={onConflictKeepLocal}
              style={[styles.bannerBtn, { backgroundColor: theme.warning }]}>
              <AppText variant="caption" style={{ color: theme.scheme === 'dark' ? '#111111' : '#FFFFFF' }}>
                {t('presentations.editor.conflictKeep')}
              </AppText>
            </Pressable>
          </View>
        </View>
      ) : null}

      <Modal visible={renaming} transparent animationType="fade" onRequestClose={() => setRenaming(false)}>
        <View style={[styles.modalScrim, { backgroundColor: theme.scrim }]}>
          <View style={[styles.modalCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <AppText variant="subheading">{t('presentations.deckTitleLabel')}</AppText>
            <TextInput
              value={draftTitle}
              onChangeText={setDraftTitle}
              maxLength={120}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={commitRename}
              style={[
                styles.renameInput,
                {
                  color: theme.text,
                  borderColor: theme.borderStrong,
                  backgroundColor: theme.surfaceSunken,
                },
              ]}
              testID="topbar-rename-input"
            />
            <View style={styles.modalActions}>
              <Button
                label={t('common.cancel')}
                variant="ghost"
                fullWidth={false}
                onPress={() => setRenaming(false)}
              />
              <Button
                label={t('common.save')}
                fullWidth={false}
                disabled={!draftTitle.trim()}
                onPress={commitRename}
                testID="topbar-rename-save"
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    zIndex: 20,
  },
  bar: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
  },
  barCompact: {
    height: 40,
  },
  iconBtn: {
    width: hitTarget.min,
    height: hitTarget.min,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  titleWrap: {
    flex: 1,
    minWidth: 48,
    paddingHorizontal: spacing.xs,
    justifyContent: 'center',
    minHeight: 36,
  },
  titleText: {
    fontWeight: '600',
  },
  syncPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  presentBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 2,
  },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.4 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  bannerText: { flex: 1, fontWeight: '600' },
  bannerActions: { flexDirection: 'row', gap: spacing.xs },
  bannerBtn: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radius.sm,
  },
  modalScrim: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.lg,
    gap: spacing.md,
  },
  renameInput: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 16,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  },
});
