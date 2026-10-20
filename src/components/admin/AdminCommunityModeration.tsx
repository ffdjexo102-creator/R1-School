'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  EyeOff,
  Eye,
  Loader2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { R1Section, R1Empty, R1Loading, R1Error } from '@/components/r1/R1';
import {
  getAllReports,
  getReportTargetPreviews,
  resolveReportAsAdmin,
  setCommentHidden,
  setPostHidden,
  type ReportRow,
  type ReportTargetPreview,
} from '@/lib/community/api';
import { formatRelative } from '@/lib/community/format';
import { useI18n } from '@/lib/i18n/provider';

const STATUS_META: Record<
  ReportRow['status'],
  { label: string; variant: 'warning' | 'ai' | 'success' | 'secondary' }
> = {
  pending: { label: 'Open', variant: 'warning' },
  under_review: { label: 'Under Review', variant: 'ai' },
  resolved: { label: 'Resolved', variant: 'success' },
  dismissed: { label: 'Dismissed', variant: 'secondary' },
};

type Filter = 'all' | 'open' | ReportRow['status'];

/**
 * Community moderation for admins: reported posts and comments with reason,
 * content preview, reporter and timestamps. Status transitions run through
 * the admin-only resolve_report RPC — every action is auditable.
 */
export default function AdminCommunityModeration() {
  const { t, locale } = useI18n();
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [previews, setPreviews] = useState<Map<string, ReportTargetPreview>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyKey, setBusyKey] = useState('');
  const [filter, setFilter] = useState<Filter>('open');
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await getAllReports();
      setReports(rows);
      setPreviews(await getReportTargetPreviews(rows));
    } catch {
      setError('Could not load reports. Admin role is required to view this queue.');
      setReports([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(
    () => ({
      all: reports.length,
      open: reports.filter((r) => r.status === 'pending').length + reports.filter((r) => r.status === 'under_review').length,
      pending: reports.filter((r) => r.status === 'pending').length,
      under_review: reports.filter((r) => r.status === 'under_review').length,
      resolved: reports.filter((r) => r.status === 'resolved').length,
      dismissed: reports.filter((r) => r.status === 'dismissed').length,
    }),
    [reports],
  );

  const visible = useMemo(() => {
    if (filter === 'all') return reports;
    if (filter === 'open') return reports.filter((r) => r.status === 'pending' || r.status === 'under_review');
    return reports.filter((r) => r.status === filter);
  }, [reports, filter]);

  const act = async (key: string, fn: () => Promise<void>) => {
    setBusyKey(key);
    setError('');
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed.');
    } finally {
      setBusyKey('');
      setNoteFor(null);
      setNoteDraft('');
    }
  };

  const setStatus = (report: ReportRow, status: 'under_review' | 'resolved' | 'dismissed') =>
    act(`${report.id}:${status}`, async () => {
      await resolveReportAsAdmin(report.id, status, noteFor === report.id ? noteDraft.trim() : '');
    });

  const toggleContentVisibility = (report: ReportRow) =>
    act(`${report.id}:hide`, async () => {
      const preview = previews.get(report.target_id);
      if (!preview) throw new Error('The reported content no longer exists.');
      if (preview.kind === 'post') {
        await setPostHidden(report.target_id, !preview.is_hidden);
      } else {
        await setCommentHidden(report.target_id, !preview.is_hidden);
      }
    });

  return (
    <R1Section
      label="Reported content"
      hint={`${visible.length} reports`}
      action={
        <div role="group" aria-label="Filter reports by status" className="flex items-center gap-1.5 flex-wrap">
          {(['open', 'resolved', 'dismissed'] as Filter[]).map((f) => (
            <Button
              key={f}
              size="sm"
              variant={filter === f ? 'default' : 'outline'}
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className="h-8 text-[11px] capitalize"
            >
              {f === 'open' ? `Open (${counts.open})` : `${f} (${counts[f]})`}
            </Button>
          ))}
        </div>
      }
    >
      <p className="mt-2 text-xs leading-relaxed text-slate-500">
        Review community reports. Resolving or dismissing notifies the reporter.
      </p>
        {error && <R1Error message={error} />}

        {loading ? (
          <R1Loading label="Loading reports" rows={3} />
        ) : visible.length === 0 ? (
          <R1Empty
            title="No reports to review."
            body={filter === 'open' ? 'When students report posts or comments, they appear here.' : 'Nothing recorded with this status yet.'}
          />
        ) : (
          <ol className="mt-1">
          {visible.map((r, i) => {
            const preview = previews.get(r.target_id);
            const meta = STATUS_META[r.status];
            const busy = (k: string) => busyKey === `${r.id}:${k}`;
            const isOpen = r.status === 'pending' || r.status === 'under_review';
            return (
              <li key={r.id} className="border-t border-slate-200 py-4 last:border-b dark:border-slate-800">
                <div className="space-y-3">
                <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                      {meta.label} · {preview?.kind === 'comment' ? 'Comment' : preview?.missing ? 'Deleted content' : 'Post'}
                    </p>
                    <p className="text-[11px] tabular-nums text-slate-400">
                      Reported by <span className="font-semibold text-slate-600 dark:text-slate-300">{r.reporter_name || 'Unknown'}</span>
                      {' · '}
                      <time dateTime={r.created_at}>{formatRelative(r.created_at, locale, t)}</time>
                    </p>
                  </div>
                  {isOpen && (
                    <div className="flex flex-wrap items-center gap-1.5 r1-list-actions">
                      {r.status === 'pending' && (
                        <Button size="sm" variant="outline" className="h-7 text-[11px] font-semibold min-h-[44px]" disabled={busy('under_review')} onClick={() => setStatus(r, 'under_review')}>
                          {busy('under_review') && <Loader2 className="h-3 w-3 animate-spin mr-1" />} Under review
                        </Button>
                      )}
                      <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px] font-semibold min-h-[44px]" disabled={busy('hide')} onClick={() => toggleContentVisibility(r)}>
                        {busy('hide') ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : preview?.is_hidden ? (
                          <>
                            <Eye className="h-3 w-3" /> Restore content
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-3 w-3" /> Hide content
                          </>
                        )}
                      </Button>
                      {noteFor === r.id ? (
                        <span className="flex items-center gap-1.5">
                          <Input
                            autoFocus
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder="Moderator note (internal)"
                            aria-label="Moderator note"
                            className="h-8 w-44 text-[11px] min-h-[44px]"
                          />
                          <Button size="sm" className="h-7 text-[11px] font-semibold min-h-[44px]" disabled={busy('resolve')} onClick={() => setStatus(r, 'resolved')}>
                            Confirm
                          </Button>
                          <Button size="sm" variant="ghost" className="h-7 text-[11px] min-h-[44px]" onClick={() => { setNoteFor(null); setNoteDraft(''); }}>
                            Cancel
                          </Button>
                        </span>
                      ) : (
                        <>
                          <Button size="sm" className="h-7 text-[11px] font-semibold min-h-[44px]" disabled={busy('resolve')} onClick={() => setNoteFor(r.id)}>
                            Resolve…
                          </Button>
                          <Button size="sm" variant="ghost" className="h-7 text-[11px] text-slate-500 min-h-[44px]" disabled={busy('dismiss')} onClick={() => setStatus(r, 'dismissed')}>
                            Dismiss
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </header>

                {/* Content preview */}
                <blockquote className="border-l-2 border-slate-200 pl-3 dark:border-slate-700">
                  {preview?.missing ? (
                    <p className="text-xs italic text-slate-400">This content was deleted by its author.</p>
                  ) : (
                    <p className="line-clamp-4 whitespace-pre-line text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      {preview?.excerpt}
                    </p>
                  )}
                  <footer className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                    <span>by {preview?.author_name || 'Unknown'}</span>
                    {preview?.is_hidden && <span className="font-semibold">· hidden</span>}
                    {!preview?.missing && preview?.kind === 'post' && (
                      <Link href={`/community/${preview.id}`} className="font-semibold text-slate-900 underline-offset-4 hover:underline dark:text-slate-100">
                        View in context
                      </Link>
                    )}
                    {!preview?.missing && preview?.kind === 'comment' && preview.post_id && (
                      <Link href={`/community/${preview.post_id}`} className="font-semibold text-slate-900 underline-offset-4 hover:underline dark:text-slate-100">
                        View discussion
                      </Link>
                    )}
                  </footer>
                </blockquote>

                {/* Reason */}
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  <span className="font-bold">Reason: </span>
                  {r.reason}
                </p>
                {r.admin_note && (
                  <p className="text-[11px] italic text-slate-400">Note: {r.admin_note}</p>
                )}
                {r.resolved_at && (
                  <p className="text-[11px] tabular-nums text-slate-400">Closed {formatRelative(r.resolved_at, locale, t)}</p>
                )}
                </div>
              </li>
            );
          })}
          </ol>
        )}
    </R1Section>
  );
}
