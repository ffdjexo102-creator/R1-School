/**
 * Elements browser panel with search + category chips + visual grid inserting real
 * canonical shapes, lines, arrows, frames, callouts, and stat cards.
 */

import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { AppText } from '@/design/components/AppText';
import { Icon, type IconName } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

import type { ComponentKind } from '../../deck-api';

export interface ElementsPanelProps {
  onInsertElement: (kind: ComponentKind) => void;
}

interface ElementCatalogItem {
  kind: ComponentKind;
  label: string;
  category: 'shapes' | 'lines' | 'frames' | 'cards';
  icon: IconName;
}

const CATALOG: ElementCatalogItem[] = [
  { kind: 'rect', label: 'Rectangle', category: 'shapes', icon: 'square-outline' },
  { kind: 'rounded-rect', label: 'Rounded Card', category: 'shapes', icon: 'tablet-landscape-outline' },
  { kind: 'circle', label: 'Circle', category: 'shapes', icon: 'ellipse-outline' },
  { kind: 'ellipse', label: 'Pill / Oval', category: 'shapes', icon: 'radio-button-off-outline' },
  { kind: 'polygon', label: 'Polygon', category: 'shapes', icon: 'prism-outline' },
  { kind: 'line', label: 'Line', category: 'lines', icon: 'remove-outline' },
  { kind: 'arrow', label: 'Arrow', category: 'lines', icon: 'arrow-forward-outline' },
  { kind: 'divider', label: 'Divider', category: 'lines', icon: 'reorder-two-outline' },
  { kind: 'image-slot', label: 'Image Frame', category: 'frames', icon: 'image-outline' },
  { kind: 'media-frame', label: 'Media Card', category: 'frames', icon: 'easel-outline' },
  { kind: 'callout', label: 'Callout Box', category: 'cards', icon: 'chatbox-ellipses-outline' },
  { kind: 'stat-card', label: 'Stat Card', category: 'cards', icon: 'stats-chart-outline' },
  { kind: 'metric', label: 'KPI Metric', category: 'cards', icon: 'analytics-outline' },
];

export function ElementsPanel({ onInsertElement }: ElementsPanelProps) {
  const { theme } = useTheme();
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | ElementCatalogItem['category']>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CATALOG.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (q && !item.label.toLowerCase().includes(q) && !item.kind.includes(q)) return false;
      return true;
    });
  }, [query, category]);

  return (
    <View style={styles.root} testID="elements-panel">
      <View style={styles.searchWrap}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('presentations.editor.searchElements')}
          placeholderTextColor={theme.textFaint}
          style={[
            styles.searchInput,
            { color: theme.text, backgroundColor: theme.surfaceSunken, borderColor: theme.border },
          ]}
          testID="elements-search-input"
        />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}>
        {(['all', 'shapes', 'lines', 'frames', 'cards'] as const).map((cat) => {
          const active = category === cat;
          return (
            <Pressable
              key={cat}
              onPress={() => setCategory(cat)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? theme.accentSoft : theme.surfaceSunken,
                  borderColor: active ? theme.accent : theme.border,
                },
              ]}>
              <AppText
                variant="caption"
                style={{
                  color: active ? theme.accentText : theme.text,
                  fontWeight: '600',
                  textTransform: 'capitalize',
                }}>
                {cat}
              </AppText>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.grid} showsVerticalScrollIndicator={false}>
        {filtered.map((item) => (
          <Pressable
            key={item.kind}
            onPress={() => onInsertElement(item.kind)}
            testID={`insert-el-${item.kind}`}
            style={({ pressed }) => [
              styles.card,
              { backgroundColor: theme.surfaceSunken, borderColor: theme.border },
              pressed && styles.pressed,
            ]}>
            <Icon name={item.icon} size={28} color={theme.accent} />
            <AppText variant="caption" numberOfLines={2} align="center" style={{ fontWeight: '600' }}>
              {item.label}
            </AppText>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  searchWrap: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  searchInput: {
    height: 38,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    fontSize: 14,
  },
  chips: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
    flexGrow: 0,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xxxl,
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
  pressed: { opacity: 0.7 },
});
