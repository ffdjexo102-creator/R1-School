/**
 * Design panel: R1 Themes (recoloring slides & un-touched elements cleanly),
 * canonical Slide Layouts (apply to slide or add new slide), Slide Background
 * (fill presets, hex input, image upload/picker), and Slide Transitions.
 */

import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { AppText } from '@/design/components/AppText';
import { Button } from '@/design/components/Button';
import { Icon } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

import type { DeckTheme, Slide } from '../../deck-api';
import {
  R1_MOBILE_THEMES,
  SLIDE_LAYOUT_TEMPLATES,
  type MobileThemeDef,
  type SlideLayoutId,
} from '../../elements';
import { resolveSlideBackground } from '../../slide-document';

export interface DesignPanelProps {
  currentTheme?: DeckTheme | null;
  activeSlide: Slide | null;
  onApplyTheme: (themeDef: MobileThemeDef) => void;
  onApplyLayoutToSlide: (layoutId: SlideLayoutId) => void;
  onAddSlideWithLayout: (layoutId: SlideLayoutId) => void;
  onSetBackgroundColor: (color: string) => void;
  onOpenBackgroundImagePicker: () => void;
  onClearBackgroundImage: () => void;
  onSetTransition: (transition: string) => void;
}

const BG_SWATCHES = [
  '#FAF7F1',
  '#FFFFFF',
  '#F5F2EB',
  '#F1F5F9',
  '#1C1917',
  '#0B1120',
  '#0F0F12',
  '#047857',
  '#1D4ED8',
  '#B45309',
];

const TRANSITIONS = ['fade', 'slide', 'push', 'zoom', 'wipe', 'none'];

export function DesignPanel({
  currentTheme,
  activeSlide,
  onApplyTheme,
  onApplyLayoutToSlide,
  onAddSlideWithLayout,
  onSetBackgroundColor,
  onOpenBackgroundImagePicker,
  onClearBackgroundImage,
  onSetTransition,
}: DesignPanelProps) {
  const { theme } = useTheme();
  const { t } = useI18n();
  const [tab, setTab] = useState<'themes' | 'layouts' | 'background'>('themes');
  const bg = resolveSlideBackground(activeSlide?.background);
  const [hexDraft, setHexDraft] = useState(bg.fill);
  const hasBgImage = Boolean(
    activeSlide?.background &&
      typeof activeSlide.background === 'object' &&
      !Array.isArray(activeSlide.background) &&
      activeSlide.background.imageUrl,
  );

  return (
    <View style={styles.root} testID="design-panel">
      <View style={[styles.tabs, { borderBottomColor: theme.border }]}>
        {(['themes', 'layouts', 'background'] as const).map((key) => {
          const active = tab === key;
          const label =
            key === 'themes'
              ? t('presentations.editor.themes')
              : key === 'layouts'
                ? t('presentations.editor.layouts')
                : t('presentations.editor.background');
          return (
            <Pressable
              key={key}
              onPress={() => setTab(key)}
              testID={`design-tab-${key}`}
              style={[
                styles.tabBtn,
                active && { borderBottomColor: theme.accent, borderBottomWidth: 2 },
              ]}>
              <AppText
                variant="smallStrong"
                style={{ color: active ? theme.accent : theme.textMuted }}>
                {label}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {tab === 'themes' ? (
          <View style={styles.grid}>
            {R1_MOBILE_THEMES.map((item) => {
              const selected = currentTheme?.name === item.name;
              return (
                <Pressable
                  key={item.name}
                  onPress={() => onApplyTheme(item)}
                  testID={`theme-card-${item.name}`}
                  style={[
                    styles.themeCard,
                    {
                      backgroundColor: item.tokens.bg,
                      borderColor: selected ? theme.accent : item.tokens.line,
                      borderWidth: selected ? 2 : 1,
                    },
                  ]}>
                  <View style={styles.themeSwatches}>
                    <View style={[styles.swatchDot, { backgroundColor: item.tokens.text }]} />
                    <View style={[styles.swatchDot, { backgroundColor: item.tokens.accent }]} />
                    <View style={[styles.swatchDot, { backgroundColor: item.tokens.surface }]} />
                  </View>
                  <AppText variant="smallStrong" style={{ color: item.tokens.text }} numberOfLines={1}>
                    {item.name}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {tab === 'layouts' ? (
          <View style={styles.layoutList}>
            {SLIDE_LAYOUT_TEMPLATES.map((tpl) => (
              <View
                key={tpl.id}
                style={[styles.layoutRow, { backgroundColor: theme.surfaceSunken, borderColor: theme.border }]}>
                <View style={styles.layoutInfo}>
                  <AppText variant="smallStrong">{tpl.label}</AppText>
                  <AppText variant="caption" tone="muted">
                    {tpl.description}
                  </AppText>
                </View>
                <View style={styles.layoutBtns}>
                  <Pressable
                    onPress={() => onApplyLayoutToSlide(tpl.id)}
                    testID={`layout-apply-${tpl.id}`}
                    style={[styles.smallBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                    <AppText variant="caption" style={{ color: theme.text, fontWeight: '600' }}>
                      {t('presentations.editor.applyLayout')}
                    </AppText>
                  </Pressable>
                  <Pressable
                    onPress={() => onAddSlideWithLayout(tpl.id)}
                    testID={`layout-add-${tpl.id}`}
                    style={[styles.smallBtn, { backgroundColor: theme.accent, borderColor: theme.accent }]}>
                    <AppText variant="caption" style={{ color: theme.onAccent, fontWeight: '600' }}>
                      {`+ ${t('presentations.editor.addLayoutSlide')}`}
                    </AppText>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {tab === 'background' ? (
          <View style={styles.bgSection}>
            <AppText variant="smallStrong">{t('presentations.editor.background')}</AppText>
            <View style={styles.swatchGrid}>
              {BG_SWATCHES.map((hex) => (
                <Pressable
                  key={hex}
                  onPress={() => {
                    setHexDraft(hex);
                    onSetBackgroundColor(hex);
                  }}
                  testID={`bg-swatch-${hex}`}
                  style={[
                    styles.bgSwatch,
                    {
                      backgroundColor: hex,
                      borderColor: bg.fill.toLowerCase() === hex.toLowerCase() ? theme.accent : theme.borderStrong,
                      borderWidth: bg.fill.toLowerCase() === hex.toLowerCase() ? 2.5 : 1,
                    },
                  ]}
                />
              ))}
            </View>

            <View style={styles.hexRow}>
              <TextInput
                value={hexDraft}
                onChangeText={setHexDraft}
                placeholder="#FAF7F1"
                autoCapitalize="none"
                maxLength={24}
                style={[
                  styles.hexInput,
                  { color: theme.text, borderColor: theme.border, backgroundColor: theme.surfaceSunken },
                ]}
              />
              <Button
                label={t('common.save')}
                fullWidth={false}
                onPress={() => {
                  if (/^#[0-9a-f]{3,8}$/i.test(hexDraft.trim())) {
                    onSetBackgroundColor(hexDraft.trim());
                  }
                }}
              />
            </View>

            <View style={styles.bgImageActions}>
              <Button
                label={t('presentations.editor.uploadGallery')}
                variant="secondary"
                icon="image-outline"
                fullWidth={false}
                onPress={onOpenBackgroundImagePicker}
              />
              {hasBgImage ? (
                <Button
                  label={t('common.delete')}
                  variant="ghost"
                  icon="trash-outline"
                  fullWidth={false}
                  onPress={onClearBackgroundImage}
                />
              ) : null}
            </View>

            <AppText variant="smallStrong" style={styles.transTitle}>
              {t('presentations.editor.transitions')}
            </AppText>
            <View style={styles.transRow}>
              {TRANSITIONS.map((tr) => {
                const selected = (activeSlide?.transition || 'fade') === tr;
                return (
                  <Pressable
                    key={tr}
                    onPress={() => onSetTransition(tr)}
                    style={[
                      styles.transChip,
                      {
                        backgroundColor: selected ? theme.accentSoft : theme.surfaceSunken,
                        borderColor: selected ? theme.accent : theme.border,
                      },
                    ]}>
                    <Icon
                      name="sparkles-outline"
                      size={13}
                      color={selected ? theme.accent : theme.textMuted}
                    />
                    <AppText
                      variant="caption"
                      style={{ color: selected ? theme.accentText : theme.text, fontWeight: '600' }}>
                      {tr}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  tabs: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    gap: spacing.lg,
  },
  tabBtn: {
    paddingVertical: spacing.sm,
  },
  scrollContent: {
    padding: spacing.md,
    gap: spacing.md,
    paddingBottom: spacing.xxxl,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  themeCard: {
    width: '48%',
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  themeSwatches: {
    flexDirection: 'row',
    gap: 6,
  },
  swatchDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
  },
  layoutList: {
    gap: spacing.sm,
  },
  layoutRow: {
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.md,
    gap: spacing.sm,
  },
  layoutInfo: { gap: 2 },
  layoutBtns: {
    flexDirection: 'row',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  smallBtn: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  bgSection: { gap: spacing.md },
  swatchGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  bgSwatch: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  hexRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  hexInput: {
    flex: 1,
    height: 40,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    fontSize: 15,
  },
  bgImageActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  transTitle: { marginTop: spacing.xs },
  transRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  transChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
