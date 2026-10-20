// ─── R1Tube Studio — Playlists ──────────────────────────────────────────────
// Playlist index: create, rename via detail, delete. Each row links to the
// detail screen where videos are added, removed and reordered.

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Loader2, ListVideo, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { StudioHeader } from '@/components/r1tube/studio/StudioShell';
import { R1Loading, R1Error, R1Empty } from '@/components/r1/R1';
import { useI18n } from '@/lib/i18n/provider';
import { iconTapTarget } from '@/lib/touch-targets';
import type { StudioPlaylist } from '@/lib/r1tube/types';

export default function StudioPlaylistsPage() {
  const { t, formatNumber } = useI18n();
  const router = useRouter();

  const [playlists, setPlaylists] = useState<StudioPlaylist[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'private' | 'public'>('private');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<StudioPlaylist | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/r1tube/studio/playlists', { credentials: 'same-origin' });
      if (!res.ok) throw new Error('load_failed');
      const data = await res.json();
      setPlaylists(Array.isArray(data.playlists) ? data.playlists : []);
    } catch {
      setError(t('r1studio.error'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async () => {
    if (creating || !title.trim()) return;
    setCreating(true);
    setCreateError('');
    try {
      const res = await fetch('/api/r1tube/studio/playlists', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          visibility,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCreateError(
          Array.isArray(body.details) && body.details.length ? String(body.details[0]) : t('r1studio.error')
        );
        return;
      }
      setShowCreate(false);
      setTitle('');
      setDescription('');
      setVisibility('private');
      if (body.playlist?.id) router.push(`/teacher/r1tube/playlists/${body.playlist.id}`);
      else await load();
    } catch {
      setCreateError(t('r1studio.error'));
    } finally {
      setCreating(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setActionError('');
    try {
      const res = await fetch(`/api/r1tube/studio/playlists/${deleteTarget.id}`, {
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

  return (
    <div className="space-y-6 pb-12">
      <StudioHeader
        title={t('r1studio.nav.playlists')}
        description={t('r1studio.playlists.lede')}
        actions={
          <Button size="sm" onClick={() => setShowCreate((s) => !s)} className="gap-1.5">
            <Plus className="h-3.5 w-3.5" aria-hidden />
            {t('r1studio.playlists.new')}
          </Button>
        }
      />

      {showCreate && (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500">{t('studio.field.title')}</span>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className="h-10" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500">
              {t('studio.field.description')}
            </span>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              maxLength={1000}
              className="w-full border border-slate-200 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500">{t('r1studio.form.visibility')}</span>
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as 'private' | 'public')}
              className="h-10 w-full border border-slate-200 bg-transparent px-2 text-sm dark:border-slate-700"
            >
              <option value="private">{t('r1studio.playlists.private')}</option>
              <option value="public">{t('r1studio.playlists.public')}</option>
            </select>
          </label>
          {createError && (
            <p className="text-xs text-red-600 dark:text-red-400" role="alert">
              {createError}
            </p>
          )}
          <div className="r1-form-actions flex gap-2 sm:flex-row">
            <Button onClick={() => void create()} disabled={creating || !title.trim()} className="gap-1.5">
              {creating ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {t('r1studio.playlists.create')}
            </Button>
            <Button variant="ghost" onClick={() => setShowCreate(false)}>
              {t('r1studio.cancel')}
            </Button>
          </div>
        </section>
      )}

      {actionError && (
        <p className="text-xs text-red-600 dark:text-red-400" role="alert">
          {actionError}
        </p>
      )}

      {loading ? (
        <R1Loading label={t('r1studio.loading')} rows={4} />
      ) : error ? (
        <R1Error message={error} onRetry={() => void load()} />
      ) : playlists.length === 0 ? (
        <R1Empty
          title={t('r1studio.playlists.empty')}
          body={t('r1studio.playlists.emptyBody')}
          action={
            <Button size="sm" onClick={() => setShowCreate(true)} className="gap-1.5">
              <Plus className="h-3.5 w-3.5" aria-hidden />
              {t('r1studio.playlists.new')}
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {playlists.map((p) => (
            <li
              key={p.id}
              className="group rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
            >
              <div className="flex items-start justify-between gap-3">
                <Link href={`/teacher/r1tube/playlists/${p.id}`} className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <ListVideo className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                    <span className="truncate text-[14px] font-semibold text-slate-900 hover:text-primary dark:text-white">
                      {p.title}
                    </span>
                  </span>
                  {p.description && (
                    <span className="mt-1 block truncate text-[12px] text-slate-500">{p.description}</span>
                  )}
                  <span className="mt-2 flex items-center gap-2">
                    <Badge variant={p.visibility === 'public' ? 'success' : 'secondary'}>
                      {p.visibility === 'public' ? t('r1studio.playlists.public') : t('r1studio.playlists.private')}
                    </Badge>
                    <span className="text-[11px] tabular-nums text-slate-400">
                      {p.itemCount === 1
                        ? t('r1studio.playlists.itemOne')
                        : t('r1studio.playlists.items', { count: formatNumber(p.itemCount) })}
                    </span>
                  </span>
                </Link>
                <button
                  onClick={() => setDeleteTarget(p)}
                  aria-label={t('r1studio.playlists.delete')}
                  className={iconTapTarget('shrink-0 rounded p-1 text-slate-300 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 dark:hover:bg-red-950/30 dark:hover:text-red-400 dark:focus-visible:ring-slate-100')}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title={t('r1studio.playlists.deleteTitle')}
        message={t('r1studio.playlists.deleteBody')}
        confirmLabel={t('r1studio.playlists.delete')}
        destructive
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
