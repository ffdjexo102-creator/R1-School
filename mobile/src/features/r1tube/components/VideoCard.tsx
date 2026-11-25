/**
 * VideoCard — the R1Tube unit, native.
 *
 * Presentational only: every number, flag and URL arrives already resolved by
 * the server (access verdict, signed thumbnail, counters). The card never
 * infers entitlement from the price.
 *
 * Two layouts:
 *  - `grid` — thumbnail above the meta block, used by the home feed and the
 *    library screens;
 *  - `row`  — compact 140pt thumbnail beside the meta, used by related videos
 *    and history.
 */

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';

import { AppText, Icon } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

import { formatCompactCount, formatDurationBadge, formatMad, isLockedForViewer } from '../format';
import type { PublicVideo } from '../types';

export interface VideoCardProps {
  video: PublicVideo;
  onPress: () => void;
  layout?: 'grid' | 'row';
  /** Trailing meta line override, e.g. "Watched 3 days ago". */
  metaLine?: string;
}

export function VideoCard({ video, onPress, layout = 'grid', metaLine }: VideoCardProps) {
  const theme = useTheme().theme;
  const { t, intl, relativeTime } = useI18n();

  const locked = isLockedForViewer(video);
  const duration = formatDurationBadge(video.durationSeconds);
  const views = t('r1tube.card.views', { count: formatCompactCount(video.viewCount, intl) });
  const published = video.publishedAt ? relativeTime(video.publishedAt) : '';
  const meta = metaLine ?? [views, published, video.subject].filter(Boolean).join(' · ');

  const thumbnail = (
    <View
      style={[
        styles.thumb,
        layout === 'row' && styles.thumbRow,
        { backgroundColor: theme.surfaceSunken },
      ]}>
      {video.thumbnailUrl ? (
        <Image
          source={{ uri: video.thumbnailUrl }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={140}
          accessible={false}
        />
      ) : (
        <View style={styles.thumbFallback}>
          <Icon name="play-circle-outline" size={32} color={theme.textFaint} />
        </View>
      )}

      {duration ? (
        <View style={[styles.durationBadge, { backgroundColor: 'rgba(18, 16, 14, 0.82)' }]}>
          <AppText variant="caption" style={styles.badgeText}>
            {duration}
          </AppText>
        </View>
      ) : null}

      {locked ? (
        <View style={[styles.priceBadge, styles.priceBadgeLocked]}>
          <Icon name="lock-closed" size={11} color="#FFFFFF" />
          <AppText variant="caption" style={styles.badgeText}>
            {formatMad(video.priceCents)}
          </AppText>
        </View>
      ) : video.accessMode === 'paid' ? (
        <View style={[styles.priceBadge, { backgroundColor: theme.accent }]}>
          <AppText variant="caption" style={{ color: theme.onAccent, fontWeight: '600' }}>
            {formatMad(video.priceCents)}
          </AppText>
        </View>
      ) : null}
    </View>
  );

  const body = (
    <View style={styles.meta}>
      <AppText variant="smallStrong" numberOfLines={2}>
        {video.title}
      </AppText>
      <AppText variant="caption" tone="muted" numberOfLines={1}>
        {video.teacherName ?? '—'}
      </AppText>
      <AppText variant="caption" tone="faint" numberOfLines={1}>
        {meta}
      </AppText>
    </View>
  );

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={video.title}
      accessibilityHint={video.teacherName ?? undefined}
      style={({ pressed }) => [
        layout === 'row' ? styles.rowLayout : styles.gridLayout,
        { opacity: pressed ? 0.82 : 1 },
      ]}>
      {thumbnail}
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  gridLayout: { gap: spacing.sm },
  rowLayout: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  thumb: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  thumbRow: { width: 140, aspectRatio: 16 / 9 },
  thumbFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  durationBadge: {
    position: 'absolute',
    right: spacing.sm,
    bottom: spacing.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 1,
    borderRadius: radius.xs,
  },
  priceBadge: {
    position: 'absolute',
    left: spacing.sm,
    top: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    paddingHorizontal: spacing.xs,
    paddingVertical: 1,
    borderRadius: radius.xs,
  },
  priceBadgeLocked: { backgroundColor: 'rgba(18, 16, 14, 0.82)' },
  badgeText: { color: '#FFFFFF', fontWeight: '600' },
  meta: { flex: 1, minWidth: 0, gap: 2 },
});
