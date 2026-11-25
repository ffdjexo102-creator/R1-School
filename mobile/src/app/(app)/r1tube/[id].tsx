/**
 * R1Tube watch page.
 *
 * The page never decides access. `GET /videos/[id]` supplies the public video
 * plus the server's `playable` verdict, and only then is `GET .../playback`
 * called; a locked video therefore never receives a media URL. Owners and
 * admins get the same payload with `studio`, so their own video still plays.
 *
 * Watch progress is reported from the player's real clock: 20-second throttled
 * updates while playing, and one final flush on leave. Reporting is
 * fire-and-forget — a failed report never interrupts playback.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import {
  AppText,
  Avatar,
  Button,
  Card,
  Divider,
  Icon,
  Screen,
  SectionHeader,
  StateView,
  type IconName,
} from '@/design/components';
import { useTheme } from '@/design/theme';
import { hitTarget, radius, spacing } from '@/design/tokens';
import { AppError } from '@/lib/api/errors';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { useI18n } from '@/lib/i18n/provider';
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES, r1tubeChannelPath, r1tubeVideoPath } from '@/lib/routing/routes';

import { CommentsSection } from '@/features/r1tube/components/CommentsSection';
import { SubscribeButton } from '@/features/r1tube/components/SubscribeButton';
import { VideoCard } from '@/features/r1tube/components/VideoCard';
import { VideoSurface } from '@/features/r1tube/components/VideoSurface';
import { formatCompactCount, formatMad } from '@/features/r1tube/format';
import {
  getChannel,
  getPlayback,
  getVideo,
  listVideos,
  purchaseVideo,
  reactToVideo,
  recordView,
  toggleSaved,
} from '@/features/r1tube/r1tube-api';
import { shareVideo } from '@/features/r1tube/share';
import type { PublicVideo } from '@/features/r1tube/types';
import { useVideoFeed } from '@/features/r1tube/use-video-feed';

type PlaybackState = 'loading' | 'ok' | 'locked' | 'unavailable';

/**
 * Accumulate genuinely watched seconds and report them at most every 20s.
 * The player's own clock is the only source, so a seek cannot inflate it.
 */
function useViewReporter(videoId: string, enabled: boolean) {
  const watched = useRef(0);
  const lastSent = useRef(0);
  const enabledRef = useRef(enabled);

  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  const send = useCallback(
    (seconds: number) => {
      if (!enabledRef.current) return;
      const whole = Math.floor(seconds);
      if (whole < 5 || whole <= lastSent.current) return;
      lastSent.current = whole;
      // Best-effort: the server dedups per viewer per day and never blocks play.
      void recordView(videoId, whole).catch(() => undefined);
    },
    [videoId],
  );

  const onProgress = useCallback(
    (seconds: number) => {
      if (!Number.isFinite(seconds) || seconds < 0) return;
      watched.current = Math.max(watched.current, seconds);
      if (watched.current - lastSent.current >= 20) send(watched.current);
    },
    [send],
  );

  // Final flush when the reader leaves (or opens another video).
  useEffect(() => () => send(watched.current), [send]);

  return { onProgress };
}

function ActionPill({
  icon,
  label,
  active = false,
  busy = false,
  onPress,
}: {
  icon: IconName;
  label: string;
  active?: boolean;
  busy?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme().theme;

  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled: busy, busy }}
      style={({ pressed }) => [
        styles.pill,
        {
          backgroundColor: active ? theme.accentSoft : theme.surface,
          borderColor: active ? theme.accent : theme.border,
          opacity: busy ? 0.55 : pressed ? 0.8 : 1,
        },
      ]}>
      <Icon name={icon} size={17} color={active ? theme.accentText : theme.textMuted} />
      <AppText variant="caption" tone={active ? 'accent' : 'muted'} numberOfLines={1}>
        {label}
      </AppText>
    </Pressable>
  );
}

export default function R1TubeWatchScreen() {
  const { t } = useI18n();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const videoId = Array.isArray(params.id) ? params.id[0] ?? '' : params.id ?? '';

  const detail = useAsyncData((signal) => getVideo(videoId, signal), [videoId], {
    enabled: Boolean(videoId),
  });

  if (!videoId) {
    return (
      <Screen>
        <StateView kind="error" body={t('r1tube.error.generic')} />
      </Screen>
    );
  }

  if (detail.loading) {
    return (
      <Screen>
        <StateView kind="loading" title={t('r1tube.player.loading')} />
      </Screen>
    );
  }

  if (detail.error || !detail.data) {
    const notFound = detail.error?.kind === 'notFound';
    return (
      <Screen>
        <StateView
          kind="error"
          title={notFound ? t('r1tube.player.unavailable') : undefined}
          body={t(detail.error?.messageKey ?? 'r1tube.error.generic')}
          onRetry={detail.reload}
        />
      </Screen>
    );
  }

  return (
    <WatchBody
      key={detail.data.video.id}
      video={detail.data.video}
      playable={detail.data.playable}
      onRefreshAccess={detail.reload}
    />
  );
}

function WatchBody({
  video,
  playable,
  onRefreshAccess,
}: {
  video: PublicVideo;
  playable: boolean;
  onRefreshAccess: () => void;
}) {
  const { t, intl, relativeTime, direction } = useI18n();
  const theme = useTheme().theme;

  const [liked, setLiked] = useState(Boolean(video.liked));
  const [disliked, setDisliked] = useState(Boolean(video.disliked));
  const [likeCount, setLikeCount] = useState(video.likeCount);
  const [dislikeCount, setDislikeCount] = useState(video.dislikeCount);
  const [saved, setSaved] = useState(Boolean(video.saved));
  const [reactionBusy, setReactionBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [purchaseNote, setPurchaseNote] = useState<string | null>(null);
  const [purchasing, setPurchasing] = useState(false);

  const playback = useAsyncData((signal) => getPlayback(video.id, signal), [
    video.id,
    playable,
  ], { enabled: playable });

  const channel = useAsyncData(
    (signal) => getChannel(video.teacherId, signal),
    [video.teacherId],
  );

  const related = useVideoFeed<PublicVideo>(
    (page, signal) =>
      listVideos(
        {
          subject: video.subject ?? undefined,
          excludeId: video.id,
          sort: video.subject ? undefined : 'popular',
          page,
          limit: 8,
        },
        signal,
      ),
    [video.id, video.subject],
    { map: (item) => ({ video: item }) },
  );

  const playbackState: PlaybackState = playback.data
    ? 'ok'
    : !playable
      ? video.accessMode === 'paid'
        ? 'locked'
        : 'unavailable'
      : playback.error
        ? playback.error.status === 402 || playback.error.status === 403
          ? 'locked'
          : 'unavailable'
        : 'loading';

  const { onProgress } = useViewReporter(video.id, playbackState === 'ok');

  const react = async (kind: 'like' | 'dislike') => {
    if (reactionBusy) return;
    setReactionBusy(true);
    setActionError(null);
    try {
      const state = await reactToVideo(video.id, kind);
      setLiked(state.liked);
      setDisliked(state.disliked);
      setLikeCount(state.likeCount);
      setDislikeCount(state.dislikeCount);
    } catch {
      setActionError(t('r1tube.watch.actionFailed'));
    } finally {
      setReactionBusy(false);
    }
  };

  const save = async () => {
    if (saveBusy) return;
    setSaveBusy(true);
    setActionError(null);
    try {
      setSaved(await toggleSaved(video.id));
    } catch {
      setActionError(t('r1tube.watch.actionFailed'));
    } finally {
      setSaveBusy(false);
    }
  };

  const share = async () => {
    await shareVideo(video.title, video.id);
  };

  const buy = async () => {
    if (purchasing) return;
    setPurchasing(true);
    setPurchaseNote(null);
    try {
      await purchaseVideo(video.id);
      setPurchaseNote(t('r1tube.detail.purchased'));
      onRefreshAccess();
    } catch (error) {
      if (
        error instanceof AppError &&
        error.status === 503 &&
        error.message === 'payment_provider_not_configured'
      ) {
        setPurchaseNote(t('r1tube.error.paymentNotConfigured'));
      } else if (error instanceof AppError && error.status === 409) {
        setPurchaseNote(t('r1tube.detail.owned'));
        onRefreshAccess();
      } else {
        setPurchaseNote(t('r1tube.error.generic'));
      }
    } finally {
      setPurchasing(false);
    }
  };

  const views = t('r1tube.card.views', {
    count: formatCompactCount(video.viewCount, intl),
  });
  const published = video.publishedAt ? relativeTime(video.publishedAt) : '';
  const meta = [views, published, video.subject].filter(Boolean).join(' · ');

  return (
    <Screen scroll>
      <VideoSurface
        playback={playback.data}
        posterUrl={video.thumbnailUrl}
        title={video.title}
        onProgress={onProgress}
        blocked={playbackState === 'locked'}
      />

      {playbackState === 'locked' ? (
        <Card style={styles.panel}>
          <View style={[styles.panelHead, { flexDirection: direction.row }]}>
            <Icon name="lock-closed" size={17} color={theme.text} />
            <AppText variant="subheading">{t('r1tube.detail.locked.title')}</AppText>
          </View>
          <AppText variant="small" tone="muted">
            {t('r1tube.detail.locked.body')}
          </AppText>
          <Button
            label={t('r1tube.detail.buyFor', { price: formatMad(video.priceCents) })}
            icon="card-outline"
            loading={purchasing}
            onPress={() => void buy()}
          />
          <Button
            label={t('r1tube.detail.upgrade')}
            variant="secondary"
            icon="arrow-forward"
            iconPosition="end"
            onPress={() => navigatePush(ROUTES.plans)}
          />
          {purchaseNote ? (
            <AppText variant="caption" tone="warning" accessibilityLiveRegion="polite">
              {purchaseNote}
            </AppText>
          ) : null}
        </Card>
      ) : null}

      {playbackState === 'unavailable' ? (
        <Card style={styles.panel}>
          <AppText variant="small" tone="muted">
            {t('r1tube.player.unavailable')}
          </AppText>
        </Card>
      ) : null}

      <AppText variant="title" style={styles.title}>
        {video.title}
      </AppText>

      <View style={[styles.channelRow, { flexDirection: direction.row }]}>
        <Pressable
          onPress={() => navigatePush(r1tubeChannelPath(video.teacherId))}
          accessibilityRole="button"
          accessibilityLabel={t('r1tube.watch.openChannel')}
          accessibilityHint={video.teacherName ?? undefined}
          style={({ pressed }) => [
            styles.channelIdentity,
            { flexDirection: direction.row, opacity: pressed ? 0.75 : 1 },
          ]}>
          <Avatar uri={channel.data?.avatarUrl} name={video.teacherName} size={40} />
          <View style={styles.channelBody}>
            <AppText variant="smallStrong" numberOfLines={1}>
              {video.teacherName ?? '—'}
            </AppText>
            <AppText variant="caption" tone="faint" numberOfLines={1}>
              {t('r1tube.watch.openChannel')}
            </AppText>
          </View>
        </Pressable>

        {channel.data ? (
          <SubscribeButton
            teacherId={video.teacherId}
            initialSubscribed={channel.data.subscribed}
            onError={() => setActionError(t('r1tube.watch.actionFailed'))}
          />
        ) : null}
      </View>

      <View style={styles.actions}>
        <ActionPill
          icon={liked ? 'thumbs-up' : 'thumbs-up-outline'}
          active={liked}
          busy={reactionBusy}
          label={`${t('r1tube.watch.like')} · ${formatCompactCount(likeCount, intl)}`}
          onPress={() => void react('like')}
        />
        <ActionPill
          icon={disliked ? 'thumbs-down' : 'thumbs-down-outline'}
          active={disliked}
          busy={reactionBusy}
          label={`${t('r1tube.watch.dislike')} · ${formatCompactCount(dislikeCount, intl)}`}
          onPress={() => void react('dislike')}
        />
        <ActionPill
          icon={saved ? 'bookmark' : 'bookmark-outline'}
          active={saved}
          busy={saveBusy}
          label={saved ? t('r1tube.watch.saved') : t('r1tube.watch.save')}
          onPress={() => void save()}
        />
        <ActionPill
          icon="share-outline"
          label={t('r1tube.watch.share')}
          onPress={() => void share()}
        />
      </View>

      {actionError ? (
        <AppText variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {actionError}
        </AppText>
      ) : null}

      <Card style={styles.metaCard}>
        <AppText variant="smallStrong">{meta}</AppText>
        {video.description ? (
          <AppText variant="small" tone="muted" style={styles.description}>
            {video.description}
          </AppText>
        ) : null}
      </Card>

      {playbackState === 'ok' ? (
        <AppText variant="caption" tone="faint">
          {t('r1tube.player.reportHint')}
        </AppText>
      ) : null}

      <Divider style={styles.rule} />
      <CommentsSection videoId={video.id} />

      <View style={styles.related}>
        <SectionHeader title={t('r1tube.watch.related')} />
        {related.loading ? (
          <AppText variant="caption" tone="faint">
            {t('r1tube.watch.relatedLoading')}
          </AppText>
        ) : null}
        {!related.loading && related.error ? (
          <AppText variant="caption" tone="faint">
            {t(related.error.messageKey)}
          </AppText>
        ) : null}
        {!related.loading && !related.error && related.items.length === 0 ? (
          <AppText variant="caption" tone="faint">
            {t('r1tube.empty.body')}
          </AppText>
        ) : null}
        {related.items.map((entry) => (
          <VideoCard
            key={entry.video.id}
            video={entry.video}
            layout="row"
            onPress={() => navigatePush(r1tubeVideoPath(entry.video.id))}
          />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  panel: { gap: spacing.md },
  panelHead: { alignItems: 'center', gap: spacing.sm },
  title: { marginTop: spacing.lg },
  channelRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  channelIdentity: { flex: 1, minWidth: 0, alignItems: 'center', gap: spacing.md },
  channelBody: { flex: 1, minWidth: 0, gap: spacing.xxs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  pill: {
    minHeight: hitTarget.min,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  metaCard: { marginTop: spacing.lg, gap: spacing.sm },
  description: { lineHeight: 21 },
  rule: { marginTop: spacing.xl },
  related: { marginTop: spacing.xxl, gap: spacing.md },
});
