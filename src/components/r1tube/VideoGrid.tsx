'use client';

// ─── R1Tube video grid + skeletons ──────────────────────────────────────────
// The feed layout shared by home, subscriptions, history, Watch Later and
// Liked. Skeletons mirror the real card's box model so nothing shifts when
// data lands.

import React from 'react';
import { useI18n } from '@/lib/i18n/provider';
import type { MessageKey } from '@/lib/i18n/provider';
import { R1Empty, R1Error } from '@/components/r1/R1';
import { VideoCard } from '@/components/r1tube/VideoCard';
import type { PublicVideo } from '@/lib/r1tube/types';

export function VideoGridSkeleton({ cards = 8 }: { cards?: number }) {
  return (
    <div aria-hidden="true" className="grid animate-pulse grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className="flex flex-col gap-3">
          <div className="aspect-video rounded-[var(--radius-container,12px)] bg-[var(--color-background-surface)]" />
          <div className="flex gap-3">
            <div className="h-9 w-9 shrink-0 rounded-full bg-[var(--color-background-surface)]" />
            <div className="flex-1 space-y-2 pt-0.5">
              <div className="h-3.5 w-11/12 rounded bg-[var(--color-background-surface)]" />
              <div className="h-3 w-2/3 rounded bg-[var(--color-background-surface)]" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function VideoGrid({
  videos,
  loading,
  error,
  onRetry,
  emptyTitleKey = 'r1tube.empty.title',
  emptyBodyKey = 'r1tube.empty.body',
}: {
  videos: PublicVideo[];
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  emptyTitleKey?: MessageKey;
  emptyBodyKey?: MessageKey;
}) {
  const { t } = useI18n();

  if (loading) return <VideoGridSkeleton />;
  if (error) return <R1Error message={t('r1tube.error.generic')} onRetry={onRetry} />;
  if (videos.length === 0) {
    return <R1Empty title={t(emptyTitleKey)} body={t(emptyBodyKey)} />;
  }

  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {videos.map((v) => (
        <VideoCard key={v.id} video={v} />
      ))}
    </div>
  );
}
