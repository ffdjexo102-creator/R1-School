'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  EyeOff,
  Eye,
  Flag,
  Loader2,
  MessageSquare,
  Search,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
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
    <Card className="dark:bg-slate-900 dark:border-slate-800">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Flag className="h-5 w-5 text-amber-500" /> Reported content
            </CardTitle>
            <CardDescription className="dark:text-slate-400 mt-1">
              Review community reports. Resolving or dismissing notifies the reporter.
            </CardDescription>
          </div>
          {/* Status filter */}
          <div role="group" aria-label="Filter reports by status" className="flex items-center gap-1.5 flex-wrap">
            {(['open', 'resolved', 'dismissed'] as Filter[]).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={cn(
                  'rounded-lg border px-2.5 py-1 text-[11px] font-semibold capitalize transition-colors',
                  filter === f
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400',
                )}
              >
                {f === 'open' ? `Open (${counts.open})` : `${f} (${counts[f]})`}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <p role="alert" className="flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400">
            <AlertTriangle className="h-3.5 w-3.5" /> {error}
          </p>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-12 text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading reports…
          </div>
        ) : visible.length === 0 ? (
          <div className="text-center py-12 space-y-2">
            <CheckCircle2 className="h-8 w-8 text-emerald-500/70 mx-auto" aria-hidden />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">No reports to review</p>
            <p className="text-xs text-slate-400">
              {filter === 'open' ? 'When students report posts or comments, they appear here.' : 'Nothing recorded with this status yet.'}
            </p>
          </div>
        ) : (
          visible.map((r) => {
            const preview = previews.get(r.target_id);
            const meta = STATUS_META[r.status];
            const busy = (k: string) => busyKey === `${r.id}:${k}`;
            const isOpen = r.status === 'pending' || r.status === 'under_review';
            return (
              <article key={r.id} className="rounded-xl border border-slate-100 dark:border-slate-800 p-4 space-y-3">
                <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant={meta.variant} className="text-[10px]">{meta.label}</Badge>
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        {preview?.kind === 'comment' ? <MessageSquare className="h-3 w-3" /> : <Search className="h-3 w-3" />}
                        {preview?.kind === 'comment' ? 'Comment' : preview?.missing ? 'Deleted content' : 'Post'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Reported by <span className="font-semibold text-slate-600 dark:text-slate-300">{r.reporter_name || 'Unknown'}</span>
                      {' · '}
                      <time dateTime={r.created_at}>{formatRelative(r.created_at)}</time>
                    </p>
                  </div>
                  {isOpen && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {r.status === 'pending' && (
                        <Button size="sm" variant="outline" className="h-7 text-[11px] font-semibold" disabled={busy('under_review')} onClick={() => setStatus(r, 'under_review')}>
                          {busy('under_review') && <Loader2 className="h-3 w-3 animate-spin mr-1" />} Under review
                        </Button>
                      )}
                      <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px] font-semibold" disabled={busy('hide')} onClick={() => toggleContentVisibility(r)}>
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
                          <input
                            autoFocus
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder="Moderator note (internal)"
                            aria-label="Moderator note"
                            className="h-7 w-44 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-[11px]"
                          />
                          <Button size="sm" className="h-7 text-[11px] font-semibold" disabled={busy('resolve')} onClick={() => setStatus(r, 'resolved')}>
                            Confirm
                          </Button>
                          <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => { setNoteFor(null); setNoteDraft(''); }}>
                            Cancel
                          </Button>
                        </span>
                      ) : (
                        <>
                          <Button size="sm" className="h-7 text-[11px] font-semibold" disabled={busy('resolve')} onClick={() => setNoteFor(r.id)}>
                            Resolve…
                          </Button>
                          <Button size="sm" variant="ghost" className="h-7 text-[11px] text-slate-500" disabled={busy('dismiss')} onClick={() => setStatus(r, 'dismissed')}>
                            Dismiss
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </header>

                {/* Content preview */}
                <blockquote className="rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-100 dark:border-slate-800 px-3.5 py-3">
                  {preview?.missing ? (
                    <p className="text-xs italic text-slate-400">This content was deleted by its author.</p>
                  ) : (
                    <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300 line-clamp-4 whitespace-pre-line">
                      {preview?.excerpt}
                    </p>
                  )}
                  <footer className="mt-1.5 flex items-center gap-2 flex-wrap text-[10px] text-slate-400">
                    <span>by {preview?.author_name || 'Unknown'}</span>
                    {preview?.is_hidden && <Badge variant="destructive" className="text-[9px]">hidden</Badge>}
                    {!preview?.missing && preview?.kind === 'post' && (
                      <Link href={`/community/${preview.id}`} className="underline underline-offset-2 hover:text-primary font-semibold">
                        View in context
                      </Link>
                    )}
                    {!preview?.missing && preview?.kind === 'comment' && preview.post_id && (
                      <Link href={`/community/${preview.post_id}`} className="underline underline-offset-2 hover:text-primary font-semibold">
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
                  <p className="text-[10px] text-slate-400">Closed {formatRelative(r.resolved_at)}</p>
                )}
              </article>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
