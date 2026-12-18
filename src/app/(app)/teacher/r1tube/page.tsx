// ─── R1Tube Studio — Dashboard ──────────────────────────────────────────────
// The landing screen of the creator workspace. One request loads the whole
// overview (status histogram, channel totals, subscribers, recent uploads, top
// videos, newest comments). Nothing here mutates anything — every action links
// into the screen that owns it.

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { MessageSquare, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StudioHeader } from '@/components/r1tube/studio/StudioShell';
import { StatusBadge } from '@/components/r1tube/studio/StatusBadge';
import { ViewsChart } from '@/components/r1tube/studio/ViewsChart';
import { MetricCard } from '@/components/r1tube/studio/MetricCard';
import { fillDailySeries } from '@/components/r1tube/studio/format';
import { R1Loading, R1Empty, R1Error } from '@/components/r1/R1';
import { useI18n } from '@/lib/i18n/provider';
import type { AnalyticsBucket, StudioOverview, StudioVideo, VideoComment } from '@/lib/r1tube/types';

function CommentRow({ comment }: { comment: VideoComment }) {
  return (
    <li className="flex items-start gap-3 border-t border-[var(--color-border)] py-3 first:border-t-0">
      <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-text-disabled)]" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="break-words text-[13px] leading-relaxed text-[var(--color-text-primary)]">{comment.body}</p>
        <p className="mt-0.5 text-[11px] text-[var(--color-text-disabled)]">
          {comment.authorName ?? '—'} · {new Date(comment.createdAt).toLocaleDateString()}
        </p>
      </div>
    </li>
  );
}

function VideoRow({ video }: { video: StudioVideo }) {
  const { t } = useI18n();
  return (
    <li className="flex items-center gap-3 border-t border-[var(--color-border)] py-3 first:border-t-0">
      <div className="min-w-0 flex-1">
        <Link
          href={`/teacher/r1tube/content/${video.id}`}
          className="block truncate text-[13px] font-medium text-[var(--color-text-primary)] hover:text-[var(--color-accent)]"
        >
          {video.title}
        </Link>
        <p className="mt-0.5 text-[11px] tabular-nums text-[var(--color-text-disabled)]">
          {video.publishedAt
            ? t('r1studio.content.publishedOn', { date: new Date(video.publishedAt).toLocaleDateString() })
            : t('r1studio.content.notPublished')}
        </p>
      </div>
      <StatusBadge status={video.status} />
    </li>
  );
}

export default function StudioDashboardPage() {
  const { t, formatNumber } = useI18n();
  const [overview, setOverview] = useState<StudioOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/r1tube/studio/overview', { credentials: 'same-origin' });
      if (!res.ok) throw new Error('load_failed');
      setOverview(await res.json());
    } catch {
      setError(t('r1studio.error'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="space-y-5">
        <StudioHeader title={t('r1studio.nav.dashboard')} description={t('r1studio.dash.lede')} />
        <R1Loading label={t('r1studio.loading')} rows={5} />
      </div>
    );
  }

  if (error || !overview) {
    return (
      <div className="space-y-5">
        <StudioHeader title={t('r1studio.nav.dashboard')} description={t('r1studio.dash.lede')} />
        <R1Error message={error || t('r1studio.error')} onRetry={() => void load()} />
      </div>
    );
  }

  const empty = overview.totalVideos === 0;

  return (
    <div className="space-y-8 pb-12">
      <StudioHeader
        title={t('r1studio.nav.dashboard')}
        description={t('r1studio.dash.lede')}
        actions={
          <Link href="/teacher/r1tube/upload">
            <Button size="sm" className="gap-1.5">
              <Plus className="h-3.5 w-3.5" aria-hidden />
              {t('r1studio.dash.create')}
            </Button>
          </Link>
        }
      />

      {empty ? (
        <R1Empty
          title={t('r1studio.dash.noVideos.title')}
          body={t('r1studio.dash.noVideos.body')}
          action={
            <Link href="/teacher/r1tube/upload">
              <Button size="sm" className="gap-1.5">
                <Plus className="h-3.5 w-3.5" aria-hidden />
                {t('r1studio.dash.create')}
              </Button>
            </Link>
          }
        />
      ) : (
        <>
          {/* Metric cards — the four numbers a creator checks every morning. */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label={t('r1studio.dash.subscribers')}
              value={
                overview.subscribers === null
                  ? '—'
                  : formatNumber(overview.subscribers)
              }
              unavailableHint={
                overview.subscribers === null ? t('r1studio.dash.unavailableSubscribers') : undefined
              }
            />
            <MetricCard label={t('r1studio.dash.views')} value={formatNumber(overview.totalViews)} />
            <MetricCard
              label={t('r1studio.dash.eligibleViews')}
              value={formatNumber(overview.totalEligibleViews)}
            />
            <MetricCard label={t('r1studio.dash.likes')} value={formatNumber(overview.totalLikes)} />
          </div>

          {/* Status histogram */}
          <section aria-label={t('r1studio.dash.counts')}>
            <h2 className="mb-2 text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
              {t('r1studio.dash.counts')}
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {(
                [
                  ['draft', t('studio.status.draft')],
                  ['pending', t('studio.status.pending')],
                  ['approved', t('studio.status.approved')],
                  ['published', t('studio.status.published')],
                  ['rejected', t('studio.status.rejected')],
                  ['archived', t('studio.status.archived')],
                ] as const
              ).map(([key, label]) => (
                <Link
                  key={key}
                  href={`/teacher/r1tube/content?status=${key}`}
                  className="rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-3 shadow-[var(--shadow-low)] transition-colors hover:border-[var(--color-border-emphasized)]"
                >
                  <p className="text-[22px] font-semibold tabular-nums text-[var(--color-text-primary)]">
                    {overview.counts[key] ?? 0}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] uppercase tracking-[0.08em] text-[var(--color-text-secondary)]">
                    {label}
                  </p>
                </Link>
              ))}
            </div>
          </section>

          {/* Recent views chart — 28-day default, same series the analytics page uses. */}
          <section aria-label={t('r1studio.dash.views')}>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
                {t('r1studio.dash.views')}
              </h2>
              <Link
                href="/teacher/r1tube/analytics"
                className="text-[12px] font-medium text-[var(--color-accent)] hover:underline"
              >
                {t('r1studio.dash.viewAll')}
              </Link>
            </div>
            <DashboardChart />
          </section>

          {/* Recent uploads + top videos, side by side. */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section aria-label={t('r1studio.dash.recent')}>
              <div className="mb-1 flex items-center justify-between">
                <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
                  {t('r1studio.dash.recent')}
                </h2>
                <Link
                  href="/teacher/r1tube/content"
                  className="text-[12px] font-medium text-[var(--color-accent)] hover:underline"
                >
                  {t('r1studio.dash.viewAll')}
                </Link>
              </div>
              <ul>
                {overview.recentVideos.length === 0 ? (
                  <li className="border-t border-[var(--color-border)] py-4 text-[13px] text-[var(--color-text-disabled)]">
                    {t('r1studio.dash.noVideos.body')}
                  </li>
                ) : (
                  overview.recentVideos.map((v) => <VideoRow key={v.id} video={v} />)
                )}
              </ul>
            </section>

            <section aria-label={t('r1studio.dash.top')}>
              <h2 className="mb-1 text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
                {t('r1studio.dash.top')}
              </h2>
              <ul>
                {overview.topVideos.length === 0 ? (
                  <li className="border-t border-[var(--color-border)] py-4 text-[13px] text-[var(--color-text-disabled)]">
                    {t('r1studio.analytics.noData.body')}
                  </li>
                ) : (
                  overview.topVideos.map((v) => <VideoRow key={v.id} video={v} />)
                )}
              </ul>
            </section>
          </div>

          {/* Latest comments */}
          <section aria-label={t('r1studio.dash.latestComments')}>
            <div className="mb-1 flex items-center justify-between">
              <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
                {t('r1studio.dash.latestComments')}
              </h2>
              <Link
                href="/teacher/r1tube/comments"
                className="text-[12px] font-medium text-[var(--color-accent)] hover:underline"
              >
                {t('r1studio.dash.viewAll')}
              </Link>
            </div>
            <ul className="rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-card)] px-4 shadow-[var(--shadow-low)]">
              {overview.recentComments.length === 0 ? (
                <li className="py-4 text-[13px] text-[var(--color-text-disabled)]">{t('r1studio.dash.noComments')}</li>
              ) : (
                overview.recentComments.map((c) => <CommentRow key={c.id} comment={c} />)
              )}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

/**
 * The dashboard chart reuses the same 28-day series the analytics page shows,
 * but fetches only that slice — the overview endpoint deliberately does not
 * embed analytics, because a busy channel would make the dashboard heavy.
 */
function DashboardChart() {
  const { t, formatNumber } = useI18n();
  const [buckets, setBuckets] = useState<AnalyticsBucket[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch('/api/r1tube/studio/analytics?days=28', { credentials: 'same-origin' });
        if (!res.ok) throw new Error('load_failed');
        const data = await res.json();
        if (!cancelled) setBuckets(Array.isArray(data.daily) ? data.daily : []);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (failed) return null;

  const from = new Date();
  from.setUTCDate(from.getUTCDate() - 27);
  const series = fillDailySeries<AnalyticsBucket>(
    buckets ?? [],
    from.toISOString().slice(0, 10),
    new Date().toISOString().slice(0, 10),
    (day) => ({ day, views: 0, qualifiedViews: 0, watchSeconds: 0, uniqueViewers: 0 })
  );

  const total = series.reduce((sum, b) => sum + b.views, 0);

  return (
    <div className="rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-4 shadow-[var(--shadow-low)]">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
        {t('r1studio.analytics.viewsOverTime')} · {formatNumber(total)}
      </p>
      <ViewsChart
        points={series.map((b) => ({ day: b.day, value: b.views }))}
        formatValue={(v) => formatNumber(v)}
        label={t('r1studio.analytics.chartLabel')}
      />
    </div>
  );
}
