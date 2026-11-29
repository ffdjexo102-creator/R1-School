/**
 * Text insertion panel: Add Heading, Subheading, Body Text, plus stylized presets.
 */

import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AppText } from '@/design/components/AppText';
import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

import type { ComponentKind } from '../../deck-api';

export interface TextPanelProps {
  onInsertText: (kind: ComponentKind) => void;
}

const PRESETS: { kind: ComponentKind; title: string; subtitle: string; sampleSize: number; bold?: boolean }[] = [
  { kind: 'quote', title: 'Pull Quote', subtitle: 'Emphasized serif callout', sampleSize: 17, bold: true },
  { kind: 'label', title: 'Eyebrow Label', subtitle: 'Section tag or kicker', sampleSize: 12, bold: true },
  { kind: 'list', title: '• Bulleted List', subtitle: 'Key takeaways list', sampleSize: 15 },
  { kind: 'numbered-list', title: '1. Numbered List', subtitle: 'Step-by-step sequence', sampleSize: 15 },
  { kind: 'caption', title: 'Caption', subtitle: 'Image credit or footnote', sampleSize: 13 },
];

export function TextPanel({ onInsertText }: TextPanelProps) {
  const { theme } = useTheme();
  const { t } = useI18n();

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="text-panel">
      <Pressable
        onPress={() => onInsertText('heading')}
        testID="text-add-heading"
        style={({ pressed }) => [
          styles.primaryBtn,
          { backgroundColor: theme.surfaceSunken, borderColor: theme.border },
          pressed && styles.pressed,
        ]}>
        <AppText variant="title" style={{ fontSize: 22, fontWeight: '700' }}>
          {t('presentations.editor.addHeading')}
        </AppText>
      </Pressable>

      <Pressable
        onPress={() => onInsertText('subheading')}
        testID="text-add-subheading"
        style={({ pressed }) => [
          styles.primaryBtn,
          { backgroundColor: theme.surfaceSunken, borderColor: theme.border },
          pressed && styles.pressed,
        ]}>
        <AppText variant="subheading" style={{ fontSize: 17 }}>
          {t('presentations.editor.addSubheading')}
        </AppText>
      </Pressable>

      <Pressable
        onPress={() => onInsertText('paragraph')}
        testID="text-add-body"
        style={({ pressed }) => [
          styles.primaryBtn,
          { backgroundColor: theme.surfaceSunken, borderColor: theme.border },
          pressed && styles.pressed,
        ]}>
        <AppText variant="body" style={{ fontSize: 15 }}>
          {t('presentations.editor.addBody')}
        </AppText>
      </Pressable>

      <View style={styles.presetGrid}>
        {PRESETS.map((preset) => (
          <Pressable
            key={preset.kind}
            onPress={() => onInsertText(preset.kind)}
            testID={`text-preset-${preset.kind}`}
            style={({ pressed }) => [
              styles.presetCard,
              { backgroundColor: theme.surfaceSunken, borderColor: theme.border },
              pressed && styles.pressed,
            ]}>
            <AppText
              variant="body"
              style={{
                fontSize: preset.sampleSize,
                fontWeight: preset.bold ? '700' : '500',
              }}>
              {preset.title}
            </AppText>
            <AppText variant="caption" tone="muted">
              {preset.subtitle}
            </AppText>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.sm,
    paddingBottom: spacing.xxxl,
  },
  primaryBtn: {
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  presetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  presetCard: {
    width: '48%',
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.md,
    gap: 4,
  },
  pressed: { opacity: 0.7 },
});
