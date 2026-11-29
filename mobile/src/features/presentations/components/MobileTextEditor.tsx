/**
 * Keyboard-aware mobile text editor anchored cleanly above the Android soft keyboard.
 *
 * Keeps the canvas visible above, streams text edits live to preview without polluting
 * undo history per keystroke, provides inline formatting shortcuts (Bold, Italic,
 * Underline, Alignment, Size -, Size +, Color dots), and commits ONE undo step on Done.
 */

import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/design/components/AppText';
import { Icon } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { elevation, hitTarget, radius, spacing } from '@/design/tokens';
import { useKeyboardOverlap } from '@/features/assistant/useKeyboardOverlap';
import { useI18n } from '@/lib/i18n/provider';

import type { PresentationElement, TextAlignment } from '../deck-api';
import { getElementPlainText, getElementTextStyle, type TextStylePatch } from '../elements';

export interface MobileTextEditorProps {
  element: PresentationElement;
  onLiveText: (text: string) => void;
  onLiveStyle: (patch: TextStylePatch) => void;
  onDone: (finalText: string) => void;
}

const QUICK_COLORS = ['#1C1917', '#FFFFFF', '#047857', '#1D4ED8', '#B45309', '#B42318'];
const ALIGN_ORDER: TextAlignment[] = ['start', 'center', 'end', 'justify'];

export function MobileTextEditor({
  element,
  onLiveText,
  onLiveStyle,
  onDone,
}: MobileTextEditorProps) {
  const { theme } = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { containerRef, keyboardOverlap, onContainerLayout } = useKeyboardOverlap(true);

  const [text, setText] = useState(() => getElementPlainText(element));
  const style = getElementTextStyle(element);

  const nextAlign = () => {
    const idx = ALIGN_ORDER.indexOf(style.alignment);
    const next = ALIGN_ORDER[(idx + 1) % ALIGN_ORDER.length];
    onLiveStyle({ alignment: next });
  };

  return (
    <View
      ref={containerRef}
      onLayout={onContainerLayout}
      pointerEvents="box-none"
      style={[
        styles.container,
        {
          bottom: keyboardOverlap,
          paddingBottom: keyboardOverlap > 0 ? spacing.xs : Math.max(spacing.xs, insets.bottom),
        },
      ]}
      testID="mobile-text-editor">
      <View
        style={[
          styles.card,
          elevation.overlay,
          { backgroundColor: theme.surface, borderColor: theme.borderStrong },
        ]}>
        {/* Inline formatting ribbon */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.ribbon, { borderBottomColor: theme.border }]}>
          <Pressable
            onPress={() => onLiveStyle({ weight: style.bold ? 'normal' : 'bold' })}
            testID="text-edit-bold"
            style={[styles.fmtBtn, style.bold && { backgroundColor: theme.accentSoft }]}>
            <AppText
              variant="smallStrong"
              style={{ color: style.bold ? theme.accent : theme.text, fontWeight: '800' }}>
              B
            </AppText>
          </Pressable>

          <Pressable
            onPress={() => onLiveStyle({ italic: !style.italic })}
            testID="text-edit-italic"
            style={[styles.fmtBtn, style.italic && { backgroundColor: theme.accentSoft }]}>
            <AppText
              variant="small"
              style={{
                color: style.italic ? theme.accent : theme.text,
                fontStyle: 'italic',
                fontWeight: '700',
              }}>
              I
            </AppText>
          </Pressable>

          <Pressable
            onPress={() => onLiveStyle({ underline: !style.underline })}
            testID="text-edit-underline"
            style={[styles.fmtBtn, style.underline && { backgroundColor: theme.accentSoft }]}>
            <AppText
              variant="small"
              style={{
                color: style.underline ? theme.accent : theme.text,
                textDecorationLine: 'underline',
                fontWeight: '700',
              }}>
              U
            </AppText>
          </Pressable>

          <Pressable onPress={nextAlign} testID="text-edit-align" style={styles.fmtBtn}>
            <Icon name="reorder-three-outline" size={18} color={theme.text} />
          </Pressable>

          <Pressable
            onPress={() => onLiveStyle({ fontSize: Math.max(10, style.fontSize - 4) })}
            testID="text-edit-size-down"
            style={styles.fmtBtn}>
            <AppText variant="caption" style={{ fontWeight: '700', color: theme.text }}>
              A-
            </AppText>
          </Pressable>

          <Pressable
            onPress={() => onLiveStyle({ fontSize: Math.min(180, style.fontSize + 4) })}
            testID="text-edit-size-up"
            style={styles.fmtBtn}>
            <AppText variant="caption" style={{ fontWeight: '700', color: theme.text }}>
              A+
            </AppText>
          </Pressable>

          {QUICK_COLORS.map((hex) => (
            <Pressable
              key={hex}
              onPress={() => onLiveStyle({ color: hex })}
              style={[
                styles.colorDot,
                {
                  backgroundColor: hex,
                  borderColor: style.color === hex ? theme.accent : theme.borderStrong,
                  borderWidth: style.color === hex ? 2 : 1,
                },
              ]}
            />
          ))}
        </ScrollView>

        {/* Text area + Done button */}
        <View style={styles.inputRow}>
          <TextInput
            value={text}
            onChangeText={(next) => {
              setText(next);
              onLiveText(next);
            }}
            multiline
            autoFocus
            maxLength={4000}
            textAlignVertical="top"
            style={[
              styles.input,
              {
                color: theme.text,
                backgroundColor: theme.surfaceSunken,
                borderColor: theme.border,
              },
            ]}
            testID="mobile-text-editor-input"
          />
          <Pressable
            onPress={() => onDone(text)}
            accessibilityRole="button"
            accessibilityLabel={t('presentations.editor.ctxDone')}
            testID="mobile-text-editor-done"
            style={[styles.doneBtn, { backgroundColor: theme.accent }]}>
            <Icon name="checkmark" size={20} color={theme.onAccent} />
            <AppText variant="smallStrong" style={{ color: theme.onAccent }}>
              {t('presentations.editor.ctxDone')}
            </AppText>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 60,
    paddingHorizontal: spacing.xs,
  },
  card: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  ribbon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  fmtBtn: {
    minWidth: 34,
    height: 32,
    paddingHorizontal: 6,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.xs,
    padding: spacing.xs,
  },
  input: {
    flex: 1,
    minHeight: 54,
    maxHeight: 112,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    fontSize: 16,
  },
  doneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: hitTarget.min,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
});
