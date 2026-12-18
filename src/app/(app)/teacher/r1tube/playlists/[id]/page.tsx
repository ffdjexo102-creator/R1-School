// ─── R1Tube Studio — Playlist detail ────────────────────────────────────────
// One playlist: metadata editor, the ordered video list, and reordering.
// Reordering is optimistic in the UI but persisted only through the
// `reorder` RPC with a complete permutation of the current items — the DB
// validates the set before touching a row, so a partial order can never be
// written. Individual moves are disabled until "save order" unless the order
// has already been persisted.

'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Loader2,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { StudioHeader } from '@/components/r1tube/studio/StudioShell';
import { StatusBadge } from '@/components/r1tube/studio/StatusBadge';
import { formatDuration } from '@/components/r1tube/studio/format';
import { R1Loading, R1Error, R1Empty } from '@/components/r1/R1';
import { useI18n } from '@/lib/i18n/provider';
import { iconTapTarget } from '@/lib/touch-targets';
import type { PlaylistVisibility, StudioPlaylistDetail, StudioVideo } from '@/lib/r1tube/types';

interface PlaylistItem {
  videoId: string;
  position: number;
  addedAt: string;
  title: string;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  status: StudioVideo['status'];
}

export default function StudioPlaylistDetailPage() {
  const { t, formatNumber } = useI18n();
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';

  const [playlist, setPlaylist] = useState<StudioPlaylistDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<PlaylistVisibility>('private');
  const [metaDirty, setMetaDirty] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);
  const [metaError, setMetaError] = useState('');

  const [order, setOrder] = useState<PlaylistItem[]>([]);
  const [orderDirty, setOrderDirty] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [orderError, setOrderError] = useState('');

  const [showAdd, setShowAdd] = useState(false);
  const [candidates, setCandidates] = useState<StudioVideo[] | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [addError, setAddError] = useState('');

  const [confirmDeletePlaylist, setConfirmDeletePlaylist] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<PlaylistItem | null>(null);
  const [removing, setRemoving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    setNotFound(false);
    try {
      const res = await fetch(`/api/r1tube/studio/playlists/${id}`, { credentials: 'same-origin' });
      if (res.status === 404) {
        setNotFound(true);
        return;
      }
      if (!res.ok) throw new Error('load_failed');
      const data = await res.json();
      const detail: StudioPlaylistDetail = data.playlist;
      setPlaylist(detail);
      setTitle(detail.title);
      setDescription(detail.description);
      setVisibility(detail.visibility);
      setMetaDirty(false);
      const items = [...(detail.items ?? [])].sort((a, b) => a.position - b.position);
      setOrder(items);
      setOrderDirty(false);
    } catch {
      setError(t('r1studio.error'));
    } finally {
      setLoading(false);
    }
  }, [id, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveMeta = async () => {
    if (!playlist || savingMeta || !title.trim()) return;
    setSavingMeta(true);
    setMetaError('');
    try {
      const res = await fetch(`/api/r1tube/studio/playlists/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ title: title.trim(), description: description.trim(), visibility }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMetaError(
          Array.isArray(body.details) && body.details.length ? String(body.details[0]) : t('r1studio.error')
        );
        return;
      }
      setPlaylist((p) => (p ? { ...p, ...body.playlist } : p));
      setMetaDirty(false);
    } catch {
      setMetaError(t('r1studio.error'));
    } finally {
      setSavingMeta(false);
    }
  };

  const move = (index: number, delta: number) => {
    setOrder((prev) => {
      const next = [...prev];
      const target = index + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setOrderDirty(true);
  };

  const saveOrder = async () => {
    if (savingOrder || order.length === 0) return;
    setSavingOrder(true);
    setOrderError('');
    try {
      const res = await fetch(`/api/r1tube/studio/playlists/${id}/reorder`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ videoIds: order.map((i) => i.videoId) }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOrderError(
          Array.isArray(body.details) && body.details.length ? String(body.details[0]) : t('r1studio.error')
        );
        return;
      }
      const detail: StudioPlaylistDetail = body.playlist;
      if (detail) {
        const items = [...(detail.items ?? [])].sort((a, b) => a.position - b.position);
        setOrder(items);
        setPlaylist(detail);
      }
      setOrderDirty(false);
    } catch {
      setOrderError(t('r1studio.error'));
    } finally {
      setSavingOrder(false);
    }
  };

  const openAdd = async () => {
    setShowAdd((s) => !s);
    if (candidates) return;
    setAddError('');
    try {
      const res = await fetch('/api/r1tube/studio/videos?pageSize=100&sort=recent', {
        credentials: 'same-origin',
      });
      if (!res.ok) throw new Error('load_failed');
      const data = await res.json();
      setCandidates(Array.isArray(data.videos) ? data.videos : []);
    } catch {
      setAddError(t('r1studio.error'));
    }
  };

  const addVideo = async (videoId: string) => {
    setAddingId(videoId);
    setAddError('');
    try {
      const res = await fetch(`/api/r1tube/studio/playlists/${id}/items`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ videoId }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAddError(
          body.error === 'already_in_playlist' ? t('r1studio.playlists.alreadyIn') : t('r1studio.error')
        );
        return;
      }
      const detail: StudioPlaylistDetail = body.playlist;
      if (detail) {
        const items = [...(detail.items ?? [])].sort((a, b) => a.position - b.position);
        setOrder(items);
        setPlaylist(detail);
      }
      setShowAdd(false);
    } catch {
      setAddError(t('r1studio.error'));
    } finally {
      setAddingId(null);
    }
  };

  const removeItem = async () => {
    if (!removeTarget || removing) return;
    setRemoving(true);
    setAddError('');
    try {
      const res = await fetch(
        `/api/r1tube/studio/playlists/${id}/items?videoId=${encodeURIComponent(removeTarget.videoId)}`,
        { method: 'DELETE', credentials: 'same-origin' }
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok && res.status !== 404) {
        setAddError(t('r1studio.error'));
        setRemoveTarget(null);
        return;
      }
      const detail: StudioPlaylistDetail | undefined = body.playlist;
      if (detail) {
        const items = [...(detail.items ?? [])].sort((a, b) => a.position - b.position);
        setOrder(items);
        setPlaylist(detail);
      } else {
        setOrder((prev) => prev.filter((i) => i.videoId !== removeTarget.videoId));
      }
      setRemoveTarget(null);
    } catch {
      setAddError(t('r1studio.error'));
    } finally {
      setRemoving(false);
    }
  };

  const deletePlaylist = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/r1tube/studio/playlists/${id}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (res.ok || res.status === 404) {
        router.push('/teacher/r1tube/playlists');
        return;
      }
      setAddError(t('r1studio.error'));
      setConfirmDeletePlaylist(false);
    } catch {
      setAddError(t('r1studio.error'));
    } finally {
      setDeleting(false);
    }
  };

  const addable = useMemo(() => {
    if (!candidates) return [];
    const existing = new Set(order.map((i) => i.videoId));
    return candidates.filter((v) => !existing.has(v.id));
  }, [candidates, order]);

  if (loading) {
    return (
      <div className="space-y-5">
        <StudioHeader title={t('r1studio.nav.playlists')} />
        <R1Loading label={t('r1studio.loading')} rows={5} />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="space-y-5">
        <StudioHeader title={t('r1studio.nav.playlists')} />
        <R1Empty title={t('r1studio.error')} body={t('r1studio.playlists.emptyBody')} />
        <Link href="/teacher/r1tube/playlists">
          <Button size="sm" variant="secondary">
            {t('r1studio.nav.playlists')}
          </Button>
        </Link>
      </div>
    );
  }

  if (error || !playlist) {
    return (
      <div className="space-y-5">
        <StudioHeader title={t('r1studio.nav.playlists')} />
        <R1Error message={error || t('r1studio.error')} onRetry={() => void load()} />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      <StudioHeader
        title={playlist.title}
        description={t('r1studio.playlists.lede')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={visibility === 'public' ? 'success' : 'secondary'}>
              {visibility === 'public' ? t('r1studio.playlists.public') : t('r1studio.playlists.private')}
            </Badge>
            <Link href="/teacher/r1tube/playlists">
              <Button size="sm" variant="ghost" className="gap-1.5">
                <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
                {t('r1studio.nav.playlists')}
              </Button>
            </Link>
            <Button size="sm" variant="destructive" onClick={() => setConfirmDeletePlaylist(true)}>
              {t('r1studio.playlists.delete')}
            </Button>
          </div>
        }
      />

      {/* Metadata */}
      <section className="space-y-3 rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-5 shadow-[var(--shadow-low)]">
        <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
          {t('r1studio.playlists.edit')}
        </h2>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">{t('studio.field.title')}</span>
          <Input
            value={title}
            maxLength={120}
            onChange={(e) => {
              setTitle(e.target.value);
              setMetaDirty(true);
            }}
            className="h-10"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">
            {t('studio.field.description')}
          </span>
          <textarea
            value={description}
            maxLength={1000}
            rows={2}
            onChange={(e) => {
              setDescription(e.target.value);
              setMetaDirty(true);
            }}
            className="w-full rounded-[var(--radius-element,8px)] border border-[var(--color-border-control)] bg-[var(--color-background-card)] px-3 py-2 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-disabled)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">{t('r1studio.form.visibility')}</span>
          <select
            value={visibility}
            onChange={(e) => {
              setVisibility(e.target.value as PlaylistVisibility);
              setMetaDirty(true);
            }}
            className="h-10 w-full rounded-[var(--radius-element,8px)] border border-[var(--color-border-control)] bg-[var(--color-background-card)] px-2 text-sm text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
          >
            <option value="private">{t('r1studio.playlists.private')}</option>
            <option value="public">{t('r1studio.playlists.public')}</option>
          </select>
        </label>
        {metaError && (
          <p className="text-xs text-[var(--color-error)]" role="alert">
            {metaError}
          </p>
        )}
        <div className="flex justify-end">
          <Button onClick={() => void saveMeta()} disabled={savingMeta || !metaDirty || !title.trim()} className="gap-1.5">
            {savingMeta ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
            {savingMeta ? t('r1studio.form.saving') : t('r1studio.save')}
          </Button>
        </div>
      </section>

      {/* Items */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
            {order.length === 1
              ? t('r1studio.playlists.itemOne')
              : t('r1studio.playlists.items', { count: formatNumber(order.length) })}
          </h2>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void openAdd()} className="gap-1.5">
              <Plus className="h-3.5 w-3.5" aria-hidden />
              {t('r1studio.playlists.addVideo')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={!orderDirty || savingOrder || order.length === 0}
              onClick={() => void saveOrder()}
              className="gap-1.5"
            >
              {savingOrder ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Save className="h-3.5 w-3.5" aria-hidden />}
              {t('r1studio.playlists.saveOrder')}
            </Button>
          </div>
        </div>

        {showAdd && (
          <div className="rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-4 shadow-[var(--shadow-low)]">
            <p className="mb-2 text-[12px] text-[var(--color-text-secondary)]">{t('r1studio.playlists.addVideoHint')}</p>
            {addable.length === 0 ? (
              <p className="text-[13px] text-[var(--color-text-disabled)]">{t('r1studio.playlists.alreadyIn')}</p>
            ) : (
              <ul className="max-h-64 divide-y divide-[var(--color-border)] overflow-y-auto">
                {addable.map((v) => (
                  <li key={v.id} className="flex items-center gap-3 py-2">
                    <span className="min-w-0 flex-1 truncate text-[13px] text-[var(--color-text-primary)]">
                      {v.title}
                    </span>
                    <StatusBadge status={v.status} />
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={addingId === v.id}
                      onClick={() => void addVideo(v.id)}
                    >
                      {addingId === v.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
                      {t('r1studio.playlists.addVideo')}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {(orderError || addError) && (
          <p className="text-xs text-[var(--color-error)]" role="alert">
            {orderError || addError}
          </p>
        )}

        {order.length === 0 ? (
          <R1Empty
            title={t('r1studio.playlists.noVideos')}
            body={t('r1studio.playlists.noVideosBody')}
            action={
              <Button size="sm" onClick={() => void openAdd()} className="gap-1.5">
                <Plus className="h-3.5 w-3.5" aria-hidden />
                {t('r1studio.playlists.addVideo')}
              </Button>
            }
          />
        ) : (
          <ol className="divide-y divide-[var(--color-border)] rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-card)] shadow-[var(--shadow-low)]">
            {order.map((item, index) => (
              <li key={item.videoId} className="flex items-center gap-3 px-4 py-3">
                <span className="w-6 shrink-0 text-center text-[12px] tabular-nums text-[var(--color-text-disabled)]">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/teacher/r1tube/content/${item.videoId}`}
                    className="block truncate text-[13px] font-medium text-[var(--color-text-primary)] hover:text-[var(--color-accent)]"
                  >
                    {item.title}
                  </Link>
                  <span className="mt-0.5 flex items-center gap-2 text-[11px] text-[var(--color-text-disabled)]">
                    <span className="tabular-nums">{formatDuration(item.durationSeconds) ?? '—'}</span>
                    <StatusBadge status={item.status} />
                  </span>
                </div>
                {/* Three 44px hit boxes in a row: the reorder chevrons and the destructive
                    remove sit next to each other, so narrow targets here mean a
                    fat-finger tap reorders or removes the wrong item. The gap
                    comes from the 44px boxes themselves. */}
                <div className="flex shrink-0 items-center">
                  <button
                    onClick={() => move(index, -1)}
                    disabled={index === 0}
                    aria-label={t('r1studio.playlists.moveUp')}
                    className={iconTapTarget('rounded p-1 text-[var(--color-text-disabled)] transition-colors hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] disabled:opacity-30')}
                  >
                    <ChevronUp className="h-4 w-4" aria-hidden />
                  </button>
                  <button
                    onClick={() => move(index, 1)}
                    disabled={index === order.length - 1}
                    aria-label={t('r1studio.playlists.moveDown')}
                    className={iconTapTarget('rounded p-1 text-[var(--color-text-disabled)] transition-colors hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] disabled:opacity-30')}
                  >
                    <ChevronDown className="h-4 w-4" aria-hidden />
                  </button>
                  <button
                    onClick={() => setRemoveTarget(item)}
                    aria-label={t('r1studio.playlists.remove')}
                    className={iconTapTarget('rounded p-1 text-[var(--color-text-disabled)] transition-colors hover:bg-[var(--color-error-muted)] hover:text-[var(--color-error)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]')}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              </li>
            ))}
          </ol>
        )}

        {orderDirty && (
          <p className="text-[12px] text-[var(--color-on-warning-muted)]" role="status">
            {t('r1studio.playlists.saveOrder')} →
          </p>
        )}
      </section>

      <ConfirmDialog
        open={confirmDeletePlaylist}
        title={t('r1studio.playlists.deleteTitle')}
        message={t('r1studio.playlists.deleteBody')}
        confirmLabel={t('r1studio.playlists.delete')}
        destructive
        onConfirm={() => void deletePlaylist()}
        onCancel={() => setConfirmDeletePlaylist(false)}
      />

      <ConfirmDialog
        open={!!removeTarget}
        title={t('r1studio.playlists.remove')}
        message={t('r1studio.playlists.removeBody')}
        confirmLabel={t('r1studio.playlists.remove')}
        destructive
        onConfirm={() => void removeItem()}
        onCancel={() => setRemoveTarget(null)}
      />
    </div>
  );
}
