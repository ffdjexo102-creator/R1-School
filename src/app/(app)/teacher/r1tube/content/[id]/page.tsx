// ─── R1Tube Studio — Edit video ─────────────────────────────────────────────
// Metadata editor for one owned video. Loads through the detail route (the
// owner gets the Studio projection back), saves through PATCH, and refuses to
// lose work silently: a dirty form intercepts browser unload and the in-app
// back link with an explicit confirm.

'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowRight, Loader2, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { StudioHeader } from '@/components/r1tube/studio/StudioShell';
import { StatusBadge, ProcessingBadge } from '@/components/r1tube/studio/StatusBadge';
import { formatDuration } from '@/components/r1tube/studio/format';
import { R1Loading, R1Error, R1Empty } from '@/components/r1/R1';
import { formatMad } from '@/components/r1tube/VideoCard';
import { useI18n } from '@/lib/i18n/provider';
import { EDUCATION_LEVELS } from '@/lib/r1/education';
import { MAX_PRICE_CENTS, MIN_PRICE_CENTS } from '@/lib/r1tube/constants';
import type { StudioVideo } from '@/lib/r1tube/types';

const SUBJECTS = [
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Computer Science',
  'English',
  'History',
  'Geography',
  'General Studies',
] as const;

interface FormState {
  title: string;
  description: string;
  subject: string;
  level: string;
  accessMode: 'free' | 'paid';
  priceMad: string;
}

function toForm(v: StudioVideo): FormState {
  return {
    title: v.title,
    description: v.description ?? '',
    subject: v.subject ?? '',
    level: v.educationLevel ?? '',
    accessMode: v.accessMode,
    priceMad: v.accessMode === 'paid' ? (v.priceCents / 100).toFixed(2) : '5.00',
  };
}

export default function StudioVideoEditPage() {
  const { t, formatNumber } = useI18n();
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';

  const [video, setVideo] = useState<StudioVideo | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [savedNote, setSavedNote] = useState(false);

  const [confirmLeave, setConfirmLeave] = useState(false);
  const leaveHref = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetch(`/api/r1tube/videos/${id}`, { credentials: 'same-origin' });
      if (res.status === 404) {
        setLoadError('not_found');
        return;
      }
      if (!res.ok) throw new Error('load_failed');
      const data = await res.json();
      if (!data.studio) {
        setLoadError('not_owner');
        return;
      }
      setVideo(data.studio);
      setForm(toForm(data.studio));
    } catch {
      setLoadError('load_failed');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = useMemo(() => {
    if (!video || !form) return false;
    return JSON.stringify(form) !== JSON.stringify(toForm(video));
  }, [video, form]);

  // Browser-level guard: closing the tab or following an external link.
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const guardedNavigate = (href: string) => {
    if (dirty) {
      leaveHref.current = href;
      setConfirmLeave(true);
      return;
    }
    router.push(href);
  };

  const priceCents = useMemo(() => {
    if (!form) return 0;
    const n = Math.round(Number(form.priceMad.replace(',', '.')) * 100);
    return Number.isFinite(n) ? n : MIN_PRICE_CENTS;
  }, [form]);

  const save = async () => {
    if (!form || saving) return;
    setSaving(true);
    setSaveError('');
    setSavedNote(false);
    try {
      const res = await fetch(`/api/r1tube/videos/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          title: form.title.trim(),
          description: form.description.trim(),
          subject: form.subject || null,
          educationLevel: form.level || null,
          accessMode: form.accessMode,
          // priceCentsSchema rejects 0 (min is the 1 MAD floor); free rows are
          // zeroed server-side when accessMode === 'free'.
          ...(form.accessMode === 'paid' ? { priceCents } : {}),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveError(
          body.error === 'video_locked_for_edit'
            ? t('studio.upload.locked')
            : Array.isArray(body.details) && body.details.length
              ? String(body.details[0])
              : t('r1studio.error')
        );
        return;
      }
      setVideo(body.video);
      setForm(toForm(body.video));
      setSavedNote(true);
    } catch {
      setSaveError(t('r1studio.error'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <StudioHeader title={t('r1studio.content.edit')} />
        <R1Loading label={t('r1studio.loading')} rows={5} />
      </div>
    );
  }

  if (loadError || !video || !form) {
    return (
      <div className="space-y-5">
        <StudioHeader title={t('r1studio.content.edit')} />
        {loadError === 'not_found' ? (
          <R1Empty title={t('r1studio.error')} body={t('r1studio.noResults.body')} />
        ) : (
          <R1Error message={t('r1studio.error')} onRetry={() => void load()} />
        )}
      </div>
    );
  }

  const locked = video.status === 'pending' || video.status === 'approved' || video.status === 'published';

  return (
    <div className="mx-auto max-w-2xl space-y-6 pb-12">
      <StudioHeader
        title={video.title}
        description={t('r1studio.content.lede')}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge status={video.status} />
            <ProcessingBadge state={video.processingState} />
            <Button size="sm" variant="ghost" onClick={() => guardedNavigate('/teacher/r1tube/content')} className="gap-1.5">
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
              {t('r1studio.nav.content')}
            </Button>
          </div>
        }
      />

      {/* Status strip */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-card)] px-4 py-2.5 text-[12px] text-[var(--color-text-secondary)] shadow-[var(--shadow-low)]">
        <span>
          {t('studio.stats.views')}: <span className="tabular-nums">{formatNumber(video.viewCount)}</span>
        </span>
        <span>
          {t('studio.stats.eligibleViews')}:{' '}
          <span className="tabular-nums">{formatNumber(video.eligibleViewCount)}</span>
        </span>
        <span>
          {t('r1studio.content.duration')}:{' '}
          <span className="tabular-nums">{formatDuration(video.durationSeconds) ?? t('r1studio.content.noDuration')}</span>
        </span>
        {video.accessMode === 'paid' && (
          <span className="font-medium text-[var(--color-text-primary)]">{formatMad(video.priceCents)}</span>
        )}
        {video.status === 'rejected' && video.rejectionReason && (
          <span className="text-[var(--color-error)]">
            {t('r1studio.content.rejection', { reason: video.rejectionReason })}
          </span>
        )}
        {video.publishedAt && (
          <span>
            {t('r1studio.content.publishedOn', { date: new Date(video.publishedAt).toLocaleDateString() })}
          </span>
        )}
      </div>

      {locked && (
        <p className="rounded-[var(--radius-element,8px)] border border-[var(--color-border-warning)] bg-[var(--color-warning-muted)] px-4 py-3 text-[12px] leading-relaxed text-[var(--color-on-warning-muted)]">
          {t('studio.upload.locked')}
        </p>
      )}

      <section className="space-y-3 rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-5 shadow-[var(--shadow-low)]">
        <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
          {t('r1studio.form.details')}
        </h2>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">{t('studio.field.title')}</span>
          <Input
            value={form.title}
            maxLength={180}
            onChange={(e) => setForm((f) => (f ? { ...f, title: e.target.value } : f))}
            className="h-10"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">{t('studio.field.description')}</span>
          <textarea
            value={form.description}
            maxLength={5000}
            rows={4}
            onChange={(e) => setForm((f) => (f ? { ...f, description: e.target.value } : f))}
            // Cap the height so the soft keyboard cannot push the Save row
            // (the last control on this form) out of reach.
            className="max-h-[35dvh] w-full rounded-[var(--radius-element,8px)] border border-[var(--color-border-control)] bg-[var(--color-background-card)] px-3 py-2 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-disabled)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            <span className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">{t('studio.field.subject')}</span>
            <select
              value={form.subject}
              onChange={(e) => setForm((f) => (f ? { ...f, subject: e.target.value } : f))}
              className="h-10 w-full rounded-[var(--radius-element,8px)] border border-[var(--color-border-control)] bg-[var(--color-background-card)] px-2 text-sm text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
            >
              <option value="">—</option>
              {SUBJECTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">{t('studio.field.level')}</span>
            <select
              value={form.level}
              onChange={(e) => setForm((f) => (f ? { ...f, level: e.target.value } : f))}
              className="h-10 w-full rounded-[var(--radius-element,8px)] border border-[var(--color-border-control)] bg-[var(--color-background-card)] px-2 text-sm text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
            >
              <option value="">—</option>
              {EDUCATION_LEVELS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.shortLabel}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">{t('studio.field.access')}</span>
            <select
              value={form.accessMode}
              onChange={(e) =>
                setForm((f) => (f ? { ...f, accessMode: e.target.value as 'free' | 'paid' } : f))
              }
              className="h-10 w-full rounded-[var(--radius-element,8px)] border border-[var(--color-border-control)] bg-[var(--color-background-card)] px-2 text-sm text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
            >
              <option value="free">{t('studio.access.free')}</option>
              <option value="paid">{t('studio.access.paid')}</option>
            </select>
          </label>
          {form.accessMode === 'paid' && (
            <label>
              <span className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">{t('studio.field.price')}</span>
              <Input
                value={form.priceMad}
                onChange={(e) => setForm((f) => (f ? { ...f, priceMad: e.target.value } : f))}
                inputMode="decimal"
                className="h-10"
              />
              {priceCents < MIN_PRICE_CENTS || priceCents > MAX_PRICE_CENTS ? (
                <span className="mt-1 block text-[11px] text-[var(--color-error)]" role="alert">
                  {t('r1studio.form.priceRange')}
                </span>
              ) : null}
            </label>
          )}
        </div>
      </section>

      {saveError && (
        <p className="text-xs text-[var(--color-error)]" role="alert">
          {saveError}
        </p>
      )}
      {savedNote && (
        <p className="text-xs text-[var(--color-success)]" role="status">
          {t('studio.edit.saved')}
        </p>
      )}

{/* Stacks on a phone so Save keeps a full-width target and the media-kind
          line can wrap rather than overflowing the row. */}
        <div className="flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span className="min-w-0 truncate text-[11px] text-[var(--color-text-disabled)]">
            {video.mediaKind === 'external'
              ? `${t('r1studio.form.mediaExternal')} · ${video.externalProvider ?? ''}`
              : t('r1studio.form.mediaHosted')}
          </span>
          <div className="r1-form-actions flex gap-2 sm:flex-row">
            {video.status === 'published' && (
              <Link href={`/r1tube/${video.id}`} className="w-full sm:w-auto">
                <Button size="sm" variant="secondary" className="w-full sm:w-auto">
                  {t('r1studio.content.watch')}
                </Button>
              </Link>
            )}
            <Button
              onClick={() => void save()}
              disabled={saving || !dirty || !form.title.trim()}
              className="w-full gap-1.5 sm:w-auto"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
              {saving ? t('r1studio.form.saving') : t('r1studio.form.save')}
            </Button>
          </div>
        </div>

      <ConfirmDialog
        open={confirmLeave}
        title={t('r1studio.form.unsavedTitle')}
        message={t('r1studio.form.unsavedBody')}
        confirmLabel={t('r1studio.form.discard')}
        destructive
        onConfirm={() => {
          const href = leaveHref.current;
          setConfirmLeave(false);
          if (href) router.push(href);
        }}
        onCancel={() => {
          setConfirmLeave(false);
          leaveHref.current = null;
        }}
      />
    </div>
  );
}
