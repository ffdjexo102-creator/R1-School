/**
 * Pure React Native 16:9 miniature slide thumbnail renderer.
 *
 * Avoids spinning up WebViews per thumbnail so horizontal filmstrips and multi-column
 * Grid Views stay fast, virtualized, and crash-free across Android devices.
 */

import React, { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';

import { Icon } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { fontFamily, radius } from '@/design/tokens';

import type { DeckTheme, Slide } from '../deck-api';
import { sortedElementsOf, SLIDE_WIDTH } from '../elements';
import { excerpt, resolveSlideBackground } from '../slide-document';
import { themePrefersSerifDisplay } from '../slide-elements-html';
import { CanvasElementView } from './CanvasElementView';

export interface SlideThumbnailProps {
  slide: Slide;
  index: number;
  width: number;
  active?: boolean;
  multiSelected?: boolean;
  deckTheme?: DeckTheme | null;
  testID?: string;
}

export const SlideThumbnail = memo(function SlideThumbnail({
  slide,
  index,
  width,
  active = false,
  multiSelected = false,
  deckTheme,
  testID,
}: SlideThumbnailProps) {
  const { theme } = useTheme();
  const height = Math.round((width * 9) / 16);
  const scale = width / SLIDE_WIDTH;
  const bg = resolveSlideBackground(slide.background);
  const bgImageUrl =
    slide.background && typeof slide.background === 'object' && !Array.isArray(slide.background)
      ? slide.background.imageUrl
      : undefined;
  const elements = sortedElementsOf(slide);
  const hasHtmlScene = Boolean(slide.source && (slide.source.html?.trim() || slide.source.js?.trim()));
  const sceneExcerpt = hasHtmlScene ? excerpt(slide.source?.html || '', 68) : '';

  return (
    <View
      style={[
        styles.frame,
        {
          width,
          height,
          backgroundColor: bg.fill,
          borderColor: multiSelected || active ? theme.accent : theme.borderStrong,
          borderWidth: active || multiSelected ? 2 : 1,
        },
      ]}
      testID={testID}>
      {bgImageUrl ? (
        <Image source={{ uri: bgImageUrl }} contentFit="cover" style={StyleSheet.absoluteFill} />
      ) : null}

      {hasHtmlScene && elements.length === 0 ? (
        <View
          style={[
            styles.htmlFallback,
            { backgroundColor: deckTheme?.tokens?.bg || bg.fill || theme.surface },
          ]}>
          <View style={[styles.htmlBar, { backgroundColor: deckTheme?.tokens?.accent || theme.accent }]} />
          <Text
            numberOfLines={3}
            style={[
              styles.htmlText,
              {
                color: deckTheme?.tokens?.text || '#1C1917',
                fontFamily: themePrefersSerifDisplay(deckTheme) ? fontFamily.serif : fontFamily.sans,
                fontSize: Math.max(8, Math.round(width * 0.085)),
              },
            ]}>
            {sceneExcerpt || slide.name || `Slide ${index + 1}`}
          </Text>
        </View>
      ) : null}

      {elements.map((el) => (
        <CanvasElementView key={el.id} element={el} scale={scale} deckTheme={deckTheme} />
      ))}

      {/* Slide number pill */}
      <View style={[styles.badge, { backgroundColor: active ? theme.accent : 'rgba(28,25,23,0.72)' }]}>
        <Text style={[styles.badgeText, { color: active ? theme.onAccent : '#FFFFFF' }]}>{index + 1}</Text>
      </View>

      {slide.hidden ? (
        <View style={[styles.hiddenIcon, { backgroundColor: 'rgba(28,25,23,0.72)' }]}>
          <Icon name="eye-off-outline" size={11} color="#FFFFFF" />
        </View>
      ) : null}

      {multiSelected ? (
        <View style={[styles.checkPill, { backgroundColor: theme.accent }]}>
          <Icon name="checkmark" size={12} color={theme.onAccent} />
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  frame: {
    borderRadius: radius.sm,
    overflow: 'hidden',
    position: 'relative',
  },
  htmlFallback: {
    flex: 1,
    padding: 6,
    justifyContent: 'center',
    gap: 4,
  },
  htmlBar: {
    width: '32%',
    height: 3,
    borderRadius: 2,
  },
  htmlText: {
    fontWeight: '600',
  },
  badge: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    minWidth: 18,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  hiddenIcon: {
    position: 'absolute',
    top: 4,
    left: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkPill: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
