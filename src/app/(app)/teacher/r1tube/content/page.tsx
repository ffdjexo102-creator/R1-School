// ─── R1Tube Studio — Content ────────────────────────────────────────────────
// The creator's library: status tabs with live counts, search, media/access
// filters, five sort modes, pagination and bulk selection. Mutations (delete,
// submit) reuse the same endpoints the old single-screen studio used, so the
// server contracts are unchanged.

'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2, Pencil, Plus, Search, Trash2, Upload, Youtube } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { StudioHeader } from '@/components/r1tube/studio/StudioShell';
import { StatusBadge, ProcessingBadge } from '@/components/r1tube/studio/StatusBadge';
import { formatDuration } from '@/components/r1tube/studio/format';
import { R1Loading, R1Error, R1Empty } from '@/components/r1/R1';
import { formatMad } from '@/components/r1tube/VideoCard';
import { useI18n, type MessageKey } from '@/lib/i18n/provider';
import { iconTapTarget } from '@/lib/touch-targets';
import { MIN_PRICE_CENTS } from '@/lib/r1tube/constants';
import type { StudioVideo } from '@/lib/r1tube/types';

const PAGE_SIZE = 25;

type StatusFilter = 'all' | 'draft' | 'pending' | 'approved' | 'published' | 'rejected' | 'archived';
type MediaFilter = 'all' | 'hosted' | 'external';
type AccessFilter = 'all' | 'free' | 'paid';
type SortMode = 'recent' | 'oldest' | 'views' | 'title' | 'published';

const TAB_ORDER: readonly StatusFilter[] = [
  'all',
  'draft',
  'pending',
  'approved',
  'published',
  'rejected',
  'archived',
];

const TAB_LABELS: Record<StatusFilter, MessageKey> = {
  all: 'r1studio.content.all',
  draft: 'studio.status.draft',
  pending: 'studio.status.pending',
  approved: 'studio.status.approved',
  published: 'studio.status.published',
  rejected: 'studio.status.rejected',
  archived: 'studio.status.archived',
};

function readStatus(raw: string | null): StatusFilter {
  return (TAB_ORDER as readonly string[]).includes(raw ?? '') ? (raw as StatusFilter) : 'all';
}

export default function StudioContentPage() {
  const { t, formatNumber } = useI18n();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [videos, setVideos] = useState<StudioVideo[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const status = readStatus(searchParams.get('status'));
  const [q, setQ] = useState(searchParams.get('q') ?? '');
  const [mediaKind, setMediaKind] = useState<MediaFilter>('all');
  const [accessMode, setAccessMode] = useState<AccessFilter>('all');
  const [sort, setSort] = useState<SortMode>('recent');

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StudioVideo | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [importUrl, setImportUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [actionError, setActionError] = useState('');

  // Debounced copy of the search box — load() depends on this, so typing
  // always refetches even when page is already 1 (setPage(1) is a no-op then).
  const [qDebounced, setQDebounced] = useState(q);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      const term = qDebounced.trim();
      if (term) params.set('q', term);
      if (status !== 'all') params.set('status', status);
      if (mediaKind !== 'all') params.set('mediaKind', mediaKind);
      if (accessMode !== 'all') params.set('accessMode', accessMode);
      params.set('sort', sort);
      params.set('page', String(page));
      params.set('pageSize', String(PAGE_SIZE));
      const res = await fetch(`/api/r1tube/studio/videos?${params.toString()}`, {
        credentials: 'same-origin',
      });
      if (!res.ok) throw new Error('load_failed');
      const data = await res.json();
      setVideos(Array.isArray(data.videos) ? data.videos : []);
      setCounts(data.counts ?? {});
      setTotal(Number(data.total) || 0);
      setSelected(new Set());
    } catch {
      setError(t('r1studio.error'));
    } finally {
      setLoading(false);
    }
  }, [t, status, mediaKind, accessMode, sort, page, qDebounced]);

  useEffect(() => {
    void load();
  }, [load]);

  // Debounce typing into the search box.
  useEffect(() => {
    const handle = window.setTimeout(() => {
      setQDebounced((prev) => (prev === q ? prev : q));
    }, 300);
    return () => window.clearTimeout(handle);
  }, [q]);

  useEffect(() => {
    setPage(1);
  }, [qDebounced]);

  const setStatus = (next: StatusFilter) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === 'all') params.delete('status');
    else params.set('status', next);
    router.replace(`/teacher/r1tube/content?${params.toString()}`);
    setPage(1);
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allSelected = videos.length > 0 && videos.every((v) => selected.has(v.id));

  const toggleSelectAll = () => {
    setSelected(allSelected ? new Set() : new Set(videos.map((v) => v.id)));
  };

  const submitForReview = async (id: string) => {
    setBusyId(id);
    setActionError('');
    try {
      const res = await fetch(`/api/r1tube/videos/${id}/submit`, {
        method: 'POST',
        credentials: 'same-origin',
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setActionError(
          body.error === 'no_media' ? t('studio.action.uploadMedia') : t('r1studio.error')
        );
      }
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const bulkSubmit = async () => {
    if (bulkBusy || selected.size === 0) return;
    setBulkBusy(true);
    setActionError('');
    try {
      for (const id of selected) {
        const res = await fetch(`/api/r1tube/videos/${id}/submit`, {
          method: 'POST',
          credentials: 'same-origin',
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          setActionError(
            body.error === 'no_media' ? t('studio.action.uploadMedia') : t('r1studio.error')
          );
          break;
        }
      }
      await load();
    } finally {
      setBulkBusy(false);
    }
  };

  const bulkDelete = async () => {
    if (bulkBusy || selected.size === 0) return;
    setBulkBusy(true);
    setActionError('');
    try {
      for (const id of selected) {
        const res = await fetch(`/api/r1tube/videos/${id}`, {
          method: 'DELETE',
          credentials: 'same-origin',
        });
        if (!res.ok && res.status !== 404) {
          setActionError(t('studio.delete.failed'));
          break;
        }
      }
      await load();
    } finally {
      setBulkBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setActionError('');
    try {
      const res = await fetch(`/api/r1tube/videos/${deleteTarget.id}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (res.status === 409) {
        setActionError(t('studio.delete.failed'));
        setDeleteTarget(null);
        return;
      }
      if (!res.ok && res.status !== 404) {
        setActionError(t('studio.delete.failed'));
        setDeleteTarget(null);
        return;
      }
      setDeleteTarget(null);
      await load();
    } catch {
      setActionError(t('studio.delete.failed'));
    } finally {
      setDeleting(false);
    }
  };

  const importVideo = async () => {
    if (importing || !importUrl.trim()) return;
    setImporting(true);
    setActionError('');
    try {
      const res = await fetch('/api/r1tube/import', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ url: importUrl.trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(body.error ? String(body.error) : t('r1studio.error'));
        return;
      }
      setImportUrl('');
      await load();
    } catch {
      setActionError(t('r1studio.error'));
    } finally {
      setImporting(false);
    }
  };

  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);
  const hasFilters = q.trim() !== '' || mediaKind !== 'all' || accessMode !== 'all' || status !== 'all';

  const clearFilters = () => {
    setQ('');
    setMediaKind('all');
    setAccessMode('all');
    setSort('recent');
    setPage(1);
    router.replace('/teacher/r1tube/content');
  };

  return (
    <div className="space-y-6 pb-12">
      <StudioHeader
        title={t('r1studio.nav.content')}
        description={t('r1studio.content.lede')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/teacher/r1tube/upload">
              <Button size="sm" className="gap-1.5">
                <Plus className="h-3.5 w-3.5" aria-hidden />
                {t('studio.new')}
              </Button>
            </Link>
          </div>
        }
      />

      {/* Status tabs */}
      <div className="r1-tab-scroll flex gap-1 overflow-x-auto border-b border-[var(--color-border)] pb-px">
        {TAB_ORDER.map((key) => {
          const active = status === key;
          const count = key === 'all' ? (counts.all ?? 0) : (counts[key] ?? 0);
          return (
            <button
              key={key}
              onClick={() => setStatus(key)}
              aria-current={active ? 'page' : undefined}
              className={
                'flex shrink-0 items-center gap-1.5 rounded-t-[var(--radius-element,6px)] px-3 py-2 text-[12px] font-semibold uppercase tracking-[0.06em] transition-colors ' +
                (active
                  ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)]'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]')
              }
            >
              {t(TAB_LABELS[key])}
              <span
                className={
                  'rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ' +
                  (active
                    ? 'bg-[color-mix(in_srgb,var(--color-on-accent)_20%,transparent)] text-[var(--color-on-accent)]'
                    : 'bg-[var(--color-background-surface)] text-[var(--color-text-secondary)]')
                }
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search + filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-disabled)]"
            aria-hidden
          />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('r1studio.content.searchPlaceholder')}
            aria-label={t('r1studio.search')}
            className="h-9 ps-9"
          />
        </div>

        <Select
          size="sm"
          value={mediaKind}
          onChange={(e) => {
            setMediaKind(e.target.value as MediaFilter);
            setPage(1);
          }}
          aria-label={t('r1studio.content.media')}
          className="h-9 min-w-[130px] w-auto"
        >
          <option value="all">{t('r1studio.content.mediaAll')}</option>
          <option value="hosted">{t('r1studio.content.mediaHosted')}</option>
          <option value="external">{t('r1studio.content.mediaExternal')}</option>
        </Select>

        <Select
          size="sm"
          value={accessMode}
          onChange={(e) => {
            setAccessMode(e.target.value as AccessFilter);
            setPage(1);
          }}
          aria-label={t('r1studio.content.access')}
          className="h-9 min-w-[130px] w-auto"
        >
          <option value="all">{t('r1studio.content.access')}</option>
          <option value="free">{t('studio.access.free')}</option>
          <option value="paid">{t('studio.access.paid')}</option>
        </Select>

        <Select
          size="sm"
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as SortMode);
            setPage(1);
          }}
          aria-label={t('r1studio.content.sort')}
          className="h-9 min-w-[140px] w-auto"
        >
          <option value="recent">{t('r1studio.content.sortRecent')}</option>
          <option value="oldest">{t('r1studio.content.sortOldest')}</option>
          <option value="views">{t('r1studio.content.sortViews')}</option>
          <option value="title">{t('r1studio.content.sortTitle')}</option>
          <option value="published">{t('r1studio.content.sortPublished')}</option>
        </Select>

        {hasFilters && (
          <Button size="sm" variant="ghost" onClick={clearFilters}>
            {t('r1studio.clearFilters')}
          </Button>
        )}
      </div>

      {/* Bulk bar */}
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-element,8px)] border border-[var(--color-accent)] bg-[var(--color-accent-muted)] px-3 py-2">
          <span className="text-[12px] font-medium text-[var(--color-text-primary)]">
            {t('r1studio.content.selected', { count: String(selected.size) })}
          </span>
          <div className="r1-list-actions flex gap-2 sm:flex-row">
            <Button size="sm" variant="secondary" disabled={bulkBusy} onClick={() => void bulkSubmit()}>
              {t('r1studio.content.bulkSubmit')}
            </Button>
            <Button size="sm" variant="destructive" disabled={bulkBusy} onClick={() => void bulkDelete()}>
              {t('r1studio.content.bulkDelete')}
            </Button>
          </div>
        </div>
      )}

      {/* Import row */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          value={importUrl}
          onChange={(e) => setImportUrl(e.target.value)}
          placeholder="https://www.youtube.com/watch?v=…"
          aria-label={t('studio.import')}
          className="h-9 flex-1"
        />
        <Button size="sm" onClick={() => void importVideo()} disabled={importing || !importUrl.trim()} className="gap-1.5">
          {importing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          ) : (
            <Youtube className="h-3.5 w-3.5" aria-hidden />
          )}
          {t('studio.import')}
        </Button>
      </div>

      {actionError && (
        <p className="text-xs text-[var(--color-error)]" role="alert">
          {actionError}
        </p>
      )}

      {/* Table */}
      {loading ? (
        <R1Loading label={t('r1studio.loading')} rows={6} />
      ) : error ? (
        <R1Error message={error} onRetry={() => void load()} />
      ) : videos.length === 0 ? (
        hasFilters ? (
          <R1Empty
            title={t('r1studio.noResults.title')}
            body={t('r1studio.noResults.body')}
            action={
              <Button size="sm" variant="secondary" onClick={clearFilters}>
                {t('r1studio.clearFilters')}
              </Button>
            }
          />
        ) : (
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
        )
      ) : (
        <>
          <div className="r1-table-scroll overflow-x-auto rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-card)] shadow-[var(--shadow-low)]">
            <table className="w-full min-w-[720px] text-start text-[13px]">
              <thead>
                <tr className="border-b border-[var(--color-border)] text-[10px] uppercase tracking-[0.1em] text-[var(--color-text-disabled)]">
                  <th scope="col" className="w-10 px-3 py-2.5">
                    <span className="flex min-h-[44px] min-w-[44px] items-center justify-center">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={toggleSelectAll}
                        aria-label={t('r1studio.content.selectAll')}
                        className="h-5 w-5 accent-[var(--color-accent)]"
                      />
                    </span>
                  </th>
                  <th scope="col" className="px-3 py-2.5">{t('r1studio.content.media')}</th>
                  <th scope="col" className="px-3 py-2.5">{t('studio.field.title')}</th>
                  <th scope="col" className="px-3 py-2.5">{t('r1studio.content.duration')}</th>
                  <th scope="col" className="px-3 py-2.5">{t('studio.stats.views')}</th>
                  <th scope="col" className="px-3 py-2.5">{t('r1studio.content.access')}</th>
                  <th scope="col" className="px-3 py-2.5">{t('r1studio.form.visibility')}</th>
                  <th scope="col" className="px-3 py-2.5 text-end">{t('studio.title')}</th>
                </tr>
              </thead>
              <tbody>
                {videos.map((v) => {
                  const checked = selected.has(v.id);
                  return (
                    <tr
                      key={v.id}
                      className={
                        'border-b border-[var(--color-border)] last:border-b-0 ' +
                        (checked ? 'bg-[var(--color-accent-muted)]' : '')
                      }
                    >
                      <td className="px-3 py-3">
                        <span className="flex min-h-[44px] min-w-[44px] items-center justify-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelect(v.id)}
                            aria-label={t('r1studio.content.selectRow', { title: v.title })}
                            className="h-5 w-5 accent-[var(--color-accent)]"
                          />
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          {v.mediaKind === 'external' ? (
                            <Badge variant="outline" className="gap-1">
                              <Youtube className="h-3 w-3" aria-hidden />
                              YT
                            </Badge>
                          ) : (
                            <Badge variant="secondary">{t('r1studio.content.mediaHosted')}</Badge>
                          )}
                          <ProcessingBadge state={v.processingState} />
                        </div>
                      </td>
                      <td className="max-w-[280px] px-3 py-3">
                        <Link
                          href={`/teacher/r1tube/content/${v.id}`}
                          className="block truncate font-medium text-[var(--color-text-primary)] hover:text-[var(--color-accent)]"
                        >
                          {v.title}
                        </Link>
                        <p className="mt-0.5 truncate text-[11px] text-[var(--color-text-disabled)]">
                          {v.publishedAt
                            ? t('r1studio.content.publishedOn', {
                                date: new Date(v.publishedAt).toLocaleDateString(),
                              })
                            : t('r1studio.content.notPublished')}
                        </p>
                        {v.status === 'rejected' && v.rejectionReason && (
                          <p className="mt-0.5 text-[11px] text-[var(--color-error)]">
                            {t('r1studio.content.rejection', { reason: v.rejectionReason })}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 tabular-nums text-[var(--color-text-secondary)]">
                        {formatDuration(v.durationSeconds) ?? t('r1studio.content.noDuration')}
                      </td>
                      <td className="px-3 py-3 tabular-nums text-[var(--color-text-secondary)]">{formatNumber(v.viewCount)}</td>
                      <td className="px-3 py-3">
                        {v.accessMode === 'paid' ? (
                          <span className="font-medium text-[var(--color-text-primary)]">
                            {formatMad(v.priceCents || MIN_PRICE_CENTS)}
                          </span>
                        ) : (
                          <span className="text-[var(--color-text-secondary)]">{t('studio.access.free')}</span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge status={v.status} />
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center justify-end gap-1">
                          {(v.status === 'draft' || v.status === 'rejected' || v.status === 'approved') && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busyId === v.id}
                              onClick={() => void submitForReview(v.id)}
                            >
                              {busyId === v.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                              ) : null}
                              {t('studio.action.submit')}
                            </Button>
                          )}
                          {v.status === 'published' && (
                            <Link href={`/r1tube/${v.id}`}>
                              <Button size="sm" variant="ghost">
                                {t('r1studio.content.watch')}
                              </Button>
                            </Link>
                          )}
                          <Link href={`/teacher/r1tube/content/${v.id}`}>
                            <Button size="sm" variant="ghost" className="gap-1">
                              <Pencil className="h-3.5 w-3.5" aria-hidden />
                              {t('r1studio.content.edit')}
                            </Button>
                          </Link>
                          <button
                            onClick={() => setDeleteTarget(v)}
                            disabled={busyId === v.id}
                            aria-label={t('r1studio.content.delete')}
                            className={iconTapTarget('rounded p-1 text-[var(--color-text-disabled)] transition-colors hover:bg-[var(--color-error-muted)] hover:text-[var(--color-error)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] disabled:opacity-40')}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[12px] tabular-nums text-[var(--color-text-secondary)]">
              {t('r1studio.content.rowsShown', {
                from: String(from),
                to: String(to),
                total: String(total),
              })}
            </p>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                {t('r1studio.prev')}
              </Button>
              <span className="text-[12px] tabular-nums text-[var(--color-text-secondary)]">
                {t('r1studio.page', { page: String(page) })}
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={to >= total}
                onClick={() => setPage((p) => p + 1)}
              >
                {t('r1studio.next')}
              </Button>
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title={t('studio.delete.title')}
        message={t('studio.delete.body')}
        confirmLabel={t('studio.delete.confirm')}
        destructive
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
