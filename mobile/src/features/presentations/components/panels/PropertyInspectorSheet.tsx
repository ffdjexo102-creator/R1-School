/**
 * Contextual property inspector sheet rendered inside `ToolBottomSheet`
 * when a `prop-*` tool is active in `ContextualToolBar`.
 */

import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { AppText } from '@/design/components/AppText';
import { Button } from '@/design/components/Button';
import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

import type { ElementAppearance, PresentationElement, TextAlignment } from '../../deck-api';
import {
  classifyElement,
  getElementTextStyle,
  type AlignTarget,
  type ImageUpdatePatch,
  type TextStylePatch,
} from '../../elements';
import type { EditorPanelId } from '../../usePresentationEditor';

export interface PropertyInspectorSheetProps {
  panel: EditorPanelId;
  selectedElements: PresentationElement[];
  onUpdateTextStyle: (patch: TextStylePatch) => void;
  onUpdateAppearance: (patch: Partial<ElementAppearance>) => void;
  onUpdateGeometry: (patch: Partial<Pick<PresentationElement, 'x' | 'y' | 'w' | 'h' | 'rotation'>>) => void;
  onUpdateImage: (patch: ImageUpdatePatch) => void;
  onAlign: (op: AlignTarget) => void;
  onDistribute: (axis: 'horizontal' | 'vertical') => void;
  onLayerMove: (dir: 'front' | 'back' | 'forward' | 'backward') => void;
}

const SWATCHES = [
  '#1C1917',
  '#57534E',
  '#FFFFFF',
  '#FAF7F1',
  '#047857',
  '#10B981',
  '#1D4ED8',
  '#38BDF8',
  '#6366F1',
  '#B45309',
  '#B42318',
  '#0F172A',
];

const FONTS = [
  { label: 'Sans (Inter)', value: 'Inter, system-ui, sans-serif' },
  { label: 'Editorial Serif', value: 'Charter, Georgia, serif' },
  { label: 'Monospace', value: 'monospace' },
];

const FONT_SIZES = [14, 18, 22, 28, 36, 48, 64, 80];

export function PropertyInspectorSheet({
  panel,
  selectedElements,
  onUpdateTextStyle,
  onUpdateAppearance,
  onUpdateGeometry,
  onUpdateImage,
  onAlign,
  onDistribute,
  onLayerMove,
}: PropertyInspectorSheetProps) {
  const { theme } = useTheme();
  const { t } = useI18n();
  const single = selectedElements.length === 1 ? selectedElements[0] : null;
  const [hexDraft, setHexDraft] = useState('#047857');

  if (selectedElements.length === 0) return null;

  const category = single ? classifyElement(single) : 'shape';
  const textStyle = getElementTextStyle(single);
  const ap = single?.appearance ?? {};

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID={`inspector-${panel}`}>
      {/* Color / Fill */}
      {panel === 'prop-color' && single ? (
        <View style={styles.section}>
          <View style={styles.swatchGrid}>
            {SWATCHES.map((hex) => {
              const current = category === 'text' ? textStyle.color : ap.fill || ap.stroke || '';
              const active = current.toLowerCase() === hex.toLowerCase();
              return (
                <Pressable
                  key={hex}
                  onPress={() => {
                    if (category === 'text') {
                      onUpdateTextStyle({ color: hex });
                    } else if (single.kind === 'line' || single.kind === 'arrow' || single.kind === 'divider') {
                      onUpdateAppearance({ stroke: hex });
                    } else {
                      onUpdateAppearance({ fill: hex });
                    }
                  }}
                  style={[
                    styles.swatch,
                    {
                      backgroundColor: hex,
                      borderColor: active ? theme.accent : theme.borderStrong,
                      borderWidth: active ? 2.5 : 1,
                    },
                  ]}
                  testID={`color-swatch-${hex}`}
                />
              );
            })}
          </View>
          <View style={styles.row}>
            <TextInput
              value={hexDraft}
              onChangeText={setHexDraft}
              placeholder="#047857"
              autoCapitalize="none"
              maxLength={24}
              style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surfaceSunken }]}
            />
            <Button
              label={t('common.save')}
              fullWidth={false}
              onPress={() => {
                const hex = hexDraft.trim();
                if (!/^#[0-9a-f]{3,8}$/i.test(hex)) return;
                if (category === 'text') onUpdateTextStyle({ color: hex });
                else onUpdateAppearance({ fill: hex });
              }}
            />
          </View>
        </View>
      ) : null}

      {/* Font Family */}
      {panel === 'prop-font' && single ? (
        <View style={styles.section}>
          {FONTS.map((f) => {
            const active = textStyle.fontFamily.toLowerCase().includes(f.value.split(',')[0].toLowerCase());
            return (
              <Pressable
                key={f.value}
                onPress={() => onUpdateTextStyle({ fontFamily: f.value })}
                style={[
                  styles.optionRow,
                  {
                    backgroundColor: active ? theme.accentSoft : theme.surfaceSunken,
                    borderColor: active ? theme.accent : theme.border,
                  },
                ]}>
                <AppText variant="bodyStrong" style={{ color: active ? theme.accentText : theme.text }}>
                  {f.label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {/* Font Size */}
      {panel === 'prop-size' && single ? (
        <View style={styles.section}>
          <View style={styles.stepperRow}>
            <Button
              label="- 4px"
              variant="secondary"
              fullWidth={false}
              onPress={() => onUpdateTextStyle({ fontSize: textStyle.fontSize - 4 })}
            />
            <AppText variant="heading">{`${textStyle.fontSize} px`}</AppText>
            <Button
              label="+ 4px"
              variant="secondary"
              fullWidth={false}
              onPress={() => onUpdateTextStyle({ fontSize: textStyle.fontSize + 4 })}
            />
          </View>
          <View style={styles.chipGrid}>
            {FONT_SIZES.map((sz) => (
              <Pressable
                key={sz}
                onPress={() => onUpdateTextStyle({ fontSize: sz })}
                style={[
                  styles.chip,
                  {
                    backgroundColor: textStyle.fontSize === sz ? theme.accentSoft : theme.surfaceSunken,
                    borderColor: textStyle.fontSize === sz ? theme.accent : theme.border,
                  },
                ]}>
                <AppText variant="smallStrong">{`${sz}`}</AppText>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {/* Text Format */}
      {panel === 'prop-format' && single ? (
        <View style={styles.section}>
          <View style={styles.chipGrid}>
            <Pressable
              onPress={() => onUpdateTextStyle({ weight: textStyle.bold ? 'normal' : 'bold' })}
              style={[styles.chip, textStyle.bold && { backgroundColor: theme.accentSoft, borderColor: theme.accent }]}>
              <AppText variant="smallStrong">Bold</AppText>
            </Pressable>
            <Pressable
              onPress={() => onUpdateTextStyle({ italic: !textStyle.italic })}
              style={[styles.chip, textStyle.italic && { backgroundColor: theme.accentSoft, borderColor: theme.accent }]}>
              <AppText variant="small" style={{ fontStyle: 'italic' }}>Italic</AppText>
            </Pressable>
            <Pressable
              onPress={() => onUpdateTextStyle({ underline: !textStyle.underline })}
              style={[styles.chip, textStyle.underline && { backgroundColor: theme.accentSoft, borderColor: theme.accent }]}>
              <AppText variant="small" style={{ textDecorationLine: 'underline' }}>Underline</AppText>
            </Pressable>
          </View>
          <View style={styles.chipGrid}>
            {(['start', 'center', 'end', 'justify'] as TextAlignment[]).map((al) => (
              <Pressable
                key={al}
                onPress={() => onUpdateTextStyle({ alignment: al })}
                style={[
                  styles.chip,
                  textStyle.alignment === al && { backgroundColor: theme.accentSoft, borderColor: theme.accent },
                ]}>
                <AppText variant="caption" style={{ textTransform: 'capitalize', fontWeight: '600' }}>
                  {al}
                </AppText>
              </Pressable>
            ))}
          </View>
          <View style={styles.stepperRow}>
            <AppText variant="small">{`Line: ${textStyle.lineHeight}`}</AppText>
            <View style={styles.row}>
              <Button
                label="-"
                variant="secondary"
                fullWidth={false}
                onPress={() => onUpdateTextStyle({ lineHeight: textStyle.lineHeight - 0.15 })}
              />
              <Button
                label="+"
                variant="secondary"
                fullWidth={false}
                onPress={() => onUpdateTextStyle({ lineHeight: textStyle.lineHeight + 0.15 })}
              />
            </View>
          </View>
          <View style={styles.stepperRow}>
            <AppText variant="small">{`Spacing: ${textStyle.letterSpacing}`}</AppText>
            <View style={styles.row}>
              <Button
                label="-"
                variant="secondary"
                fullWidth={false}
                onPress={() => onUpdateTextStyle({ letterSpacing: textStyle.letterSpacing - 1 })}
              />
              <Button
                label="+"
                variant="secondary"
                fullWidth={false}
                onPress={() => onUpdateTextStyle({ letterSpacing: textStyle.letterSpacing + 1 })}
              />
            </View>
          </View>
        </View>
      ) : null}

      {/* Border, Corners, Sides */}
      {panel === 'prop-border' && single ? (
        <View style={styles.section}>
          <AppText variant="smallStrong">{`${t('presentations.editor.ctxBorder')}: ${ap.strokeWidth ?? 0}px`}</AppText>
          <View style={styles.chipGrid}>
            {[0, 1, 2, 4, 8].map((sw) => (
              <Pressable
                key={sw}
                onPress={() => onUpdateAppearance({ strokeWidth: sw, stroke: ap.stroke || theme.accent })}
                style={[
                  styles.chip,
                  (ap.strokeWidth ?? 0) === sw && { backgroundColor: theme.accentSoft, borderColor: theme.accent },
                ]}>
                <AppText variant="smallStrong">{`${sw}px`}</AppText>
              </Pressable>
            ))}
          </View>
          <View style={styles.swatchGrid}>
            {SWATCHES.slice(0, 8).map((hex) => (
              <Pressable
                key={hex}
                onPress={() => onUpdateAppearance({ stroke: hex, strokeWidth: Math.max(1, ap.strokeWidth ?? 2) })}
                style={[
                  styles.swatch,
                  {
                    backgroundColor: hex,
                    borderColor: ap.stroke === hex ? theme.accent : theme.borderStrong,
                    borderWidth: ap.stroke === hex ? 2.5 : 1,
                  },
                ]}
              />
            ))}
          </View>
          {single.kind !== 'circle' && single.kind !== 'ellipse' && single.kind !== 'line' ? (
            <>
              <AppText variant="smallStrong">{`${t('presentations.editor.ctxCorner')}: ${ap.radius ?? 0}px`}</AppText>
              <View style={styles.chipGrid}>
                {[0, 8, 16, 24, 48].map((r) => (
                  <Pressable
                    key={r}
                    onPress={() => onUpdateAppearance({ radius: r })}
                    style={[
                      styles.chip,
                      (ap.radius ?? 0) === r && { backgroundColor: theme.accentSoft, borderColor: theme.accent },
                    ]}>
                    <AppText variant="smallStrong">{`${r}`}</AppText>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
          {single.kind === 'polygon' ? (
            <>
              <AppText variant="smallStrong">{`${t('presentations.editor.ctxSides')}: ${ap.sides ?? 6}`}</AppText>
              <View style={styles.chipGrid}>
                {[3, 4, 5, 6, 8, 10].map((s) => (
                  <Pressable
                    key={s}
                    onPress={() => onUpdateAppearance({ sides: s })}
                    style={[
                      styles.chip,
                      (ap.sides ?? 6) === s && { backgroundColor: theme.accentSoft, borderColor: theme.accent },
                    ]}>
                    <AppText variant="smallStrong">{`${s}`}</AppText>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
        </View>
      ) : null}

      {/* Opacity */}
      {panel === 'prop-opacity' && single ? (
        <View style={styles.section}>
          <AppText variant="smallStrong">{`${Math.round((ap.opacity ?? 1) * 100)}%`}</AppText>
          <View style={styles.chipGrid}>
            {[0.25, 0.5, 0.75, 0.9, 1].map((op) => (
              <Pressable
                key={op}
                onPress={() => onUpdateAppearance({ opacity: op })}
                style={[
                  styles.chip,
                  Math.abs((ap.opacity ?? 1) - op) < 0.05 && {
                    backgroundColor: theme.accentSoft,
                    borderColor: theme.accent,
                  },
                ]}>
                <AppText variant="smallStrong">{`${Math.round(op * 100)}%`}</AppText>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {/* Image Crop & Fit */}
      {panel === 'prop-crop' && single ? (
        <View style={styles.section}>
          <AppText variant="smallStrong">Fit</AppText>
          <View style={styles.chipGrid}>
            {(['fill', 'fit'] as const).map((fitMode) => {
              const active = (single.fit ?? single.imageSlot?.fit ?? 'fill') === fitMode;
              return (
                <Pressable
                  key={fitMode}
                  onPress={() => onUpdateImage({ fit: fitMode })}
                  style={[styles.chip, active && { backgroundColor: theme.accentSoft, borderColor: theme.accent }]}>
                  <AppText variant="smallStrong" style={{ textTransform: 'capitalize' }}>
                    {fitMode}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          <AppText variant="smallStrong">Crop Zoom</AppText>
          <View style={styles.chipGrid}>
            {[1, 1.25, 1.5, 2].map((z) => (
              <Pressable
                key={z}
                onPress={() =>
                  z === 1
                    ? onUpdateImage({ clearCrop: true })
                    : onUpdateImage({ crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8, zoom: z } })
                }
                style={[
                  styles.chip,
                  (single.crop?.zoom ?? 1) === z && { backgroundColor: theme.accentSoft, borderColor: theme.accent },
                ]}>
                <AppText variant="smallStrong">{`${z}×`}</AppText>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {/* Rotation */}
      {panel === 'prop-rotate' && single ? (
        <View style={styles.section}>
          <AppText variant="heading">{`${Math.round(single.rotation ?? 0)}°`}</AppText>
          <View style={styles.chipGrid}>
            {[-90, -45, -15, 0, 15, 45, 90].map((deg) => (
              <Pressable
                key={deg}
                onPress={() => onUpdateGeometry({ rotation: deg })}
                style={[
                  styles.chip,
                  Math.round(single.rotation ?? 0) === deg && {
                    backgroundColor: theme.accentSoft,
                    borderColor: theme.accent,
                  },
                ]}>
                <AppText variant="smallStrong">{`${deg}°`}</AppText>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {/* Position, Align, Distribute, Layer Quick Actions */}
      {panel === 'prop-position' ? (
        <View style={styles.section}>
          <AppText variant="smallStrong">{t('presentations.editor.ctxAlign')}</AppText>
          <View style={styles.chipGrid}>
            {(['left', 'center', 'right', 'top', 'middle', 'bottom'] as AlignTarget[]).map((op) => (
              <Pressable
                key={op}
                onPress={() => onAlign(op)}
                style={[styles.chip, { backgroundColor: theme.surfaceSunken, borderColor: theme.border }]}>
                <AppText variant="caption" style={{ fontWeight: '600', textTransform: 'capitalize' }}>
                  {op}
                </AppText>
              </Pressable>
            ))}
          </View>

          {selectedElements.length >= 3 ? (
            <>
              <AppText variant="smallStrong">{t('presentations.editor.ctxDistribute')}</AppText>
              <View style={styles.chipGrid}>
                <Pressable
                  onPress={() => onDistribute('horizontal')}
                  style={[styles.chip, { backgroundColor: theme.surfaceSunken, borderColor: theme.border }]}>
                  <AppText variant="caption" style={{ fontWeight: '600' }}>Horizontal</AppText>
                </Pressable>
                <Pressable
                  onPress={() => onDistribute('vertical')}
                  style={[styles.chip, { backgroundColor: theme.surfaceSunken, borderColor: theme.border }]}>
                  <AppText variant="caption" style={{ fontWeight: '600' }}>Vertical</AppText>
                </Pressable>
              </View>
            </>
          ) : null}

          {single ? (
            <>
              <AppText variant="smallStrong">{t('presentations.editor.toolLayers')}</AppText>
              <View style={styles.chipGrid}>
                <Pressable
                  onPress={() => onLayerMove('front')}
                  style={[styles.chip, { backgroundColor: theme.surfaceSunken, borderColor: theme.border }]}>
                  <AppText variant="caption" style={{ fontWeight: '600' }}>{t('presentations.editor.bringFront')}</AppText>
                </Pressable>
                <Pressable
                  onPress={() => onLayerMove('forward')}
                  style={[styles.chip, { backgroundColor: theme.surfaceSunken, borderColor: theme.border }]}>
                  <AppText variant="caption" style={{ fontWeight: '600' }}>{t('presentations.editor.bringForward')}</AppText>
                </Pressable>
                <Pressable
                  onPress={() => onLayerMove('backward')}
                  style={[styles.chip, { backgroundColor: theme.surfaceSunken, borderColor: theme.border }]}>
                  <AppText variant="caption" style={{ fontWeight: '600' }}>{t('presentations.editor.sendBackward')}</AppText>
                </Pressable>
                <Pressable
                  onPress={() => onLayerMove('back')}
                  style={[styles.chip, { backgroundColor: theme.surfaceSunken, borderColor: theme.border }]}>
                  <AppText variant="caption" style={{ fontWeight: '600' }}>{t('presentations.editor.sendBack')}</AppText>
                </Pressable>
              </View>
            </>
          ) : null}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xxxl,
  },
  section: { gap: spacing.md },
  swatchGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  swatch: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  input: {
    flex: 1,
    height: 40,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
  },
  optionRow: {
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.12)',
  },
});
