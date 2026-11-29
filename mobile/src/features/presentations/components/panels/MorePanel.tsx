/**
 * Secondary tools & advanced features sheet ("More"), plus the hosted sub-views
 * for AI Studio Assistant (`AgentPanel`), Slide Code & Notes (`HTML/CSS/JS/Notes`),
 * and Version Checkpoints (`Checkpoints`).
 */

import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AppText } from '@/design/components/AppText';
import { Button } from '@/design/components/Button';
import { Icon, type IconName } from '@/design/components/Icon';
import { TextField } from '@/design/components/TextField';
import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

import type { DeckDocument, Slide } from '../../deck-api';
import { AgentPanel } from '../AgentPanel';
import { Checkpoints } from '../Checkpoints';

export interface MorePanelProps {
  deckId: string;
  activeSlide: Slide | null;
  onOpenAi: () => void;
  onOpenCode: () => void;
  onOpenCheckpoints: () => void;
  onOpenGrid: () => void;
  onPresent: () => void;
  onShareLink: () => void;
  onExportHtml: () => void;
  onToggleSlideHidden: () => void;
  shareMessage?: string | null;
}

export function MorePanel({
  activeSlide,
  onOpenAi,
  onOpenCode,
  onOpenCheckpoints,
  onOpenGrid,
  onPresent,
  onShareLink,
  onExportHtml,
  onToggleSlideHidden,
  shareMessage,
}: MorePanelProps) {
  const { theme } = useTheme();
  const { t } = useI18n();

  const actions: { id: string; label: string; icon: IconName; onPress: () => void }[] = [
    { id: 'ai', label: t('presentations.agentSection'), icon: 'sparkles-outline', onPress: onOpenAi },
    { id: 'grid', label: t('presentations.editor.gridView'), icon: 'grid-outline', onPress: onOpenGrid },
    { id: 'code', label: t('presentations.editor.codeAndNotes'), icon: 'code-slash-outline', onPress: onOpenCode },
    { id: 'checkpoints', label: t('presentations.checkpoints'), icon: 'bookmark-outline', onPress: onOpenCheckpoints },
    { id: 'present', label: t('presentations.present'), icon: 'play-outline', onPress: onPresent },
    { id: 'share', label: t('presentations.shareLink'), icon: 'link-outline', onPress: onShareLink },
    ...(Platform.OS !== 'web'
      ? [{ id: 'export', label: t('courses.exportHtml'), icon: 'share-social-outline' as IconName, onPress: onExportHtml }]
      : []),
    {
      id: 'hidden',
      label: activeSlide?.hidden ? t('presentations.showHidden') : t('presentations.hidden'),
      icon: activeSlide?.hidden ? 'eye-outline' : 'eye-off-outline',
      onPress: onToggleSlideHidden,
    },
  ];

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="more-panel">
      {shareMessage ? (
        <View style={[styles.notice, { backgroundColor: theme.accentSoft }]}>
          <AppText variant="small" style={{ color: theme.accentText }}>
            {shareMessage}
          </AppText>
        </View>
      ) : null}

      <View style={styles.grid}>
        {actions.map((item) => (
          <Pressable
            key={item.id}
            onPress={item.onPress}
            testID={`more-action-${item.id}`}
            style={({ pressed }) => [
              styles.card,
              { backgroundColor: theme.surfaceSunken, borderColor: theme.border },
              pressed && styles.pressed,
            ]}>
            <Icon name={item.icon} size={24} color={theme.accent} />
            <AppText variant="caption" numberOfLines={2} align="center" style={{ fontWeight: '600' }}>
              {item.label}
            </AppText>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

export interface CodeAndNotesSheetProps {
  slide: Slide | null;
  onUpdateSource: (patch: { html?: string; css?: string; js?: string }) => void;
  onUpdateNotes: (notes: string) => void;
  onRenameSlide: (name: string) => void;
}

export function CodeAndNotesSheet({
  slide,
  onUpdateSource,
  onUpdateNotes,
  onRenameSlide,
}: CodeAndNotesSheetProps) {
  const { t } = useI18n();
  const [tab, setTab] = useState<'notes' | 'html' | 'css' | 'js'>('notes');

  if (!slide) return null;

  const val =
    tab === 'notes'
      ? slide.notes || ''
      : tab === 'html'
        ? slide.source?.html || ''
        : tab === 'css'
          ? slide.source?.css || ''
          : slide.source?.js || '';

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="code-notes-panel">
      <TextField
        label={t('presentations.slideNameLabel')}
        value={typeof slide.name === 'string' ? slide.name : ''}
        onChangeText={onRenameSlide}
        maxLength={120}
      />
      <View style={styles.tabRow}>
        {(['notes', 'html', 'css', 'js'] as const).map((k) => (
          <Button
            key={k}
            label={
              k === 'notes'
                ? t('presentations.notes')
                : k === 'html'
                  ? t('presentations.htmlLabel')
                  : k === 'css'
                    ? t('presentations.cssLabel')
                    : t('presentations.jsLabel')
            }
            variant={tab === k ? 'primary' : 'ghost'}
            fullWidth={false}
            onPress={() => setTab(k)}
          />
        ))}
      </View>
      <TextField
        label={tab.toUpperCase()}
        value={val}
        onChangeText={(txt) => {
          if (tab === 'notes') onUpdateNotes(txt);
          else onUpdateSource({ [tab]: txt });
        }}
        multiline
        textAlign="left"
        textAlignVertical="top"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        style={styles.codeBox}
        testID={`code-input-${tab}`}
      />
    </ScrollView>
  );
}

export function AiStudioSheet({
  deckId,
  slideId,
  themeName,
  selectedElementIds,
  onApplied,
}: {
  deckId: string;
  slideId?: string;
  themeName?: string;
  selectedElementIds?: string[];
  onApplied: (doc: DeckDocument, version?: number) => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="ai-studio-sheet">
      <AgentPanel
        deckId={deckId}
        slideId={slideId}
        themeName={themeName}
        selectedElementIds={selectedElementIds}
        onApplied={onApplied}
      />
    </ScrollView>
  );
}

export function CheckpointsSheet({
  deckId,
  onRestored,
}: {
  deckId: string;
  onRestored: (doc: DeckDocument) => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="checkpoints-sheet">
      <Checkpoints deckId={deckId} onRestored={onRestored} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.md,
    paddingBottom: spacing.xxxl,
  },
  notice: {
    padding: spacing.sm,
    borderRadius: radius.md,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  card: {
    width: '31%',
    minHeight: 84,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.sm,
    gap: spacing.xs,
  },
  tabRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  codeBox: {
    minHeight: 160,
  },
  pressed: { opacity: 0.7 },
});
