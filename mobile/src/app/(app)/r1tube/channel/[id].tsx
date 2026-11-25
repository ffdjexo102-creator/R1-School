/**
 * R1Tube channel — one teacher's public page.
 *
 * The header is driven by `GET /channels/[id]` (live subscriber and video
 * counts), and the grid is the standard discovery feed filtered by
 * `teacherId`. A 404 is reported as "this channel does not exist" rather than
 * a generic failure, because an author link with a stale id is a real case.
 *
 * The subscribe button only mounts once the channel payload has landed: its
 * state is a server verdict and there is no prop-syncing effect anywhere.
 */

import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { AppText, Avatar, Card, Screen, StateView } from '@/design/components';
import { useTheme } from '@/design/theme';
import { spacing } from '@/design/tokens';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { useI18n } from '@/lib/i18n/provider';
import { navigatePush } from '@/lib/routing/navigation';
import { r1tubeVideoPath } from '@/lib/routing/routes';

import { SubscribeButton } from '@/features/r1tube/components/SubscribeButton';
import { VideoFeedList } from '@/features/r1tube/components/VideoFeedList';
import { formatCompactCount } from '@/features/r1tube/format';
import { getChannel, listVideos } from '@/features/r1tube/r1tube-api';
import type { PublicVideo } from '@/features/r1tube/types';
import { useVideoFeed } from '@/features/r1tube/use-video-feed';

export default function R1TubeChannelScreen() {
  const { t, intl, direction } = useI18n();
  const theme = useTheme().theme;
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const teacherId = Array.isArray(params.id) ? params.id[0] ?? '' : params.id ?? '';

  const channel = useAsyncData((signal) => getChannel(teacherId, signal), [teacherId], {
    enabled: Boolean(teacherId),
  });

  /**
   * The header's counts are live, so a confirmed subscribe updates them in
   * place instead of refetching the whole page.
   */
  const [subscriberCount, setSubscriberCount] = useState<number | null>(null);

  const feed = useVideoFeed<PublicVideo>(
    (page, signal) =>
      listVideos({ teacherId, page, limit: 24 }, signal),
    [teacherId],
    { map: (video) => ({ video }), enabled: Boolean(teacherId) },
  );

  if (!teacherId) {
    return (
      <Screen>
        <StateView kind="error" body={t('r1tube.error.generic')} />
      </Screen>
    );
  }

  if (channel.error) {
    const notFound = channel.error.kind === 'notFound';
    return (
      <Screen>
        <StateView
          kind="error"
          title={notFound ? t('r1tube.channel.notFound') : undefined}
          body={notFound ? t('r1tube.channel.notFoundBody') : t(channel.error.messageKey)}
          onRetry={notFound ? undefined : channel.reload}
        />
      </Screen>
    );
  }

  const header = (
    <View style={styles.header}>
      {channel.loading || !channel.data ? (
        <Card style={styles.headerCard}>
          <View style={[styles.headerRow, { flexDirection: direction.row }]}>
            <Avatar size={72} />
            <View style={styles.identity}>
              <AppText variant="heading">…</AppText>
            </View>
          </View>
        </Card>
      ) : (
        <Card style={styles.headerCard}>
          <View style={[styles.headerRow, { flexDirection: direction.row }]}>
            <Avatar uri={channel.data.avatarUrl} name={channel.data.displayName} size={72} />
            <View style={styles.identity}>
              <AppText variant="title" numberOfLines={1}>
                {channel.data.displayName ?? '—'}
              </AppText>
              {channel.data.username ? (
                <AppText variant="small" tone="faint" numberOfLines={1}>
                  @{channel.data.username}
                </AppText>
              ) : null}
              <AppText variant="small" tone="muted" numberOfLines={1}>
                {t('r1tube.channel.stats', {
                  subs: formatCompactCount(subscriberCount ?? channel.data.subscriberCount, intl),
                  videos: formatCompactCount(channel.data.videoCount, intl),
                })}
              </AppText>
            </View>
          </View>

          <SubscribeButton
            teacherId={channel.data.teacherId}
            initialSubscribed={channel.data.subscribed}
            size="lg"
            onChange={(next) => {
              if (typeof next.subscriberCount === 'number') {
                setSubscriberCount(next.subscriberCount);
              }
            }}
          />
        </Card>
      )}

      <View style={styles.feedHead}>
        <AppText variant="heading">{t('r1tube.channel.videos')}</AppText>
        <View style={[styles.rule, { backgroundColor: theme.border }]} />
      </View>
    </View>
  );

  return (
    <Screen padded={false}>
      <VideoFeedList
        feed={feed}
        header={header}
        emptyTitle={t('r1tube.channel.empty.title')}
        emptyBody={t('r1tube.channel.empty.body')}
        onPressVideo={(entry) => navigatePush(r1tubeVideoPath(entry.video.id))}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.lg },
  headerCard: { gap: spacing.lg },
  headerRow: { alignItems: 'center', gap: spacing.lg },
  identity: { flex: 1, minWidth: 0, gap: spacing.xxs },
  feedHead: { gap: spacing.sm },
  rule: { height: StyleSheet.hairlineWidth, width: '100%' },
});
