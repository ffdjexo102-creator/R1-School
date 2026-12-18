// ─── R1Tube Studio — Analytics ──────────────────────────────────────────────
// Real view-event aggregates for the creator's own channel. Fixed windows only
// (7/28/90/365 days) so the API can bound every query. The comparison baseline
// comes from the server's `previous` window — when it is null the metric cards
// show a dash instead of inventing +0 %.

'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { StudioHeader } from '@/components/r1tube/studio/StudioShell';
import { MetricCard } from '@/components/r1tube/studio/MetricCard';
import { ViewsChart } from '@/components/r1tube/studio/ViewsChart';
import {
  fillDailySeries,
  formatPercentDelta,
  formatWatchTime,
  percentChange,
} from '@/components/r1tube/studio/format';
import { R1Loading, R1Error, R1Empty } from '@/components/r1/R1';
import { Select } from '@/components/ui/select';
import { useI18n } from '@/lib/i18n/provider';
import type { AnalyticsBucket, StudioAnalytics } from '@/lib/r1tube/types';

const RANGES = [7, 28, 90, 365] as const;
type Range = (typeof RANGES)[number];

const RANGE_LABELS: Record<Range, 'r1studio.analytics.range7' | 'r1studio.analytics.range28' | 'r1studio.analytics.range90' | 'r1studio.analytics.range365'> = {
  7: 'r1studio.analytics.range7',
  28: 'r1studio.analytics.range28',
  90: 'r1studio.analytics.range90',
  365: 'r1studio.analytics.range365',
};

function emptyBucket(day: string): AnalyticsBucket {
  return { day, views: 0, qualifiedViews: 0, watchSeconds: 0, uniqueViewers: 0 };
}

export default function StudioAnalyticsPage() {
  const { t, formatNumber } = useI18n();
  const [days, setDays] = useState<Range>(28);
  const [videoId, setVideoId] = useState('');
  const [data, setData] = useState<StudioAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ days: String(days) });
      if (videoId) params.set('videoId', videoId);
      const res = await fetch(`/api/r1tube/studio/analytics?${params.toString()}`, {
        credentials: 'same-origin',
      });
      if (!res.ok) throw new Error('load_failed');
      setData(await res.json());
    } catch {
      setError(t('r1studio.error'));
    } finally {
      setLoading(false);
    }
  }, [days, videoId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const series = useMemo(() => {
    if (!data) return [];
    return fillDailySeries<AnalyticsBucket>(data.daily, data.from, data.to, emptyBucket);
  }, [data]);

  const deltas = useMemo(() => {
    if (!data?.previous) {
      return { views: null, qualified: null, watch: null, unique: null } as const;
    }
    const p = data.previous.totals;
    return {
      views: percentChange(data.totals.views, p.views),
      qualified: percentChange(data.totals.qualifiedViews, p.qualifiedViews),
      watch: percentChange(data.totals.watchSeconds, p.watchSeconds),
      unique: percentChange(data.totals.uniqueViewers, p.uniqueViewers),
    } as const;
  }, [data]);

  const videosSorted = useMemo(
    () => [...(data?.videos ?? [])].sort((a, b) => b.views - a.views),
    [data]
  );

  // Titles for the breakdown — the analytics RPC returns ids only, so the
  // titles are resolved from the creator's own library in one extra request.
  const [titles, setTitles] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch('/api/r1tube/studio/videos?pageSize=100&sort=recent', {
          credentials: 'same-origin',
        });
        if (!res.ok) return;
        const body = await res.json();
        if (cancelled || !Array.isArray(body.videos)) return;
        setTitles(new Map(body.videos.map((v: { id: string; title: string }) => [v.id, v.title])));
      } catch {
        // Titles are cosmetic; the ids still identify the rows.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const noData = data !== null && data.totals.views === 0 && series.every((b) => b.views === 0);

  return (
    <div className="space-y-6 pb-12">
      {/* The range group wraps on a phone: four localized labels ("7 derniers
          jours") otherwise squeeze to two lines each inside a 44px-tall box. */}
      <StudioHeader
        title={t('r1studio.nav.analytics')}
        description={t('r1studio.analytics.lede')}
        actions={
          <div className="flex flex-wrap gap-1" role="group" aria-label={t('r1studio.analytics.range')}>
            {RANGES.map((r) => (
              <button
                key={r}
                onClick={() => setDays(r)}
                aria-pressed={days === r}
                className={
                  'rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors ' +
                  (days === r
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)]'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]')
                }
              >
                {t(RANGE_LABELS[r])}
              </button>
            ))}
          </div>
        }
      />

      {loading ? (
        <R1Loading label={t('r1studio.loading')} rows={6} />
      ) : error ? (
        <R1Error message={error} onRetry={() => void load()} />
      ) : !data ? (
        <R1Error message={t('r1studio.error')} onRetry={() => void load()} />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label={t('r1studio.dash.views')}
              value={formatNumber(data.totals.views)}
              delta={deltas.views}
              unavailableHint={t('r1studio.analytics.noBaseline')}
            />
            <MetricCard
              label={t('r1studio.analytics.qualifiedViews')}
              value={formatNumber(data.totals.qualifiedViews)}
              delta={deltas.qualified}
              unavailableHint={t('r1studio.analytics.noBaseline')}
            />
            <MetricCard
              label={t('r1studio.analytics.watchTime')}
              value={formatWatchTime(data.totals.watchSeconds)}
              delta={deltas.watch}
              unavailableHint={t('r1studio.analytics.noBaseline')}
            />
            <MetricCard
              label={t('r1studio.analytics.uniqueViewers')}
              value={formatNumber(data.totals.uniqueViewers)}
              delta={deltas.unique}
              unavailableHint={t('r1studio.analytics.noBaseline')}
            />
          </div>

          <section
            aria-label={t('r1studio.analytics.viewsOverTime')}
            className="rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-4 shadow-[var(--shadow-low)]"
          >
            <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
              {t('r1studio.analytics.viewsOverTime')}
            </h2>
            {noData ? (
              <R1Empty title={t('r1studio.analytics.noData.title')} body={t('r1studio.analytics.noData.body')} />
            ) : (
              <ViewsChart
                points={series.map((b) => ({ day: b.day, value: b.views }))}
                formatValue={(v) => formatNumber(v)}
                label={t('r1studio.analytics.chartLabel')}
              />
            )}
          </section>

          <section aria-label={t('r1studio.analytics.topVideos')}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
                {t('r1studio.analytics.topVideos')}
              </h2>
              <div className="flex items-center gap-2 text-[12px] text-[var(--color-text-secondary)]">
                <span>{t('r1studio.analytics.videoFilter')}</span>
                <Select
                  size="sm"
                  value={videoId}
                  onChange={(e) => setVideoId(e.target.value)}
                  aria-label={t('r1studio.analytics.videoFilter')}
                  className="max-w-[220px]"
                >
                  <option value="">{t('r1studio.analytics.allVideos')}</option>
                  {[...titles.entries()].map(([vid, title]) => (
                    <option key={vid} value={vid}>
                      {title}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {videosSorted.length === 0 ? (
              <R1Empty title={t('r1studio.analytics.noData.title')} body={t('r1studio.analytics.noData.body')} />
            ) : (
              <div className="r1-table-scroll overflow-x-auto rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-card)] shadow-[var(--shadow-low)]">
                <table className="w-full min-w-[640px] text-[13px]">
                  <thead>
                    <tr className="border-b border-[var(--color-border)] text-[10px] uppercase tracking-[0.1em] text-[var(--color-text-disabled)]">
                      <th scope="col" className="px-3 py-2.5 text-start">{t('studio.field.title')}</th>
                      <th scope="col" className="px-3 py-2.5 text-end">{t('r1studio.dash.views')}</th>
                      <th scope="col" className="px-3 py-2.5 text-end">
                        {t('r1studio.analytics.qualifiedViews')}
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-end">
                        {t('r1studio.analytics.watchTime')}
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-end">
                        {t('r1studio.analytics.uniqueViewers')}
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-end">
                        {t('r1studio.analytics.vsPrevious')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {videosSorted.map((v) => {
                      // Per-video baseline is not returned by the RPC; the
                      // column shows the channel-level delta context only.
                      const delta = deltas.views;
                      return (
                        <tr
                          key={v.videoId}
                          className="border-b border-[var(--color-border)] last:border-b-0"
                        >
                          <td className="max-w-[280px] px-3 py-2.5">
                            <Link
                              href={`/teacher/r1tube/content/${v.videoId}`}
                              className="block truncate font-medium text-[var(--color-text-primary)] hover:text-[var(--color-accent)]"
                            >
                              {titles.get(v.videoId) ?? v.videoId.slice(0, 8)}
                            </Link>
                          </td>
                          <td className="px-3 py-2.5 text-end tabular-nums">{formatNumber(v.views)}</td>
                          <td className="px-3 py-2.5 text-end tabular-nums">
                            {formatNumber(v.qualifiedViews)}
                          </td>
                          <td className="px-3 py-2.5 text-end tabular-nums">
                            {formatWatchTime(v.watchSeconds)}
                          </td>
                          <td className="px-3 py-2.5 text-end tabular-nums">
                            {formatNumber(v.uniqueViewers)}
                          </td>
                          <td className="px-3 py-2.5 text-end tabular-nums text-[var(--color-text-secondary)]">
                            {formatPercentDelta(delta) ?? '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <p className="text-[11px] leading-relaxed text-[var(--color-text-disabled)]">
            {t('r1studio.analytics.qualificationNote')}
            <br />
            {t('r1studio.analytics.earningsNote')}{' '}
            <Link href="/teacher/r1tube/settings" className="inline-block py-2 font-medium text-[var(--color-accent)] hover:underline">
              {t('r1studio.nav.settings')}
            </Link>
          </p>

          {data.previous && (
            <p className="text-[11px] tabular-nums text-[var(--color-text-disabled)]">
              {t('r1studio.analytics.vsPrevious')}: {data.previous.from} → {data.previous.to} ·{' '}
              {formatWatchTime(data.previous.totals.watchSeconds)}
            </p>
          )}
        </>
      )}
    </div>
  );
}
