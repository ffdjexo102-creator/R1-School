'use client';

// ─── R1Tube channel page ────────────────────────────────────────────────────
// Public teacher channel: header with live counts + the subscribe toggle,
// then the teacher's published videos in the standard grid.

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { VideoGrid } from '@/components/r1tube/VideoGrid';
import { R1Error } from '@/components/r1/R1';
import { TeacherAvatar } from '@/components/r1tube/VideoCard';
import { SubscribeButton } from '@/components/r1tube/SubscribeButton';
import { useVideoList } from '@/components/r1tube/useVideoList';
import { useI18n } from '@/lib/i18n/provider';
import { formatCompactCount } from '@/lib/r1tube/relative-time';
import type { ChannelInfo } from '@/lib/r1tube/types';

export default function R1TubeChannelPage() {
  const { t, locale } = useI18n();
  const params = useParams<{ id: string }>();
  const teacherId = params?.id ?? '';
  const [channel, setChannel] = useState<ChannelInfo | null>(null);
  const [headerError, setHeaderError] = useState<'not_found' | 'network' | null>(null);

  useEffect(() => {
    if (!teacherId) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/r1tube/channels/${teacherId}`, { credentials: 'same-origin' });
        if (res.status === 404) {
          if (!cancelled) setHeaderError('not_found');
          return;
        }
        if (!res.ok) throw new Error('channel_unavailable');
        const data = await res.json();
        if (!cancelled) setChannel(data.channel);
      } catch {
        if (!cancelled) setHeaderError('network');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [teacherId]);

  const { items, loading, error, reload } = useVideoList(
    (page) => `/api/r1tube/videos?teacherId=${encodeURIComponent(teacherId)}&limit=24&page=${page}`,
    [teacherId]
  );

  if (headerError === 'not_found') {
    return <p className="text-sm text-[var(--color-text-secondary)]">{t('r1tube.channel.notFound')}</p>;
  }

  if (headerError === 'network') {
    return <R1Error message={t('r1tube.error.generic')} onRetry={() => window.location.reload()} />;
  }

  return (
    <div className="space-y-8">
      {/* Channel header */}
      <div className="flex flex-col gap-4 border-b border-[var(--color-border)] pb-6 sm:flex-row sm:items-center">
        <TeacherAvatar teacherId={teacherId} name={channel?.displayName ?? null} size={80} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-bold tracking-tight text-[var(--color-text-primary)]">
            {channel?.displayName ?? '…'}
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            {channel?.username ? `@${channel.username} · ` : ''}
            {channel
              ? t('r1tube.channel.stats', {
                  subs: formatCompactCount(channel.subscriberCount, locale),
                  videos: formatCompactCount(channel.videoCount, locale),
                })
              : ''}
          </p>
        </div>
        {channel && (
          <SubscribeButton
            teacherId={channel.teacherId}
            initialSubscribed={channel.subscribed}
            disabled={channel.teacherId === undefined}
          />
        )}
      </div>

      <VideoGrid videos={items} loading={loading} error={error} onRetry={reload} emptyTitleKey="r1tube.channel.empty.title" emptyBodyKey="r1tube.channel.empty.body" />
    </div>
  );
}
