/**
 * Persistent Canva-style primary bottom toolbar (portrait) or slim rail (landscape):
 * Design · Elements · Text · Uploads · Layers · More.
 */

import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/design/components/AppText';
import { Icon, type IconName } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { hitTarget, radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

import type { EditorPanelId } from '../usePresentationEditor';

export interface MainToolBarProps {
  activePanel: EditorPanelId | null;
  vertical?: boolean;
  onSelectTool: (panel: 'design' | 'elements' | 'text' | 'uploads' | 'layers' | 'more') => void;
}

const TOOLS: {
  id: 'design' | 'elements' | 'text' | 'uploads' | 'layers' | 'more';
  icon: IconName;
  labelKey:
    | 'presentations.editor.toolDesign'
    | 'presentations.editor.toolElements'
    | 'presentations.editor.toolText'
    | 'presentations.editor.toolUploads'
    | 'presentations.editor.toolLayers'
    | 'presentations.editor.toolMore';
}[] = [
  { id: 'design', icon: 'color-palette-outline', labelKey: 'presentations.editor.toolDesign' },
  { id: 'elements', icon: 'shapes-outline', labelKey: 'presentations.editor.toolElements' },
  { id: 'text', icon: 'text-outline', labelKey: 'presentations.editor.toolText' },
  { id: 'uploads', icon: 'cloud-upload-outline', labelKey: 'presentations.editor.toolUploads' },
  { id: 'layers', icon: 'layers-outline', labelKey: 'presentations.editor.toolLayers' },
  { id: 'more', icon: 'apps-outline', labelKey: 'presentations.editor.toolMore' },
];

export function MainToolBar({ activePanel, vertical = false, onSelectTool }: MainToolBarProps) {
  const { theme } = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();

  if (vertical) {
    return (
      <View
        style={[
          styles.rail,
          {
            backgroundColor: theme.surface,
            borderLeftColor: theme.border,
            paddingRight: Math.max(spacing.xs, insets.right),
            paddingBottom: insets.bottom,
          },
        ]}
        testID="main-toolbar">
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.railContent}>
          {TOOLS.map((tool) => {
            const active = activePanel === tool.id;
            return (
              <Pressable
                key={tool.id}
                onPress={() => onSelectTool(tool.id)}
                accessibilityRole="button"
                accessibilityLabel={t(tool.labelKey)}
                testID={`tool-${tool.id}`}
                style={({ pressed }) => [
                  styles.railItem,
                  active && { backgroundColor: theme.accentSoft },
                  pressed && styles.pressed,
                ]}>
                <Icon name={tool.icon} size={20} color={active ? theme.accent : theme.text} />
                <AppText
                  variant="caption"
                  numberOfLines={1}
                  style={{ color: active ? theme.accentText : theme.textMuted, fontSize: 10 }}>
                  {t(tool.labelKey)}
                </AppText>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
          paddingBottom: Math.max(spacing.xs, insets.bottom),
        },
      ]}
      testID="main-toolbar">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.barContent}>
        {TOOLS.map((tool) => {
          const active = activePanel === tool.id;
          return (
            <Pressable
              key={tool.id}
              onPress={() => onSelectTool(tool.id)}
              accessibilityRole="button"
              accessibilityLabel={t(tool.labelKey)}
              testID={`tool-${tool.id}`}
              style={({ pressed }) => [
                styles.barItem,
                active && { backgroundColor: theme.accentSoft },
                pressed && styles.pressed,
              ]}>
              <Icon name={tool.icon} size={20} color={active ? theme.accent : theme.text} />
              <AppText
                variant="caption"
                numberOfLines={1}
                style={{
                  color: active ? theme.accentText : theme.textMuted,
                  fontWeight: active ? '600' : '400',
                  fontSize: 11,
                }}>
                {t(tool.labelKey)}
              </AppText>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  barContent: {
    flexGrow: 1,
    justifyContent: 'space-around',
    paddingHorizontal: spacing.xs,
    paddingTop: spacing.xs,
  },
  barItem: {
    minWidth: 56,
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
  },
  railContent: {
    paddingVertical: spacing.xs,
    alignItems: 'center',
    gap: spacing.xs,
  },
  railItem: {
    width: 60,
    minHeight: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  pressed: { opacity: 0.7 },
});
