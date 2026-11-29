/**
 * Memoized native renderer for one canonical v3 `PresentationElement` at scale.
 *
 * Maps canonical 1280×720 geometry directly onto scaled React Native views so
 * text, shapes, images, callouts, stat cards, tables, and charts stay sharp and
 * immediately interactive under touch gestures without WebView round-trips.
 */

import React, { memo } from 'react';
import { I18nManager, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';

import { Icon } from '@/design/components/Icon';
import { fontFamily } from '@/design/tokens';

import type { DeckTheme, PresentationElement } from '../deck-api';
import { getElementTextStyle } from '../elements';
import {
  isDisplayElementKind,
  isSerifFontFamily,
  themePrefersSerifDisplay,
} from '../slide-elements-html';

export interface CanvasElementViewProps {
  element: PresentationElement;
  scale: number;
  deckTheme?: DeckTheme | null;
  /** True when the underlying WebView layer faithfully renders this element's visual. */
  transparentVisual?: boolean;
  /** True while the inline `MobileTextEditor` is actively editing this element. */
  isInlineEditing?: boolean;
}

function mapFontFamily(raw: string | undefined, kind: string, deckTheme?: DeckTheme | null): string {
  if (raw && raw.trim()) {
    const lower = raw.toLowerCase();
    if (isSerifFontFamily(lower)) return fontFamily.serif;
    if (lower.includes('mono') || lower.includes('courier')) return fontFamily.mono;
    if (lower.includes('sans') || lower.includes('inter') || lower.includes('roboto') || lower.includes('system')) {
      return fontFamily.sans;
    }
  }
  if (isDisplayElementKind(kind) && themePrefersSerifDisplay(deckTheme)) {
    return fontFamily.serif;
  }
  return fontFamily.sans;
}

function mapTextAlign(alignment: string): 'auto' | 'left' | 'right' | 'center' | 'justify' {
  if (alignment === 'center') return 'center';
  if (alignment === 'justify') return 'justify';
  if (alignment === 'end') return I18nManager.isRTL ? 'left' : 'right';
  return 'auto';
}

function resolveColor(val: unknown, fallback = 'transparent'): string {
  if (typeof val !== 'string' || !val.trim()) return fallback;
  return val.trim();
}

export const CanvasElementView = memo(function CanvasElementView({
  element,
  scale,
  deckTheme,
  transparentVisual = false,
  isInlineEditing = false,
}: CanvasElementViewProps) {
  if (element.hidden) return null;

  const left = element.x * scale;
  const top = element.y * scale;
  const width = Math.max(4, element.w * scale);
  const height = Math.max(4, element.h * scale);
  const rotation = Number.isFinite(element.rotation) ? Number(element.rotation) : 0;
  const ap = element.appearance ?? {};
  const opacity = typeof ap.opacity === 'number' ? Math.min(1, Math.max(0, ap.opacity)) : 1;

  const isCircle = element.kind === 'circle' || element.kind === 'ellipse';
  const isLine = element.kind === 'line' || element.kind === 'divider';
  const isArrow = element.kind === 'arrow';
  const isMedia =
    element.kind === 'image' || element.kind === 'image-slot' || element.kind === 'media-frame';

  const rawFill = !isLine && !isArrow && typeof ap.fill === 'string' ? ap.fill.trim() : '';
  const bgFill = rawFill && !/gradient\s*\(/i.test(rawFill) ? rawFill : 'transparent';
  const strokeWidth =
    typeof ap.strokeWidth === 'number' && ap.strokeWidth > 0
      ? Math.max(1, ap.strokeWidth * scale)
      : 0;
  const borderColor = resolveColor(ap.stroke, '#3b82f6');
  const borderRadius = isCircle
    ? Math.max(width, height) / 2
    : typeof ap.radius === 'number'
      ? Math.max(0, ap.radius * scale)
      : element.kind === 'rounded-rect'
        ? 16 * scale
        : 0;

  const flipX = Boolean(element.metadata?.flipX);
  const flipY = Boolean(element.metadata?.flipY);
  const transforms: (
    | { rotate: string }
    | { scaleX: number }
    | { scaleY: number }
  )[] = [];
  if (rotation) transforms.push({ rotate: `${rotation}deg` });
  if (flipX) transforms.push({ scaleX: -1 });
  if (flipY) transforms.push({ scaleY: -1 });

  const shadowStyle =
    ap.shadow?.enabled
      ? {
          shadowColor: resolveColor(ap.shadow.color, 'rgba(0,0,0,0.22)'),
          shadowOffset: {
            width: Number(ap.shadow.offsetX ?? 0) * scale,
            height: Number(ap.shadow.offsetY ?? 2) * scale,
          },
          shadowOpacity: 0.25,
          shadowRadius: Math.max(1, Number(ap.shadow.blur ?? 8) * scale),
          elevation: Math.max(1, Math.round(Number(ap.shadow.blur ?? 8) * scale)),
        }
      : undefined;

  const containerStyle = {
    position: 'absolute' as const,
    left,
    top,
    width,
    height,
    zIndex: Number.isFinite(element.layerIndex) ? Number(element.layerIndex) : 0,
    opacity: isInlineEditing ? 0.25 : opacity,
    backgroundColor: bgFill,
    borderRadius,
    borderWidth: !isLine && !isArrow ? strokeWidth : 0,
    borderColor: !isLine && !isArrow && strokeWidth > 0 ? borderColor : 'transparent',
    overflow: isMedia || isCircle ? ('hidden' as const) : ('visible' as const),
    transform: transforms.length > 0 ? transforms : undefined,
    ...shadowStyle,
  };

  // When the underlying WebView layer faithfully paints SVG polygons, charts,
  // tables, timelines, HTML blocks, gradients, or cropped images, keep only an
  // aligned transparent shell here so selection bounds stay exact without
  // covering the real visual with a placeholder.
  if (transparentVisual && !isInlineEditing) {
    return (
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left,
          top,
          width,
          height,
          zIndex: containerStyle.zIndex,
          transform: containerStyle.transform,
          backgroundColor: 'transparent',
        }}
        testID={`canvas-el-${element.id}`}
      />
    );
  }

  // ── Media elements ────────────────────────────────────────────────────────
  const imageUrl = element.imageUrl || element.imageSlot?.imageUrl;
  if (isMedia) {
    const fit = (element.fit ?? element.imageSlot?.fit) === 'fit' ? 'contain' : 'cover';
    const zoomFactor = element.crop?.zoom && element.crop.zoom > 1 ? element.crop.zoom : 1;
    if (imageUrl) {
      return (
        <View pointerEvents="none" style={containerStyle} testID={`canvas-el-${element.id}`}>
          <Image
            source={{ uri: imageUrl }}
            contentFit={fit}
            style={[
              StyleSheet.absoluteFill,
              zoomFactor > 1 ? { transform: [{ scale: zoomFactor }] } : undefined,
            ]}
          />
        </View>
      );
    }
    return (
      <View
        pointerEvents="none"
        style={[
          containerStyle,
          styles.mediaPlaceholder,
          { backgroundColor: bgFill !== 'transparent' ? bgFill : '#E7E0D3' },
        ]}
        testID={`canvas-el-${element.id}`}>
        <Icon name="image-outline" size={Math.max(16, Math.min(34, width * 0.16))} color="#57534E" />
        {width > 70 ? (
          <Text numberOfLines={2} style={[styles.placeholderLabel, { fontSize: Math.max(9, 13 * scale) }]}>
            {element.imageSlot?.subject || 'Image'}
          </Text>
        ) : null}
      </View>
    );
  }

  // ── Line / Divider / Arrow ────────────────────────────────────────────────
  if (isLine) {
    const strokeCol = resolveColor(ap.stroke ?? ap.fill, '#3b82f6');
    return (
      <View
        pointerEvents="none"
        style={[containerStyle, styles.lineCenter]}
        testID={`canvas-el-${element.id}`}>
        <View
          style={{
            width: '100%',
            height: Math.max(1.5, strokeWidth || 2 * scale),
            backgroundColor: strokeCol,
          }}
        />
      </View>
    );
  }

  if (isArrow) {
    const strokeCol = resolveColor(ap.stroke ?? ap.fill, '#3b82f6');
    const shaftH = Math.max(2, (ap.strokeWidth ?? 3) * scale);
    const headSize = Math.max(6, Math.min(18, height * 0.45));
    return (
      <View pointerEvents="none" style={[containerStyle, styles.arrowRow]} testID={`canvas-el-${element.id}`}>
        <View style={{ flex: 1, height: shaftH, backgroundColor: strokeCol }} />
        <View
          style={{
            width: 0,
            height: 0,
            borderTopWidth: headSize,
            borderBottomWidth: headSize,
            borderLeftWidth: headSize * 1.4,
            borderTopColor: 'transparent',
            borderBottomColor: 'transparent',
            borderLeftColor: strokeCol,
          }}
        />
      </View>
    );
  }

  // ── Text-bearing elements (headings, paragraphs, lists, callouts, stat cards) ──
  if (element.text?.paragraphs) {
    const resolvedStyle = getElementTextStyle(element);
    const blockAlign = mapTextAlign(resolvedStyle.alignment);
    const isCard = element.kind === 'callout' || element.kind === 'stat-card';
    return (
      <View
        pointerEvents="none"
        style={[containerStyle, isCard && styles.cardInner]}
        testID={`canvas-el-${element.id}`}>
        {element.text.paragraphs.map((p, pIdx) => {
          const prefix =
            element.kind === 'list'
              ? '• '
              : element.kind === 'numbered-list'
                ? `${pIdx + 1}. `
                : '';
          const pAlign = p.align
            ? p.align === 'left'
              ? 'left'
              : p.align === 'right'
                ? 'right'
                : p.align
            : blockAlign;
          return (
            <Text
              key={p.id || `p-${pIdx}`}
              style={{
                textAlign: pAlign,
                lineHeight: Math.max(
                  10,
                  resolvedStyle.fontSize * scale * resolvedStyle.lineHeight,
                ),
                letterSpacing: resolvedStyle.letterSpacing * scale,
                marginBottom: p.spaceAfter ? p.spaceAfter * scale : 2 * scale,
              }}>
              {prefix ? (
                <Text
                  style={{
                    fontFamily: mapFontFamily(undefined, element.kind, deckTheme),
                    color: resolvedStyle.color,
                    fontSize: Math.max(7, resolvedStyle.fontSize * scale),
                  }}>
                  {prefix}
                </Text>
              ) : null}
              {(p.runs ?? []).map((r, rIdx) => {
                const fontSize = Math.max(
                  7,
                  (typeof r.fontSize === 'number' ? r.fontSize : resolvedStyle.fontSize) * scale,
                );
                const bold = r.weight === 'bold' || r.bold === true;
                return (
                  <Text
                    key={`r-${rIdx}`}
                    style={{
                      fontFamily: mapFontFamily(r.fontFamily, element.kind, deckTheme),
                      fontSize,
                      fontWeight: bold ? '700' : '400',
                      fontStyle: r.italic ? 'italic' : 'normal',
                      textDecorationLine: r.underline ? 'underline' : 'none',
                      color: resolveColor(r.color, resolvedStyle.color),
                    }}>
                    {r.text}
                  </Text>
                );
              })}
            </Text>
          );
        })}
      </View>
    );
  }

  // ── Data placeholders (table / chart / timeline / flowchart / html block) ─
  if (
    element.kind === 'table' ||
    element.kind.endsWith('-chart') ||
    element.kind === 'timeline' ||
    element.kind === 'flowchart' ||
    element.kind === 'html'
  ) {
    const label =
      element.kind === 'table'
        ? `Table (${element.tableData?.headers?.length ?? 0} cols)`
        : element.kind === 'html'
          ? 'HTML Block'
          : element.kind.replace('-', ' ').toUpperCase();
    return (
      <View
        pointerEvents="none"
        style={[
          containerStyle,
          styles.dataPlaceholder,
          { backgroundColor: bgFill !== 'transparent' ? bgFill : 'rgba(15, 23, 42, 0.06)' },
        ]}
        testID={`canvas-el-${element.id}`}>
        <AppIconForData kind={element.kind} size={Math.max(14, Math.min(28, width * 0.14))} />
        <Text numberOfLines={1} style={[styles.dataLabel, { fontSize: Math.max(8, 12 * scale) }]}>
          {label}
        </Text>
      </View>
    );
  }

  // ── Geometric Shapes (rect, rounded-rect, circle, ellipse, polygon) ──────
  return <View pointerEvents="none" style={containerStyle} testID={`canvas-el-${element.id}`} />;
});

function AppIconForData({ kind, size }: { kind: string; size: number }) {
  const icon =
    kind === 'table'
      ? 'grid-outline'
      : kind === 'html'
        ? 'code-slash-outline'
        : 'bar-chart-outline';
  return <Icon name={icon} size={size} color="#1F7354" />;
}

const styles = StyleSheet.create({
  mediaPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(87, 83, 78, 0.45)',
    gap: 4,
  },
  placeholderLabel: {
    color: '#57534E',
    textAlign: 'center',
    fontWeight: '500',
  },
  lineCenter: {
    justifyContent: 'center',
  },
  arrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardInner: {
    padding: 6,
    justifyContent: 'center',
  },
  dataPlaceholder: {
    borderWidth: 1,
    borderColor: 'rgba(31, 115, 84, 0.35)',
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
    gap: 2,
  },
  dataLabel: {
    color: '#1C1917',
    fontWeight: '600',
  },
});
