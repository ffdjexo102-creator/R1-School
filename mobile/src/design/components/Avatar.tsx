/**
 * Avatar — one person's face, or their initials.
 *
 * Shared by the community feed, comments, the leaderboard and chat. A stored
 * avatar URL is rendered with `expo-image` (cached, fade-in); when it is
 * missing or fails, the initials fall back to a themed circle so a row never
 * collapses. Decorative by default (`accessible={false}`) because the person's
 * name is always adjacent in the UI.
 */

import React from 'react';
import { StyleSheet, View, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';

import { AppText } from '@/design/components/AppText';
import { useTheme } from '@/design/theme';
import { radius } from '@/design/tokens';

export interface AvatarProps {
  uri?: string | null;
  name?: string | null;
  size?: number;
  style?: StyleProp<ViewStyle>;
}

/** First letter of the first two words, uppercase — "Amina Diallo" → "AD". */
export function initialsFor(name?: string | null): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0] ?? '';
  const second = parts.length > 1 ? parts[parts.length - 1] ?? '' : '';
  return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase() || '?';
}

export function Avatar({ uri, name, size = 36, style }: AvatarProps) {
  const theme = useTheme().theme;
  const dimension = { width: size, height: size, borderRadius: radius.pill };

  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={[dimension, { backgroundColor: theme.surfaceSunken }, style as StyleProp<ImageStyle>]}
        contentFit="cover"
        transition={120}
        accessible={false}
      />
    );
  }

  return (
    <View
      style={[
        styles.fallback,
        dimension,
        { backgroundColor: theme.accentSoft, borderColor: theme.border },
        style,
      ]}
      accessible={false}
      testID="avatar-fallback">
      <AppText
        variant="caption"
        tone="accent"
        style={[styles.initials, { fontSize: Math.max(11, Math.round(size * 0.36)) }]}>
        {initialsFor(name)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  initials: { fontWeight: '600' },
});
