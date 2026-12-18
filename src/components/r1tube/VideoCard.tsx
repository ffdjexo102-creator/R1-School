// ─── R1Tube video card ──────────────────────────────────────────────────────
// Shared by the discovery grid, library pages and the related-videos rail.
// Presentational only: every number and flag arrives already resolved by the
// server (access verdict, like/save state, signed thumbnail).

'use client';

import React from 'react';
import Link from 'next/link';
import { Lock, Play } from 'lucide-react';
import { useI18n } from '@/lib/i18n/provider';
import { formatCompactCount, formatDurationBadge, formatRelativeTime } from '@/lib/r1tube/relative-time';
import type { PublicVideo } from '@/lib/r1tube/types';

/** Price in whole MAD, always two decimals (cents are the source of truth). */
export function formatMad(cents: number): string {
  return `${(cents / 100).toFixed(2)} MAD`;
}

/** Deterministic subtle avatar tint from the teacher id (no gradients). */
const AVATAR_TONES = [
  'bg-[var(--color-accent)] text-[var(--color-on-accent)]',
  'bg-[var(--color-background-surface)] text-[var(--color-text-primary)] border border-[var(--color-border)]',
  'bg-[var(--color-accent-muted)] text-[var(--color-accent)]',
  'bg-[var(--color-text-primary)] text-[var(--color-background-body)]',
];

export function TeacherAvatar({
  teacherId,
  name,
  size = 36,
}: {
  teacherId: string;
  name: string | null;
  size?: number;
}) {
  const tone = AVATAR_TONES[Math.abs(hashCode(teacherId)) % AVATAR_TONES.length];
  const initial = (name ?? '·').trim().charAt(0).toUpperCase();
  return (
    <span
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold ${tone}`}
      style={{ width: size, height: size, fontSize: size * 0.42 }}
      aria-hidden="true"
    >
      {initial}
    </span>
  );
}

function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}

type CardLayout = 'grid' | 'row';

export function VideoCard({ video, layout = 'grid' }: { video: PublicVideo; layout?: CardLayout }) {
  const { t, locale } = useI18n();
  const locked = video.accessMode === 'paid' && !video.access.allowed;
  const duration = formatDurationBadge(video.durationSeconds);
  const views = t('r1tube.card.views', { count: formatCompactCount(video.viewCount, locale) });
  const date = formatRelativeTime(video.publishedAt, Date.now(), locale);

  const thumbnail = (
    <div className="relative aspect-video overflow-hidden rounded-[var(--radius-container,12px)] bg-[var(--color-background-surface)]">
      {video.thumbnailUrl ? (
        // Provider thumbnails (https only — enforced server-side at import).
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={video.thumbnailUrl}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-[var(--color-text-disabled)]">
          <Play className="h-8 w-8" aria-hidden="true" />
        </div>
      )}
      {duration && (
        <span className="absolute bottom-1.5 end-1.5 rounded-[var(--radius-element,6px)] bg-black/80 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-white">
          {duration}
        </span>
      )}
      {locked ? (
        <span className="absolute start-1.5 top-1.5 flex items-center gap-1 rounded-[var(--radius-element,6px)] bg-black/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-white">
          <Lock className="h-3 w-3" aria-hidden="true" />
          {formatMad(video.priceCents)}
        </span>
      ) : video.accessMode === 'paid' ? (
        <span className="absolute start-1.5 top-1.5 rounded-[var(--radius-element,6px)] bg-[var(--color-accent)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--color-on-accent)]">
          {formatMad(video.priceCents)}
        </span>
      ) : null}
    </div>
  );

  const meta = (
    <div className="min-w-0 flex-1">
      <h3
        className={
          layout === 'grid'
            ? 'line-clamp-2 text-[15px] font-medium leading-snug text-[var(--color-text-primary)]'
            : 'line-clamp-2 text-sm font-medium leading-snug text-[var(--color-text-primary)]'
        }
      >
        {video.title}
      </h3>
      <p className="mt-1 truncate text-xs text-[var(--color-text-secondary)]">
        {video.teacherName ?? '—'}
      </p>
      <p className="mt-0.5 truncate text-[11px] tabular-nums text-[var(--color-text-disabled)]">
        {views}
        {date ? ` · ${date}` : ''}
        {video.subject ? ` · ${video.subject}` : ''}
      </p>
    </div>
  );

  if (layout === 'row') {
    return (
      <Link
        href={`/r1tube/${video.id}`}
        className="group flex gap-3 rounded-[var(--radius-element,8px)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2"
      >
        {/* Compact thumbnail on a phone: a fixed 10rem box costs ~40% of a
            360px row and squeezes the title into a 3-word column. */}
        <div className="w-28 shrink-0 sm:w-40">{thumbnail}</div>
        {meta}
      </Link>
    );
  }

  return (
    <Link
      href={`/r1tube/${video.id}`}
      className="group flex flex-col gap-3 rounded-[var(--radius-element,8px)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2"
    >
      {thumbnail}
      <div className="flex gap-3">
        <TeacherAvatar teacherId={video.teacherId} name={video.teacherName} />
        {meta}
      </div>
    </Link>
  );
}
