// ─── R1Tube Studio — Comments ───────────────────────────────────────────────
// Everything said under the creator's own videos. Search, newest/oldest sort,
// optional single-video filter (deep-linked via ?video=) and pagination.
// Deletion goes through the shared comment DELETE route, which re-checks
// author / video-owner / admin server-side.

'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Loader2, MessageSquare, Search, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { StudioHeader } from '@/components/r1tube/studio/StudioShell';
import { R1Loading, R1Error, R1Empty } from '@/components/r1/R1';
import { useI18n } from '@/lib/i18n/provider';
import { iconTapTarget } from '@/lib/touch-targets';

const PAGE_SIZE = 25;

interface CommentEntry {
  id: string;
  videoId: string;
  videoTitle: string;
  body: string;
  createdAt: string;
  authorId: string;
  authorName: string | null;
}

export default function StudioCommentsPage() {
  const { t, formatNumber } = useI18n();
  const searchParams = useSearchParams();

  const [comments, setComments] = useState<CommentEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const [videoId, setVideoId] = useState(searchParams.get('video') ?? '');

  const [deleteTarget, setDeleteTarget] = useState<CommentEntry | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState('');

  const qRef = useRef(q);
  qRef.current = q;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      const term = qRef.current.trim();
      if (term) params.set('q', term);
      if (videoId) params.set('videoId', videoId);
      params.set('sort', sort);
      params.set('page', String(page));
      params.set('pageSize', String(PAGE_SIZE));
      const res = await fetch(`/api/r1tube/studio/comments?${params.toString()}`, {
        credentials: 'same-origin',
      });
      if (!res.ok) throw new Error('load_failed');
      const data = await res.json();
      setComments(Array.isArray(data.comments) ? data.comments : []);
      setTotal(Number(data.total) || 0);
    } catch {
      setError(t('r1studio.error'));
    } finally {
      setLoading(false);
    }
  }, [t, videoId, sort, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      if (qRef.current !== q) setPage(1);
    }, 300);
    return () => window.clearTimeout(handle);
  }, [q]);

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setActionError('');
    try {
      const res = await fetch(`/api/r1tube/comments/${deleteTarget.id}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (!res.ok && res.status !== 404) {
        setActionError(t('r1studio.error'));
        setDeleteTarget(null);
        return;
      }
      setDeleteTarget(null);
      await load();
    } catch {
      setActionError(t('r1studio.error'));
    } finally {
      setDeleting(false);
    }
  };

  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);

  return (
    <div className="space-y-6 pb-12">
      <StudioHeader title={t('r1studio.nav.comments')} description={t('r1studio.comments.lede')} />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-text-disabled)]"
            aria-hidden
          />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('r1studio.comments.searchPlaceholder')}
            aria-label={t('r1studio.search')}
            className="h-9 ps-9"
          />
        </div>
        <Select
          size="sm"
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as 'newest' | 'oldest');
            setPage(1);
          }}
          aria-label={t('r1studio.content.sort')}
          className="h-9 min-w-[140px] w-auto"
        >
          <option value="newest">{t('r1studio.comments.sortNewest')}</option>
          <option value="oldest">{t('r1studio.comments.sortOldest')}</option>
        </Select>
        {videoId && (
          <button
            onClick={() => {
              setVideoId('');
              setPage(1);
            }}
            className="rounded-[var(--radius-element,6px)] border border-[var(--color-border-control)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
          >
            {t('r1studio.analytics.allVideos')} ×
          </button>
        )}
      </div>

      {actionError && (
        <p className="text-xs text-[var(--color-error)]" role="alert">
          {actionError}
        </p>
      )}

      {loading ? (
        <R1Loading label={t('r1studio.loading')} rows={5} />
      ) : error ? (
        <R1Error message={error} onRetry={() => void load()} />
      ) : comments.length === 0 ? (
        <R1Empty title={t('r1studio.comments.empty')} body={t('r1studio.comments.emptyBody')} />
      ) : (
        <>
          <ul className="divide-y divide-[var(--color-border)] rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-card)] shadow-[var(--shadow-low)]">
            {comments.map((c) => (
              <li key={c.id} className="flex items-start gap-3 px-4 py-3.5">
                <MessageSquare className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--color-text-disabled)]" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-[13px] leading-relaxed text-[var(--color-text-primary)]">{c.body}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-[var(--color-text-disabled)]">
                    <span className="font-medium text-[var(--color-text-secondary)]">
                      {c.authorName ?? '—'}
                    </span>
                    <span>·</span>
                    <span className="tabular-nums">{new Date(c.createdAt).toLocaleString()}</span>
                    <span>·</span>
                    <Link
                      href={`/teacher/r1tube/content/${c.videoId}`}
                      className="truncate font-medium text-[var(--color-accent)] hover:underline"
                    >
                      {c.videoTitle || c.videoId.slice(0, 8)}
                    </Link>
                  </p>
                </div>
                <button
                  onClick={() => setDeleteTarget(c)}
                  aria-label={t('r1studio.comments.delete')}
                  className={iconTapTarget('shrink-0 rounded p-1 text-[var(--color-text-disabled)] transition-colors hover:bg-[var(--color-error-muted)] hover:text-[var(--color-error)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]')}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[12px] tabular-nums text-[var(--color-text-secondary)]">
              {t('r1studio.content.rowsShown', {
                from: String(from),
                to: String(to),
                total: formatNumber(total),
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
        title={t('r1studio.comments.deleteTitle')}
        message={t('r1studio.comments.deleteBody')}
        confirmLabel={t('r1studio.comments.delete')}
        destructive
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
